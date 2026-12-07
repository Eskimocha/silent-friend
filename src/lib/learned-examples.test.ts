import { test } from "node:test";
import assert from "node:assert/strict";
import { governLearnedExamples, LEARNED_FEWSHOT_PER_EMOTION } from "./learned-examples";

test("同一种情绪最多带进提示词两条，最新的优先", () => {
  const learned: ReadonlyArray<readonly [string, string]> = [
    ["最新的委屈。", "委屈"],
    ["第二新的委屈。", "委屈"],
    ["第三新的委屈。", "委屈"],
    ["最旧的委屈。", "委屈"],
  ];
  assert.deepEqual(governLearnedExamples(learned), [
    ["最新的委屈。", "委屈"],
    ["第二新的委屈。", "委屈"],
  ]);
});

test("情绪多样的示例原样保留，顺序不变", () => {
  const learned: ReadonlyArray<readonly [string, string]> = [
    ["他骂了我。", "愤怒"],
    ["方案通过了。", "开心"],
    ["猫丢了。", "难过"],
    ["又被批评了。", "委屈"],
  ];
  assert.deepEqual(governLearnedExamples(learned), learned);
});

test("某一情绪超上限只挤掉它自己，其他情绪照常进", () => {
  const learned: ReadonlyArray<readonly [string, string]> = [
    ["委屈一。", "委屈"],
    ["愤怒一。", "愤怒"],
    ["委屈二。", "委屈"],
    ["委屈三。", "委屈"],
    ["难过一。", "难过"],
  ];
  assert.deepEqual(governLearnedExamples(learned), [
    ["委屈一。", "委屈"],
    ["愤怒一。", "愤怒"],
    ["委屈二。", "委屈"],
    ["难过一。", "难过"],
  ]);
});

test("空列表和超限参数都有明确行为", () => {
  assert.deepEqual(governLearnedExamples([]), []);
  const learned: ReadonlyArray<readonly [string, string]> = [
    ["一。", "委屈"],
    ["二。", "委屈"],
    ["三。", "委屈"],
  ];
  assert.equal(governLearnedExamples(learned, 1).length, 1);
  assert.equal(governLearnedExamples(learned, 0).length, 0);
  assert.equal(LEARNED_FEWSHOT_PER_EMOTION, 2);
});
