import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatUnknownError } from "./format-error";

describe("formatUnknownError", () => {
  it("空对象不再显示成无信息", () => {
    assert.equal(formatUnknownError({}), "unknown error (empty object)");
  });

  it("Error 带上 name 与 message", () => {
    assert.match(formatUnknownError(new TypeError("Load failed")), /TypeError: Load failed/);
  });

  it("空 message 的 Error 仍可读", () => {
    assert.match(formatUnknownError(new Error("")), /\(empty message\)/);
  });

  it("字符串原样截断", () => {
    assert.equal(formatUnknownError("分块下载失败：403"), "分块下载失败：403");
  });

  it("保留完整 ORT ERROR_MESSAGE，不截在 becau", () => {
    const msg =
      "Can't create a session. ERROR_CODE: 7, ERROR_MESSAGE: Failed to load model because protobuf parsing failed due to incomplete external data model_q4f16.onnx_data";
    const formatted = formatUnknownError(new Error(msg), 180);
    assert.match(formatted, /ERROR_CODE:\s*7/);
    assert.match(formatted, /ERROR_MESSAGE:/);
    assert.match(formatted, /model_q4f16\.onnx_data/);
    assert.equal(formatted.includes("becau") && !formatted.includes("because"), false);
  });
});
