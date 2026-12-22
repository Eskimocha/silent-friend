import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  addSubmission,
  clearRecords,
  getCurrentTemplateId,
  getTemplate,
  latestEntry,
  listAllEntries,
  listDetails,
  putTemplate,
  resetDbForTests,
  setCurrentTemplateId,
  treeStats,
  updateFeedback,
} from "./db";
import { canSubmit, ENTRY_LIMIT } from "./entry";
import { loadLocalSession } from "./records";
import { setRefineOverrideForTests } from "./refine";
import { replyVerb } from "./reply";
import { submitEntry } from "./submit";
import { builtinTemplate, type Template } from "./template";

function testModel(): Promise<string> {
  return Promise.resolve("委屈");
}

function composed(userText: string): string {
  return `我想你可能${replyVerb(userText)}到了委屈，就你写下的这些，有委屈说得通，谢谢你的倾述。`;
}

beforeEach(async () => {
  await resetDbForTests();
  setRefineOverrideForTests(testModel);
});

afterEach(() => {
  setRefineOverrideForTests(null);
});

async function useBuiltin() {
  await putTemplate({
    id: builtinTemplate.id,
    version: builtinTemplate.version,
    schemaVersion: 1,
    package: builtinTemplate,
    summary: builtinTemplate.summary ?? "",
    storedAt: Date.now(),
  });
  await setCurrentTemplateId(builtinTemplate.id);
}

