"use client";

import Link from "next/link";
import {
  RECORDS_LINK,
  TREE_FEEDBACKS_LABEL,
  TREE_RECORDS_LABEL,
} from "@/lib/copy";

export interface TreeHollowProps {
  records: number;
  feedbacks: number;
  /** 点树洞打开全屏节律。 */
  onOpen: () => void;
}

/**
 * 树洞楼层：主图按原比例占满本层；统计文案与「查看所有记录」浮在图上，不挤矮、不裁主体。
 */
export function TreeHollow({ records, feedbacks, onOpen }: TreeHollowProps) {
  return (
    <section aria-label="树洞" className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-baseline justify-between gap-3 px-1 pt-0.5">
        <p
          className="min-w-0 text-sm text-foreground/80"
          data-testid="tree-stats"
        >
          {records} {TREE_RECORDS_LABEL} · {feedbacks} {TREE_FEEDBACKS_LABEL}
        </p>
        <Link
          href="/records"
          className="pointer-events-auto inline-flex h-8 shrink-0 items-center rounded-md bg-background/70 px-2 text-sm font-semibold text-foreground underline-offset-4 backdrop-blur-[2px] transition-colors hover:bg-muted hover:underline"
          data-testid="records-link"
        >
          {RECORDS_LINK}
        </Link>
      </div>
      <button
        type="button"
        data-testid="tree-hollow"
        aria-label="打开树洞里的节律"
        className="relative flex w-full cursor-pointer items-center justify-center rounded-lg transition-colors hover:bg-card/60"
        onClick={onOpen}
      >
        <TreeArtSlot />
        <span aria-hidden="true" className="tree-hollow-glow" />
      </button>
    </section>
  );
}

/** 原比例主图占满楼层宽度；object-contain 保证洞与树干完整可见。 */
function TreeArtSlot() {
  return (
    <span data-art-slot="tree-hollow" className="pointer-events-none block w-full">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/art/tree-hollow-on-cream.svg"
        alt="树洞"
        data-testid="tree-art"
        className="mx-auto h-auto w-full max-h-[min(42vh,16.5rem)] object-contain object-center"
      />
    </span>
  );
}
