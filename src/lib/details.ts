/** 按句号、问号、叹号拆成短句。没有这些符号时，整段算一条。 */

export const DETAIL_LIMIT = 5;

export function splitDetailTexts(text: string): string[] {
  const parts = text.split(/([。！？])/);
  const sentences: string[] = [];
  for (let index = 0; index < parts.length; index += 2) {
    const body = (parts[index] ?? "").trim();
    const punct = parts[index + 1] ?? "";
    if (!body) continue;
    sentences.push(`${body}${punct}`);
  }
  if (sentences.length === 0 && text.trim()) return [text.trim()];
  return sentences;
}
