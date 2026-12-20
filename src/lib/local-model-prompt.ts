import { governLearnedExamples } from "./learned-examples";

/** 浏览器与原生壳共用的情绪词提示词拼装。 */

export const FINAL_ASK = "这句话让写的人心里是什么感受？说心里的词，不重复事情。只输出这一个词。";

export const FINAL_ASK_LAST_RESORT =
  "这句话让写的人心里是什么感受？从心里的感受词里挑一个，比如开心、放松、难过、委屈、愤怒、害怕。不重复事情。只输出这一个词。";

/**
 * 粗→细二次 / 挑战式提问（不进第一次开放生成）。
 * candidates 来自正典词表族收窄后的短名单。
 */
export function buildSecondaryChallengeAsk(
  coarseEmotion: string,
  candidates: readonly string[],
  opts: { certain: boolean; uncertain: boolean } = { certain: true, uncertain: false },
): string {
  const list = candidates.filter(Boolean).join("、");
  if (opts.certain) {
    return [
      `刚才听到的是「${coarseEmotion}」。`,
      "若有明确威胁源、不公对待或已发生的施事，不要停在这个粗词——",
      `请从 ${list} 里选一个更贴的词；若只是悬着的预期负荷，可仍答「${coarseEmotion}」。`,
      "不重复事情。只输出这一个词。",
    ].join("");
  }
  if (opts.uncertain) {
    return [
      `刚才听到的是「${coarseEmotion}」。`,
      "若主要是还没发生完、不知道结果、心里悬着，可以保留这个词；",
      `若其实是可指认的威胁或不公，请从 ${list} 里重选。`,
      "不重复事情。只输出这一个词。",
    ].join("");
  }
  return [
    `刚才听到的是「${coarseEmotion}」。`,
    `若能说得更细，请从 ${list} 里挑一个；否则可仍答「${coarseEmotion}」。`,
    "不重复事情。只输出这一个词。",
  ].join("");
}

export type ChatMessage = { role: "user" | "assistant" | "system"; content: string };

function rotated<T>(list: readonly T[], shift: number): T[] {
  if (list.length === 0) return [];
  const k = ((shift % list.length) + list.length) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

/**
 * 内置示范队尾保持冷热错开。学来的示例若接在队尾后面，同一种情绪会连排，
 * 0.5B 会把它当成默认答案（两条「焦虑」接在内置「焦虑」后面时，穿小鞋一类
 * 句子会改口答焦虑）。学来的示例插在队尾之前，队尾仍是模板里那几句。
 */
export const FEWSHOT_TAIL_KEEP = 4;

export function assembleFewshotPool(
  fewshot: ReadonlyArray<readonly [string, string]>,
  learned: ReadonlyArray<readonly [string, string]>,
): ReadonlyArray<readonly [string, string]> {
  const governed = learned.length > 0 ? governLearnedExamples(learned) : [];
  if (governed.length === 0) return fewshot;
  if (fewshot.length <= FEWSHOT_TAIL_KEEP) return [...fewshot, ...governed];
  return [...fewshot.slice(0, -FEWSHOT_TAIL_KEEP), ...governed, ...fewshot.slice(-FEWSHOT_TAIL_KEEP)];
}

export type BuildRefineMessagesOptions = {
  /** 覆盖最后一问（二次细辨 / 挑战提问）；缺省按 attempt 选 FINAL_ASK。 */
  finalAsk?: string;
};

export function buildRefineMessages(
  userText: string,
  contract: string,
  attempt = 0,
  learned: ReadonlyArray<readonly [string, string]> = [],
  fewshot: ReadonlyArray<readonly [string, string]> = [],
  options: BuildRefineMessagesOptions = {},
): ChatMessage[] {
  const base = fewshot.length > 0 ? fewshot : [];
  const pool = assembleFewshotPool(base, learned);
  const examples = rotated(pool, attempt === 0 ? 0 : 11);
  const messages: ChatMessage[] = [{ role: "user", content: contract }];
  for (const [example, word] of examples) {
    messages.push({ role: "user", content: example });
    messages.push({ role: "assistant", content: word });
  }
  const ask = options.finalAsk ?? (attempt >= 2 ? FINAL_ASK_LAST_RESORT : FINAL_ASK);
  messages.push({ role: "user", content: `${ask}\n${userText}` });
  return messages;
}
