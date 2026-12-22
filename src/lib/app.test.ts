import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseTemplateIndex, templateIndexUrl, templatePackageUrl } from "./content-client";
import { builtinTemplate } from "./template";
import { emotionStyle } from "./emotion-style";
import { isSessionAlive, markSession, resetSessionForTests } from "./session";
import { visibleRecordMode } from "./record-state";

describe("内容服务地址", () => {
  it("只有两个 GET 路径，没有查询参数", () => {
    assert.equal(templateIndexUrl(""), "/v1/templates/index.json");
    assert.equal(
      templatePackageUrl("personal-growth-trauma-repair", "2026-11-12", ""),
      "/v1/templates/personal-growth-trauma-repair/2026-11-12.json",
    );
    assert.equal(templateIndexUrl("https://example.test/").includes("?"), false);
  });

  it("目录外层可以是对象或裸数组", () => {
    const item = {
      id: "personal-growth-trauma-repair",
      name: "个人成长 · 创伤后修复",
      summary: "你的情绪自己写",
      version: "2026-11-12",
    };
    assert.deepEqual(parseTemplateIndex({ templates: [item] }), [item]);
    assert.deepEqual(parseTemplateIndex([item]), [item]);
  });

  it("取目录时不带身份", async () => {
    const original = globalThis.fetch;
    let credentials = "";
    globalThis.fetch = async (_input, init) => {
      credentials = String(init?.credentials);
      return new Response(JSON.stringify({ templates: [] }), { status: 200 });
    };
    try {
      const { fetchTemplateIndex } = await import("./content-client");
      await fetchTemplateIndex();
      assert.equal(credentials, "omit");
    } finally {
      globalThis.fetch = original;
    }
  });
});

describe("记录页状态", () => {
  it("没选模板时不是书写，保存中优先", () => {
    assert.equal(
      visibleRecordMode({
        saving: false,
        loadingTemplate: false,
        hasTemplate: false,
        latestKind: null,
        hasDraft: true,
      }),
      "no-template",
    );
    assert.equal(
      visibleRecordMode({
        saving: true,
        loadingTemplate: true,
        hasTemplate: true,
        latestKind: "restatement",
        hasDraft: true,
      }),
      "saving",
    );
  });

  it("已有模板时下载不把画面换成无模板", () => {
    assert.equal(
      visibleRecordMode({
        saving: false,
        loadingTemplate: true,
        hasTemplate: true,
        latestKind: "restatement",
        hasDraft: false,
      }),
      "replied",
    );
    assert.equal(
      visibleRecordMode({
        saving: false,
        loadingTemplate: true,
        hasTemplate: false,
        latestKind: null,
        hasDraft: false,
      }),
      "loading-template",
    );
  });
});

describe("会话", () => {
  it("刷新前的标记在重置后消失", () => {
    resetSessionForTests();
    assert.equal(isSessionAlive(), false);
    markSession();
    assert.equal(isSessionAlive(), true);
    resetSessionForTests();
    assert.equal(isSessionAlive(), false);
  });
});

describe("庆祝文案", () => {
  it("海报中文与说明挂在创伤后修复模板上", () => {
    assert.equal(builtinTemplate.poster?.chinese, "淡定，加油！");
    assert.equal(Boolean(builtinTemplate.poster?.note?.includes("1939")), true);
    assert.equal(builtinTemplate.poster?.artSrc, "/art/crown.svg");
  });
});

describe("情绪线条", () => {
    it("词表里的词按组分色、按档分粗细，生词归中档", () => {
    assert.equal(emotionStyle("愤怒").group, "heavy");
    assert.equal(emotionStyle("愤怒").tier, 3);
    assert.equal(emotionStyle("开心").group, "warm");
    assert.equal(emotionStyle("焦虑").group, "anxious");
    assert.equal(emotionStyle("失落").tier, 1);
    assert.ok(emotionStyle("愤怒").width > emotionStyle("失落").width);
    const unknown = emotionStyle("没见过这个词");
    assert.equal(unknown.group, "unknown");
    assert.equal(unknown.tier, 2);
    assert.equal(emotionStyle(null).group, "unknown");
  });
});
