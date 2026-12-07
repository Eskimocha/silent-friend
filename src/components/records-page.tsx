"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Column } from "@/components/column";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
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
  EXPORT_IMAGE,
  EXPORT_IMAGE_FAILED,
  EXPORT_IMAGE_NAME,
  EXPORT_MD,
  EXPORT_MD_NAME,
  EXPORT_NEED_SELECTION,
  EXPORT_NOTE,
  EXPORT_SHARE_IMAGE,
  EXPORT_SHARE_MD,
  FEEDBACK_EMPTY,
  FEEDBACK_TITLE,
  OPENING,
  RECORD_FEELING_PREFIX,
  RECORD_VERDICT_ACCURATE,
  RECORD_VERDICT_UNSUITABLE,
  RECORDS_COUNT,
  RECORDS_EMPTY,
  RECORDS_PAGE_TITLE,
  RECORDS_TITLE,
  SELECT_ALL,
} from "@/lib/copy";
import { Dialog, DialogPopup, DialogPortal, DialogTitle } from "@/components/ui/dialog";
import { deidentify } from "@/lib/deidentify";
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

type CardLine = { text: string; size: number; bold: boolean; color: string; gap: number };

async function exportImage(entries: Entry[]): Promise<Blob | null> {
  const canvas = renderEntriesImageCanvas(entries);
  if (!canvas) return null;
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

/** 把勾选的记录画成一张长图，奶油底，方便发到别的平台。 */
function renderEntriesImageCanvas(entries: Entry[]): HTMLCanvasElement | null {
  const ordered = [...entries].sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  const width = 1080;
  const padding = 64;
  const textWidth = width - padding * 2;
  const measure = document.createElement("canvas").getContext("2d");
  if (!measure) return null;
  const font = (size: number, bold: boolean) =>
    `${bold ? "600 " : ""}${size}px "PingFang SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif`;
  const wrap = (text: string, size: number, bold: boolean): string[] => {
    measure.font = font(size, bold);
    const lines: string[] = [];
    for (const raw of text.split("\n")) {
      let line = "";
      for (const char of raw) {
        if (line && measure.measureText(line + char).width > textWidth) {
          lines.push(line);
          line = char;
        } else {
          line += char;
        }
      }
      lines.push(line);
    }
    return lines;
  };
  const ink = "#3d3629";
  const soft = "#8a7f68";
  const lines: CardLine[] = [
    { text: "寂静的朋友 · 记录", size: 44, bold: true, color: ink, gap: 10 },
    { text: `共 ${ordered.length} 条 · 已自动脱敏，分享前请再看一遍`, size: 26, bold: false, color: soft, gap: 34 },
  ];
  for (const entry of ordered) {
    lines.push({ text: formatRecordTime(entry.createdAt), size: 26, bold: true, color: soft, gap: 14 });
    for (const line of wrap(deidentify(entry.userText), 32, false)) {
      lines.push({ text: line, size: 32, bold: false, color: ink, gap: 6 });
    }
    lines.push({ text: "", size: 18, bold: false, color: ink, gap: 0 });
    for (const line of wrap(deidentify(entry.replyText), 30, false)) {
      lines.push({ text: line, size: 30, bold: false, color: "#5c6b52", gap: 6 });
    }
    const marks: string[] = [];
    if (entry.verdict) marks.push(entry.verdict === "accurate" ? RECORD_VERDICT_ACCURATE : RECORD_VERDICT_UNSUITABLE);
    if (entry.trueFeeling) marks.push(`${RECORD_FEELING_PREFIX}${deidentify(entry.trueFeeling)}`);
    for (const mark of marks) {
      for (const line of wrap(mark, 26, false)) {
        lines.push({ text: line, size: 26, bold: false, color: soft, gap: 6 });
      }
    }
    lines.push({ text: "", size: 30, bold: false, color: ink, gap: 0 });
  }
  const lineHeight = (line: CardLine) => Math.round(line.size * 1.5) + line.gap;
  const height = padding * 2 + lines.reduce((sum, line) => sum + lineHeight(line), 0);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#faf6ee";
  ctx.fillRect(0, 0, width, height);
  let y = padding;
  for (const line of lines) {
    if (line.text) {
      ctx.font = font(line.size, line.bold);
      ctx.fillStyle = line.color;
      ctx.fillText(line.text, padding, y + line.size);
    }
    y += lineHeight(line);
  }
  return canvas;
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

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const rows = await listEntries();
        if (!cancel) setEntries(rows);
        const learned = await loadLearnedExamples();
        if (!cancel) setExamples(learned);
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

  async function exportPng() {
    if (chosen.length === 0 || exportBusy) return;
    setExportError(null);
    setExportBusy(true);
    try {
      const blob = await exportImage(chosen);
      if (!blob) {
        setExportError(EXPORT_IMAGE_FAILED);
        return;
      }
      await deliverExportBlob(blob, EXPORT_IMAGE_NAME, EXPORT_SHARE_IMAGE);
    } catch (error) {
      setExportError(`${EXPORT_FAILED}${formatExportFailure(error)}`);
    } finally {
      setExportBusy(false);
    }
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
            <p className="text-sm leading-6 text-muted-foreground">{EXPORT_NOTE}</p>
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
                data-testid="export-image"
                className="h-10 w-full"
                disabled={chosen.length === 0 || exportBusy}
                title={chosen.length === 0 ? EXPORT_NEED_SELECTION : undefined}
                onClick={() => void exportPng()}
              >
                {EXPORT_IMAGE}
              </Button>
              {exportError ? (
                <p className="text-sm leading-6 text-destructive" role="alert" data-testid="export-error">
                  {exportError}
                </p>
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
                <span className="whitespace-pre-wrap leading-7">{entry.userText}</span>
                <span className="whitespace-pre-wrap text-sm leading-6 text-muted-foreground">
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
                      <span data-testid={`feeling-mark-${entry.id}`}>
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
              <p className="text-sm leading-6 break-words text-muted-foreground">{editing?.text}</p>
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
