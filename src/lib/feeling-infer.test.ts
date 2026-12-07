import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
  addSubmission,
  latestEntry,
  listEntriesForTemplate,
  putTemplate,
  resetDbForTests,
  setCorrectedEmotion,
  setCurrentTemplateId,
  updateFeedback,
} from "./db";
import { extractFeelingWord } from "./examples";
import {
  backfillMissingCorrectedEmotions,
  ensureCorrectedEmotion,
  flushFeelingInferQueue,
  hasCorrectedEmotionCache,
  normalizeInferredFeelings,
  parseCorrectedEmotions,
  resetFeelingInferQueueForTests,
  resolveFeedbackEmotions,
  rhythmCorrectionLabel,
  serializeCorrectedEmotions,
} from "./feeling-infer";
import { LocalModelUnavailable, setRefineOverrideForTests, type RefineTask } from "./refine";
import { buildRhythmLines } from "./rhythm-lines";
import { builtinTemplate } from "./template";

/** Kai 复现：真实感受；多情绪句必须抽出每一个词。 */
const CASES = [
  { feeling: "郁闷", words: ["郁闷"], aiEmotion: "委屈" },
  { feeling: "不爽", words: ["不爽"], aiEmotion: "委屈" },
  {
    feeling: "不仅感到了悲伤，还感到了受挫",
    words: ["悲伤", "受挫"],
    aiEmotion: "悲伤",
  },
] as const;

beforeEach(async () => {
  await resetDbForTests();
  resetFeelingInferQueueForTests();
  setRefineOverrideForTests(null);
  await putTemplate({
    id: builtinTemplate.id,
    version: builtinTemplate.version,
    schemaVersion: 1,
    package: builtinTemplate,
    summary: builtinTemplate.summary ?? "",
    storedAt: Date.now(),
  });
  await setCurrentTemplateId(builtinTemplate.id);
});

afterEach(() => {
  setRefineOverrideForTests(null);
  resetFeelingInferQueueForTests();
});

async function seedEntry(replyEmotion: string): Promise<number> {
  const created = await addSubmission({
    entry: {
      templateId: builtinTemplate.id,
      userText: "今天的事。",
      replyText: `我想你可能感受到了${replyEmotion}，就你写下的这些，有${replyEmotion}说得通，谢谢你的倾述。`,
      kind: "restatement",
      verdict: "unsuitable",
      trueFeeling: null,
      correctedEmotion: null,
      createdAt: Date.now(),
    },
    details: [],
  });
  return created.id;
}

describe("normalizeInferredFeelings", () => {
  it("可解析一个或多个中文情绪词", () => {
    assert.deepEqual(normalizeInferredFeelings("  郁闷。"), ["郁闷"]);
    assert.deepEqual(normalizeInferredFeelings("<think>x</think>受挫"), ["受挫"]);
    assert.deepEqual(normalizeInferredFeelings("悲伤、受挫"), ["悲伤", "受挫"]);
    assert.deepEqual(normalizeInferredFeelings("悲伤,受挫"), ["悲伤", "受挫"]);
    assert.deepEqual(normalizeInferredFeelings(""), []);
  });
});

describe("词表过渡对多情绪句不够", () => {
  it("不爽与「不仅…受挫」不能靠词表抽出全部（受挫不在词表）", () => {
    assert.equal(extractFeelingWord("不爽"), null);
    // 分句后可能认出「悲伤」，但绝认不出「受挫」——必须靠模型抽全
    assert.notEqual(extractFeelingWord("不仅感到了悲伤，还感到了受挫"), "受挫");
    assert.ok(
      extractFeelingWord("不仅感到了悲伤，还感到了受挫") !== "悲伤、受挫",
    );
    assert.equal(extractFeelingWord("不仅悲伤还受挫"), null);
  });
});

