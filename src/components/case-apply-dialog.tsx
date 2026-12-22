"use client";

import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogPopup, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  APPLY_CANCEL,
  APPLY_CONFIRM,
  APPLY_CONFIRM_TITLE,
  APPLY_DUPLICATE_INTRO,
  APPLY_DUPLICATE_TITLE,
  APPLY_EDIT,
  APPLY_EDIT_CANCEL,
  APPLY_EDIT_EMPTY,
  APPLY_FEELING_EMPTY,
  APPLY_NOTE_LABEL,
  APPLY_PEN_LABEL,
  APPLY_REPLY_EMPTY,
  APPLY_SCOPE,
  APPLY_SEGMENTS_LABEL,
  APPLY_TEMPLATE_LABEL,
  APPLY_UNRELATED,
  APPLY_USE_SEGMENT,
  PRIVACY_LINK,
  RECORD_FEELING_PREFIX,
  RECORD_TIME,
  REPLY_LABEL,
  USER_WROTE,
} from "@/lib/copy";
import { applyPreviewField, type CasePreviewField } from "@/lib/case-share/preview";
import { formatRecordTime } from "@/lib/export-md";
import type { CaseSegment, DuplicateSkip } from "@/lib/case-share/types";

const FEELING_LABEL = RECORD_FEELING_PREFIX.replace("：", "");

type EditingField = {
  index: number;
  field: CasePreviewField;
};

function fieldValue(segment: CaseSegment, field: CasePreviewField): string {
  if (field === "text") return segment.text;
  if (field === "replyText") return segment.replyText;
  return segment.trueFeeling ?? "";
}

function emptyLabel(field: CasePreviewField): string {
  if (field === "replyText") return APPLY_REPLY_EMPTY;
  if (field === "trueFeeling") return APPLY_FEELING_EMPTY;
  return "";
}

function PreviewField({
  label,
  field,
  value,
  editing,
  draft,
  error,
  testId,
  onEdit,
  onDraft,
  onUse,
  onCancelEdit,
}: {
  label: string;
  field: CasePreviewField;
  value: string;
  editing: boolean;
  draft: string;
  error: string | null;
  testId: string;
  onEdit: () => void;
  onDraft: (next: string) => void;
  onUse: () => void;
  onCancelEdit: () => void;
}) {
  const shown = value.trim().length > 0 ? value : emptyLabel(field);
  return (
    <div data-testid={testId}>
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm font-semibold">{label}</p>
        {editing ? null : (
          <Button type="button" variant="ghost" size="xs" data-testid={`${testId}-edit`} onClick={onEdit}>
            {APPLY_EDIT}
          </Button>
        )}
      </div>
      {editing ? (
        <div className="mt-1 pl-4">
          <Textarea
            value={draft}
            onChange={(event) => onDraft(event.target.value)}
            data-testid="case-edit-draft"
            aria-label={label}
          />
          {error ? (
            <p className="mt-1 text-sm leading-6" role="alert" data-testid="case-edit-error">
              {error}
            </p>
          ) : null}
          <div className="mt-2 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="ghost" size="sm" data-testid="case-edit-cancel" onClick={onCancelEdit}>
              {APPLY_EDIT_CANCEL}
            </Button>
            <Button type="button" size="sm" data-testid="case-use-segment" onClick={onUse}>
              {APPLY_USE_SEGMENT}
            </Button>
          </div>
        </div>
      ) : (
        <p className="font-body whitespace-pre-wrap pl-4 leading-7">{shown}</p>
      )}
    </div>
  );
}

