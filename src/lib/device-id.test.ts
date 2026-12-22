import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { sendPublicMark } from "./case-api";
import { DEVICE_ID_HEADER, normalizeDeviceId, readVoteDeviceId } from "./case-share/device-id";
import {
  DEVICE_ID_STORAGE_KEY,
  ensureDeviceId,
  readOrCreateDeviceId,
  resetDeviceIdForTests,
} from "./device-id";

function memoryStore(initial: Record<string, string> = {}) {
  const data = { ...initial };
  return {
    data,
    getItem(key: string) {
      return data[key] ?? null;
    },
    setItem(key: string, value: string) {
      data[key] = value;
    },
  };
}

describe("设备匿名编号", () => {
  afterEach(() => {
    resetDeviceIdForTests();
  });

  it("同一存储里编号保持不变，清掉之后才重新生成", () => {
    const store = memoryStore();
    const first = readOrCreateDeviceId(store);
    const second = readOrCreateDeviceId(store);
    assert.equal(first, second);
    assert.equal(normalizeDeviceId(first), first);
    assert.equal(store.data[DEVICE_ID_STORAGE_KEY], first);
    delete store.data[DEVICE_ID_STORAGE_KEY];
    resetDeviceIdForTests();
    const third = readOrCreateDeviceId(store);
    assert.notEqual(third, first);
  });

  it("请求头和正文里的设备编号必须对得上", () => {
    const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    const other = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    assert.equal(readVoteDeviceId(id, id), id);
    assert.equal(readVoteDeviceId(id, undefined), id);
    assert.equal(readVoteDeviceId(null, id), id);
    assert.equal(readVoteDeviceId(id, other), null);
    assert.equal(readVoteDeviceId("nope", id), null);
    assert.equal(readVoteDeviceId(null, undefined), null);
  });

  it("投票请求带上同一设备编号，重复时返回 duplicate", async () => {
    const store = memoryStore();
    Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
    resetDeviceIdForTests();
    const id = await ensureDeviceId();
    const original = globalThis.fetch;
    const seen: { headers: Headers; body: string }[] = [];
    globalThis.fetch = async (_input, init) => {
      seen.push({
        headers: new Headers(init?.headers),
        body: String(init?.body ?? ""),
      });
      if (seen.length === 1) {
        return Response.json({ accurate: 1, inaccurate: 0 });
      }
      return Response.json({ error: "这台设备已经投过一次。" }, { status: 409 });
    };
    try {
      const first = await sendPublicMark("case-1", "accurate");
      const second = await sendPublicMark("case-1", "inaccurate");
      assert.deepEqual(first, { ok: true, accurate: 1, inaccurate: 0 });
      assert.deepEqual(second, { ok: false, reason: "duplicate" });
      assert.equal(seen[0]?.headers.get(DEVICE_ID_HEADER), id);
      assert.equal(JSON.parse(seen[0]?.body ?? "{}").deviceId, id);
      assert.equal(seen[1]?.headers.get(DEVICE_ID_HEADER), id);
    } finally {
      globalThis.fetch = original;
    }
  });
});
