"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { fetchPublicCases, sendPublicMark } from "@/lib/case-api";
import { applyPublicVoteCounts, publicVoteId, publicVoteNoticeApplies } from "@/lib/case-vote-ui";
import {
  CASE_SHARE_EMPTY,
  CASE_SHARE_ERROR,
  CASE_SHARE_LOADING,
  CASE_SHARE_TITLE,
  PUBLIC_INACCURATE,
  PUBLIC_VOTE_DUPLICATE,
  PUBLIC_VOTE_FAILED,
  RECORD_FEELING_PREFIX,
  RECORD_TIME,
  RECORD_VERDICT_ACCURATE,
  REPLY_LABEL,
  USER_WROTE,
} from "@/lib/copy";
import { formatRecordTime } from "@/lib/export-md";
import { PUBLIC_MARKS, type PublicCase, type PublicMark } from "@/lib/case-share/types";

const MARK_LABEL: Record<PublicMark, string> = {
  accurate: RECORD_VERDICT_ACCURATE,
  inaccurate: PUBLIC_INACCURATE,
};

export function CaseShare({
  templateId,
  templateName,
}: {
  templateId: string;
  templateName: string;
  templateSummary?: string;
}) {
  const [items, setItems] = useState<PublicCase[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [phase, setPhase] = useState<"loading" | "ready" | "error">("loading");
  const [voting, setVoting] = useState<string | null>(null);
  const [voteNotice, setVoteNotice] = useState<{ voteId: string; message: string; duplicate: boolean } | null>(null);
  const [sentinel, setSentinel] = useState<HTMLDivElement | null>(null);
  const loadingMore = useRef(false);

  useEffect(() => {
    let cancel = false;
    (async () => {
      const page = await fetchPublicCases(templateId, null);
      if (cancel) return;
      if (!page) {
        setPhase("error");
        return;
      }
      setItems(page.items.filter((item) => item.templateId === templateId));
      setCursor(page.nextCursor);
      setDone(page.nextCursor === null);
      setPhase("ready");
    })();
    return () => {
      cancel = true;
    };
  }, [templateId]);

  useEffect(() => {
    if (!sentinel || done || phase !== "ready") return;
    const observer = new IntersectionObserver(
      (hits) => {
        if (!hits.some((hit) => hit.isIntersecting) || loadingMore.current) return;
        loadingMore.current = true;
        void (async () => {
          const page = await fetchPublicCases(templateId, cursor);
          loadingMore.current = false;
          if (!page) {
            setPhase("error");
            return;
          }
          setItems((current) => {
            const seen = new Set(current.map((item) => item.id));
            const more = page.items.filter((item) => item.templateId === templateId && !seen.has(item.id));
            return [...current, ...more];
          });
          setCursor(page.nextCursor);
          setDone(page.nextCursor === null);
        })();
      },
      { rootMargin: "400px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [sentinel, done, phase, templateId, cursor]);

  async function vote(item: PublicCase, mark: PublicMark) {
    const voteId = publicVoteId(item);
    if (voting) return;
    setVoting(voteId);
    setVoteNotice(null);
    const result = await sendPublicMark(voteId, mark);
    setVoting(null);
    if (!result.ok) {
      setVoteNotice({
        voteId,
        message: result.reason === "duplicate" ? PUBLIC_VOTE_DUPLICATE : PUBLIC_VOTE_FAILED,
        duplicate: result.reason === "duplicate",
      });
      return;
    }
    setItems((current) => applyPublicVoteCounts(current, voteId, result.accurate, result.inaccurate));
  }

  return (
    <section className="flex flex-col gap-3 border-t border-border pt-3" aria-label={CASE_SHARE_TITLE} data-testid="case-share">
      <h2 className="text-base font-medium">{CASE_SHARE_TITLE}</h2>
      <p className="text-sm text-muted-foreground">{templateName}</p>
      {phase === "loading" ? <p className="text-sm text-muted-foreground">{CASE_SHARE_LOADING}</p> : null}
      {phase === "error" ? (
        <p className="text-sm leading-6" role="alert" data-testid="case-share-error">
          {CASE_SHARE_ERROR}
        </p>
      ) : null}
      {phase === "ready" && items.length === 0 ? (
        <p className="text-sm leading-6 text-muted-foreground" data-testid="case-share-empty">
          {CASE_SHARE_EMPTY}
        </p>
      ) : null}
      {phase === "ready"
        ? items.map((item) => (
            <article key={item.id} className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4" data-testid={`public-case-${item.id}`}>
              <p className="text-sm" data-testid="public-pen-name">
                {item.penName}
              </p>
              {item.segments.map((segment, index) => (
                <div key={`${segment.writtenAt}-${index}`} className="flex flex-col gap-2">
                  <p className="text-sm text-muted-foreground">
                    {RECORD_TIME} {formatRecordTime(segment.writtenAt)}
                  </p>
                  <div>
                    <p className="text-sm font-medium text-muted-foreground">{USER_WROTE}</p>
                    <p className="whitespace-pre-wrap leading-7">{segment.text}</p>
                  </div>
                  {segment.replyText ? (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">{REPLY_LABEL}</p>
                      <p className="whitespace-pre-wrap leading-7">{segment.replyText}</p>
                    </div>
                  ) : null}
                  {segment.trueFeeling ? (
                    <div>
                      <p className="text-sm font-medium text-muted-foreground">{RECORD_FEELING_PREFIX.replace("：", "")}</p>
                      <p className="whitespace-pre-wrap leading-7">{segment.trueFeeling}</p>
                    </div>
                  ) : null}
                </div>
              ))}
              <div className="flex flex-row gap-2" data-testid="public-votes">
                {PUBLIC_MARKS.map((mark) => (
                  <Button
                    key={mark}
                    type="button"
                    variant="outline"
                    className="h-10 min-w-0 max-w-[var(--vote-button-max)] flex-1 shrink px-1.5 text-xs whitespace-normal sm:px-2.5 sm:text-sm"
                    data-testid={`public-${mark}`}
                    disabled={voting === publicVoteId(item)}
                    onClick={() => void vote(item, mark)}
                  >
                    {MARK_LABEL[mark]} {mark === "accurate" ? item.accurate : item.inaccurate}
                  </Button>
                ))}
              </div>
              {voteNotice && publicVoteNoticeApplies(item, voteNotice.voteId) ? (
                <p
                  className={
                    voteNotice.duplicate
                      ? "public-vote-notice public-vote-notice--duplicate"
                      : "public-vote-notice text-foreground"
                  }
                  role="alert"
                  data-testid="public-vote-notice"
                >
                  {voteNotice.message}
                </p>
              ) : null}
            </article>
          ))
        : null}
      {phase === "ready" && !done ? <div ref={setSentinel} data-testid="case-share-sentinel" aria-hidden="true" /> : null}
    </section>
  );
}
