/**
 * 服务器机审词表。只给审核服务用，不发给访客，也不写进确认层。
 * 命中之后不能由人工改判放行。社会安定和社会治安仍由人工另审。
 * 后台还可以再加测试词，加进去的词和这份一起生效。
 */

export const BUILTIN_SENSITIVE_WORDS = [
  "儿童色情",
  "幼童色情",
  "儿童裸照",
  "自制炸药",
  "制作炸弹",
  "恐怖袭击教程",
] as const;

export function normalizeForScan(text: string): string {
  return text.replace(/[\s\u200b\u200c\u200d\ufeff]/g, "").toLowerCase();
}

/** 命中则拒绝。不返回命中了哪一个词。 */
export function containsSensitive(text: string, words: readonly string[]): boolean {
  const haystack = normalizeForScan(text);
  if (!haystack) return false;
  for (const word of words) {
    const needle = normalizeForScan(word);
    if (needle.length < 2) continue;
    if (haystack.includes(needle)) return true;
  }
  return false;
}
