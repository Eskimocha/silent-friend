"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Column } from "@/components/column";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { CaseApplyDialog } from "@/components/case-apply-dialog";
import {
  APPLY_ALL_DUPLICATE,
  APPLY_APPROVED,
  APPLY_CASE,
  APPLY_DUPLICATE_INTRO,
  APPLY_EMPTY,
  APPLY_NEED_SELECTION,
  APPLY_NOT_SENT,
  APPLY_PENDING,
  APPLY_PRIVACY_WAIT,
  APPLY_REJECTED,
  BACK_HOME,
  CLEAR_SELECTION,
  COLLAPSE,
  DB_ERROR,
  EDIT_CANCEL,
  EDIT_FEELING_LABEL,
  EDIT_SAVE,
  EDIT_TITLE,
  EXAMPLE_EDIT,
  EXAMPLE_FROM_IMPORT,
  EXPAND_ALL,
  EXPORT_FAILED,
  EXPORT_MD,
  EXPORT_MD_NAME,
  EXPORT_NEED_SELECTION,
  EXPORT_NOTE,
  EXPORT_SHARE_MD,
  FEEDBACK_EMPTY,
  FEEDBACK_TITLE,
  OPENING,
  PRIVACY_LINK,
  RECORD_FEELING_PREFIX,
  RECORD_TIME,
  RECORD_VERDICT_ACCURATE,
  RECORD_VERDICT_UNSUITABLE,
  RECORDS_COUNT,
  RECORDS_EMPTY,
  RECORDS_PAGE_TITLE,
  RECORDS_TITLE,
  SELECT_ALL,
} from "@/lib/copy";
import { Dialog, DialogPopup, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { fetchCaseStatuses, submitCase } from "@/lib/case-api";
import { caseApplicationsFor, ensurePenName, refreshCaseStatuses, rememberCaseApplication } from "@/lib/case-local";
import { caseSharePrivacyReady } from "@/lib/case-share/privacy";
import {
  buildCasePreview,
  refreshCasePreview,
  submitBodyFromPreview,
  type CasePreview,
} from "@/lib/case-share/preview";
import type { CaseSegment, CaseStatus, DuplicateSkip } from "@/lib/case-share/types";
import { getCurrentTemplateId, getTemplate, type LocalCaseApplication } from "@/lib/db";
import type { Entry } from "@/lib/entry";
import { learnFromFeedback, replyEmotion, type ExampleRecord } from "@/lib/examples";
import { buildExportMarkdown, formatRecordTime } from "@/lib/export-md";
import { deliverExportBlob, formatExportFailure } from "@/lib/export-share";
import {
  listEntries,
  loadLearnedExamples,
  persistUnsuitableFeeling,
  setEntryFeedback,
} from "@/lib/records";

function caseStatusCopy(status: CaseStatus): string {
  if (status === "pending_review") return APPLY_PENDING;
  if (status === "approved") return APPLY_APPROVED;
  return APPLY_REJECTED;
}

function duplicateNotice(duplicates: readonly DuplicateSkip[]): string {
  if (duplicates.length === 0) return "";
  const lines = duplicates.map(
    (item) => `${RECORD_TIME} ${formatRecordTime(item.writtenAt)}：${item.text}`,
  );
  return `${APPLY_DUPLICATE_INTRO}${lines.join(" ")}`;
}

/** 已反馈列表里的一行：带反馈的记录，或不属于任何记录的导入示例。 */
type FeedbackItem =
  | { kind: "entry"; key: string; id: number; text: string; emotion: string; note: string; entry: Entry }
  | { kind: "import"; key: string; id: number; text: string; emotion: string; note: string; example: ExampleRecord };

/** 已反馈记录默认只显示最近这些条，其余折叠。 */
const FEEDBACK_PAGE_SIZE = 10;
/** 所有记录每次渲染这些条，滚到底部附近再渲染下一批。 */
const RECORDS_PAGE_SIZE = 30;

export function RecordsPage() {
  const [ready, setReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [examples, setExamples] = useState<ExampleRecord[]>([]);
  const [editing, setEditing] = useState<FeedbackItem | null>(null);
  const [editFeeling, setEditFeeling] = useState("");
  const [editSaving, setEditSaving] = useState(false);
  const [feedbackExpanded, setFeedbackExpanded] = useState(false);
  const [visibleCount, setVisibleCount] = useState(RECORDS_PAGE_SIZE);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [templateName, setTemplateName] = useState("");
  const [templateSummary, setTemplateSummary] = useState("");
  const [penName, setPenName] = useState<string | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [applyPreview, setApplyPreview] = useState<CasePreview | null>(null);
  const [applyNonce, setApplyNonce] = useState("");
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applyDuplicates, setApplyDuplicates] = useState<DuplicateSkip[]>([]);
  const [applyNotice, setApplyNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [applications, setApplications] = useState<LocalCaseApplication[]>([]);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const rows = await listEntries();
        if (!cancel) setEntries(rows);
        const learned = await loadLearnedExamples();
        if (!cancel) setExamples(learned);
        const currentId = await getCurrentTemplateId();
        if (!cancel) setTemplateId(currentId);
        if (currentId) {
          const stored = await getTemplate(currentId);
          if (!cancel && stored) {
            setTemplateName(stored.package.name);
            setTemplateSummary(stored.package.summary ?? stored.summary ?? "");
          }
          let local = await caseApplicationsFor(currentId);
          if (!cancel) setApplications(local);
          const remote = await fetchCaseStatuses(local.map((row) => row.id));
          if (remote) {
            local = await refreshCaseStatuses(currentId, remote);
            if (!cancel) setApplications(local);
          }
        }
      } catch {
        if (!cancel) setDbError(DB_ERROR);
      }
      if (!cancel) setReady(true);
    })();
    return () => {
      cancel = true;
    };
  }, []);

  const chosen = useMemo(() => entries.filter((entry) => selected.has(entry.id)), [entries, selected]);

  function toggle(id: number) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function exportMarkdown() {
    if (chosen.length === 0 || exportBusy) return;
    setExportError(null);
    setExportBusy(true);
    try {
      const markdown = buildExportMarkdown(chosen);
      const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
      await deliverExportBlob(blob, EXPORT_MD_NAME, EXPORT_SHARE_MD);
    } catch (error) {
      setExportError(`${EXPORT_FAILED}${formatExportFailure(error)}`);
    } finally {
      setExportBusy(false);
    }
  }

  async function openApply() {
    if (chosen.length === 0 || exportBusy || submitting) return;
    setApplyError(null);
    if (!caseSharePrivacyReady()) {
      setApplyNotice(APPLY_PRIVACY_WAIT);
      return;
    }
    if (!templateId || !templateName) return;
    const name = await ensurePenName();
    setPenName(name);
    const preview = buildCasePreview(chosen, {
      id: templateId,
      name: templateName,
      summary: templateSummary,
    });
    if (!preview.canSubmit) {
      setApplyOpen(false);
      setApplyPreview(null);
      setApplyNotice(APPLY_EMPTY);
      return;
    }
    setApplyNotice(null);
    setApplyDuplicates([]);
    setApplyPreview(preview);
    setApplyNonce(crypto.randomUUID());
    setApplyOpen(true);
  }

  function closeApply() {
    if (submitting) return;
    setApplyOpen(false);
    setApplyError(null);
    setApplyDuplicates([]);
  }

  function replaceApplySegments(segments: CaseSegment[]) {
    setApplyPreview((current) => {
      if (!current) return current;
      return refreshCasePreview(current, segments, { name: templateName, summary: templateSummary });
    });
  }

  async function confirmApply() {
    if (submitting || !applyPreview || !penName || !templateId || !applyPreview.canSubmit) return;
    setSubmitting(true);
    setApplyError(null);
    const result = await submitCase(
      submitBodyFromPreview({
        penName,
        templateId,
        templateName,
        templateSummary,
        segments: applyPreview.segments,
        clientNonce: applyNonce,
      }),
    );
    setSubmitting(false);
    if (!result.ok) {
      setApplyError(APPLY_NOT_SENT);
      return;
    }
    const skipped = duplicateNotice(result.duplicates);
    if (result.items.length === 0) {
      setApplyDuplicates(result.duplicates);
      setApplyError(skipped ? `${APPLY_ALL_DUPLICATE} ${skipped}` : APPLY_ALL_DUPLICATE);
      return;
    }
    const submittedAt = Date.now();
    for (const item of result.items) {
      await rememberCaseApplication({
        id: item.id,
        templateId,
        status: item.status,
        submittedAt,
      });
    }
    setApplications(await caseApplicationsFor(templateId));
    setSelected(new Set());
    setApplyOpen(false);
    setApplyPreview(null);
    setApplyDuplicates([]);
    setApplyNotice(skipped ? `${APPLY_PENDING}${skipped}` : APPLY_PENDING);
  }

  // 已反馈记录：每条带反馈的记录都列出来；箭头情绪一律是模型当时识别出来的词；
  // 已导入的示例里没有对应记录的也列上（只展示，情绪是它的导入词）
  const feedbackItems = useMemo<FeedbackItem[]>(() => {
    const withVerdict = entries.filter((entry) => entry.verdict);
    const items: FeedbackItem[] = withVerdict.map((entry) => {
      const emotion = replyEmotion(entry.replyText) ?? "？";
      const marks = [entry.verdict === "accurate" ? RECORD_VERDICT_ACCURATE : RECORD_VERDICT_UNSUITABLE];
      if (entry.trueFeeling) marks.push(`${RECORD_FEELING_PREFIX}${entry.trueFeeling}`);
      return { kind: "entry", key: `entry-${entry.id}`, id: entry.id, text: entry.userText, emotion, note: marks.join(" · "), entry };
    });
    const entryTexts = new Set(withVerdict.map((entry) => entry.userText.trim()));
    for (const example of examples) {
      if (example.source === "import" && !entryTexts.has(example.text)) {
        items.push({
          kind: "import",
          key: `import-${example.id}`,
          id: example.id,
          text: example.text,
          emotion: example.emotion,
          note: EXAMPLE_FROM_IMPORT,
          example,
        });
      }
    }
    return items;
  }, [entries, examples]);

  const shownFeedback = feedbackExpanded ? feedbackItems : feedbackItems.slice(0, FEEDBACK_PAGE_SIZE);
  const visibleEntries = entries.slice(0, visibleCount);
  const hasMore = visibleCount < entries.length;

  // 所有记录分批：哨兵进入视口附近就再多渲染一批，直到没有更多。
  // 节点放进 state 再观察：这个页面流式提交时 ref 挂在 passive effect 之后，直接读 ref.current 会拿到 null。
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!sentinel || !hasMore) return;
    const observer = new IntersectionObserver(
      (hits) => {
        if (hits.some((hit) => hit.isIntersecting)) {
          setVisibleCount((count) => count + RECORDS_PAGE_SIZE);
        }
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, hasMore]);

  function openEdit(item: FeedbackItem) {
    if (item.kind !== "entry") return;
    setEditing(item);
    setEditFeeling(item.entry.trueFeeling ?? "");
  }

  async function saveEdit() {
    if (!editing || editing.kind !== "entry") return;
    const feeling = editFeeling.trim() || null;
    setEditSaving(true);
    try {
      await setEntryFeedback(editing.entry.id, editing.entry.verdict, feeling);
      let corrected: string | null = null;
      if (editing.entry.verdict === "unsuitable" && feeling) {
        try {
          corrected = await persistUnsuitableFeeling(editing.entry.id, feeling);
        } catch {
          corrected = null;
        }
      }
      try {
        // 与主屏反馈同一套学习规则：准确配模型词，纠正配本机抽出的感受词
        await learnFromFeedback(
          { ...editing.entry, trueFeeling: feeling, correctedEmotion: corrected },
          editing.entry.verdict,
          feeling,
        );
      } catch {
        // 学不进示例不影响这次修改本身
      }
      setEntries(await listEntries());
      setExamples(await loadLearnedExamples());
      setEditing(null);
    } finally {
      setEditSaving(false);
    }
  }

  if (!ready) {
    return (
      <Column>
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-tight">{RECORDS_PAGE_TITLE}</h1>
        <p>{OPENING}</p>
      </Column>
    );
  }

  if (dbError) {
    return (
      <Column>
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-tight">{RECORDS_PAGE_TITLE}</h1>
        <p role="alert">{dbError}</p>
      </Column>
    );
  }

  return (
    <Column>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-tight">{RECORDS_PAGE_TITLE}</h1>
        <Link href="/" className="text-sm underline-offset-4 hover:underline" data-testid="back-home">
          {BACK_HOME}
        </Link>
      </div>

      {entries.length === 0 ? (
        <p data-testid="records-empty">{RECORDS_EMPTY}</p>
      ) : null}

      <section className="flex flex-col gap-3" aria-label={FEEDBACK_TITLE}>
        <h2 className="text-base font-medium" data-testid="feedback-title">
          {FEEDBACK_TITLE}
        </h2>
        {feedbackItems.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="feedback-empty">
            {FEEDBACK_EMPTY}
          </p>
        ) : (
          <div className="flex flex-col gap-2">
            <ul className="flex flex-col gap-2" data-testid="feedback-list">
              {shownFeedback.map((item) => (
                <li
                  key={item.key}
                  data-testid={`feedback-${item.id}`}
                  className="flex items-baseline justify-between gap-3 rounded-lg border border-border bg-card p-3"
                >
                  <span className="min-w-0 flex-1 text-sm leading-6 break-words">
                    {item.text}
                    <span className="text-muted-foreground">{` → ${item.emotion} · ${item.note}`}</span>
                  </span>
                  {item.kind === "entry" ? (
                    <Button
                      type="button"
                      variant="ghost"
                      className="h-8 shrink-0 px-2"
                      data-testid={`feedback-edit-${item.id}`}
                      onClick={() => openEdit(item)}
                    >
                      {EXAMPLE_EDIT}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
            {feedbackItems.length > FEEDBACK_PAGE_SIZE ? (
              <Button
                type="button"
                variant="ghost"
                className="h-8 self-start px-2"
                data-testid="feedback-toggle"
                onClick={() => setFeedbackExpanded((expanded) => !expanded)}
              >
                {feedbackExpanded ? COLLAPSE : EXPAND_ALL}
              </Button>
            ) : null}
          </div>
        )}
      </section>

      {entries.length === 0 ? null : (
        <section className="flex flex-col gap-4" aria-label={RECORDS_TITLE}>
          <h2 className="text-base font-medium" data-testid="records-list-title">
            {RECORDS_TITLE}
          </h2>
          <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <p className="text-sm">{RECORDS_COUNT(entries.length)}</p>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  className="h-8 px-2"
                  data-testid="select-all"
                  onClick={() => setSelected(new Set(entries.map((entry) => entry.id)))}
                >
                  {SELECT_ALL}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-8 px-2"
                  data-testid="clear-selection"
                  onClick={() => setSelected(new Set())}
                >
                  {CLEAR_SELECTION}
                </Button>
              </div>
            </div>
            <p className="text-sm leading-6 text-muted-foreground">
              {EXPORT_NOTE}{" "}
              <Link href="/privacy" className="underline-offset-4 hover:underline">
                {PRIVACY_LINK}
              </Link>
            </p>
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                data-testid="export-md"
                className="h-10 w-full"
                disabled={chosen.length === 0 || exportBusy}
                title={chosen.length === 0 ? EXPORT_NEED_SELECTION : undefined}
                onClick={() => void exportMarkdown()}
              >
                {EXPORT_MD}
              </Button>
              <Button
                type="button"
                variant="outline"
                data-testid="apply-case"
                className="h-10 w-full"
                disabled={chosen.length === 0 || exportBusy || submitting || !caseSharePrivacyReady()}
                title={chosen.length === 0 ? APPLY_NEED_SELECTION : undefined}
                onClick={() => void openApply()}
              >
                {APPLY_CASE}
              </Button>
              {exportError ? (
                <p className="text-sm leading-6 text-destructive" role="alert" data-testid="export-error">
                  {exportError}
                </p>
              ) : null}
              {applyNotice ? (
                <p className="whitespace-pre-wrap text-sm leading-6" data-testid="apply-notice">
                  {applyNotice}
                </p>
              ) : null}
              {applications.length > 0 ? (
                <ul className="flex flex-col gap-1" data-testid="case-status-list">
                  {applications.map((row) => (
                    <li key={row.id} className="text-sm leading-6" data-testid={`case-status-${row.status}`}>
                      {formatRecordTime(row.submittedAt)} {caseStatusCopy(row.status)}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-4">
            {visibleEntries.map((entry) => (
              <label
                key={entry.id}
                data-testid={`record-card-${entry.id}`}
                className="flex cursor-pointer flex-col gap-2 rounded-lg border border-border bg-card p-4"
              >
                <span className="flex items-center gap-2 text-sm text-muted-foreground">
                  <input
                    type="checkbox"
                    data-testid={`select-${entry.id}`}
                    checked={selected.has(entry.id)}
                    onChange={() => toggle(entry.id)}
                    className="size-4 accent-foreground"
                  />
                  {formatRecordTime(entry.createdAt)}
                </span>
                <span className="font-body whitespace-pre-wrap leading-7">{entry.userText}</span>
                <span className="font-body whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
                  {entry.replyText}
                </span>
                {entry.verdict || entry.trueFeeling ? (
                  <span className="flex flex-col gap-1 text-sm text-muted-foreground">
                    {entry.verdict ? (
                      <span data-testid={`verdict-mark-${entry.id}`}>
                        {entry.verdict === "accurate" ? RECORD_VERDICT_ACCURATE : RECORD_VERDICT_UNSUITABLE}
                      </span>
                    ) : null}
                    {entry.trueFeeling ? (
                      <span className="font-body" data-testid={`feeling-mark-${entry.id}`}>
                        {RECORD_FEELING_PREFIX}
                        {entry.trueFeeling}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </label>
            ))}
            {hasMore ? <div ref={setSentinel} data-testid="records-sentinel" aria-hidden="true" /> : null}
          </div>
        </section>
      )}

      <CaseApplyDialog
        key={applyNonce}
        open={applyOpen}
        penName={penName ?? ""}
        templateName={templateName}
        segments={applyPreview?.segments ?? []}
        duplicates={applyDuplicates}
        unrelated={applyPreview?.fit === "unrelated"}
        submitting={submitting}
        canSubmit={applyPreview?.canSubmit === true}
        error={applyError}
        onCancel={closeApply}
        onConfirm={() => void confirmApply()}
        onSegmentsChange={replaceApplySegments}
      />

      <Dialog
        open={editing !== null}
        onOpenChange={(next) => {
          if (!next) setEditing(null);
        }}
      >
        <DialogPortal>
          <DialogPopup data-testid="feedback-edit-dialog">
            <div className="flex flex-col gap-4">
              <DialogTitle>{EDIT_TITLE}</DialogTitle>
              <p className="font-body text-sm leading-6 break-words text-muted-foreground">{editing?.text}</p>
              <label className="flex flex-col gap-1 text-sm">
                {EDIT_FEELING_LABEL}
                <Textarea
                  data-testid="edit-feeling"
                  value={editFeeling}
                  className="min-h-20 text-base leading-7 md:text-base"
                  onChange={(event) => setEditFeeling(event.target.value)}
                />
              </label>
              <div className="flex justify-end gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  data-testid="edit-cancel"
                  onClick={() => setEditing(null)}
                >
                  {EDIT_CANCEL}
                </Button>
                <Button
                  type="button"
                  data-testid="edit-save"
                  disabled={editSaving}
                  onClick={() => void saveEdit()}
                >
                  {EDIT_SAVE}
                </Button>
              </div>
            </div>
          </DialogPopup>
        </DialogPortal>
      </Dialog>
    </Column>
  );
}
