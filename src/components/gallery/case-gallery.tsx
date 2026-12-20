"use client";

import { useEffect, useRef, useState } from "react";
import { fetchPublicCases, sendPublicMark } from "@/lib/case-api";
import { applyPublicVoteCounts, publicVoteId, publicVoteNoticeApplies } from "@/lib/case-vote-ui";
import {
  CASE_SHARE_EMPTY,
  CASE_SHARE_ERROR,
  CASE_SHARE_LOADING,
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
import {
  GALLERY_CASES_HEADING,
  GALLERY_FOOT_NOTE,
  GALLERY_LOAD_MORE,
} from "@/lib/gallery";
import { PUBLIC_MARKS, type PublicCase, type PublicMark } from "@/lib/case-share/types";

const MARK_LABEL: Record<PublicMark, string> = {
  accurate: RECORD_VERDICT_ACCURATE,
  inaccurate: PUBLIC_INACCURATE,
};

export function CaseGallery({
  templateId,
  templateName,
  compact = false,
}: {
  templateId: string;
  templateName: string;
  compact?: boolean;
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
    void (async () => {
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
      { rootMargin: "480px 0px" },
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
    <section
      className={compact ? "gallery-feed gallery-feed--compact" : "gallery-feed"}
      aria-label={GALLERY_CASES_HEADING}
      data-testid="case-gallery"
    >
      <div className="gallery-feed__meta">
        <p className="gallery-feed__template">{templateName}</p>
        {!compact ? <p className="gallery-feed__note">{GALLERY_FOOT_NOTE}</p> : null}
      </div>

      {phase === "loading" ? (
        <p className="gallery-feed__status" data-testid="case-gallery-loading">
          {CASE_SHARE_LOADING}
        </p>
      ) : null}
      {phase === "error" ? (
        <p className="gallery-feed__status" role="alert" data-testid="case-gallery-error">
          {CASE_SHARE_ERROR}
        </p>
      ) : null}
      {phase === "ready" && items.length === 0 ? (
        <p className="gallery-feed__status" data-testid="case-gallery-empty">
          {CASE_SHARE_EMPTY}
        </p>
      ) : null}

      {phase === "ready"
        ? items.map((item, index) => (
            <article
              key={item.id}
              className="gallery-case"
              style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
              data-testid={`gallery-case-${item.id}`}
            >
              <header className="gallery-case__head">
                <p className="gallery-case__pen" data-testid="gallery-pen-name">
                  {item.penName}
                </p>
                <p className="gallery-case__template-chip">{item.templateName}</p>
              </header>
              {item.segments.map((segment, segmentIndex) => (
                <div key={`${segment.writtenAt}-${segmentIndex}`} className="gallery-case__segment">
                  <p className="gallery-case__time">
                    {RECORD_TIME} {formatRecordTime(segment.writtenAt)}
                  </p>
                  <p className="gallery-case__label">{USER_WROTE}</p>
                  <p className="gallery-case__text">{segment.text}</p>
                  {segment.replyText ? (
                    <>
                      <p className="gallery-case__label">{REPLY_LABEL}</p>
                      <p className="gallery-case__text">{segment.replyText}</p>
                    </>
                  ) : null}
                  {segment.trueFeeling ? (
                    <>
                      <p className="gallery-case__label">{RECORD_FEELING_PREFIX.replace("：", "")}</p>
                      <p className="gallery-case__text">{segment.trueFeeling}</p>
                    </>
                  ) : null}
                </div>
              ))}
              <div className="gallery-case__votes" role="group" aria-label="公开反馈">
                {PUBLIC_MARKS.map((mark) => (
                  <button
                    key={mark}
                    type="button"
                    className={`gallery-vote gallery-vote--${mark}`}
                    data-testid={`gallery-${mark}`}
                    disabled={voting === publicVoteId(item)}
                    onClick={() => void vote(item, mark)}
                  >
                    <span>{MARK_LABEL[mark]}</span>
                    <span className="gallery-vote__count">{mark === "accurate" ? item.accurate : item.inaccurate}</span>
                  </button>
                ))}
              </div>
              {voteNotice && publicVoteNoticeApplies(item, voteNotice.voteId) ? (
                <p
                  className={
                    voteNotice.duplicate
                      ? "gallery-vote-notice gallery-vote-notice--duplicate"
                      : "gallery-vote-notice"
                  }
                  role="alert"
                  data-testid="gallery-vote-notice"
                >
                  {voteNotice.message}
                </p>
              ) : null}
            </article>
          ))
        : null}

      {phase === "ready" && !done ? (
        <>
          <div ref={setSentinel} data-testid="case-gallery-sentinel" aria-hidden="true" />
          <p className="gallery-feed__more">{GALLERY_LOAD_MORE}</p>
        </>
      ) : null}
    </section>
  );
}
