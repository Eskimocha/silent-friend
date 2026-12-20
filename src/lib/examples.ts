import { upsertExample, type ExampleRecord } from "./db";

export { upsertExample };
import type { Entry, Verdict } from "./entry";
import { EMOTION_VOCAB } from "./reply";

/** 示例里一段事情最多这么长，再长提示词就装不下了。 */
export const EXAMPLE_TEXT_LIMIT = 120;

/** 词表里没有但要认的：用户原词（羞耻、无力）和模板信号名（愤怒、恐惧等）。 */
const EXTRA_FEELING_WORDS = ["羞耻", "无力", "愤怒", "恐惧", "悲伤", "厌恶", "惊讶"];

const FEELING_WORDS = [...new Set([...EMOTION_VOCAB, ...EXTRA_FEELING_WORDS])].sort(
  (left, right) => right.length - left.length,
);

/**
 * 否定标记：不、没、别、非（非常除外）、无（无比无限除外）。
 * 整句干净的分句，里面的感受词都作数；带否定的分句（「是委屈不是愤怒」），
 * 只有紧挨着否定标记（前四个字里）的词才不算数。
 */
const NEGATION_IN_CLAUSE = /[不没别]|非(?!常)|无(?!限|比|尽|论|数)/;

function negatedNear(clause: string, index: number): boolean {
  const before = clause.slice(Math.max(0, index - 4), index);
  return NEGATION_IN_CLAUSE.test(before);
}

/**
 * 从一句真实感受（或导入文本）里找出那个感受词。
 * 「不应该是感动，应该是愤怒」取愤怒；「其实不是愤怒，是委屈」取委屈；
 * 「是委屈不是愤怒」也取委屈。
 */
export function extractFeelingWord(text: string): string | null {
  const clauses = text.split(/[，。；、！？!?,;…\n]/);
  let offset = 0;
  let found: { index: number; word: string } | null = null;
  for (const clause of clauses) {
    const dirty = NEGATION_IN_CLAUSE.test(clause);
    for (const word of FEELING_WORDS) {
      let index = clause.indexOf(word);
      while (index >= 0) {
        if (!dirty || !negatedNear(clause, index)) {
          const global = offset + index;
          if (!found || global < found.index || (global === found.index && word.length > found.word.length)) {
            found = { index: global, word };
          }
          break;
        }
        index = clause.indexOf(word, index + word.length);
      }
    }
    offset += clause.length + 1;
  }
  return found?.word ?? null;
}

/**
 * 从回应里读出当时用的情绪。新旧句式都认：
 * 「这里用委屈。」「你写下的感受是委屈」，以及现在的「有委屈说得通」。
 */
export function replyEmotion(replyText: string): string | null {
  const named = /这里用([^。\n]{1,6})。/.exec(replyText);
  if (named?.[1]) return named[1];
  const own = /你写下的感受是([^。\n]{1,6})/.exec(replyText);
  if (own?.[1]) return own[1];
  const reasonable = /有([^。\n]{1,6}?)说得通/.exec(replyText);
  return reasonable?.[1] ?? null;
}

export type LearnedKind = "accurate" | "corrected" | null;

/**
 * 一次反馈变成一条示例：
 * 点准确——这段事情配上回应里那个词；点不合适并写下真实感受——这段事情配上纠正后的词。
 * 事情太长、认不出感受词、危机回应，都不进示例。
 */
export async function learnFromFeedback(
  entry: Entry,
  verdict: Verdict,
  trueFeeling: string | null,
): Promise<LearnedKind> {
  if (entry.kind === "crisis") return null;
  const text = entry.userText.trim();
  if (text.length < 2 || text.length > EXAMPLE_TEXT_LIMIT) return null;
  if (verdict === "accurate") {
    const emotion = replyEmotion(entry.replyText);
    if (!emotion) return null;
    await upsertExample({ text, emotion, source: "feedback", createdAt: Date.now() });
    return "accurate";
  }
  if (verdict === "unsuitable" && trueFeeling) {
    // 优先用本机抽出的纠正词（多个用顿号）；词表只作过渡。
    let emotion: string | null = null;
    try {
      const parsed = JSON.parse(entry.correctedEmotion ?? "") as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        emotion = parsed
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim())
          .filter(Boolean)
          .join("、");
      }
    } catch {
      emotion = entry.correctedEmotion?.trim() || null;
    }
    if (!emotion) emotion = extractFeelingWord(trueFeeling);
    if (!emotion) return null;
    await upsertExample({ text, emotion, source: "feedback", createdAt: Date.now() });
    return "corrected";
  }
  return null;
}

export type { ExampleRecord };
