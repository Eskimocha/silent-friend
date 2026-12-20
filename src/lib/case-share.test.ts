import "fake-indexeddb/auto";
import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { readFileSync } from "node:fs";
import type { SqlRunner } from "./app-db";
import { submitCase } from "./case-api";
import { DEVICE_ID_HEADER } from "./case-share/device-id";
import { ensurePenName } from "./case-local";
import {
  crossSiteWriteBlocked,
  handleAddWord,
  handleAdminList,
  handleFeedback,
  handlePublicList,
  handleReview,
  handleSubmit,
} from "./case-share/http";
import { createAdminGuard, createTokenAdminGuard } from "./case-share/admin-auth";
import type { Identity } from "../../cursor/identity";
import { createPenName, PEN_NAME_PATTERN } from "./case-share/pen-name";
import { applyPreviewField, buildCasePreview, refreshCasePreview, submitBodyFromPreview } from "./case-share/preview";
import {
  caseSharePrivacyReady,
  PRIVACY_POLICY_EFFECTIVE_LABEL,
  PRIVACY_POLICY_UPDATED_LABEL,
  PRIVACY_REQUIRED_SENTENCES,
} from "./case-share/privacy";
import {
  SUBMIT_DAY_MAX,
  SUBMIT_WINDOW_MAX,
  VOTE_WINDOW_MAX,
  resetWriteLimitsForTests,
  setLimitClockForTests,
} from "./case-share/limits";
import { createCaseService, type CaseService } from "./case-share/service";
import { createSqlFeedbackStore, createSqlQueueStore } from "./case-share/sql-stores";
import { createMemoryFeedbackStore, createMemoryQueueStore } from "./case-share/stores";
import { assessTemplateFit } from "./case-share/template-fit";
import type { SubmitBody } from "./case-share/types";
import {
  APPLY_CONFIRM_TITLE,
  APPLY_EDIT,
  APPLY_PENDING,
  APPLY_SCOPE,
  APPLY_UNRELATED,
  APPLY_USE_SEGMENT,
  CASE_SHARE_EMPTY,
  EXPORT_MD,
  PUBLIC_INACCURATE,
  PUBLIC_VOTE_DUPLICATE,
} from "./copy";
import { resetDbForTests, updateFeedback } from "./db";
import type { Entry } from "./entry";
import { buildExportMarkdown } from "./export-md";
import { builtinTemplate } from "./template";

const PHONE = "13800138000";
const EMAIL = "friend@example.com";
const RAW_NAME = "张三";
const FEELING = "探针感受不该出现";
const REPLY = "回应探针不该出现";

function entry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 1,
    templateId: builtinTemplate.id,
    userText: `今天开会被当众点名，我一直在发抖，心里很委屈。电话 ${PHONE}，旁边是${RAW_NAME}。`,
    replyText: REPLY,
    kind: "restatement",
    verdict: "unsuitable",
    trueFeeling: FEELING,
    correctedEmotion: null,
    createdAt: Date.parse("2026-12-01T09:00:00+08:00"),
    ...overrides,
  };
}

function service(): CaseService {
  return createCaseService({
    queue: createMemoryQueueStore(),
    feedback: createMemoryFeedbackStore(),
    now: () => Date.parse("2026-12-11T10:00:00+08:00"),
  });
}

const DEVICE_A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const DEVICE_B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

function readMigrations(): string {
  return ["001_case_share.sql", "002_public_feedback_devices.sql", "003_case_submit_daily.sql"]
    .map((file) => readFileSync(new URL(`../../migrations/${file}`, import.meta.url), "utf8"))
    .join("\n");
}

function bodyFor(text: string, templateId = builtinTemplate.id, nonce = "nonce-12345678"): SubmitBody {
  return {
    penName: "晚潮·纸船 4821",
    templateId,
    templateName: builtinTemplate.name,
    templateSummary: builtinTemplate.summary ?? "",
    segments: [{ writtenAt: Date.parse("2026-12-01T09:00:00+08:00"), text, replyText: "", trueFeeling: null }],
    clientNonce: nonce,
  };
}


const PERSON: Identity = {
  verified: true,
  kind: "person",
  sub: "user:42",
  userId: 42,
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
  appVisibility: "private",
  idp: { provider: "cursor", sub: "user:42" },
  expiresAt: new Date(Date.now() + 60_000),
  token: "",
  claims: {},
  simulated: false,
  stage: "production",
} as unknown as Identity;

const allowAdmin = createAdminGuard(async () => PERSON);

