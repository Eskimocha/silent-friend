"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogDescription,
  DialogPopup,
  DialogPortal,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import {
  FEELING_PLACEHOLDER,
  FEELING_PROMPT,
  FEELING_SAVE,
} from "@/lib/copy";
import type { Entry, Verdict } from "@/lib/entry";
import { templatePoster, verdictAccurate, verdictQuestion, verdictUnsuitable } from "@/lib/slots";
import type { Template, TemplatePoster } from "@/lib/template";

export function CelebrationDialog({
  open,
  entry,
  template,
  onFeedback,
  onClose,
}: {
  open: boolean;
  entry: Entry | null;
  template: Template;
  onFeedback: (verdict: Verdict, trueFeeling: string | null) => void | Promise<void>;
  onClose: () => void;
}) {
  const [feelingDraft, setFeelingDraft] = useState("");
  const [feelingOpen, setFeelingOpen] = useState(false);
  const [feelingEntryId, setFeelingEntryId] = useState(entry?.id ?? null);
  if ((entry?.id ?? null) !== feelingEntryId) {
    setFeelingEntryId(entry?.id ?? null);
    setFeelingDraft("");
    setFeelingOpen(false);
  }

  const lines = entry?.replyText.split("\n").filter((line) => line.trim().length > 0) ?? [];
  const question = verdictQuestion(template);
  const poster = templatePoster(template);

  async function pickVerdict(verdict: Verdict) {
    if (verdict === "unsuitable") {
      setFeelingOpen(true);
      await onFeedback("unsuitable", null);
      return;
    }
    setFeelingOpen(false);
    await onFeedback("accurate", null);
    onClose();
  }

  async function saveFeeling() {
    const text = feelingDraft.trim();
    if (!text) return;
    await onFeedback("unsuitable", text);
    setFeelingDraft("");
    setFeelingOpen(false);
    onClose();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogPortal>
        <DialogPopup key={entry?.id ?? "none"} data-testid="celebration">
          <div className="flex flex-col gap-4">
            {/* 上半：回应正文、按钮、输入框（保持原样，不塞海报/说明） */}
            <div className="flex min-w-0 flex-col gap-3" data-testid="celebration-reply">
              {lines.map((line, index) => (
                <p key={index} className="font-body text-base leading-7 break-words">
                  {line}
                </p>
              ))}
              {entry?.kind === "restatement" ? (
                <div className="flex flex-col gap-2">
                  {question ? <p className="break-words">{question}</p> : null}
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant={entry.verdict === "accurate" ? "default" : "outline"}
                      className="h-11 flex-1"
                      data-testid="verdict-accurate"
                      aria-pressed={entry.verdict === "accurate"}
                      onClick={() => void pickVerdict("accurate")}
                    >
                      {verdictAccurate(template)}
                    </Button>
                    <Button
                      type="button"
                      variant={entry.verdict === "unsuitable" ? "default" : "outline"}
                      className="h-11 flex-1"
                      data-testid="verdict-unsuitable"
                      aria-pressed={entry.verdict === "unsuitable"}
                      onClick={() => void pickVerdict("unsuitable")}
                    >
                      {verdictUnsuitable(template)}
                    </Button>
                  </div>
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-out ${
                      feelingOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
                    }`}
                  >
                    <div className="min-h-0 overflow-hidden">
                      <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
                        <p className="text-sm leading-6">{FEELING_PROMPT}</p>
                        <Textarea
                          data-testid="feeling-input"
                          value={feelingDraft}
                          maxLength={200}
                          placeholder={FEELING_PLACEHOLDER}
                          aria-label="真实感受"
                          className="min-h-20 text-base leading-7 md:text-base"
                          onChange={(event) => setFeelingDraft(event.target.value)}
                        />
                        <Button
                          type="button"
                          data-testid="feeling-save"
                          className="h-11 w-full"
                          disabled={feelingDraft.trim().length === 0}
                          onClick={() => void saveFeeling()}
                        >
                          {FEELING_SAVE}
                        </Button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>

            {/* 下半：描述沉底与海报下缘持平，左侧留空不顶格；右海报 */}
            {poster ? (
              <div
                className="flex flex-row items-end gap-3 sm:gap-4"
                data-testid="celebration-poster-row"
              >
                <div className="min-w-0 flex-1 pl-8 sm:pl-12">
                  {poster.note ? (
                    <p
                      className="text-left text-xs leading-5 text-muted-foreground"
                      data-testid="celebration-poster-note"
                    >
                      {poster.note}
                    </p>
                  ) : null}
                </div>
                <TextPoster poster={poster} />
              </div>
            ) : null}
          </div>
        </DialogPopup>
      </DialogPortal>
    </Dialog>
  );
}

function TextPoster({ poster }: { poster: TemplatePoster }) {
  return (
    <figure className="w-36 shrink-0 sm:w-40" data-testid="celebration-poster">
      <div className="flex flex-col items-center justify-center gap-1 border-[6px] border-white bg-[#9b1b30] px-2 py-4 text-center text-white">
        {poster.artSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={poster.artSrc}
            alt={poster.artAlt || ""}
            data-testid="poster-crown"
            className="mb-1 h-9 w-auto"
          />
        ) : null}
        {poster.titleLines.map((line) => (
          <p key={line} className="font-serif text-lg leading-none font-semibold tracking-wide">
            {line}
          </p>
        ))}
        {poster.bridge ? (
          <p className="text-[10px] tracking-[0.25em]">{poster.bridge}</p>
        ) : null}
        {poster.footerLines.map((line) => (
          <p key={line} className="font-serif text-lg leading-none font-semibold tracking-wide">
            {line}
          </p>
        ))}
        <DialogTitle className="mt-2 text-center text-sm leading-snug font-normal text-white">
          {poster.chinese}
        </DialogTitle>
        <DialogDescription className="sr-only">
          下半右侧是文字海报，左侧是说明
        </DialogDescription>
      </div>
    </figure>
  );
}