describe("本机抽出纠正情绪词并缓存", () => {
  it("不仅悲伤还受挫 → 抽出悲伤和受挫，节律同时保留", async () => {
    setRefineOverrideForTests(async (task: RefineTask) => {
      assert.ok(task.contract.includes("全部"));
      if (task.text.includes("受挫")) return "悲伤、受挫";
      throw new Error(`unexpected: ${task.text}`);
    });

    const id = await seedEntry("悲伤");
    const serialized = await ensureCorrectedEmotion(id, "不仅悲伤还受挫");
    assert.equal(serialized, serializeCorrectedEmotions(["悲伤", "受挫"]));
    assert.deepEqual(parseCorrectedEmotions(serialized), ["悲伤", "受挫"]);

    const row = await latestEntry(builtinTemplate.id);
    assert.ok(hasCorrectedEmotionCache(row?.correctedEmotion));
    assert.deepEqual(resolveFeedbackEmotions("不仅悲伤还受挫", row?.correctedEmotion), [
      "悲伤",
      "受挫",
    ]);
    assert.equal(rhythmCorrectionLabel("悲伤", ["悲伤", "受挫"]), "悲伤→悲伤、受挫");
    const [line] = buildRhythmLines([
      {
        emotion: "悲伤",
        hasFeedback: true,
        feedbackEmotions: resolveFeedbackEmotions("不仅悲伤还受挫", row?.correctedEmotion),
      },
    ]);
    assert.equal(line?.label, "悲伤→悲伤、受挫");
  });

  it("复现三条反馈：模型抽出词后节律正确标注", async () => {
    setRefineOverrideForTests(async (task: RefineTask) => {
      assert.ok(task.contract.includes("真实感受"));
      for (const c of CASES) {
        if (task.text === c.feeling) return c.words.join("、");
      }
      throw new Error(`unexpected feeling: ${task.text}`);
    });

    const linesInput = [];
    for (const c of CASES) {
      const id = await seedEntry(c.aiEmotion);
      const serialized = await ensureCorrectedEmotion(id, c.feeling);
      assert.equal(serialized, serializeCorrectedEmotions([...c.words]));
      const row = await latestEntry(builtinTemplate.id);
      assert.deepEqual(parseCorrectedEmotions(row?.correctedEmotion), [...c.words]);

      const feedbackEmotions = resolveFeedbackEmotions(c.feeling, row?.correctedEmotion);
      assert.deepEqual(feedbackEmotions, [...c.words]);
      linesInput.push({
        emotion: c.aiEmotion,
        hasFeedback: true,
        feedbackEmotions,
      });
    }

    const lines = buildRhythmLines(linesInput);
    assert.equal(lines[0]?.label, "委屈→郁闷");
    assert.equal(lines[1]?.label, "委屈→不爽");
    assert.equal(lines[2]?.label, "悲伤→悲伤、受挫");
  });

  it("读 v2 缓存不再跑模型", async () => {
    let calls = 0;
    setRefineOverrideForTests(async () => {
      calls += 1;
      return "郁闷";
    });
    const id = await seedEntry("委屈");
    await ensureCorrectedEmotion(id, "郁闷");
    assert.equal(calls, 1);

    const before = calls;
    assert.deepEqual(resolveFeedbackEmotions("郁闷", serializeCorrectedEmotions(["郁闷"])), ["郁闷"]);
    assert.equal(calls, before);

    await setCorrectedEmotion(id, serializeCorrectedEmotions(["郁闷"]));
    const row = await latestEntry(builtinTemplate.id);
    assert.deepEqual(resolveFeedbackEmotions(row?.trueFeeling ?? "郁闷", row?.correctedEmotion), [
      "郁闷",
    ]);
  });

  it("模型未就绪则排队，就绪后补推理覆盖词表过渡", async () => {
    setRefineOverrideForTests(async () => {
      throw new LocalModelUnavailable("还没装好");
    });
    const id = await seedEntry("委屈");
    const first = await ensureCorrectedEmotion(id, "不爽");
    assert.equal(first, null);

    setRefineOverrideForTests(async () => "不爽");
    await flushFeelingInferQueue();
    const row = await latestEntry(builtinTemplate.id);
    assert.deepEqual(parseCorrectedEmotions(row?.correctedEmotion), ["不爽"]);
    assert.deepEqual(resolveFeedbackEmotions("不爽", row?.correctedEmotion), ["不爽"]);
  });

  it("刷节律时给已存好的真实感受补推理，含多情绪句", async () => {
    const a = await seedEntry("委屈");
    const b = await seedEntry("悲伤");
    await updateFeedback(a, "unsuitable", "不爽");
    await updateFeedback(b, "unsuitable", "不仅感到了悲伤，还感到了受挫");
    // 旧版单字缓存也应被补推成 v2
    await setCorrectedEmotion(b, "受挫");
    assert.equal(hasCorrectedEmotionCache("受挫"), false);

    setRefineOverrideForTests(async (task: RefineTask) => {
      if (task.text === "不爽") return "不爽";
      if (task.text.includes("受挫")) return "悲伤、受挫";
      throw new Error(`unexpected: ${task.text}`);
    });

    const before = await listEntriesForTemplate(builtinTemplate.id);
    await backfillMissingCorrectedEmotions(before);
    const after = await listEntriesForTemplate(builtinTemplate.id);
    assert.deepEqual(parseCorrectedEmotions(after.find((e) => e.id === a)?.correctedEmotion), [
      "不爽",
    ]);
    assert.deepEqual(parseCorrectedEmotions(after.find((e) => e.id === b)?.correctedEmotion), [
      "悲伤",
      "受挫",
    ]);

    const lines = buildRhythmLines(
      after
        .slice()
        .reverse()
        .map((item) => ({
          emotion: item.id === a ? "委屈" : "悲伤",
          hasFeedback: true,
          feedbackEmotions: resolveFeedbackEmotions(item.trueFeeling, item.correctedEmotion),
        })),
    );
    assert.ok(lines.some((line) => line.label === "委屈→不爽"));
    assert.ok(lines.some((line) => line.label === "悲伤→悲伤、受挫"));
  });
});
