import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { planChunks, receivedBytes, WEIGHT_CHUNK_SIZE } from "./model-download";

describe("权重分块", () => {
  it("零或负数没有块", () => {
    assert.deepEqual(planChunks(0), []);
    assert.deepEqual(planChunks(-5), []);
  });

  it("不足一块时只有一块，边界正好", () => {
    assert.deepEqual(planChunks(100, 160), [{ start: 0, end: 99 }]);
  });

  it("整除时没有多余的短块", () => {
    const chunks = planChunks(320, 160);
    assert.deepEqual(chunks, [
      { start: 0, end: 159 },
      { start: 160, end: 319 },
    ]);
  });

  it("约 483MB 的 0.5B q4f16 分成完整块，最后一块较短", () => {
    const total = 483003582;
    const chunks = planChunks(total);
    assert.equal(chunks.length, Math.ceil(total / WEIGHT_CHUNK_SIZE));
    assert.equal(chunks[0].start, 0);
    assert.equal(chunks[0].end, WEIGHT_CHUNK_SIZE - 1);
    const last = chunks[chunks.length - 1];
    assert.equal(last.end, total - 1);
    assert.equal(last.end - last.start + 1 < WEIGHT_CHUNK_SIZE, true);
    assert.equal(receivedBytes(chunks, chunks.length), total);
  });

  it("已拿字节按完成的块数累加，续传从断点开始", () => {
    const chunks = planChunks(500, 160);
    assert.equal(receivedBytes(chunks, 0), 0);
    assert.equal(receivedBytes(chunks, 1), 160);
    assert.equal(receivedBytes(chunks, 2), 320);
    assert.equal(receivedBytes(chunks, 4), 500);
    assert.equal(receivedBytes(chunks, 99), 500);
  });

  it("续传对齐：已有字节落到完整块边界", () => {
    const total = WEIGHT_CHUNK_SIZE * 3 + 100;
    const chunks = planChunks(total);
    const partial = WEIGHT_CHUNK_SIZE * 2 + 1234;
    const aligned = Math.floor(partial / WEIGHT_CHUNK_SIZE) * WEIGHT_CHUNK_SIZE;
    let done = 0;
    while (done < chunks.length && chunks[done].end < aligned) done += 1;
    assert.equal(aligned, WEIGHT_CHUNK_SIZE * 2);
    assert.equal(done, 2);
    assert.equal(receivedBytes(chunks, done), aligned);
  });
});