export function CaseApplyDialog({
  open,
  penName,
  templateName,
  segments,
  duplicates,
  unrelated,
  submitting,
  canSubmit,
  error,
  onCancel,
  onConfirm,
  onSegmentsChange,
}: {
  open: boolean;
  penName: string;
  templateName: string;
  segments: CaseSegment[];
  duplicates: DuplicateSkip[];
  unrelated: boolean;
  submitting: boolean;
  canSubmit: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
  onSegmentsChange: (segments: CaseSegment[]) => void;
}) {
  const [editing, setEditing] = useState<EditingField | null>(null);
  const [draft, setDraft] = useState("");
  const [editError, setEditError] = useState<string | null>(null);

  function startEdit(index: number, field: CasePreviewField) {
    if (submitting) return;
    const segment = segments[index];
    if (!segment) return;
    setEditing({ index, field });
    setDraft(fieldValue(segment, field));
    setEditError(null);
  }

  function cancelEdit() {
    setEditing(null);
    setDraft("");
    setEditError(null);
  }

  function useSegment() {
    if (!editing) return;
    const segment = segments[editing.index];
    if (!segment) return;
    const result = applyPreviewField(segment, editing.field, draft);
    if (!result.ok) {
      setEditError(APPLY_EDIT_EMPTY);
      return;
    }
    onSegmentsChange(segments.map((item, index) => (index === editing.index ? result.segment : item)));
    cancelEdit();
  }

  const fields: { field: CasePreviewField; label: string; suffix: string }[] = [
    { field: "text", label: USER_WROTE, suffix: "text" },
    { field: "replyText", label: REPLY_LABEL, suffix: "reply" },
    { field: "trueFeeling", label: FEELING_LABEL, suffix: "feeling" },
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          cancelEdit();
          onCancel();
        }
      }}
    >
      <DialogPortal>
        <DialogPopup data-testid="case-confirm-dialog">
          <div className="flex flex-col gap-4">
            <DialogTitle data-testid="case-confirm-title">{APPLY_CONFIRM_TITLE}</DialogTitle>
            <ul className="flex flex-col gap-4">
              <li>
                <p className="font-semibold">· {APPLY_PEN_LABEL}</p>
                <p className="mt-1 pl-4 text-base" data-testid="case-pen-name">
                  {penName}
                </p>
              </li>
              <li>
                <p className="font-semibold">· {APPLY_TEMPLATE_LABEL}</p>
                <p className="mt-1 pl-4" data-testid="case-template-name">
                  {templateName}
                </p>
              </li>
              <li>
                <p className="font-semibold">· {APPLY_NOTE_LABEL}</p>
                <p className="mt-1 pl-4 text-sm leading-6" data-testid="case-scope">
                  {APPLY_SCOPE}
                </p>
              </li>
              {unrelated ? (
                <li>
                  <p className="pl-4 text-sm leading-6" data-testid="case-unrelated-warning">
                    {APPLY_UNRELATED}
                  </p>
                </li>
              ) : null}
              <li>
                <p className="font-semibold">· {APPLY_SEGMENTS_LABEL}</p>
                <ol className="mt-2 flex flex-col gap-4 pl-4">
                  {segments.map((segment, index) => (
                    <li key={`${segment.writtenAt}-${index}`} data-testid={`case-segment-${index}`}>
                      <p className="font-semibold">
                        {index + 1}. {RECORD_TIME} {formatRecordTime(segment.writtenAt)}
                      </p>
                      <div className="mt-2 flex flex-col gap-2 pl-4">
                        {fields.map((item) => {
                          const isEditing = editing?.index === index && editing.field === item.field;
                          return (
                            <PreviewField
                              key={item.field}
                              label={item.label}
                              field={item.field}
                              value={fieldValue(segment, item.field)}
                              editing={isEditing}
                              draft={draft}
                              error={isEditing ? editError : null}
                              testId={`case-field-${item.suffix}-${index}`}
                              onEdit={() => startEdit(index, item.field)}
                              onDraft={(next) => {
                                setDraft(next);
                                setEditError(null);
                              }}
                              onUse={useSegment}
                              onCancelEdit={cancelEdit}
                            />
                          );
                        })}
                      </div>
                    </li>
                  ))}
                </ol>
              </li>
              {duplicates.length > 0 ? (
                <li data-testid="case-duplicates">
                  <p className="font-semibold">· {APPLY_DUPLICATE_TITLE}</p>
                  <p className="mt-1 pl-4 text-sm leading-6">{APPLY_DUPLICATE_INTRO}</p>
                  <ul className="mt-1 list-disc pl-8 text-sm leading-6">
                    {duplicates.map((item, index) => (
                      <li key={`${item.writtenAt}-${index}`}>
                        {RECORD_TIME} {formatRecordTime(item.writtenAt)}：{item.text}
                      </li>
                    ))}
                  </ul>
                </li>
              ) : null}
            </ul>
            <p className="text-sm leading-6">
              <Link href="/privacy" className="underline-offset-4 hover:underline">
                {PRIVACY_LINK}
              </Link>
            </p>
            {error ? (
              <p className="text-sm leading-6" role="alert" data-testid="case-submit-error">
                {error}
              </p>
            ) : null}
            <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                data-testid="case-cancel"
                disabled={submitting}
                onClick={onCancel}
              >
                {APPLY_CANCEL}
              </Button>
              <Button
                type="button"
                data-testid="case-confirm"
                disabled={submitting || editing !== null || !canSubmit}
                onClick={onConfirm}
              >
                {APPLY_CONFIRM}
              </Button>
            </div>
          </div>
        </DialogPopup>
      </DialogPortal>
    </Dialog>
  );
}
