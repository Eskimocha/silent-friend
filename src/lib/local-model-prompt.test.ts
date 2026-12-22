import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FINAL_ASK, FEWSHOT_TAIL_KEEP, assembleFewshotPool, buildRefineMessages } from "./local-model-prompt";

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

  it("学来的焦虑示例插在内置队尾之前，队尾情绪仍冷热错开", () => {
    const fewshot: Array<readonly [string, string]> = [
      ["他表扬了我。", "开心"],
      ["他给我穿小鞋。", "愤怒"],
      ["他对我关怀备至。", "欣慰"],
      ["最好的朋友搬走了。", "难过"],
      ["她忽视我的感受。", "委屈"],
      ["明天要交的报告还没动笔。", "焦虑"],
    ];
    const learned: Array<readonly [string, string]> = [
      ["最近总是睡不好。", "焦虑"],
      ["明天要开会。", "焦虑"],
    ];
    const pool = assembleFewshotPool(fewshot, learned);
    assert.equal(FEWSHOT_TAIL_KEEP, 4);
    assert.deepEqual(
      pool.map((row) => row[1]),
      ["开心", "愤怒", "焦虑", "焦虑", "欣慰", "难过", "委屈", "焦虑"],
    );
    const messages = buildRefineMessages("主管吼我", "只输出一个情绪词", 0, learned, fewshot);
    const assistantWords = messages.filter((row) => row.role === "assistant").map((row) => row.content);
    assert.deepEqual(assistantWords.slice(-4), ["欣慰", "难过", "委屈", "焦虑"]);
    assert.equal(assistantWords.at(-1), "焦虑");
    assert.equal(assistantWords.filter((word) => word === "焦虑").length, 3);
  });
});
