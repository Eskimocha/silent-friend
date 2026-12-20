import type { CaseSegment } from "./types";

/** 旧记录可能只有写下。公开和审核都按同一套字段读。 */
export function normalizeCaseSegment(value: unknown): CaseSegment | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.writtenAt !== "number" || !Number.isFinite(row.writtenAt) || typeof row.text !== "string") {
    return null;
  }
  const replyText = typeof row.replyText === "string" ? row.replyText : "";
  const feeling = typeof row.trueFeeling === "string" ? row.trueFeeling.trim() : "";
  return {
    writtenAt: row.writtenAt,
    text: row.text,
    replyText,
    trueFeeling: feeling.length > 0 ? feeling : null,
  };
}

function fold(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** 同一笔名下，写下、回应和真实感受都一样，才算重复内容。 */
export function caseContentKey(segment: CaseSegment): string {
  return `${fold(segment.text)}\n${fold(segment.replyText)}\n${fold(segment.trueFeeling ?? "")}`;
}

export function occupiesShare(status: string): boolean {
  return status === "pending_review" || status === "approved";
}
