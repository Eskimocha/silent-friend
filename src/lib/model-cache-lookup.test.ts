import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { allCurrentWeightUrls, siblingWeightUrls, weightFileTail } from "./model-cache-lookup";
import { MODEL_HOSTS, MODEL_ID, WEIGHTS_FILE, weightsUrl } from "./model-hosts";

describe("跨镜像权重缓存查找", () => {
  it("当前模型三份镜像 URL 都列入候选", () => {
    const urls = allCurrentWeightUrls();
    assert.equal(urls.length, MODEL_HOSTS.length);
    assert.equal(urls[0], weightsUrl(MODEL_HOSTS[0]));
    assert.equal(urls[1], weightsUrl(MODEL_HOSTS[1]));
    assert.equal(urls[2], weightsUrl(MODEL_HOSTS[2]));
  });

  it("任一镜像 URL 都能找回另外两份同名权重地址", () => {
    const mirror = weightsUrl(MODEL_HOSTS[1]);
    const siblings = siblingWeightUrls(mirror);
    assert.equal(siblings[0], mirror);
    assert.equal(siblings.includes(weightsUrl(MODEL_HOSTS[0])), true);
    assert.equal(siblings.includes(weightsUrl(MODEL_HOSTS[2])), true);
    assert.equal(weightFileTail(mirror), WEIGHTS_FILE.split("/").pop());
  });

  it("不把旧模型同名文件当成当前缓存候选", () => {
    const stale = `https://hf-mirror.com/onnx-community/Qwen3-0.6B-DQ-ONNX/resolve/main/${WEIGHTS_FILE}`;
    const siblings = siblingWeightUrls(stale);
    assert.equal(siblings[0], stale);
    assert.equal(
      siblings.some((url) => url.includes(MODEL_ID)),
      true,
    );
    assert.equal(
      siblings.filter((url) => url.includes("Qwen3-0.6B-DQ-ONNX")).length,
      1,
    );
  });
});
