import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  attachDeferredWeightReader,
  ortZeroCopyPatched,
  setOrtZeroCopyPatchedForTest,
} from "./model-ort-load.browser";

describe("ORT zero-copy defer", () => {
  it("补丁未挂上时绝不改写 arrayBuffer（避免 ERROR_CODE 7）", async () => {
    setOrtZeroCopyPatchedForTest(false);
    assert.equal(ortZeroCopyPatched(), false);
    const bytes = new Uint8Array(12_000_000);
    const file = new File([bytes], "model_q4f16.onnx");
    const response = new Response(file, {
      status: 200,
      headers: { "content-length": String(file.size) },
    });
    attachDeferredWeightReader(response, file);
    const ab = await response.arrayBuffer();
    assert.equal(ab.byteLength, file.size);
  });

  it("补丁挂上且体积足够时才回哨兵", async () => {
    setOrtZeroCopyPatchedForTest(true);
    // 无 JSPI 的 Node 环境仍不应 defer
    const bytes = new Uint8Array(12_000_000);
    const file = new File([bytes], "model_q4f16.onnx");
    const response = new Response(file, {
      status: 200,
      headers: { "content-length": String(file.size) },
    });
    attachDeferredWeightReader(response, file);
    const ab = await response.arrayBuffer();
    // Node 通常无 WebAssembly.Suspending → 仍应是完整文件
    const hasJspi = typeof WebAssembly !== "undefined" && "Suspending" in WebAssembly;
    if (hasJspi) {
      assert.equal(ab.byteLength, 16);
    } else {
      assert.equal(ab.byteLength, file.size);
    }
    setOrtZeroCopyPatchedForTest(false);
  });
});
