import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BROWSER_ORT_MODELS,
  DEFAULT_BROWSER_MODEL_ID,
  getActiveBrowserModel,
  resolveBrowserModel,
} from "./model-catalog";
import { MODEL_ID } from "./model-hosts";
import { templateSummary } from "./slots";
import { builtinTemplate } from "./template";

describe("浏览器模型目录", () => {
  it("至少有一份 ORT 模型，且与 hosts 的 MODEL_ID 对齐", () => {
    assert.ok(BROWSER_ORT_MODELS.length >= 1);
    assert.equal(BROWSER_ORT_MODELS[0].hfId, MODEL_ID);
    assert.equal(resolveBrowserModel(undefined).id, DEFAULT_BROWSER_MODEL_ID);
    assert.equal(getActiveBrowserModel().hfId, MODEL_ID);
  });
});

describe("模板副标题", () => {
  it("summary 槽位是你的情绪自己写，由 templateSummary 读出", () => {
    assert.equal(builtinTemplate.summary, "你的情绪自己写");
    assert.equal(templateSummary(builtinTemplate), "你的情绪自己写");
  });
});
