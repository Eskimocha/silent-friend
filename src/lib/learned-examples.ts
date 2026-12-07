/**
 * 学来的示例进提示词前过一遍：同一种情绪最多带两条，最新的优先。
 * 小模型对示范的情绪分布非常敏感——某一种情绪在示范里占多数时，
 * 它会把这个词当成万能答案（委屈就是这么学会到处说的）。
 * 用户确认过的示例往往集中在同一种情绪上，不过滤就会自我强化。
 * 只影响提示词里的示范；reply.ts 里逐字命中纠正原文的缓存不过滤。
 */
export const LEARNED_FEWSHOT_PER_EMOTION = 2;

export function governLearnedExamples(
  learned: ReadonlyArray<readonly [string, string]>,
  perEmotion: number = LEARNED_FEWSHOT_PER_EMOTION,
): ReadonlyArray<readonly [string, string]> {
  const counts = new Map<string, number>();
  const kept: Array<readonly [string, string]> = [];
  for (const row of learned) {
    const emotion = row[1];
    const seen = counts.get(emotion) ?? 0;
    if (seen >= perEmotion) continue;
    counts.set(emotion, seen + 1);
    kept.push(row);
  }
  return kept;
}
