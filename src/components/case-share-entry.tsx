"use client";

import { CASE_SHARE_ENTRY, CASE_SHARE_ENTRY_HINT, CASE_SHARE_TITLE } from "@/lib/copy";

/** 主屏只留入口；点开才进公开案例，不把别人的倾述铺在写下下面。 */
export function CaseShareEntry({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      type="button"
      data-testid="case-share-entry"
      aria-label={CASE_SHARE_ENTRY}
      className="mt-1 flex w-full items-center justify-between gap-3 border-t border-border py-3 text-left transition-colors hover:bg-muted/50"
      onClick={onOpen}
    >
      <span className="min-w-0">
        <span className="block font-serif text-[1.05rem] leading-6 tracking-tight">{CASE_SHARE_TITLE}</span>
        <span className="mt-0.5 block text-xs leading-5 text-muted-foreground">{CASE_SHARE_ENTRY_HINT}</span>
      </span>
      <span aria-hidden="true" className="shrink-0 text-base leading-none text-muted-foreground">
        ›
      </span>
    </button>
  );
}
