import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { blobToBase64, isShareCanceled } from "./export-share";

describe("export-share", () => {
  it("blobToBase64 编出可读内容", async () => {
    const blob = new Blob(["hello"], { type: "text/plain" });
    const b64 = await blobToBase64(blob);
    assert.equal(Buffer.from(b64, "base64").toString("utf8"), "hello");
  });

  it("分享取消不算失败", () => {
    assert.equal(isShareCanceled(new Error("Share canceled")), true);
    assert.equal(isShareCanceled(new Error("User cancelled")), true);
    assert.equal(isShareCanceled(new Error("permission denied")), false);
  });
});
