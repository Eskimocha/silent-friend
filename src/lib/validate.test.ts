import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { builtinTemplate } from "./template";
import { validateTemplate } from "./validate";

const root = fileURLToPath(new URL("../..", import.meta.url));

function readJson(path: string) {
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

describe("模板校验", () => {
  it("内置模板通过", () => {
    assert.deepEqual(
      validateTemplate(builtinTemplate, {
        id: builtinTemplate.id,
        version: builtinTemplate.version,
      }),
      [],
    );
  });

  it("公开创伤修复包通过，坏 schema 内联不通过", () => {
    const trauma = readJson(
      join(root, "public/v1/templates/personal-growth-trauma-repair/2026-12-03.json"),
    );
    const bad = {
      schemaVersion: 2,
      id: "bad-schema",
      name: "无法通过校验的模板",
      version: "2026-11-17",
    };
    assert.deepEqual(
      validateTemplate(trauma, { id: "personal-growth-trauma-repair", version: "2026-12-03" }),
      [],
    );
    assert.equal(
      validateTemplate(bad, { id: "bad-schema", version: "2026-11-17" }).some(
        (issue) => issue.path === "schemaVersion",
      ),
      true,
    );
  });

  it("编号或版本和地址不一致时不通过", () => {
    const issues = validateTemplate(builtinTemplate, { id: "other", version: "2026-11-12" });
    assert.equal(issues.some((issue) => issue.path === "id"), true);
  });

  it("展示文案出现禁词时不通过，例子里的句子不参与", () => {
    const broken = {
      ...builtinTemplate,
      record: { ...builtinTemplate.record, intro: "这里保证治愈。" },
    };
    assert.equal(
      validateTemplate(broken).some((issue) => issue.message.includes("治愈")),
      true,
    );
    const exampleOnly = {
      ...builtinTemplate,
      examples: [{ userText: "治愈", replyText: "治愈", kind: "restatement" }],
    };
    assert.deepEqual(validateTemplate(exampleOnly), []);
  });

  it("做法卡片必须是三张", () => {
    const broken = {
      ...builtinTemplate,
      support: { ...builtinTemplate.support, options: builtinTemplate.support.options.slice(0, 2) },
    };
    assert.equal(
      validateTemplate(broken).some((issue) => issue.path === "support.options"),
      true,
    );
  });

  it("有危机词但两句是空的，不通过", () => {
    const broken = {
      ...builtinTemplate,
      reply: { ...builtinTemplate.reply, crisisTerms: ["不想活"], crisisLines: ["", ""] },
    };
    assert.equal(validateTemplate(broken).some((issue) => issue.path === "reply.crisisLines"), true);
  });

  it("有求助词但两句是空的，不通过", () => {
    const broken = {
      ...builtinTemplate,
      reply: { ...builtinTemplate.reply, helpTerms: ["求助"], helpLines: ["", ""] },
    };
    assert.equal(validateTemplate(broken).some((issue) => issue.path === "reply.helpLines"), true);
  });

  it("recordReminder 缺字段或不合法时不通过，缺省可通过", () => {
    assert.deepEqual(validateTemplate(builtinTemplate), []);
    assert.equal(builtinTemplate.recordReminder?.maxPerDay, 1);
    assert.equal(builtinTemplate.recordReminder?.quietHoursStartHour, 23);
    assert.equal(builtinTemplate.recordReminder?.quietHoursEndHour, 9);

    const without = { ...builtinTemplate };
    delete without.recordReminder;
    assert.deepEqual(validateTemplate(without), []);

    const badHour = {
      ...builtinTemplate,
      recordReminder: {
        ...builtinTemplate.recordReminder!,
        quietHoursStartHour: 24,
      },
    };
    assert.equal(
      validateTemplate(badHour).some((issue) => issue.path === "recordReminder.quietHoursStartHour"),
      true,
    );

    const badMax = {
      ...builtinTemplate,
      recordReminder: { ...builtinTemplate.recordReminder!, maxPerDay: 0 },
    };
    assert.equal(
      validateTemplate(badMax).some((issue) => issue.path === "recordReminder.maxPerDay"),
      true,
    );

    const notObject = { ...builtinTemplate, recordReminder: true };
    assert.equal(
      validateTemplate(notObject).some((issue) => issue.path === "recordReminder"),
      true,
    );
  });

  it("沉默句式缺 summary 或未留 {brief}，不通过", () => {
    const missing = {
      ...builtinTemplate,
      reply: { ...builtinTemplate.reply, silence: undefined },
    };
    assert.equal(validateTemplate(missing).some((issue) => issue.path === "reply.silence"), true);
    const noBrief = {
      ...builtinTemplate,
      reply: {
        ...builtinTemplate.reply,
        silence: { summary: "你写下了这些，", response: "我……对不起。" },
      },
    };
    assert.equal(
      validateTemplate(noBrief).some((issue) => issue.path === "reply.silence.summary"),
      true,
    );
  });

  it("页面文案不使用已经否掉的草图句子", () => {
    const banned = ["大约十五分钟，可以不做", "故事是编写的，不是真人"];
    const files = walk(join(root, "src")).concat(walk(join(root, "public")));
    for (const file of files) {
      if (file.endsWith(".test.ts")) continue;
      const text = readFileSync(file, "utf8");
      for (const phrase of banned) {
        assert.equal(text.includes(phrase), false, `${file} 含有 ${phrase}`);
      }
    }
  });

  it("copy 与记录页不得再有打断/中断误报文案常量", () => {
    const copyText = readFileSync(join(root, "src/lib/copy.ts"), "utf8");
    assert.equal(copyText.includes("WRITE_INTERRUPTED"), false);
    assert.equal(copyText.includes("被打断"), false);
    assert.equal(copyText.includes("被中断"), false);
    assert.equal(copyText.includes("再点一次「写下」"), false);
    const page = readFileSync(join(root, "src/components/record-page.tsx"), "utf8");
    assert.equal(page.includes("WRITE_INTERRUPTED"), false);
    assert.equal(page.includes("setWriteError(WRITE_INTERRUPTED)"), false);
    assert.equal(page.includes("被打断"), false);
    assert.equal(page.includes("被中断"), false);
    // 写下中途重载必须走 MODEL_ERROR + getWriteReloadDetail，不能静默回主屏。
    assert.equal(page.includes("WRITE_ACTIVE_KEY"), true);
    assert.equal(page.includes("getWriteReloadDetail"), true);
    const pending = readFileSync(join(root, "src/lib/pending-write.ts"), "utf8");
    assert.equal(pending.includes("getWriteReloadDetail"), true);
    assert.equal(pending.includes("LOAD_STAGE_KEY"), true);
    assert.equal(pending.includes("中断阶段"), true);
    assert.equal(pending.includes("被打断"), false);
    assert.equal(pending.includes("被中断"), false);
  });
});

function walk(dir: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) found.push(...walk(path));
    else found.push(path);
  }
  return found;
}
