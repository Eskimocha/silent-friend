import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isOnnxWeightsUrl } from "./model-opfs.browser";

describe("isOnnxWeightsUrl", () => {
  it("匹配主图与 external data", () => {
    assert.equal(
      isOnnxWeightsUrl("https://www.modelscope.cn/models/x/resolve/master/onnx/model_q4f16.onnx"),
      true,
    );
    assert.equal(
      isOnnxWeightsUrl("https://huggingface.co/x/resolve/main/onnx/model_q4f16.onnx_data"),
      true,
    );
    assert.equal(
      isOnnxWeightsUrl("https://huggingface.co/x/resolve/main/onnx/model_q4f16.onnx_data_1"),
      true,
    );
  });

  it("不匹配 tokenizer 等小文件", () => {
    assert.equal(isOnnxWeightsUrl("https://example/x/resolve/main/tokenizer.json"), false);
    assert.equal(isOnnxWeightsUrl("https://example/x/resolve/main/config.json"), false);
  });
});
