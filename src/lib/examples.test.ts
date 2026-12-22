import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { listLearnedExamples, resetDbForTests } from "./db";
import type { Entry } from "./entry";
import { extractFeelingWord, learnFromFeedback, replyEmotion } from "./examples";

function entryWith(userText: string, replyText: string): Entry {
  return {
    id: 1,
    templateId: "builtin",
    userText,
    replyText,
    kind: "restatement",
    verdict: null,
    trueFeeling: null,
    correctedEmotion: null,
    createdAt: Date.now(),
  };
}

describe("从真实感受里找感受词", () => {
  it("否定的不算，留下的才是", () => {
    assert.equal(extractFeelingWord("其实不是愤怒，是委屈。"), "委屈");
    assert.equal(extractFeelingWord("是委屈不是愤怒"), "委屈");
    assert.equal(extractFeelingWord("我没有难过，就是累。"), "累");
    assert.equal(extractFeelingWord("不开心"), null);
    assert.equal(extractFeelingWord("不应该是感动，应该是愤怒。"), "愤怒");
    assert.equal(extractFeelingWord("不该是感动，是委屈"), "委屈");
    assert.equal(extractFeelingWord("说不上开心，更多是放松"), "放松");
  });

  it("非常、无比不是否定", () => {
    assert.equal(extractFeelingWord("非常愤怒"), "愤怒");
    assert.equal(extractFeelingWord("无比委屈"), "委屈");
  });

  it("多个感受取最前面的", () => {
    assert.equal(extractFeelingWord("我很愤怒，也有点委屈"), "愤怒");
  });

  it("认不出感受词就是 null", () => {
    assert.equal(extractFeelingWord("说不清什么感觉"), null);
  });
});

describe("从回应里读情绪", () => {
  it("两种说法都认", () => {
    assert.equal(replyEmotion("你写下他抢功劳。\n这里用愤怒。\n有愤怒说得通。"), "愤怒");
    assert.equal(replyEmotion("你写下这件事。\n你写下的感受是委屈\n有委屈说得通。"), "委屈");
    assert.equal(
      replyEmotion("你写下他抢功劳。\n我想你可能感受到了愤怒，就你写下的这些，有愤怒说得通，谢谢你的倾述。"),
      "愤怒",
    );
    assert.equal(replyEmotion("今晚我不想活。"), null);
  });
});

describe("反馈变成示例", () => {
  beforeEach(async () => {
    await resetDbForTests();
  });

  it("点准确：事情配上回应里的词", async () => {
    const entry = entryWith("他表扬了我方案。", "你写下他表扬了你方案。\n这里用开心。\n有开心说得通。");
    assert.equal(await learnFromFeedback(entry, "accurate", null), "accurate");
    const rows = await listLearnedExamples();
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.emotion, "开心");
    assert.equal(rows[0]?.source, "feedback");
  });

  it("点不合适并写下真实感受：事情配上纠正后的词", async () => {
    const entry = entryWith("王总当众批评我。", "你写下王总当众批评你。\n这里用愤怒。\n有愤怒说得通。");
    assert.equal(await learnFromFeedback(entry, "unsuitable", "其实不是愤怒，是委屈。"), "corrected");
    const rows = await listLearnedExamples();
    assert.equal(rows[0]?.emotion, "委屈");
  });

  it("同一段事情再次反馈时换成新词，不重复存", async () => {
    const entry = entryWith("他抢我功劳。", "你写下他抢你功劳。\n这里用愤怒。\n有愤怒说得通。");
    await learnFromFeedback(entry, "accurate", null);
    await learnFromFeedback(entry, "unsuitable", "其实是委屈。");
    const rows = await listLearnedExamples();
    assert.equal(rows.length, 1);
    assert.equal(rows[0]?.emotion, "委屈");
  });

  it("认不出感受词、事情太长、危机回应，都不进示例", async () => {
    const entry = entryWith("他看了我一眼。", "你写下他看了你一眼。\n这里用失落。\n有失落说得通。");
    assert.equal(await learnFromFeedback(entry, "unsuitable", "说不清。"), null);
    assert.equal(
      await learnFromFeedback(entryWith("很长。".repeat(100), "你写下。\n这里用难过。\n有难过说得通。"), "accurate", null),
      null,
    );
    const crisis = { ...entryWith("今晚我不想活。", "今晚我不想活。"), kind: "crisis" as const };
    assert.equal(await learnFromFeedback(crisis, "accurate", null), null);
    assert.equal((await listLearnedExamples()).length, 0);
  });

});