describe("案例分享", () => {
  afterEach(async () => {
    resetWriteLimitsForTests();
    await resetDbForTests();
  });

  it("确认提交不公开，写下回应和真实感受都已脱敏", async () => {
    const preview = buildCasePreview(
      [entry({ replyText: `${REPLY}，电话 ${PHONE}`, trueFeeling: `${FEELING}，旁边是${RAW_NAME}` })],
      {
        id: builtinTemplate.id,
        name: builtinTemplate.name,
        summary: builtinTemplate.summary,
      },
    );
    assert.equal(preview.canSubmit, true);
    assert.equal(preview.segments.length, 1);
    const text = preview.segments[0]?.text ?? "";
    const reply = preview.segments[0]?.replyText ?? "";
    const feeling = preview.segments[0]?.trueFeeling ?? "";
    assert.equal(text.includes(PHONE), false);
    assert.equal(text.includes("[电话]"), true);
    assert.equal(text.includes(RAW_NAME), false);
    assert.equal(text.includes("某"), true);
    assert.equal(reply.includes(REPLY), true);
    assert.equal(reply.includes(PHONE), false);
    assert.equal(reply.includes("[电话]"), true);
    assert.equal(feeling.includes(FEELING), true);
    assert.equal(feeling.includes(RAW_NAME), false);
    const payload = submitBodyFromPreview({
      penName: "晚潮·纸船 4821",
      templateId: builtinTemplate.id,
      templateName: builtinTemplate.name,
      templateSummary: builtinTemplate.summary ?? "",
      segments: preview.segments,
      clientNonce: "nonce-confirm-1",
    });
    assert.deepEqual(Object.keys(payload).sort(), [
      "clientNonce",
      "penName",
      "segments",
      "templateId",
      "templateName",
      "templateSummary",
    ]);
    assert.deepEqual(Object.keys(payload.segments[0] ?? {}).sort(), ["replyText", "text", "trueFeeling", "writtenAt"]);
    const raw = JSON.stringify(payload);
    assert.equal(raw.includes(REPLY), true);
    assert.equal(raw.includes(FEELING), true);
    assert.equal(raw.includes(PHONE), false);
    assert.equal(raw.includes("verdict"), false);

    const cases = service();
    const submitted = await cases.submit(payload);
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal(submitted.published, false);
    assert.equal(submitted.status, "pending_review");
    const pub = await cases.listPublic(builtinTemplate.id, null);
    assert.deepEqual(pub.items, []);

    const request = new Request("http://local/api/cases", {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({
        ...payload,
        clientNonce: "nonce-confirm-2",
        segments: payload.segments.map((segment) => ({ ...segment, text: `${segment.text}又写了一句。` })),
      }),
    });
    const response = await handleSubmit(request, cases);
    const listed = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(response.status, 201);
    const json = (await response.json()) as { published: boolean; status: string };
    assert.equal(json.published, false);
    assert.equal(json.status, "pending_review");
    assert.equal(listed.items.length, 0);
  });

  it("个人判定不能跟提交一起上传，队列里没有这条", async () => {
    const cases = service();
    const response = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...bodyFor("今天心里很委屈。"), verdict: "unsuitable" }),
      }),
      cases,
    );
    assert.equal(response.status, 400);
    assert.equal((await cases.listAdmin()).records.length, 0);
  });

  it("一次勾选多条会拆成多条分享，通过后公开列表也一条一条", async () => {
    const cases = service();
    const firstAt = Date.parse("2026-12-01T09:00:00+08:00");
    const secondAt = Date.parse("2026-12-02T09:00:00+08:00");
    const submitted = await cases.submit({
      penName: "晚潮·纸船 4821",
      templateId: builtinTemplate.id,
      templateName: builtinTemplate.name,
      templateSummary: builtinTemplate.summary ?? "",
      clientNonce: "nonce-split-1",
      segments: [
        { writtenAt: firstAt, text: "第一条，心里很委屈。", replyText: "我听见你很委屈。", trueFeeling: "其实是失望" },
        { writtenAt: secondAt, text: "第二条，心里很难过。", replyText: "我听见你很难过。", trueFeeling: null },
      ],
    });
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal(submitted.ids.length, 2);
    assert.equal((await cases.listAdmin()).records.length, 2);
    assert.equal((await cases.listAdmin()).records.every((row) => row.segments.length === 1), true);
    for (const id of submitted.ids) {
      await cases.review(id, {
        decision: "approve",
        noSensitiveInfo: true,
        publicOrderOk: true,
        publicSafetyOk: true,
      });
    }
    const pub = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(pub.items.length, 2);
    assert.equal(pub.items.every((item) => item.segments.length === 1), true);
    const texts = pub.items.map((item) => item.segments[0]?.text).sort();
    assert.deepEqual(texts, ["第一条，心里很委屈。", "第二条，心里很难过。"].sort());
    assert.equal(pub.items.some((item) => item.segments[0]?.replyText.includes("我听见你很委屈")), true);
    assert.equal(pub.items.some((item) => item.segments[0]?.trueFeeling === "其实是失望"), true);
  });

  it("同一笔名重复内容不入库，并返回哪些因重复未展示", async () => {
    const cases = service();
    const first = await cases.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-repeat-1"));
    assert.equal(first.ok, true);
    if (!first.ok) return;
    const again = await cases.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-repeat-2"));
    assert.equal(again.ok, true);
    if (!again.ok) return;
    assert.equal(again.ids.length, 0);
    assert.equal(again.duplicates.length, 1);
    assert.equal(again.duplicates[0]?.text, "今天心里很委屈。");
    assert.equal((await cases.listAdmin()).records.length, 1);
    const mixed = await cases.submit({
      ...bodyFor("另一条新的委屈。", builtinTemplate.id, "nonce-repeat-3"),
      segments: [
        { writtenAt: Date.parse("2026-12-01T09:00:00+08:00"), text: "今天心里很委屈。", replyText: "", trueFeeling: null },
        { writtenAt: Date.parse("2026-12-03T09:00:00+08:00"), text: "另一条新的委屈。", replyText: "", trueFeeling: null },
      ],
    });
    assert.equal(mixed.ok, true);
    if (!mixed.ok) return;
    assert.equal(mixed.ids.length, 1);
    assert.equal(mixed.duplicates.length, 1);
    assert.equal(mixed.duplicates[0]?.text, "今天心里很委屈。");
    const http = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-repeat-http")),
      }),
      cases,
    );
    assert.equal(http.status, 200);
    const payload = (await http.json()) as { ids: string[]; duplicates: { text: string }[]; published: boolean };
    assert.equal(payload.published, false);
    assert.equal(payload.ids.length, 0);
    assert.equal(payload.duplicates[0]?.text, "今天心里很委屈。");
  });

  it("机器拒绝的不公开，人工不能改判", async () => {
    const cases = service();
    const added = await cases.addSensitiveWord("机审探针甲");
    assert.equal(added.ok, true);
    const submitted = await cases.submit(bodyFor("今天心里很委屈，但写了机审探针甲。", builtinTemplate.id, "nonce-machine-1"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal(submitted.status, "machine_rejected");
    assert.equal(submitted.published, false);
    assert.equal((await cases.listPublic(builtinTemplate.id, null)).items.length, 0);
    const review = await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    assert.deepEqual(review, { ok: false, error: "machine-final" });
    const admin = await cases.listAdmin();
    assert.equal(admin.records.find((row) => row.id === submitted.id)?.status, "machine_rejected");
    assert.equal((await cases.listPublic(builtinTemplate.id, null)).items.length, 0);
    const http = await handleReview(
      new Request("http://local/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          decision: "approve",
          noSensitiveInfo: true,
          publicOrderOk: true,
          publicSafetyOk: true,
        }),
      }),
      cases,
      allowAdmin,
      submitted.id,
    );
    assert.equal(http.status, 409);
  });

  it("人工通过之后才出现在该模板，另一套模板看不到，正文与提交一致", async () => {
    const cases = service();
    const preview = buildCasePreview([entry({ userText: "今天开会被当众点名，我一直在发抖，心里很委屈。" })], {
      id: builtinTemplate.id,
      name: builtinTemplate.name,
      summary: builtinTemplate.summary,
    });
    const payload = submitBodyFromPreview({
      penName: "晚潮·纸船 4821",
      templateId: builtinTemplate.id,
      templateName: builtinTemplate.name,
      templateSummary: builtinTemplate.summary ?? "",
      segments: preview.segments,
      clientNonce: "nonce-approve-1",
    });
    const submitted = await cases.submit(payload);
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal((await cases.listPublic(builtinTemplate.id, null)).items.length, 0);
    const blocked = await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: false,
      publicSafetyOk: true,
    });
    assert.equal(blocked.ok, true);
    if (!blocked.ok) return;
    assert.equal(blocked.status, "human_rejected");
    assert.equal((await cases.listPublic(builtinTemplate.id, null)).items.length, 0);

    const again = await cases.submit({ ...payload, clientNonce: "nonce-approve-2" });
    assert.equal(again.ok, true);
    if (!again.ok) return;
    const passed = await cases.review(again.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    assert.equal(passed.ok, true);
    const mine = await cases.listPublic(builtinTemplate.id, null);
    const other = await cases.listPublic("other-template", null);
    assert.equal(mine.items.length, 1);
    assert.equal(other.items.length, 0);
    assert.equal(mine.items[0]?.segments.map((segment) => segment.text).join("\n"), preview.segments.map((segment) => segment.text).join("\n"));
    assert.equal(mine.items[0]?.penName, "晚潮·纸船 4821");
  });

  it("公开只有回应准确和回应不准确，个人反馈不进公开库", async () => {
    const cases = service();
    const submitted = await cases.submit(bodyFor("今天心里很委屈，一直在发抖。", builtinTemplate.id, "nonce-vote-1"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    assert.equal((await cases.vote(submitted.id, "like", DEVICE_A)).ok, false);
    assert.equal((await cases.vote(submitted.id, "comment", DEVICE_A)).ok, false);
    const pending = await cases.submit(bodyFor("另写一条，心里很难过。", builtinTemplate.id, "nonce-vote-pending"));
    assert.equal(pending.ok, true);
    if (!pending.ok) return;
    assert.equal((await cases.vote(pending.id, "accurate", DEVICE_A)).ok, false);

    const queueBefore = JSON.stringify((await cases.listAdmin()).records);
    const voted = await cases.vote(submitted.id, "accurate", DEVICE_A);
    assert.equal(voted.ok, true);
    if (!voted.ok) return;
    assert.equal(voted.accurate, 1);
    assert.equal(voted.inaccurate, 0);
    const queueAfter = JSON.stringify((await cases.listAdmin()).records);
    assert.equal(queueAfter, queueBefore);
    const shown = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(shown.items[0]?.accurate, 1);

    const feedbackRequest = new Request("http://local/feedback", {
      method: "POST",
      headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
      body: JSON.stringify({ mark: "accurate", trueFeeling: FEELING }),
    });
    assert.equal((await handleFeedback(feedbackRequest, cases, submitted.id)).status, 400);

    const { addSubmission } = await import("./db");
    await addSubmission({
      entry: {
        templateId: builtinTemplate.id,
        userText: "只属于个人日记。",
        replyText: REPLY,
        kind: "restatement",
        verdict: null,
        trueFeeling: null,
        correctedEmotion: null,
        createdAt: Date.now(),
      },
      details: [],
    });
    const { listAllEntries } = await import("./db");
    const stored = (await listAllEntries())[0];
    assert.ok(stored);
    await updateFeedback(stored.id, "unsuitable", FEELING);
    const afterPersonal = (await listAllEntries())[0];
    assert.equal(afterPersonal?.verdict, "unsuitable");
    assert.equal(afterPersonal?.trueFeeling, FEELING);
    const pub = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(pub.items.length, 1);
    assert.equal(pub.items[0]?.accurate, 1);
    assert.equal(JSON.stringify(pub).includes(FEELING), false);
    assert.equal(JSON.stringify(await cases.listAdmin()).includes(FEELING), false);
  });

  it("两套数据库表分开：公开计数不写进分享队列，也不存正文", async () => {
    const db = new PGlite();
    await db.exec(readMigrations());
    const runner: SqlRunner = {
      query: async (text, params = []) => (await db.query(text, params)).rows as never[],
      transaction: (fn) =>
        db.transaction(async (tx) => fn(async (text, params = []) => (await tx.query(text, params)).rows as never[])),
    };
    const cases = createCaseService({
      queue: createSqlQueueStore(runner),
      feedback: createSqlFeedbackStore(runner),
      now: () => 1_700_000_000_000,
    });
    const submitted = await cases.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-db-1"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    const before = JSON.stringify(await cases.listAdmin());
    await cases.vote(submitted.id, "inaccurate", DEVICE_A);
    const after = JSON.stringify(await cases.listAdmin());
    const feedbackRows = await db.query<{ template_id: string; accurate: number; inaccurate: number }>(
      "select template_id, accurate, inaccurate from public_feedback",
    );
    const feedback = JSON.stringify(feedbackRows.rows);
    const queueRows = await db.query<{ template_id: string; segments: string }>(
      "select template_id, segments from case_share_records",
    );
    assert.equal(before, after);
    assert.equal(feedbackRows.rows.length, 1);
    assert.equal(feedbackRows.rows[0]?.template_id, builtinTemplate.id);
    assert.equal(Number(feedbackRows.rows[0]?.inaccurate), 1);
    assert.equal(feedback.includes("心里很委屈"), false);
    assert.equal(feedback.includes("replyText"), false);
    assert.equal(queueRows.rows[0]?.template_id, builtinTemplate.id);
    assert.equal(JSON.stringify(queueRows.rows).includes(PHONE), false);
    await db.close();
  });

  it("别的模板的记录不能当成这套模板的案例，公开列表也按模板分开", async () => {
    const foreign = entry({
      id: 2,
      templateId: "other-template",
      userText: "这是另一套模板里的委屈。",
      createdAt: Date.parse("2026-11-01T09:00:00+08:00"),
    });
    const preview = buildCasePreview([entry({ userText: "今天心里很委屈。" }), foreign], {
      id: builtinTemplate.id,
      name: builtinTemplate.name,
      summary: builtinTemplate.summary,
    });
    assert.equal(preview.segments.length, 1);
    assert.equal(preview.segments.some((segment) => segment.text.includes("另一套")), false);
    const cases = service();
    const submitted = await cases.submit(
      bodyFor("今天心里很委屈。", "other-template", "nonce-template-b"),
    );
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    assert.equal((await cases.listPublic(builtinTemplate.id, null)).items.length, 0);
    assert.equal((await cases.listPublic("other-template", null)).items.length, 1);
  });

  it("和模板无关时仍可提交，服务器拒绝后不出现在公开页", async () => {
    const recipe = "红烧肉的做法：五花肉500克，冰糖炒糖色，小火炖四十分钟。";
    assert.equal(
      assessTemplateFit({ name: builtinTemplate.name, summary: builtinTemplate.summary }, [recipe]),
      "unrelated",
    );
    assert.equal(
      assessTemplateFit(
        { name: builtinTemplate.name, summary: builtinTemplate.summary },
        ["今天开会被当众点名，我一直在发抖，心里很委屈。"],
      ),
      "related",
    );
    assert.equal(
      assessTemplateFit({ name: builtinTemplate.name, summary: builtinTemplate.summary }, ["下午三点到。"]),
      "unknown",
    );
    const preview = buildCasePreview([entry({ userText: recipe, replyText: REPLY, trueFeeling: FEELING })], {
      id: builtinTemplate.id,
      name: builtinTemplate.name,
      summary: builtinTemplate.summary,
    });
    assert.equal(preview.fit, "unrelated");
    assert.equal(preview.canSubmit, true);
    assert.equal(APPLY_UNRELATED.includes("仍可以提交"), true);
    const cases = service();
    const submitted = await cases.submit(bodyFor(recipe, builtinTemplate.id, "nonce-unrelated-1"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    assert.equal(submitted.status, "template_rejected");
    assert.equal(submitted.published, false);
    assert.equal((await cases.listPublic(builtinTemplate.id, null)).items.length, 0);
    assert.equal(
      (
        await cases.review(submitted.id, {
          decision: "approve",
          noSensitiveInfo: true,
          publicOrderOk: true,
          publicSafetyOk: true,
        })
      ).ok,
      false,
    );
  });

  it("笔名在本机记住，不能从日记里生成", async () => {
    const named = createPenName(() => 0);
    assert.match(named, PEN_NAME_PATTERN);
    assert.equal(named.includes("张三"), false);
    assert.equal(named.includes(PHONE), false);
    const first = await ensurePenName();
    const second = await ensurePenName();
    assert.equal(first, second);
    assert.match(first, PEN_NAME_PATTERN);
  });

  it("没有网络时确认不会产生分享记录", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("offline");
    };
    try {
      const result = await submitCase(bodyFor("今天心里很委屈。"));
      assert.equal(result.ok, false);
    } finally {
      globalThis.fetch = original;
    }
    const preview = buildCasePreview([entry({ userText: "今天心里很委屈。" })], {
      id: builtinTemplate.id,
      name: builtinTemplate.name,
      summary: builtinTemplate.summary,
    });
    assert.equal(preview.canSubmit, true);
    const calls: string[] = [];
    globalThis.fetch = async (input) => {
      calls.push(String(input));
      throw new Error("offline");
    };
    try {
      buildExportMarkdown([entry()]);
      buildCasePreview([entry()], { id: builtinTemplate.id, name: builtinTemplate.name, summary: builtinTemplate.summary });
      assert.deepEqual(calls, []);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("跨站写入会被拒绝，重复确认不会多出一条", async () => {
    const blocked = new Request("http://local/api/cases", { headers: { "sec-fetch-site": "cross-site" } });
    assert.equal(crossSiteWriteBlocked(blocked), true);
    assert.equal(crossSiteWriteBlocked(new Request("http://local/api/cases")), false);
    assert.equal(crossSiteWriteBlocked(new Request("http://local/api/cases", { headers: { "sec-fetch-site": "none" } })), false);
    assert.equal(crossSiteWriteBlocked(new Request("http://local/api/cases", { headers: { "sec-fetch-site": "same-origin" } })), false);
    assert.equal(crossSiteWriteBlocked(new Request("http://local/api/cases", { headers: { "sec-fetch-site": "same-site" } })), true);
    const cases = service();
    const payload = bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-dup-1");
    const first = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" },
        body: JSON.stringify(payload),
      }),
      cases,
    );
    assert.equal(first.status, 403);
    assert.equal((await cases.listAdmin()).records.length, 0);
    const ok = await cases.submit(payload);
    const again = await cases.submit(payload);
    assert.equal(ok.ok, true);
    assert.equal(again.ok, true);
    if (!ok.ok || !again.ok) return;
    assert.equal(ok.id, again.id);
    assert.equal((await cases.listAdmin()).records.length, 1);
  });

  it("管理入口只认已登录的 Cursor 身份，没有口令字段", async () => {
    const listed = service();
    const as = (identity: Identity) => createAdminGuard(async () => identity);
    const none = await handleAdminList(
      new Request("http://local/api/admin/cases"),
      listed,
      as({ verified: false, reason: "missing_header" }),
    );
    assert.equal(none.status, 401);
    assert.equal(JSON.stringify(await none.json()).includes("尚未配置"), false);
    const owner = await handleAdminList(new Request("http://local/api/admin/cases"), listed, as(PERSON));
    assert.equal(owner.status, 200);
    assert.equal(owner.headers.get("cache-control"), "private, no-store");
    const key = await handleAdminList(
      new Request("http://local/api/admin/cases"),
      listed,
      as({ ...PERSON, kind: "key" } as unknown as Identity),
    );
    assert.equal(key.status, 403);
    const member = { ...PERSON, appVisibility: "team", teamId: 1, teamRole: "member" } as unknown as Identity;
    const memberList = await handleAdminList(new Request("http://local/api/admin/cases"), listed, as(member));
    assert.equal(memberList.status, 403);
    const teamAdmin = { ...member, teamRole: "admin" } as unknown as Identity;
    assert.equal((await handleAdminList(new Request("http://local/api/admin/cases"), listed, as(teamAdmin))).status, 200);
    const previewOwner = { ...PERSON, stage: "preview" } as Identity;
    const previewGuard = createAdminGuard(async () => previewOwner, { productionData: true });
    const previewList = await handleAdminList(new Request("http://local/api/admin/cases"), listed, previewGuard);
    assert.equal(previewList.status, 403);
    assert.equal(JSON.stringify(await previewList.json()).includes("预览环境"), true);
    const previewLocal = createAdminGuard(async () => previewOwner, { productionData: false });
    assert.equal((await handleAdminList(new Request("http://local/api/admin/cases"), listed, previewLocal)).status, 200);

    const word = (guard: ReturnType<typeof as>) =>
      handleAddWord(
        new Request("http://local/api/admin/sensitive-words", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ word: "登录探针词" }),
        }),
        listed,
        guard,
      );
    assert.equal((await word(as({ verified: false, reason: "bad_signature" }))).status, 401);
    assert.equal((await listed.listAdmin()).extraWords.includes("登录探针词"), false);
    assert.equal((await word(allowAdmin)).status, 200);
    assert.equal((await listed.listAdmin()).extraWords.includes("登录探针词"), true);

    const tokenGuard = createTokenAdminGuard("review-token-16chars");
    const missingToken = await handleAdminList(new Request("http://local/api/admin/cases"), listed, tokenGuard);
    assert.equal(missingToken.status, 401);
    assert.equal(JSON.stringify(await missingToken.json()).includes("口令"), true);
    const wrongToken = await handleAdminList(
      new Request("http://local/api/admin/cases", { headers: { authorization: "Bearer wrong-token-16chars" } }),
      listed,
      tokenGuard,
    );
    assert.equal(wrongToken.status, 401);
    const rightToken = await handleAdminList(
      new Request("http://local/api/admin/cases", { headers: { authorization: "Bearer review-token-16chars" } }),
      listed,
      tokenGuard,
    );
    assert.equal(rightToken.status, 200);
    const headerToken = await handleAdminList(
      new Request("http://local/api/admin/cases", { headers: { "x-case-admin-token": "review-token-16chars" } }),
      listed,
      tokenGuard,
    );
    assert.equal(headerToken.status, 200);

    const submitted = await listed.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-guard-1"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    const reject = (guard: ReturnType<typeof as>) =>
      handleReview(
        new Request("http://local/review", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ decision: "reject" }),
        }),
        listed,
        guard,
        submitted.id,
      );
    assert.equal((await reject(as({ verified: false, reason: "missing_header" }))).status, 401);
    assert.equal((await reject(allowAdmin)).status, 200);
  });

  it("数据库只写变了的行，不清空整张表", async () => {
    const db = new PGlite();
    await db.exec(readMigrations());
    const statements: string[] = [];
    const record = (text: string) => statements.push(text.trim().split(/\s+/).slice(0, 3).join(" ").toLowerCase());
    const runner: SqlRunner = {
      query: async (text, params = []) => {
        record(text);
        return (await db.query(text, params)).rows as never[];
      },
      transaction: (fn) =>
        db.transaction(async (tx) =>
          fn(async (text, params = []) => {
            record(text);
            return (await tx.query(text, params)).rows as never[];
          }),
        ),
    };
    const queue = createSqlQueueStore(runner);
    const feedback = createSqlFeedbackStore(runner);
    const cases = createCaseService({ queue, feedback, now: () => 1_700_000_000_000 });
    const first = await cases.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-row-1"));
    const second = await cases.submit(bodyFor("今天又被打断了，心里很委屈。", builtinTemplate.id, "nonce-row-2"));
    assert.ok(first.ok && second.ok);
    if (!first.ok || !second.ok) return;
    statements.length = 0;
    await cases.review(first.id, { decision: "reject" });
    assert.equal(statements.some((text) => text.startsWith("delete")), false);
    assert.equal(statements.filter((text) => text.startsWith("update case_share_records")).length, 1);
    assert.equal(statements.some((text) => text.startsWith("insert")), false);
    const rows = await db.query<{ id: string; status: string }>("select id, status from case_share_records order by id");
    assert.equal(rows.rows.length, 2);
    assert.equal(rows.rows.find((row) => row.id === first.id)?.status, "human_rejected");
    assert.equal(rows.rows.find((row) => row.id === second.id)?.status, "pending_review");

    await cases.addSensitiveWord("行写探针甲");
    statements.length = 0;
    await cases.addSensitiveWord("行写探针乙");
    assert.deepEqual(statements.filter((text) => text.startsWith("insert")), ["insert into case_share_sensitive_words"]);
    assert.equal(statements.some((text) => text.startsWith("delete")), false);

    await cases.review(second.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    await cases.vote(second.id, "accurate", DEVICE_A);
    statements.length = 0;
    await cases.vote(second.id, "inaccurate", DEVICE_B);
    assert.equal(statements.some((text) => text.startsWith("delete")), false);
    assert.equal(statements.filter((text) => text.startsWith("insert into public_feedback_devices")).length, 1);
    assert.equal(statements.filter((text) => text.startsWith("update public_feedback")).length, 1);
    const votes = await db.query<{ accurate: number; inaccurate: number }>("select accurate, inaccurate from public_feedback");
    assert.equal(votes.rows.length, 1);
    assert.equal(Number(votes.rows[0]?.accurate), 1);
    assert.equal(Number(votes.rows[0]?.inaccurate), 1);
    statements.length = 0;
    const again = await cases.vote(second.id, "accurate", DEVICE_A);
    assert.deepEqual(again, { ok: false, error: "duplicate" });
    assert.equal(statements.some((text) => text.startsWith("update public_feedback")), false);
    const unchanged = await db.query<{ accurate: number; inaccurate: number }>("select accurate, inaccurate from public_feedback");
    assert.equal(Number(unchanged.rows[0]?.accurate), 1);
    assert.equal(Number(unchanged.rows[0]?.inaccurate), 1);
    await db.close();
  });

  it("确认层改这段只改脱敏预览，再走同一套脱敏", () => {
    const preview = buildCasePreview(
      [entry({ userText: "今天心里很委屈。", replyText: REPLY, trueFeeling: FEELING })],
      { id: builtinTemplate.id, name: builtinTemplate.name, summary: builtinTemplate.summary },
    );
    const original = preview.segments[0];
    assert.ok(original);
    const editedText = applyPreviewField(original, "text", `改过的写下，电话 ${PHONE}`);
    assert.equal(editedText.ok, true);
    if (!editedText.ok) return;
    assert.equal(editedText.segment.text.includes(PHONE), false);
    assert.equal(editedText.segment.text.includes("[电话]"), true);
    assert.equal(editedText.segment.text.includes("改过的写下"), true);
    assert.equal(editedText.segment.replyText, original.replyText);
    assert.equal(editedText.segment.trueFeeling, original.trueFeeling);

    const editedReply = applyPreviewField(editedText.segment, "replyText", `改过的回应，邮箱 ${EMAIL}`);
    assert.equal(editedReply.ok, true);
    if (!editedReply.ok) return;
    assert.equal(editedReply.segment.replyText.includes(EMAIL), false);
    assert.equal(editedReply.segment.replyText.includes("[邮箱]"), true);
    assert.equal(editedReply.segment.text, editedText.segment.text);

    const cleared = applyPreviewField(editedReply.segment, "trueFeeling", "   ");
    assert.equal(cleared.ok, true);
    if (!cleared.ok) return;
    assert.equal(cleared.segment.trueFeeling, null);

    const emptyText = applyPreviewField(cleared.segment, "text", "   ");
    assert.deepEqual(emptyText, { ok: false, reason: "empty-text" });

    const refreshed = refreshCasePreview(preview, [cleared.segment], {
      name: builtinTemplate.name,
      summary: builtinTemplate.summary,
    });
    const payload = submitBodyFromPreview({
      penName: "晚潮·纸船 4821",
      templateId: builtinTemplate.id,
      templateName: builtinTemplate.name,
      templateSummary: builtinTemplate.summary ?? "",
      segments: refreshed.segments,
      clientNonce: "nonce-edit-1",
    });
    assert.equal(payload.segments[0]?.text, editedText.segment.text);
    assert.equal(payload.segments[0]?.replyText, editedReply.segment.replyText);
    assert.equal(payload.segments[0]?.trueFeeling, null);
    assert.equal(preview.segments[0]?.text, original.text);
  });

  it("界面文案和隐私政策在功能可用之前已经生效", () => {
    assert.equal(APPLY_CONFIRM_TITLE, "申请成为案例前再看一遍");
    assert.equal(APPLY_PENDING, "已申请成为案例，尚未公开。");
    assert.equal(APPLY_SCOPE.includes("不会立刻公开"), true);
    assert.equal(APPLY_SCOPE.includes("一条一条"), true);
    assert.equal(CASE_SHARE_EMPTY, "这个模板还没有案例分享。");
    assert.equal(EXPORT_MD, "导出 Markdown 文件");
    assert.equal(PUBLIC_INACCURATE, "回应不准确");
    assert.equal(PUBLIC_VOTE_DUPLICATE, "这台设备已经投过一次。");
    assert.equal(caseSharePrivacyReady(new Date("2026-12-10T15:59:00Z")), false);
    assert.equal(caseSharePrivacyReady(new Date("2026-12-10T16:00:00Z")), true);

    const html = readFileSync(new URL("../../privacy/index.html", import.meta.url), "utf8");
    assert.equal(html.includes(`生效日期：${PRIVACY_POLICY_EFFECTIVE_LABEL}`), true);
    assert.equal(html.includes(`更新日期：${PRIVACY_POLICY_UPDATED_LABEL}`), true);
    const privacyPage = readFileSync(new URL("../app/privacy/page.tsx", import.meta.url), "utf8");
    assert.equal(privacyPage.includes("PRIVACY_REQUIRED_SENTENCES"), true);
    assert.equal(privacyPage.includes("匿名编号"), true);
    for (const sentence of PRIVACY_REQUIRED_SENTENCES) {
      assert.equal(html.includes(sentence), true, sentence);
    }
    const records = readFileSync(new URL("../components/records-page.tsx", import.meta.url), "utf8");
    assert.equal(records.includes("apply-case"), true);
    assert.equal(records.includes("export-md"), true);
    assert.equal(records.includes("export-image"), false);
    assert.equal(records.includes("导出图片"), false);
    const dialog = readFileSync(new URL("../components/case-apply-dialog.tsx", import.meta.url), "utf8");
    assert.equal(dialog.includes("Textarea"), true);
    assert.equal(dialog.includes("APPLY_EDIT"), true);
    assert.equal(dialog.includes("APPLY_USE_SEGMENT"), true);
    assert.equal(dialog.includes("applyPreviewField"), true);
    assert.equal(dialog.includes("contentEditable"), false);
    assert.equal(dialog.includes("<input"), false);
    assert.equal(dialog.includes("font-semibold"), true);
    assert.equal(dialog.includes("pl-4"), true);
    assert.equal(dialog.includes("REPLY_LABEL"), true);
    assert.equal(dialog.includes("APPLY_DUPLICATE_TITLE"), true);
    assert.equal(APPLY_EDIT, "改这段");
    assert.equal(APPLY_USE_SEGMENT, "用这段");
    assert.equal(APPLY_SCOPE.includes("本机日记原文不改"), true);
    const home = readFileSync(new URL("../components/record-page.tsx", import.meta.url), "utf8");
    const writeAt = home.indexOf('data-testid="write-button"');
    const entryAt = home.indexOf("<CaseShareEntry");
    assert.ok(writeAt > 0 && entryAt > writeAt);
    assert.equal(home.includes('from "@/components/case-share"'), false);
    assert.equal(home.includes("<CaseShareScreen"), true);
    const entry = readFileSync(new URL("../components/case-share-entry.tsx", import.meta.url), "utf8");
    assert.equal(entry.includes('data-testid="case-share-entry"'), true);
    assert.equal(entry.includes("font-serif"), true);
    const screen = readFileSync(new URL("../components/case-share-screen.tsx", import.meta.url), "utf8");
    assert.equal(screen.includes("<CaseGallery"), true);
    assert.equal(screen.includes("gallery-root"), true);
    assert.equal(screen.includes("gallery-atmosphere"), true);
    assert.equal(screen.includes("bg-background"), false);
    assert.equal(screen.includes("bg-card"), false);
    const share = readFileSync(new URL("../components/case-share.tsx", import.meta.url), "utf8");
    assert.equal(share.includes("PUBLIC_MARKS"), true);
    assert.equal(share.includes("REPLY_LABEL"), true);
    assert.equal(share.includes("trueFeeling"), true);
    assert.equal(share.includes("Textarea"), false);
    assert.equal(share.includes("applyPublicVoteCounts"), true);
    assert.equal(share.includes("public-vote-notice"), true);
    assert.equal(share.includes("PUBLIC_VOTE_DUPLICATE"), true);
    assert.equal(share.includes("max-w-[var(--vote-button-max)]"), true);
    assert.equal(share.includes("public-vote-notice--duplicate"), true);
    const gallery = readFileSync(new URL("../components/gallery/case-gallery.tsx", import.meta.url), "utf8");
    assert.equal(gallery.includes("REPLY_LABEL"), true);
    assert.equal(gallery.includes("trueFeeling"), true);
    assert.equal(gallery.includes("applyPublicVoteCounts"), true);
    assert.equal(gallery.includes("gallery-vote-notice"), true);
    assert.equal(gallery.includes("gallery-vote-notice--duplicate"), true);
    const voteCss = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
    assert.equal(voteCss.includes("--vote-button-max: 12rem"), true);
    assert.equal(voteCss.includes("max-width: var(--vote-button-max)"), true);
    assert.equal(voteCss.includes("--vote-duplicate:"), true);
    assert.equal(voteCss.includes(".gallery-vote-notice--duplicate"), true);
    assert.equal(voteCss.includes(".case-share-screen .gallery-vote"), true);
    assert.equal(voteCss.includes("max-width: 12rem"), true);
    assert.equal(voteCss.includes("rgb(232, 198, 158)"), true);
  });

  it("旧的多段公开记录用 voteId 投票，重复时接口返回 409", async () => {
    const queue = createMemoryQueueStore();
    const cases = createCaseService({
      queue,
      feedback: createMemoryFeedbackStore(),
      now: () => Date.parse("2026-12-11T10:00:00+08:00"),
    });
    await queue.update((data) => {
      data.records.push({
        id: "legacy-multi-id",
        penName: "晴川·拾光 4821",
        templateId: builtinTemplate.id,
        templateName: builtinTemplate.name,
        templateSummary: "",
        segments: [
          { writtenAt: Date.parse("2026-12-01T09:00:00+08:00"), text: "旧记录第一条。", replyText: "", trueFeeling: null },
          { writtenAt: Date.parse("2026-12-02T09:00:00+08:00"), text: "旧记录第二条。", replyText: "", trueFeeling: null },
        ],
        submittedAt: Date.parse("2026-12-10T10:00:00+08:00"),
        approvedAt: Date.parse("2026-12-10T11:00:00+08:00"),
        status: "approved",
        clientNonce: "legacy-nonce",
      });
    });
    const page = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(page.items.length, 2);
    assert.deepEqual(
      page.items.map((item) => item.id).sort(),
      ["legacy-multi-id:0", "legacy-multi-id:1"],
    );
    assert.equal(page.items.every((item) => item.voteId === "legacy-multi-id"), true);
    assert.equal(page.items.every((item) => item.id !== item.voteId), true);

    const voted = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
          [DEVICE_ID_HEADER]: DEVICE_A,
        },
        body: JSON.stringify({ mark: "accurate", deviceId: DEVICE_A }),
      }),
      cases,
      "legacy-multi-id",
    );
    assert.equal(voted.status, 200);
    const counts = (await voted.json()) as { accurate: number; inaccurate: number };
    assert.equal(counts.accurate, 1);

    const sliced = await cases.vote("legacy-multi-id:0", "inaccurate", DEVICE_B);
    assert.equal(sliced.ok, true);
    if (!sliced.ok) return;
    assert.equal(sliced.accurate, 1);
    assert.equal(sliced.inaccurate, 1);

    const repeat = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
          [DEVICE_ID_HEADER]: DEVICE_A,
        },
        body: JSON.stringify({ mark: "inaccurate", deviceId: DEVICE_A }),
      }),
      cases,
      "legacy-multi-id:1",
    );
    assert.equal(repeat.status, 409);
    assert.equal(((await repeat.json()) as { error?: string }).error, "这台设备已经投过一次。");
    const shown = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(shown.items.every((item) => item.accurate === 1 && item.inaccurate === 1), true);
  });

  it("公开列表按页往下接，未通过的不在里面", async () => {
    const cases = createCaseService({
      queue: createMemoryQueueStore(),
      feedback: createMemoryFeedbackStore(),
      now: (() => {
        let tick = 10;
        return () => tick++;
      })(),
    });
    for (let index = 0; index < 3; index += 1) {
      const submitted = await cases.submit(bodyFor(`分页第 ${index} 条，心里很委屈。`, builtinTemplate.id, `nonce-page-${index}`));
      assert.equal(submitted.ok, true);
      if (!submitted.ok) return;
      await cases.review(submitted.id, {
        decision: "approve",
        noSensitiveInfo: true,
        publicOrderOk: true,
        publicSafetyOk: true,
      });
    }
    const rejected = await cases.submit(bodyFor("今天心里很难过。", builtinTemplate.id, "nonce-page-no"));
    assert.equal(rejected.ok, true);
    const first = await cases.listPublic(builtinTemplate.id, null, 2);
    assert.equal(first.items.length, 2);
    assert.ok(first.nextCursor);
    const second = await cases.listPublic(builtinTemplate.id, first.nextCursor, 2);
    assert.equal(second.items.length, 1);
    assert.equal(second.nextCursor, null);
    const seen = new Set([...first.items, ...second.items].map((item) => item.id));
    assert.equal(seen.size, 3);
    const request = new Request(`http://local/api/cases?templateId=${builtinTemplate.id}`);
    const response = await handlePublicList(request, cases);
    const page = (await response.json()) as { items: { id: string }[]; nextCursor: string | null };
    assert.equal(page.items.length, 3);
    assert.equal(JSON.stringify(page).includes("很难过"), false);
  });

  it("同一设备对同一篇只能投一次，重复不改计数，另一台设备仍可投", async () => {
    const cases = service();
    const submitted = await cases.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-device-1"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    assert.equal((await cases.vote(submitted.id, "accurate", "not-a-device")).ok, false);
    const first = await cases.vote(submitted.id, "accurate", DEVICE_A);
    assert.equal(first.ok, true);
    if (!first.ok) return;
    assert.equal(first.accurate, 1);
    const duplicate = await cases.vote(submitted.id, "inaccurate", DEVICE_A);
    assert.deepEqual(duplicate, { ok: false, error: "duplicate" });
    const shown = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(shown.items[0]?.accurate, 1);
    assert.equal(shown.items[0]?.inaccurate, 0);
    assert.equal(JSON.stringify(shown).includes(DEVICE_A), false);
    const other = await cases.vote(submitted.id, "inaccurate", DEVICE_B);
    assert.equal(other.ok, true);
    if (!other.ok) return;
    assert.equal(other.accurate, 1);
    assert.equal(other.inaccurate, 1);

    const missing = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "same-origin" },
        body: JSON.stringify({ mark: "accurate" }),
      }),
      cases,
      submitted.id,
    );
    assert.equal(missing.status, 400);

    const repeat = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
          [DEVICE_ID_HEADER]: DEVICE_A,
        },
        body: JSON.stringify({ mark: "accurate", deviceId: DEVICE_A }),
      }),
      cases,
      submitted.id,
    );
    assert.equal(repeat.status, 409);
    const repeatBody = (await repeat.json()) as { error?: string };
    assert.equal(repeatBody.error, "这台设备已经投过一次。");
    const afterRepeat = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(afterRepeat.items[0]?.accurate, 1);
    assert.equal(afterRepeat.items[0]?.inaccurate, 1);

    const headerOnly = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
          [DEVICE_ID_HEADER]: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        },
        body: JSON.stringify({ mark: "accurate" }),
      }),
      cases,
      submitted.id,
    );
    assert.equal(headerOnly.status, 200);
    const mismatch = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          [DEVICE_ID_HEADER]: DEVICE_A,
        },
        body: JSON.stringify({ mark: "accurate", deviceId: DEVICE_B }),
      }),
      cases,
      submitted.id,
    );
    assert.equal(mismatch.status, 400);

    const crossVote = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: { "content-type": "application/json", "sec-fetch-site": "cross-site" },
        body: JSON.stringify({ mark: "accurate", deviceId: DEVICE_B }),
      }),
      cases,
      submitted.id,
    );
    assert.equal(crossVote.status, 403);
  });

  it("提交和投票按 IP 限流，日上限用完后不再写入", async () => {
    assert.equal(SUBMIT_WINDOW_MAX, 5);
    assert.equal(SUBMIT_DAY_MAX, 20);
    assert.equal(VOTE_WINDOW_MAX, 30);
    const cases = service();
    const headers = {
      "content-type": "application/json",
      "sec-fetch-site": "same-origin",
      "x-forwarded-for": "203.0.113.8",
    };
    for (let index = 0; index < SUBMIT_WINDOW_MAX; index += 1) {
      const response = await handleSubmit(
        new Request("http://local/api/cases", {
          method: "POST",
          headers,
          body: JSON.stringify(bodyFor(`限流窗口第 ${index} 条，心里很委屈。`, builtinTemplate.id, `nonce-limit-${index}`)),
        }),
        cases,
      );
      assert.equal(response.status, 201);
    }
    const blocked = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers,
          body: JSON.stringify(bodyFor("限流窗口超额，心里很委屈。", builtinTemplate.id, "nonce-limit-over")),
      }),
      cases,
    );
    assert.equal(blocked.status, 429);
    assert.equal(((await blocked.json()) as { error?: string }).error, "提交太频繁，请稍后再试。");
    assert.equal((await cases.listAdmin()).records.length, SUBMIT_WINDOW_MAX);

    resetWriteLimitsForTests();
    setLimitClockForTests(() => Date.parse("2026-12-16T10:00:00+08:00"));
    for (let index = 0; index < SUBMIT_DAY_MAX; index += 1) {
      if (index > 0 && index % SUBMIT_WINDOW_MAX === 0) {
        setLimitClockForTests(() => Date.parse("2026-12-16T10:00:00+08:00") + (index / SUBMIT_WINDOW_MAX) * (10 * 60 * 1000 + 1));
      }
      const response = await handleSubmit(
        new Request("http://local/api/cases", {
          method: "POST",
          headers: { ...headers, "x-forwarded-for": "203.0.113.9" },
          body: JSON.stringify(bodyFor(`日上限第 ${index} 条，心里很委屈。`, builtinTemplate.id, `nonce-day-${index}`)),
        }),
        cases,
      );
      assert.equal(response.status, 201, `day submit ${index}`);
    }
    setLimitClockForTests(() => Date.parse("2026-12-16T10:00:00+08:00") + 4 * (10 * 60 * 1000 + 1) + 10 * 60 * 1000 + 1);
    const dayBlocked = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers: { ...headers, "x-forwarded-for": "203.0.113.9" },
        body: JSON.stringify(bodyFor("日上限超额，心里很委屈。", builtinTemplate.id, "nonce-day-over")),
      }),
      cases,
    );
    assert.equal(dayBlocked.status, 429);
    assert.equal(((await dayBlocked.json()) as { error?: string }).error, "今天提交的次数已经用完。");

    const submitted = await cases.submit(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-vote-limit"));
    assert.equal(submitted.ok, true);
    if (!submitted.ok) return;
    await cases.review(submitted.id, {
      decision: "approve",
      noSensitiveInfo: true,
      publicOrderOk: true,
      publicSafetyOk: true,
    });
    resetWriteLimitsForTests();
    for (let index = 0; index < VOTE_WINDOW_MAX; index += 1) {
      const device = `dddddddd-dddd-4ddd-8ddd-${String(index).padStart(12, "0")}`;
      const response = await handleFeedback(
        new Request("http://local/feedback", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "sec-fetch-site": "same-origin",
            "x-forwarded-for": "203.0.113.10",
          },
          body: JSON.stringify({ mark: "accurate", deviceId: device }),
        }),
        cases,
        submitted.id,
      );
      assert.equal(response.status, 200, `vote ${index}`);
    }
    const voteBlocked = await handleFeedback(
      new Request("http://local/feedback", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "sec-fetch-site": "same-origin",
          "x-forwarded-for": "203.0.113.10",
        },
        body: JSON.stringify({
          mark: "accurate",
          deviceId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        }),
      }),
      cases,
      submitted.id,
    );
    assert.equal(voteBlocked.status, 429);
    assert.equal(((await voteBlocked.json()) as { error?: string }).error, "投票太频繁，请稍后再试。");
    const shown = await cases.listPublic(builtinTemplate.id, null);
    assert.equal(shown.items[0]?.accurate, VOTE_WINDOW_MAX);
  });

  it("日提交次数写入限流表，过期日子会删掉", async () => {
    const db = new PGlite();
    await db.exec(readMigrations());
    const runnerQuery = async (text: string, params: unknown[] = []) => (await db.query(text, params)).rows as never[];
    const { createSqlDailySubmitStore, bindDailySubmitStore } = await import("./case-share/limits");
    bindDailySubmitStore(createSqlDailySubmitStore(runnerQuery));
    setLimitClockForTests(() => Date.parse("2026-12-16T10:00:00+08:00"));
    const cases = service();
    const first = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.4" },
        body: JSON.stringify(bodyFor("今天心里很委屈。", builtinTemplate.id, "nonce-sql-day-1")),
      }),
      cases,
    );
    assert.equal(first.status, 201);
    const rows = await db.query<{ ip: string; day: string; count: number }>("select ip, day, count from case_submit_daily");
    assert.equal(rows.rows.length, 1);
    assert.equal(rows.rows[0]?.ip, "198.51.100.4");
    assert.equal(rows.rows[0]?.day, "2026-12-16");
    assert.equal(Number(rows.rows[0]?.count), 1);
    await db.query("insert into case_submit_daily (ip, day, count) values ($1, $2, $3)", ["198.51.100.4", "2026-12-15", 9]);
    setLimitClockForTests(() => Date.parse("2026-12-17T10:00:00+08:00"));
    const nextDay = await handleSubmit(
      new Request("http://local/api/cases", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "198.51.100.4" },
        body: JSON.stringify(bodyFor("第二天另一条，心里很委屈。", builtinTemplate.id, "nonce-sql-day-2")),
      }),
      cases,
    );
    assert.equal(nextDay.status, 201);
    const after = await db.query<{ day: string }>("select day from case_submit_daily order by day");
    assert.deepEqual(
      after.rows.map((row) => row.day),
      ["2026-12-17"],
    );
    await db.close();
  });
});

