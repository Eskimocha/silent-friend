import { deidentify } from "../deidentify";
import type { Entry } from "../entry";
import { assessTemplateFit, type TemplateFit } from "./template-fit";
import type { CaseSegment, SubmitBody } from "./types";

export type CasePreview = {
  /** 早写下的在前。每条是脱敏后的写下、对应回应，以及有则真实感受。 */
  segments: CaseSegment[];
  fit: TemplateFit;
  /** 和模板无关也仍然可以提交。没有可分享的文字时才是 false。 */
  canSubmit: boolean;
};

function sharedFeeling(value: string | null): string | null {
  if (!value) return null;
  const feeling = deidentify(value).trim();
  return feeling.length > 0 ? feeling : null;
}

export function buildCasePreview(
  entries: readonly Entry[],
  template: { id: string; name: string; summary?: string },
): CasePreview {
  const segments = entries
    .filter((entry) => entry.templateId === template.id)
    .map((entry) => ({
      writtenAt: entry.createdAt,
      text: deidentify(entry.userText).trim(),
      replyText: deidentify(entry.replyText).trim(),
      trueFeeling: sharedFeeling(entry.trueFeeling),
    }))
    .filter((segment) => segment.text.length > 0)
    .sort((a, b) => a.writtenAt - b.writtenAt);
  const fit = assessTemplateFit(template, segments.map((segment) => segment.text));
  return { segments, fit, canSubmit: segments.length > 0 };
}

export type CasePreviewField = "text" | "replyText" | "trueFeeling";

/**
 * 把确认层里改过的一栏写回预览。
 * 写回前再走同一套脱敏。写下不能空；真实感受和回应可以空。
 * 这里不改本机日记原文。
 */
export function applyPreviewField(
  segment: CaseSegment,
  field: CasePreviewField,
  draft: string,
): { ok: true; segment: CaseSegment } | { ok: false; reason: "empty-text" } {
  const cleaned = deidentify(draft).trim();
  if (field === "text") {
    if (cleaned.length === 0) return { ok: false, reason: "empty-text" };
    return { ok: true, segment: { ...segment, text: cleaned } };
  }
  if (field === "replyText") {
    return { ok: true, segment: { ...segment, replyText: cleaned } };
  }
  return {
    ok: true,
    segment: { ...segment, trueFeeling: cleaned.length > 0 ? cleaned : null },
  };
}

/** 确认层上的文字改过之后，按写下重算能不能提交、和模板是否相配。 */
export function refreshCasePreview(
  preview: CasePreview,
  segments: CaseSegment[],
  template: { name: string; summary?: string },
): CasePreview {
  const next = segments.filter((segment) => segment.text.trim().length > 0);
  return {
    segments: next,
    fit: assessTemplateFit(template, next.map((segment) => segment.text)),
    canSubmit: next.length > 0,
  };
}

/** 提交体带笔名、模板，以及每段脱敏后的写下、回应和真实感受。不要再附上个人判定。 */
export function submitBodyFromPreview(input: {
  penName: string;
  templateId: string;
  templateName: string;
  templateSummary: string;
  segments: CaseSegment[];
  clientNonce: string;
}): SubmitBody {
  return {
    penName: input.penName,
    templateId: input.templateId,
    templateName: input.templateName,
    templateSummary: input.templateSummary,
    segments: input.segments.map((segment) => ({
      writtenAt: segment.writtenAt,
      text: segment.text,
      replyText: segment.replyText,
      trueFeeling: segment.trueFeeling,
    })),
    clientNonce: input.clientNonce,
  };
}
