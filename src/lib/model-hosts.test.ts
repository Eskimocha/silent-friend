import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  MODEL_HOSTS,
  MODEL_ID,
  MODEL_REVISION,
  WEIGHTS_FILE,
  WEIGHTS_FILES,
  weightsUrl,
  weightsUrls,
} from "./model-hosts";

describe("模型下载主机", () => {
  it("ModelScope 国内 CDN 优先，hf-mirror 次之，官方垫底", () => {
    assert.equal(MODEL_HOSTS.length, 3);
    assert.equal(MODEL_HOSTS[0].remoteHost, "https://www.modelscope.cn/models/");
    assert.equal(MODEL_HOSTS[1].remoteHost, "https://hf-mirror.com/");
    assert.equal(MODEL_HOSTS[2].remoteHost, "https://huggingface.co/");
  });

  it("ModelScope 用 master，其余用 pinned revision", () => {
    assert.equal(MODEL_HOSTS[0].remotePathTemplate, "{model}/resolve/master/");
    assert.equal(MODEL_HOSTS[1].remotePathTemplate, "{model}/resolve/{revision}/");
    assert.equal(MODEL_HOSTS[2].remotePathTemplate, "{model}/resolve/{revision}/");
  });

  it("选用 wasm CPU 有 kernel 的中文 q4f16（非 DQ）", () => {
    assert.equal(MODEL_ID, "onnx-community/Qwen2.5-0.5B-Instruct");
    assert.equal(MODEL_ID.includes("DQ"), false);
    assert.equal(WEIGHTS_FILES.length, 1);
    assert.equal(WEIGHTS_FILES[0], "onnx/model_q4f16.onnx");
    assert.equal(WEIGHTS_FILE, WEIGHTS_FILES[0]);
  });

  it("权重 URL 按各自主机拼出正确路径", () => {
    assert.equal(
      weightsUrl(MODEL_HOSTS[0]),
      `https://www.modelscope.cn/models/${MODEL_ID}/resolve/master/${WEIGHTS_FILE}`,
    );
    assert.equal(
      weightsUrl(MODEL_HOSTS[1]),
      `https://hf-mirror.com/${MODEL_ID}/resolve/${MODEL_REVISION}/${WEIGHTS_FILE}`,
    );
    assert.equal(
      weightsUrl(MODEL_HOSTS[2]),
      `https://huggingface.co/${MODEL_ID}/resolve/${MODEL_REVISION}/${WEIGHTS_FILE}`,
    );
  });

  it("weightsUrls 仅单文件 q4f16（无 onnx_data）", () => {
    const urls = weightsUrls(MODEL_HOSTS[0]);
    assert.equal(urls.length, 1);
    assert.equal(urls[0].endsWith("model_q4f16.onnx"), true);
    assert.equal(urls.some((u) => u.endsWith(".onnx_data")), false);
  });
});
