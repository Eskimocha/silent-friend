"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CaseShareEntry } from "@/components/case-share-entry";
import { CaseShareScreen } from "@/components/case-share-screen";
import { CelebrationDialog } from "@/components/celebration-dialog";
import { Column } from "@/components/column";
import { RhythmScreen } from "@/components/rhythm-screen";
import { TreeHollow } from "@/components/tree-hollow";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  builtinCatalogItem,
  chooseCatalogItem,
  loadCatalog,
  type CatalogItem,
} from "@/lib/catalog";
import {
  APP_TITLE,
  DB_ERROR,
  DOWNLOAD_ERROR,
  DOWNLOADING,
  INDEX_ERROR,
  NEED_TEMPLATE,
  NO_TEMPLATE,
  OPENING,
  MODEL_CACHED,
  MODEL_ERROR,
  MODEL_FETCHING,
  MODEL_THINKING,
  PREPARING,
  RECORD_EMPTY_HINT,
  RECORD_EMPTY_TITLE,
  REPLY_LABEL,
  SETTINGS_LINK,
  SWITCH_TEMPLATE,
  TEMPLATE_PREFIX,
  USER_WROTE,
  WRITE,
} from "@/lib/copy";
import { canSubmit, codePointLength, trimEntryText, type Entry, type Verdict } from "@/lib/entry";
import { visibleRecordMode } from "@/lib/record-state";
import { learnFromFeedback, replyEmotion } from "@/lib/examples";
import { resolveFeedbackEmotions } from "@/lib/feeling-infer";
import type { RhythmLineInput } from "@/lib/rhythm-lines";
import { replyVerb } from "@/lib/reply";
import {
  backfillFeelingInfer,
  listEntries,
  loadLocalSession,
  persistUnsuitableFeeling,
  setEntryFeedback,
} from "@/lib/records";
import { markSession } from "@/lib/session";
import { takeIntroForOpen } from "@/lib/intro-library";
import {
  placeholderContinue,
  placeholderEmpty,
  recordIntroOrOverride,
  templateName,
  templateSummary,
} from "@/lib/slots";
import { formatUnknownError } from "@/lib/format-error";
import { LocalModelUnavailable } from "@/lib/refine";
import {
  DRAFT_KEY,
  PENDING_WRITE_KEY,
  WRITE_ACTIVE_KEY,
  getWriteReloadDetail,
} from "@/lib/pending-write";
import { setRefineStatusListener } from "@/lib/refine-status";
import { submitEntry } from "@/lib/submit";
import type { Template } from "@/lib/template";
import { prepareNativeKeyboard, scrollFieldIntoView } from "@/lib/keyboard.native";
import {
  listenRecordReminderActions,
  syncNativeRecordReminder,
} from "@/lib/record-reminder.native";

if (typeof window !== "undefined") {
  markSession();
}

function readStoredDraft(): string {
  try {
    return sessionStorage.getItem(DRAFT_KEY) ?? "";
  } catch {
    return "";
  }
}

function writeStoredDraft(value: string) {
  try {
    if (value) sessionStorage.setItem(DRAFT_KEY, value);
    else sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    // 写不进草稿缓存不影响当前输入。
  }
}

