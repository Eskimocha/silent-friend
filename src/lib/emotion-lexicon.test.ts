import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  detectCertaintyAxis,
  shouldRejectCoarseAfterSecondary,
  shouldRunSecondaryRefine,
} from "./emotion-certainty";
import {
  COARSE_EMOTION_BUCKETS,
  fineCandidatesForSecondary,
  isCoarseEmotionBucket,
  LEXICON_CANONICALS,
  LEXICON_SYNONYMS,
  resolveLexiconCanonical,
} from "./emotion-lexicon";
import { buildSecondaryChallengeAsk } from "./local-model-prompt";
import { generateReply, readInferredEmotion } from "./reply";
import { builtinTemplate } from "./template";

const SNITCH =
  "主管因为你订的车迟到，把这事打小报告给大老板，对你影响很大。";
const DEADLINE = "明天要交的报告还没动笔。";
const AFRAID = "我很害怕明天的谈话。";

describe("情绪正典词表数据", () => {
  it("抽出 104 正典与 481 近义，映射目标皆为正典", () => {
    assert.equal(LEXICON_CANONICALS.length, 104);
    assert.equal(Object.keys(LEXICON_SYNONYMS).length, 481);
    for (const target of Object.values(LEXICON_SYNONYMS)) {
      assert.equal(LEXICON_CANONICALS.includes(target), true, target);
    }
  });

  it("近义归并：焦灼→焦虑，怕→害怕", () => {
    assert.equal(resolveLexiconCanonical("焦灼"), "焦虑");
    assert.equal(resolveLexiconCanonical("怕"), "害怕");
    assert.equal(resolveLexiconCanonical("焦虑"), "焦虑");
  });
});

describe("确定/不确定轴", () => {
  it("打小报告句命中确定轴，不命中不确定轴", () => {
    const axis = detectCertaintyAxis(SNITCH);
    assert.equal(axis.certain, true);
    assert.equal(axis.uncertain, false);
    assert.equal(axis.certainHits.includes("打小报告"), true);
  });

  it("deadline 未完成句命中不确定轴", () => {
    const axis = detectCertaintyAxis(DEADLINE);
    assert.equal(axis.uncertain, true);
    assert.equal(axis.certain, false);
  });

  it("粗桶+确定轴才强制二次；不确定轴保留焦虑", () => {
    assert.equal(
      shouldRunSecondaryRefine("焦虑", detectCertaintyAxis(SNITCH), isCoarseEmotionBucket),
      true,
    );
    assert.equal(
      shouldRunSecondaryRefine("焦虑", detectCertaintyAxis(DEADLINE), isCoarseEmotionBucket),
      false,
    );
    assert.equal(
      shouldRunSecondaryRefine("委屈", detectCertaintyAxis(SNITCH), isCoarseEmotionBucket),
      false,
    );
  });
});

describe("二次细辨接线", () => {
  it("粗桶名单含焦虑/难过/悲伤；细候选含害怕委屈愤怒无力", () => {
    assert.equal(COARSE_EMOTION_BUCKETS.includes("焦虑"), true);
    assert.equal(isCoarseEmotionBucket("悲伤"), true);
    const fine = fineCandidatesForSecondary("焦虑");
    assert.equal(fine.includes("害怕"), true);
    assert.equal(fine.includes("委屈"), true);
    assert.equal(fine.includes("愤怒"), true);
    assert.equal(fine.includes("无力"), true);
  });

  it("挑战提问带正典细词，不塞整表", () => {
    const ask = buildSecondaryChallengeAsk("焦虑", fineCandidatesForSecondary("焦虑"), {
      certain: true,
      uncertain: false,
    });
    assert.match(ask, /害怕/);
    assert.match(ask, /委屈/);
    assert.equal(ask.includes("焦灼"), false);
    assert.equal(ask.length < 200, true);
  });

  it("打小报告：第一次焦虑 → 二次委屈，不得唯一焦虑", async () => {
    const calls: Array<{ finalAsk?: string; attempt?: number }> = [];
    const reply = await generateReply(SNITCH, builtinTemplate, async (task) => {
      calls.push({ finalAsk: task.finalAsk, attempt: task.attempt });
      if (task.finalAsk) return "委屈";
      return "焦虑";
    });
    assert.equal(calls.some((c) => Boolean(c.finalAsk)), true);
    assert.equal(reply.replyText.includes("到了委屈，"), true);
    assert.equal(reply.replyText.includes("到了焦虑，"), false);
  });

  it("打小报告：二次仍焦虑且确定轴 → 不采纳，改沉默或后续开放", async () => {
    const reply = await generateReply(SNITCH, builtinTemplate, async (task) => {
      // 开放三次都焦虑；每次二次也焦虑 → 全部拒绝 → 沉默
      return "焦虑";
    });
    assert.equal(reply.replyText.includes("到了焦虑，"), false);
    assert.equal(reply.replyText.includes("我……对不起"), true);
  });

  it("不确定 deadline：第一次焦虑不触发二次，仍可焦虑", async () => {
    const calls: Array<{ finalAsk?: string }> = [];
    const reply = await generateReply(DEADLINE, builtinTemplate, async (task) => {
      calls.push({ finalAsk: task.finalAsk });
      return "焦虑";
    });
    assert.equal(calls.every((c) => !c.finalAsk), true);
    assert.equal(reply.replyText.includes("到了焦虑，"), true);
  });

  it("显式「我很害怕」：害怕经 cue 展示为恐惧；非粗桶不二次", async () => {
    assert.equal(readInferredEmotion("害怕", builtinTemplate, AFRAID), "恐惧");
    const calls: Array<{ finalAsk?: string }> = [];
    const reply = await generateReply(AFRAID, builtinTemplate, async (task) => {
      calls.push({ finalAsk: task.finalAsk });
      return "害怕";
    });
    assert.equal(calls.every((c) => !c.finalAsk), true);
    assert.equal(reply.replyText.includes("到了恐惧，"), true);
    assert.equal(reply.replyText.includes("到了害怕，"), false);
  });

  it("解析白名单认近义正典：破防、内耗；焦灼→焦虑", () => {
    // 「后怕」含 cue word「怕」，既有 includes 归并为恐惧——不在此改糊；用无子串冲突的正典验白名单。
    assert.equal(readInferredEmotion("破防", builtinTemplate, "我破防了"), "破防");
    assert.equal(readInferredEmotion("内耗", builtinTemplate, "一直内耗"), "内耗");
    assert.equal(readInferredEmotion("焦灼", builtinTemplate, DEADLINE), "焦虑");
  });

  it("确定轴下二次后仍粗桶应拒绝", () => {
    const axis = detectCertaintyAxis(SNITCH);
    assert.equal(shouldRejectCoarseAfterSecondary("焦虑", axis, isCoarseEmotionBucket), true);
    assert.equal(
      shouldRejectCoarseAfterSecondary("焦虑", detectCertaintyAxis(DEADLINE), isCoarseEmotionBucket),
      false,
    );
  });
});
