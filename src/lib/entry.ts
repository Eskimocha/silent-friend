import type { ReplyKind } from "./reply";

export type Verdict = null | "accurate" | "unsuitable";

export type Entry = {
  id: number;
  templateId: string;
  userText: string;
  replyText: string;
  kind: ReplyKind;
  verdict: Verdict;
  /** 回应不合适时，用户写下的真实感受。没有就是 null。 */
  trueFeeling: string | null;
  /**
   * 从真实感受抽出的纠正情绪词缓存（本机模型推理后写入）。
   * 格式：JSON 字符串数组，如 `["悲伤","受挫"]`；可多个。
   * 节律图画「原情绪→词1、词2」时读这里，避免每次刷图再跑模型。
   */
  correctedEmotion: string | null;
  createdAt: number;
};

export const ENTRY_LIMIT = 2000;

/** 只去掉整段首尾空白，段内换行保留。 */
export function trimEntryText(text: string): string {
  return text.trim();
}

/** 暂定按 Unicode 码点计数。 */
export function codePointLength(text: string): number {
  return [...text].length;
}

export function canSubmit(text: string): boolean {
  const trimmed = trimEntryText(text);
  const length = codePointLength(trimmed);
  return length > 0 && length <= ENTRY_LIMIT;
}
