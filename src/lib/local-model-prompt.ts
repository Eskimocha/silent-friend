import { governLearnedExamples } from "./learned-examples";

/** 浏览器与原生壳共用的情绪词提示词拼装。 */

export const FINAL_ASK = "这句话让写的人心里是什么感受？说心里的词，不重复事情。只输出这一个词。";

export const FINAL_ASK_LAST_RESORT =
  "这句话让写的人心里是什么感受？从心里的感受词里挑一个，比如开心、放松、难过、委屈、愤怒、害怕。不重复事情。只输出这一个词。";

export type ChatMessage = { role: "user" | "assistant" | "system"; content: string };

function rotated<T>(list: readonly T[], shift: number): T[] {
  if (list.length === 0) return [];
  const k = ((shift % list.length) + list.length) % list.length;
  return [...list.slice(k), ...list.slice(0, k)];
}

export function buildRefineMessages(
  userText: string,
  contract: string,
  attempt = 0,
  learned: ReadonlyArray<readonly [string, string]> = [],
  fewshot: ReadonlyArray<readonly [string, string]> = [],
): ChatMessage[] {
  const base = fewshot.length > 0 ? fewshot : [];
  const pool = learned.length > 0 ? [...base, ...governLearnedExamples(learned)] : base;
  const examples = rotated(pool, attempt === 0 ? 0 : 11);
  const messages: ChatMessage[] = [{ role: "user", content: contract }];
  for (const [example, word] of examples) {
    messages.push({ role: "user", content: example });
    messages.push({ role: "assistant", content: word });
  }
  const ask = attempt >= 2 ? FINAL_ASK_LAST_RESORT : FINAL_ASK;
  messages.push({ role: "user", content: `${ask}\n${userText}` });
  return messages;
}