export function RecordPage() {
  const [ready, setReady] = useState(false);
  const [dbError, setDbError] = useState<string | null>(null);
  const [template, setTemplate] = useState<Template | null>(null);
  const [entry, setEntry] = useState<Entry | null>(null);
  const [items, setItems] = useState<CatalogItem[]>([builtinCatalogItem()]);
  const [panelOpen, setPanelOpen] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  // Capacitor 真机重挂时立刻从 sessionStorage 找回草稿，避免先空再恢复闪一下。
  const [draft, setDraft] = useState(readStoredDraft);
  const [savingText, setSavingText] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const [replyStatus, setReplyStatus] = useState(MODEL_THINKING);
  const [keptText, setKeptText] = useState<string | null>(null);
  const [stats, setStats] = useState({ records: 0, feedbacks: 0 });
  const [rhythmEntries, setRhythmEntries] = useState<RhythmLineInput[]>([]);
  const [rhythmOpen, setRhythmOpen] = useState(false);
  const [casesOpen, setCasesOpen] = useState(false);
  const [keyboardPad, setKeyboardPad] = useState(0);
  const [composeHeight, setComposeHeight] = useState(0);
  const [writeErrorDetail, setWriteErrorDetail] = useState<string | null>(null);
  const [introText, setIntroText] = useState<string | null>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);
  const composeRef = useRef<HTMLDivElement>(null);
  const templateRef = useRef<Template | null>(null);
  /** 同步标记：点「写下」后立刻 true，早于 React 重渲染，进度回调才能进 UI。 */
  const writingRef = useRef(false);
  const draftTouchedRef = useRef(false);
  templateRef.current = template;

  useEffect(() => {
    let stop: (() => void) | undefined;
    void prepareNativeKeyboard((height) => {
      setKeyboardPad(height > 0 ? height : 0);
      if (height > 0) {
        window.requestAnimationFrame(() => {
          if (composeRef.current) setComposeHeight(composeRef.current.offsetHeight);
          scrollFieldIntoView(composeRef.current);
        });
      }
    }).then((remove) => {
      stop = remove;
    });
    return () => stop?.();
  }, []);

  useEffect(() => {
    if (keyboardPad <= 0 || !composeRef.current) return;
    setComposeHeight(composeRef.current.offsetHeight);
  }, [keyboardPad, draft, writeError, writeErrorDetail, savingText]);

  useEffect(() => {
    // 仅「写下」进行中接收模型进度；首启绝不 preload，故首屏无进度 setState。
    setRefineStatusListener((message) => {
      if (writingRef.current) setReplyStatus(message);
    });
    return () => setRefineStatusListener(null);
  }, []);

  // 不在首启 / template effect 里 preload 模型：~500MB 下载易把 iOS WebView 打崩。
  // 模型只在用户点「写下」时由 submitEntry → refineLocal 按需加载（iOS 原生 → LocalLlm；浏览器 → ORT）。

  // 不在首启 / template effect 里 sync 提醒。失焦同步，但「写下」导致的 blur 必须跳过。

  useEffect(() => {
    let active = true;
    let stop: (() => void) | undefined;
    // 推迟挂通知监听，避免 WebView 刚 loaded 就打 LocalNotifications 桥。
    const timer = window.setTimeout(() => {
      void listenRecordReminderActions(
        () => templateRef.current?.recordReminder,
        () => templateRef.current,
      ).then((remove) => {
        if (!active) {
          remove();
          return;
        }
        stop = remove;
      });
    }, 15000);
    return () => {
      active = false;
      window.clearTimeout(timer);
      stop?.();
    };
  }, []);

  useEffect(() => {
    // 清掉历史 pending；WRITE_ACTIVE 表示写下中途 WebView 重载——必须 MODEL_ERROR+detail。
    let legacyPending: string | null = null;
    let writeActive: string | null = null;
    try {
      legacyPending = sessionStorage.getItem(PENDING_WRITE_KEY);
      sessionStorage.removeItem(PENDING_WRITE_KEY);
      writeActive = sessionStorage.getItem(WRITE_ACTIVE_KEY);
      sessionStorage.removeItem(WRITE_ACTIVE_KEY);
    } catch {
      legacyPending = null;
      writeActive = null;
    }
    queueMicrotask(() => {
      if (draftTouchedRef.current) return;
      const fromActive = writeActive?.trim() ? writeActive : null;
      const fromLegacy = legacyPending?.trim() ? legacyPending : null;
      const savedDraft = fromActive ?? fromLegacy ?? readStoredDraft();
      if (savedDraft) {
        setDraft(savedDraft);
        writeStoredDraft(savedDraft);
        setKeptText(savedDraft);
      }
      if (fromActive) {
        // 真实失败：页面在下载后/装载/推理时被杀并重载，不能静默回主屏。
        setWriteError(MODEL_ERROR);
        setWriteErrorDetail(getWriteReloadDetail());
      } else {
        setWriteError(null);
        setWriteErrorDetail(null);
      }
    });
  }, []);

  useEffect(() => {
    let hidden = document.visibilityState === "hidden";
    const onVisible = () => {
      if (document.visibilityState === "hidden") {
        hidden = true;
        return;
      }
      if (!hidden) return;
      hidden = false;
      const current = templateRef.current;
      if (!current) return;
      setIntroText(takeIntroForOpen(current, { resume: true }));
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, []);

  useEffect(() => {
    let cancel = false;
    (async () => {
      try {
        const session = await loadLocalSession();
        if (cancel) return;
        setTemplate(session.template);
        setIntroText(session.template ? takeIntroForOpen(session.template) : null);
        setEntry(session.entry);
        setPanelOpen(session.template === null);
        await refreshTree();
      } catch {
        if (!cancel) setDbError(DB_ERROR);
      }
      if (!cancel) setReady(true);
      try {
        const catalog = await loadCatalog();
        if (cancel) return;
        setItems(catalog.items);
        setCatalogError(catalog.error);
      } catch {
        if (!cancel) setCatalogError(INDEX_ERROR);
      }
    })();
    return () => {
      cancel = true;
    };
  }, []);

  const trimmed = trimEntryText(draft);
  const trimmedLength = codePointLength(trimmed);
  const mode = visibleRecordMode({
    saving: savingText !== null,
    loadingTemplate,
    hasTemplate: template !== null,
    latestKind: savingText ? null : (entry?.kind ?? null),
    hasDraft: canSubmit(draft),
  });
  const shownUserText = savingText ?? keptText ?? entry?.userText ?? null;
  const placeholder = template
    ? entry || savingText
      ? placeholderContinue(template)
      : placeholderEmpty(template)
    : "";

  async function refreshTree() {
    let all = await listEntries();
    // 历史「不合适 + 真实感受」若缺纠正词，打开/刷新时补推理（未就绪走队列）。
    await backfillFeelingInfer(all);
    all = await listEntries();
    setStats({
      records: all.length,
      feedbacks: all.filter((item) => item.verdict !== null && item.verdict !== undefined).length,
    });
    setRhythmEntries(
      all
        .slice()
        .reverse()
        .map((item) => ({
          emotion: item.kind === "restatement" ? replyEmotion(item.replyText) : null,
          hasFeedback: item.verdict !== null && item.verdict !== undefined,
          feedbackEmotions:
            item.verdict === "unsuitable" && item.trueFeeling
              ? resolveFeedbackEmotions(item.trueFeeling, item.correctedEmotion)
              : null,
        })),
    );
  }

  async function refreshCatalog() {
    try {
      const catalog = await loadCatalog();
      setItems(catalog.items);
      setCatalogError(catalog.error);
    } catch {
      setCatalogError(INDEX_ERROR);
    }
  }

  async function onTogglePanel() {
    if (!template) {
      setPanelOpen(true);
      await refreshCatalog();
      return;
    }
    const next = !panelOpen;
    setPanelOpen(next);
    if (next) await refreshCatalog();
  }

  async function onSelect(item: CatalogItem) {
    setDownloadError(null);
    const result = await chooseCatalogItem(item, {
      onDownloadStart: () => setLoadingTemplate(true),
    });
    setLoadingTemplate(false);
    if (!result.ok) {
      setDownloadError(result.message || DOWNLOAD_ERROR);
      return;
    }
    const session = await loadLocalSession();
    setTemplate(session.template);
    setIntroText((current) => current ?? (session.template ? takeIntroForOpen(session.template) : null));
    setEntry(session.entry);
    setDraft("");
    writeStoredDraft("");
    draftTouchedRef.current = false;
    setSavingText(null);
    setCelebrate(false);
    setWriteError(null);
    setPanelOpen(false);
    // 换模板后才允许 cancel/排程；仍避开输入焦点（此时焦点在按钮上）。
    void syncNativeRecordReminder(
      session.template?.recordReminder,
      undefined,
      undefined,
      {
        force: true,
        allowCancel: true,
      },
      session.template,
    );
  }

  function updateDraft(value: string) {
    draftTouchedRef.current = true;
    setDraft(value);
    writeStoredDraft(value);
    if (writeError) setWriteError(null);
    if (writeErrorDetail) setWriteErrorDetail(null);
  }

  function onDraftBlur() {
    // 「写下」会 disabled textarea 并触发 blur；此时绝不能跑提醒 sync（权限框/schedule 会卡住写下）。
    if (writingRef.current) return;
    void syncNativeRecordReminder(
      templateRef.current?.recordReminder,
      undefined,
      undefined,
      {},
      templateRef.current,
    );
  }

  async function onWrite() {
    if (!template || savingText !== null || writingRef.current || !canSubmit(draft)) return;
    const text = trimEntryText(draft);
    // 先立旗再改 UI：随后 disabled 引起的 blur 才能被 onDraftBlur 跳过；进度回调才能进状态行。
    writingRef.current = true;
    setDraft("");
    // 书写中保留 DRAFT_KEY；WRITE_ACTIVE 用于检测 WebView 杀进程后的重载。
    writeStoredDraft(text);
    try {
      sessionStorage.removeItem(PENDING_WRITE_KEY);
      sessionStorage.setItem(WRITE_ACTIVE_KEY, text);
    } catch {
      // 忽略
    }
    setWriteError(null);
    setWriteErrorDetail(null);
    setCelebrate(false);
    setKeptText(text);
    setReplyStatus(MODEL_FETCHING);
    setSavingText(text);
    try {
      const { browserWeightsAlreadyCached } = await import("@/lib/model-download.browser");
      if (writingRef.current && (await browserWeightsAlreadyCached())) {
        setReplyStatus(MODEL_CACHED);
      }
    } catch {
      // 缓存探测失败时保持下载提示，后续装入仍会更新状态
    }
    try {
      const created = await submitEntry(text);
      try {
        sessionStorage.removeItem(WRITE_ACTIVE_KEY);
      } catch {
        // 忽略
      }
      writeStoredDraft("");
      setEntry(created);
      setSavingText(null);
      setKeptText(null);
      setCelebrate(true);
      await refreshTree();
    } catch (error) {
      console.error("write failed", error);
      try {
        sessionStorage.removeItem(WRITE_ACTIVE_KEY);
      } catch {
        // 忽略
      }
      setSavingText(null);
      setDraft(text);
      writeStoredDraft(text);
      setKeptText(text);
      // 失败只走 MODEL_ERROR + detail（含完整 ERROR_MESSAGE，勿截在 becau…）。
      const detail =
        error instanceof LocalModelUnavailable
          ? (error.detail ?? error.message)
          : formatUnknownError(error);
      setWriteError(MODEL_ERROR);
      setWriteErrorDetail(detail.slice(0, 400) || "unknown error");
    } finally {
      writingRef.current = false;
    }
  }

  async function onFeedback(verdict: Verdict, trueFeeling: string | null) {
    if (!entry || savingText) return;
    await setEntryFeedback(entry.id, verdict, trueFeeling);
    let corrected: string | null = entry.correctedEmotion ?? null;
    if (verdict === "unsuitable" && trueFeeling?.trim()) {
      try {
        corrected = await persistUnsuitableFeeling(entry.id, trueFeeling);
      } catch {
        corrected = null;
      }
    } else {
      corrected = null;
    }
    try {
      await learnFromFeedback(
        { ...entry, verdict, trueFeeling, correctedEmotion: corrected },
        verdict,
        trueFeeling,
      );
    } catch {
      // 学不进示例不影响这次反馈本身。
    }
    setEntry({ ...entry, verdict, trueFeeling, correctedEmotion: corrected });
    await refreshTree();
  }

  if (!ready) {
    return (
      <Column>
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-tight">{APP_TITLE}</h1>
        <p>{OPENING}</p>
      </Column>
    );
  }

  if (dbError) {
    return (
      <Column>
        <h1 className="font-serif text-[1.75rem] leading-tight tracking-tight">{APP_TITLE}</h1>
        <p role="alert">{dbError}</p>
      </Column>
    );
  }

  const composeDocked = keyboardPad > 0;

  return (
    <Column>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <h1 className="flex min-w-0 items-center gap-2 font-serif text-[1.5rem] leading-tight tracking-tight">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/art/title-mark.svg"
            alt=""
            data-art-slot="title-mark"
            className="h-6 w-auto"
            aria-hidden="true"
          />
          {APP_TITLE}
        </h1>
        <Link
          href="/settings"
          aria-label={SETTINGS_LINK}
          data-testid="settings-gear"
          className="inline-flex size-9 shrink-0 items-center justify-center rounded-lg text-foreground transition-colors hover:bg-muted"
        >
          <SettingsGearIcon />
        </Link>
      </div>

      <section className="flex shrink-0 flex-col gap-2" aria-label="模板" data-state={mode}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <div className="min-w-0 flex-1">
            <p data-testid="template-bar" className="text-sm break-words">
              {template ? `${TEMPLATE_PREFIX}${templateName(template)}` : NO_TEMPLATE}
            </p>
            {template && templateSummary(template) ? (
              <p data-testid="template-summary" className="text-xs break-words text-muted-foreground">
                {templateSummary(template)}
              </p>
            ) : null}
          </div>
          <Button
            type="button"
            variant="ghost"
            className="h-8 px-2 text-sm font-semibold"
            onClick={() => void onTogglePanel()}
          >
            {SWITCH_TEMPLATE}
          </Button>
        </div>

        {!template ? <p data-testid="no-template-hint">{NEED_TEMPLATE}</p> : null}

        {panelOpen ? (
          <div className="flex max-h-[min(28vh,12rem)] flex-col gap-1.5 overflow-y-auto overscroll-contain">
            {items.map((item) => (
              <Button
                key={item.id}
                type="button"
                variant="outline"
                data-testid={`template-card-${item.id}`}
                aria-pressed={template?.id === item.id}
                className="h-auto min-h-9 w-full flex-col items-start gap-0.5 px-3 py-2 text-left whitespace-normal"
                onClick={() => void onSelect(item)}
              >
                <span className="text-sm font-medium">{item.name}</span>
                <span className="text-xs font-normal text-muted-foreground">
                  {item.summary}
                  {item.version}
                </span>
              </Button>
            ))}
          </div>
        ) : null}

        {panelOpen && catalogError ? (
          <p className="text-sm" role="alert" data-testid="catalog-error">
            {catalogError}
          </p>
        ) : null}
        {loadingTemplate ? <p data-testid="downloading">{DOWNLOADING}</p> : null}
        {downloadError ? (
          <p className="text-sm" role="alert" data-testid="download-error">
            {downloadError}
          </p>
        ) : null}
      </section>

      {template ? (
        <section className="flex min-h-0 flex-1 flex-col gap-2" aria-label="记录">
          <button
            type="button"
            className="shrink-0 text-left font-serif text-base leading-6 font-semibold"
            data-testid="record-intro"
            aria-label="开始写下"
            disabled={savingText !== null}
            onClick={() => {
              const field = draftRef.current;
              if (!field || field.disabled) return;
              // 须在点击手势里同步 focus，真机才能唤起键盘。
              field.focus();
              window.requestAnimationFrame(() => scrollFieldIntoView(composeRef.current));
            }}
          >
            {recordIntroOrOverride(template, introText)}
          </button>

          <div className="shrink-0 border-t border-border pt-2">
            <TreeHollow
              records={stats.records}
              feedbacks={stats.feedbacks}
              onOpen={() => {
                setRhythmOpen(true);
                void refreshTree();
              }}
            />
          </div>

          {composeDocked ? (
            <div className="shrink-0" style={{ height: Math.max(composeHeight, 12) }} aria-hidden="true" />
          ) : null}
          <div
            ref={composeRef}
            data-testid="compose-dock"
            className={
              composeDocked
                ? "fixed inset-x-0 z-50 border-t border-border bg-background px-4 pt-2 shadow-[0_-6px_16px_rgba(0,0,0,0.06)]"
                : "flex shrink-0 flex-col gap-2"
            }
            style={
              composeDocked
                ? {
                    bottom: keyboardPad,
                    paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))",
                  }
                : undefined
            }
          >
            <div className={composeDocked ? "mx-auto flex w-full max-w-[560px] flex-col gap-2" : "contents"}>
              <Textarea
                ref={draftRef}
                data-testid="draft"
                value={draft}
                placeholder={placeholder}
                aria-label="记录"
                disabled={savingText !== null}
                className="draft-placeholder font-body min-h-20 resize-y text-base leading-6 md:text-base"
                onChange={(event) => updateDraft(event.target.value)}
                onFocus={() => {
                  window.requestAnimationFrame(() => scrollFieldIntoView(composeRef.current));
                }}
                onBlur={() => onDraftBlur()}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                    event.preventDefault();
                    void onWrite();
                  }
                }}
              />
              {draft.length > 0 && trimmedLength === 0 ? (
                <p className="text-sm text-muted-foreground">去掉首尾空白后没有文字，还不能写下。</p>
              ) : null}
              {trimmedLength > 2000 ? (
                <p className="text-sm text-muted-foreground">超过 2000 字，还不能写下。字仍留在框里。</p>
              ) : null}
              {writeError && !keptText ? (
                <div className="flex flex-col gap-1" role="alert">
                  <p className="text-sm" data-testid="write-error">
                    {writeError}
                  </p>
                  {writeErrorDetail ? (
                    <p className="text-xs leading-5 text-muted-foreground" data-testid="write-error-detail">
                      {writeErrorDetail}
                    </p>
                  ) : null}
                </div>
              ) : null}
              <Button
                type="button"
                data-testid="write-button"
                className="h-11 w-full text-base"
                disabled={savingText !== null || !canSubmit(draft)}
                onClick={() => void onWrite()}
              >
                {WRITE}
              </Button>
            </div>
          </div>

          {/* 记录区：高度随内容，不封顶、不撑满，避免短内容下大块空白 */}
          <div data-testid="record-display" className="shrink-0">
            {shownUserText !== null ? (
              <div className="flex flex-col gap-2 border-t border-border pt-2">
                <div className="flex flex-col gap-0.5">
                  <p className="text-sm font-medium text-muted-foreground">{USER_WROTE}</p>
                  <p data-testid="user-text" className="font-body text-sm leading-6 whitespace-pre-wrap">
                    {shownUserText}
                  </p>
                </div>
                <div className="flex flex-col gap-0.5">
                  {savingText !== null ? (
                    <>
                      <p className="text-sm font-medium text-muted-foreground">{REPLY_LABEL}</p>
                      <p data-testid="reply-status" className="text-sm">
                        {replyStatus || PREPARING}
                        <span className="thinking-dots" aria-hidden="true">
                          <span>.</span>
                          <span>.</span>
                          <span>.</span>
                        </span>
                      </p>
                    </>
                  ) : writeError && keptText ? (
                    <>
                      <p className="text-sm font-medium text-muted-foreground">{REPLY_LABEL}</p>
                      <p className="text-sm leading-6" role="alert" data-testid="reply-status">
                        {writeError}
                      </p>
                      {writeErrorDetail ? (
                        <p className="text-xs leading-5 text-muted-foreground" data-testid="write-error-detail">
                          {writeErrorDetail}
                        </p>
                      ) : null}
                    </>
                  ) : entry?.verdict === "unsuitable" && entry.trueFeeling ? (
                    <div data-testid="feeling-line" className="flex flex-col gap-0.5">
                      <p className="text-sm font-medium text-muted-foreground">
                        你{replyVerb(entry.userText)}
                      </p>
                      <p className="font-body text-sm leading-6 whitespace-pre-wrap">{entry.trueFeeling}</p>
                    </div>
                  ) : entry ? (
                    <>
                      <p className="text-sm font-medium text-muted-foreground">{REPLY_LABEL}</p>
                      <p data-testid="reply-text" className="font-body text-sm leading-6 whitespace-pre-wrap">
                        {entry.replyText}
                      </p>
                    </>
                  ) : null}
                </div>
              </div>
            ) : (
              <div
                className="flex flex-col items-center gap-1.5 rounded-lg border border-dashed border-border px-3 py-3 text-center"
                data-testid="record-empty"
              >
                <p className="text-sm font-medium">{RECORD_EMPTY_TITLE}</p>
                <p className="text-xs leading-5 text-muted-foreground">{RECORD_EMPTY_HINT}</p>
              </div>
            )}
          </div>
          <CaseShareEntry onOpen={() => setCasesOpen(true)} />
        </section>
      ) : null}

      {template ? (
        <CelebrationDialog
          open={celebrate}
          entry={entry}
          template={template}
          onFeedback={onFeedback}
          onClose={() => setCelebrate(false)}
        />
      ) : null}
      {rhythmOpen ? (
        <RhythmScreen
          records={stats.records}
          feedbacks={stats.feedbacks}
          entries={rhythmEntries}
          onClose={() => setRhythmOpen(false)}
        />
      ) : null}
      {casesOpen && template ? (
        <CaseShareScreen
          templateId={template.id}
          templateName={template.name}
          onClose={() => setCasesOpen(false)}
        />
      ) : null}
      </div>
    </Column>
  );
}

function SettingsGearIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true">
      <path d="M19.14 12.94c.04-.31.06-.63.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.6-.22l-2.39.96a7.03 7.03 0 0 0-1.63-.94l-.36-2.54A.5.5 0 0 0 13.9 2h-3.8a.5.5 0 0 0-.49.42l-.36 2.54c-.6.24-1.15.55-1.63.94l-2.39-.96a.5.5 0 0 0-.6.22L2.71 8.84a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.63-.06.94s.02.63.06.94L2.83 14.52a.5.5 0 0 0-.12.64l1.92 3.32c.14.24.43.34.68.22l2.39-.96c.48.39 1.03.7 1.63.94l.36 2.54c.05.24.25.42.49.42h3.8c.24 0 .44-.18.49-.42l.36-2.54c.6-.24 1.15-.55 1.63-.94l2.39.96c.25.12.54.02.68-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5A3.5 3.5 0 1 1 12 8.5a3.5 3.5 0 0 1 0 7Z" />
    </svg>
  );
}
