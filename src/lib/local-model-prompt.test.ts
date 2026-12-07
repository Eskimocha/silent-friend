import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FINAL_ASK, buildRefineMessages } from "./local-model-prompt";

describe("buildRefineMessages", () => {
  it("合同在前，用户句在最后一问里", () => {
    const messages = buildRefineMessages("主管吼我", "只输出一个情绪词", 0, [], [["示例A", "委屈"]]);
    assert.equal(messages[0]?.role, "user");
    assert.equal(messages[0]?.content, "只输出一个情绪词");
    assert.equal(messages[1]?.content, "示例A");
    assert.equal(messages[2]?.content, "委屈");
    const last = messages[messages.length - 1];
    assert.equal(last?.role, "user");
    assert.equal(last?.content.includes(FINAL_ASK), true);
    assert.equal(last?.content.includes("主管吼我"), true);
  });
});
