import { setCorrectedEmotion } from "./db";
import type { Entry } from "./entry";
import { extractFeelingWord } from "./examples";
import { LocalModelUnavailable, refineLocal, type RefineTask } from "./refine";

/** 从真实感受抽出全部实际情绪词；与写下情绪推理同一条 LocalLlm / ORT 通路。 */
export const FEELING_EXTRACT_CONTRACT = [
  "从用户写下的真实感受里抽出全部实际感受到的中文情绪词。",
  "可以有多个；用顿号「、」连接，不要解释，不要复述整句，不要其它标点。",
  "句子里即使有「不」「不仅」「不是」「还」等字，也要把每一个实际感受词都抽出来。",
  "例如「不仅感到了悲伤，还感到了受挫」应输出：悲伤、受挫。",
].join("\n");

type PendingJob = {
  entryId: number;
  trueFeeling: string;
};

const pending = new Map<number, PendingJob>();
let flushing = false;

/** 缓存格式：JSON 字符串数组。旧版纯字符串视为未就绪，打开节律时会补推。 */
export function serializeCorrectedEmotions(words: readonly string[]): string {
  return JSON.stringify([...words]);
}

export function parseCorrectedEmotions(raw: string | null | undefined): string[] {
  if (!raw?.trim()) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      return dedupeWords(
        parsed.filter((item): item is string => typeof item === "string").map((item) => item.trim()),
      );
    }
  } catch {
    // 旧缓存是单个词纯文本，不当作 v2 缓存
  }
  return [];
}

/** 是否已是多词缓存格式（含单元素 JSON 数组）。纯文本旧值返回 false，便于补推。 */
export function hasCorrectedEmotionCache(raw: string | null | undefined): boolean {
  if (!raw?.trim()) return false;
  try {
    return Array.isArray(JSON.parse(raw));
  } catch {
    return false;
  }
}

function dedupeWords(words: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of words) {
    const w = word.trim();
    if (!w || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
  }
  return out;
}

/**
 * 去掉模型杂质，解析出一个或多个中文情绪词。
 * 接受「悲伤、受挫」「悲伤,受挫」「悲伤 受挫」等分隔。
 */
export function normalizeInferredFeelings(raw: string): string[] {
  const text = raw
    .replace(/<think>[\s\S]*?<\/think>/g, "")
    .replace(/[。！？.!？]+/g, "")
    .trim();
  if (!text) return [];
  const parts = text
    .split(/[、，,;；/\s|]+/)
    .map((part) => {
      const cleaned = part.replace(/[:"“”‘’（）()【】\[\]…~—-]+/g, "").trim();
      const match = /[\u4e00-\u9fff]{1,8}/.exec(cleaned);
      return match?.[0] ?? "";
    })
    .filter(Boolean);
  return dedupeWords(parts);
}

/** @deprecated 单测兼容：只取第一个词 */
export function normalizeInferredFeeling(raw: string): string | null {
  return normalizeInferredFeelings(raw)[0] ?? null;
}

async function runModelExtract(trueFeeling: string): Promise<string[]> {
  const task: RefineTask = {
    kind: "record",
    text: trueFeeling,
    contract: FEELING_EXTRACT_CONTRACT,
    attempt: 0,
  };
  const raw = await refineLocal(task);
  return normalizeInferredFeelings(raw);
}

/**
 * 为一条「回应不合适」记录补纠正情绪词（可多个）并写入库。
 * 模型未就绪时排队，返回序列化缓存或词表过渡；就绪后 flush 再写库。
 */
export async function ensureCorrectedEmotion(
  entryId: number,
  trueFeeling: string,
): Promise<string | null> {
  const feeling = trueFeeling.trim();
  if (!feeling) return null;

  try {
    const words = await runModelExtract(feeling);
    if (words.length > 0) {
      pending.delete(entryId);
      const serialized = serializeCorrectedEmotions(words);
      await setCorrectedEmotion(entryId, serialized);
      return serialized;
    }
  } catch (error) {
    if (!(error instanceof LocalModelUnavailable)) {
      console.warn("feeling infer failed", error);
    }
  }

  // 模型未给出词：排队待补；词表过渡可先写上（认不出则只排队）。
  pending.set(entryId, { entryId, trueFeeling: feeling });
  const fallback = extractFeelingWord(feeling);
  if (fallback) {
    const serialized = serializeCorrectedEmotions([fallback]);
    await setCorrectedEmotion(entryId, serialized);
    return serialized;
  }
  return null;
}

/** 模型刚跑通过（如下写成功）后，补跑排队里的纠正词。 */
export async function flushFeelingInferQueue(): Promise<void> {
  if (flushing || pending.size === 0) return;
  flushing = true;
  try {
    const jobs = [...pending.values()];
    for (const job of jobs) {
      try {
        const words = await runModelExtract(job.trueFeeling);
        if (words.length > 0) {
          await setCorrectedEmotion(job.entryId, serializeCorrectedEmotions(words));
          pending.delete(job.entryId);
        }
      } catch {
        // 仍未就绪则留在队列
      }
    }
  } finally {
    flushing = false;
  }
}

/**
 * 补推历史记录：回应不合适 + 有真实感受 + 尚无 v2 纠正词缓存。
 * 先 flush 队列；已在排队的不再 ensure，避免刷图反复撞模型。
 * 调用方应在之后重读库再画节律。
 */
export async function backfillMissingCorrectedEmotions(entries: readonly Entry[]): Promise<void> {
  await flushFeelingInferQueue();
  for (const entry of entries) {
    if (entry.verdict !== "unsuitable") continue;
    const feeling = entry.trueFeeling?.trim();
    if (!feeling) continue;
    if (hasCorrectedEmotionCache(entry.correctedEmotion)) continue;
    if (pending.has(entry.id)) continue;
    await ensureCorrectedEmotion(entry.id, feeling);
  }
}

/** 节律 / 学习用：优先读库里的纠正词列表，否则词表过渡（单个）。 */
export function resolveFeedbackEmotions(
  trueFeeling: string | null,
  correctedEmotion: string | null | undefined,
): string[] {
  const cached = parseCorrectedEmotions(correctedEmotion);
  if (cached.length > 0) return cached;
  // 旧纯文本缓存（补推前）：暂当单词汇总展示
  if (correctedEmotion?.trim() && !hasCorrectedEmotionCache(correctedEmotion)) {
    return [correctedEmotion.trim()];
  }
  if (!trueFeeling) return [];
  const fallback = extractFeelingWord(trueFeeling);
  return fallback ? [fallback] : [];
}

/** @deprecated 单测 / 旧调用：多个词用顿号连接 */
export function resolveFeedbackEmotion(
  trueFeeling: string | null,
  correctedEmotion: string | null | undefined,
): string | null {
  const words = resolveFeedbackEmotions(trueFeeling, correctedEmotion);
  return words.length ? words.join("、") : null;
}

/**
 * 节律线端：有与原情绪不同的词才画箭头；箭头右侧列出全部实际感受词（含与原情绪相同的）。
 * 例：原「悲伤」、抽出「悲伤、受挫」→「悲伤→悲伤、受挫」。
 */
export function rhythmCorrectionLabel(
  emotion: string | null,
  feedbackWords: readonly string[],
): string | null {
  const words = dedupeWords(feedbackWords);
  if (!words.length) return null;
  const hasExtra = words.some((word) => word !== emotion);
  if (!hasExtra) return null;
  return `${emotion ?? "？"}→${words.join("、")}`;
}

export function resetFeelingInferQueueForTests() {
  pending.clear();
  flushing = false;
}