describe("写下与本地库", () => {
  it("空白不能提交，刚好 2000 可以", () => {
    assert.equal(canSubmit(""), false);
    assert.equal(canSubmit("   \n  "), false);
    assert.equal(canSubmit("字".repeat(ENTRY_LIMIT)), true);
    assert.equal(canSubmit("字".repeat(ENTRY_LIMIT + 1)), false);
  });

  it("写下不调用 fetch，原文留在本机，回应不是原文", async () => {
    await useBuiltin();
    const original = globalThis.fetch;
    globalThis.fetch = () => {
      throw new Error("不应发请求");
    };
    try {
      const text = "周会排名又是最后。新领导看我的眼神就两秒。";
      const entry = await submitEntry(text);
      assert.equal(entry.userText, text);
      assert.notEqual(entry.replyText, text);
      assert.equal(entry.replyText.includes("周会排名又是最后"), true);
      assert.equal(entry.replyText.includes("到了委屈，"), true);
      assert.equal(entry.templateId, builtinTemplate.id);
      assert.equal(entry.verdict, null);
      assert.equal((await latestEntry(builtinTemplate.id))?.id, entry.id);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("同一版本的旧包没有回应槽位时，仍能写下并换成现在的内置包", async () => {
    const stale = {
      ...builtinTemplate,
      reply: {
        crisisLines: ["", ""] as [string, string],
        crisisTerms: [],
        helpTerms: [],
        rankTerms: [],
      },
    } as unknown as Template;
    await putTemplate({
      id: builtinTemplate.id,
      version: builtinTemplate.version,
      schemaVersion: 1,
      package: stale,
      summary: "记录页只复述写下的细节。",
      storedAt: Date.now(),
    });
    await setCurrentTemplateId(builtinTemplate.id);
    const text = "会开完了。";
    const entry = await submitEntry(text);
    assert.equal(entry.userText, text);
    assert.equal(entry.replyText.includes("到了委屈，"), true);
    assert.notEqual(entry.replyText, text);
    const stored = await getTemplate(builtinTemplate.id);
    assert.equal(Boolean(stored?.package.reply.acknowledgment), true);
    const session = await loadLocalSession();
    assert.equal(session.template?.reply.acknowledgment?.summary.includes("{brief}"), true);
    assert.equal(session.entry?.userText, text);
  });

  it("继续写是新的一条，页面意义上的最新一条是后写的", async () => {
    await useBuiltin();
    const first = await submitEntry("第一件。");
    const second = await submitEntry("第二件。");
    assert.notEqual(first.id, second.id);
    assert.equal((await latestEntry(builtinTemplate.id))?.userText, "第二件。");
  });

  it("同一模板的短句超过 5 条后只留 5 条，危机不写入", async () => {
    await useBuiltin();
    await submitEntry("一。二。三。");
    await submitEntry("四。五。六。");
    await submitEntry("七。八。九。");
    const rows = await listDetails(builtinTemplate.id);
    assert.equal(rows.length, 5);
    assert.deepEqual(
      rows.map((row) => row.text),
      [
        composed("一。二。三。"),
        "你写下四，五，六。",
        composed("四。五。六。"),
        "你写下七，八，九。",
        composed("七。八。九。"),
      ],
    );

    const crisis: Template = {
      ...builtinTemplate,
      id: "crisis-fixture",
      reply: {
        ...builtinTemplate.reply,
        crisisLines: ["甲", "乙"],
        crisisTerms: ["不想活"],
      },
    };
    await putTemplate({
      id: crisis.id,
      version: crisis.version,
      schemaVersion: 1,
      package: crisis,
      summary: "",
      storedAt: Date.now(),
    });
    await setCurrentTemplateId(crisis.id);
    const entry = await submitEntry("我不想活。这句话不该进短句。");
    assert.equal(entry.kind, "crisis");
    assert.equal((await listDetails(crisis.id)).length, 0);
    assert.equal((await listDetails(builtinTemplate.id)).length, 5);
  });

  it("删除清掉记录和短句，模板和当前编号还在", async () => {
    await useBuiltin();
    await submitEntry("留下一句。");
    await clearRecords();
    assert.equal(await latestEntry(builtinTemplate.id), null);
    assert.equal((await listDetails(builtinTemplate.id)).length, 0);
    assert.equal((await getTemplate(builtinTemplate.id))?.id, builtinTemplate.id);
    assert.equal(await getCurrentTemplateId(), builtinTemplate.id);
    assert.deepEqual(await treeStats(), { records: 0, feedbacks: 0 });
  });

  it("真实感受和判定一起记下，树洞统计把反馈算进去", async () => {
    await useBuiltin();
    const created = await submitEntry("今天的事。");
    assert.equal(created.trueFeeling, null);
    await updateFeedback(created.id, "unsuitable", "我不是愤怒，是委屈。");
    const after = await latestEntry(builtinTemplate.id);
    assert.equal(after?.verdict, "unsuitable");
    assert.equal(after?.trueFeeling, "我不是愤怒，是委屈。");
    const stats = await treeStats();
    assert.equal(stats.records, 1);
    assert.equal(stats.feedbacks, 1);
    const all = await listAllEntries();
    assert.equal(all.length, 1);
    assert.equal(all[0]?.trueFeeling, "我不是愤怒，是委屈。");
  });

  it("换模板后读不到另一份的原文", async () => {
    await useBuiltin();
    await submitEntry("只属于第一份。");
    await addSubmission({
      entry: {
        templateId: "other-template",
        userText: "只属于第二份。",
        replyText: "只属于第二份。",
        kind: "restatement",
        verdict: null,
        trueFeeling: null,
        correctedEmotion: null,
        createdAt: Date.now(),
      },
      details: [],
    });
    assert.equal((await latestEntry(builtinTemplate.id))?.userText, "只属于第一份。");
    assert.equal((await latestEntry("other-template"))?.userText, "只属于第二份。");
  });

  it("查看所有记录只显示当前模板；切回原模板仍见原记录", async () => {
    const { listEntries } = await import("./records");
    const other: Template = {
      ...builtinTemplate,
      id: "other-template",
      name: "另一份",
      version: "sim-other",
    };
    await putTemplate({
      id: other.id,
      version: other.version,
      schemaVersion: 1,
      package: other,
      summary: other.summary ?? "",
      storedAt: Date.now(),
    });
    await useBuiltin();
    const a = await submitEntry("只属于模板 A。");
    const aReply = a.replyText;

    await setCurrentTemplateId(other.id);
    assert.equal((await loadLocalSession()).entry, null);
    assert.deepEqual(await listEntries(), []);

    await addSubmission({
      entry: {
        templateId: other.id,
        userText: "只属于模板 B。",
        replyText: "B 的回应。",
        kind: "restatement",
        verdict: null,
        trueFeeling: null,
        correctedEmotion: null,
        createdAt: Date.now(),
      },
      details: [],
    });
    const onB = await listEntries();
    assert.equal(onB.length, 1);
    assert.equal(onB[0]?.userText, "只属于模板 B。");
    assert.equal(
      onB.some((row) => row.userText === "只属于模板 A。"),
      false,
    );

    await setCurrentTemplateId(builtinTemplate.id);
    const session = await loadLocalSession();
    assert.equal(session.entry?.userText, "只属于模板 A。");
    assert.equal(session.entry?.replyText, aReply);
    const onA = await listEntries();
    assert.equal(onA.length, 1);
    assert.equal(onA[0]?.userText, "只属于模板 A。");
    assert.equal(
      onA.some((row) => row.userText === "只属于模板 B。"),
      false,
    );
  });
});
