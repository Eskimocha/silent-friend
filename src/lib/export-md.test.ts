import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Entry } from "./entry";
import { buildExportMarkdown } from "./export-md";

const base: Entry = {
  id: 1,
  templateId: "builtin",
  userText: "王总当众说我，打13812345678也没人接。",
  replyText: "这里用委屈。",
  kind: "restatement",
  verdict: "unsuitable",
  trueFeeling: "其实我是失望，住在阳光花园3栋502室那晚想的。",
  correctedEmotion: null,
  createdAt: new Date(2026, 10, 19, 22, 5).getTime(),
};

describe("导出 Markdown", () => {
  it("记录按时间旧的在前，内容全部脱敏", () => {
    const newer: Entry = {
      ...base,
      id: 2,
      userText: "第二天好多了。",
      verdict: "accurate",
      trueFeeling: null,
      createdAt: base.createdAt + 60_000,
    };
    const md = buildExportMarkdown([newer, base]);
    assert.ok(md.startsWith("# 寂静的朋友 · 记录"));
    assert.ok(md.includes("某总当众说我"));
    assert.ok(md.includes("[电话]"));
    assert.ok(!md.includes("13812345678"));
    assert.ok(!md.includes("阳光花园"));
    assert.ok(md.includes("**反馈**：回应不合适"));
    assert.ok(md.includes("**真实感受**：其实我是失望，住在[地址]那晚想的。"));
    assert.ok(md.indexOf("王") === -1, "不该剩下王姓");
    assert.ok(md.indexOf("第二天好多了") > md.indexOf("某总当众说我"), "旧的记录排前面");
  });

  it("没有反馈的记录不写反馈行", () => {
    const md = buildExportMarkdown([{ ...base, verdict: null, trueFeeling: null }]);
    assert.ok(!md.includes("**反馈**"));
    assert.ok(!md.includes("**真实感受**"));
  });
});
