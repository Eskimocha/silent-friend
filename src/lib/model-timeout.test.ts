import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  StageTimeoutError,
  createStallWatch,
  withTimeout,
} from "./model-timeout";

describe("withTimeout", () => {
  it("准时完成则返回结果", async () => {
    const value = await withTimeout(Promise.resolve(42), 1000, "快");
    assert.equal(value, 42);
  });

  it("超时抛 StageTimeoutError 并带阶段名", async () => {
    await assert.rejects(
      () =>
        withTimeout(
          new Promise(() => {
            /* never */
          }),
          30,
          "InferenceSession.create wasm",
        ),
      (error: unknown) => {
        assert.equal(error instanceof StageTimeoutError, true);
        const timed = error as StageTimeoutError;
        assert.match(timed.message, /阶段超时/);
        assert.match(timed.message, /InferenceSession\.create wasm/);
        assert.equal(timed.stage, "InferenceSession.create wasm");
        return true;
      },
    );
  });
});

describe("createStallWatch", () => {
  it("进度停滞超时", async () => {
    const stall = createStallWatch(40, () => "OPFS/分块下载");
    await assert.rejects(
      () =>
        stall.wrap(
          new Promise(() => {
            /* never touch */
          }),
        ),
      (error: unknown) => {
        assert.equal(error instanceof StageTimeoutError, true);
        assert.match((error as Error).message, /进度停滞|OPFS/);
        return true;
      },
    );
  });

  it("touch 可续命", async () => {
    const stall = createStallWatch(80, () => "下载");
    const result = await stall.wrap(
      (async () => {
        await new Promise((r) => setTimeout(r, 30));
        stall.touch();
        await new Promise((r) => setTimeout(r, 30));
        stall.touch();
        return "ok";
      })(),
    );
    assert.equal(result, "ok");
    stall.stop();
  });
});
