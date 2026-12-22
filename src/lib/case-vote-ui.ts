import type { PublicCase } from "./case-share/types";

type VoteTarget = Pick<PublicCase, "id"> & { voteId?: string };

/**
 * 投票记在分享记录上。
 * 旧的多段记录拆开展示时，卡片 id 是 `记录编号:序号`，不能拿来对次数。
 */
export function publicVoteId(item: VoteTarget): string {
  const voteId = item.voteId?.trim() ?? "";
  if (voteId) return voteId;
  const splitAt = item.id.indexOf(":");
  return splitAt > 0 ? item.id.slice(0, splitAt) : item.id;
}

export function applyPublicVoteCounts<T extends VoteTarget & { accurate: number; inaccurate: number }>(
  items: readonly T[],
  voteId: string,
  accurate: number,
  inaccurate: number,
): T[] {
  return items.map((item) =>
    publicVoteId(item) === voteId || item.id === voteId ? { ...item, accurate, inaccurate } : item,
  );
}

export function publicVoteNoticeApplies(item: VoteTarget, noticeVoteId: string | null): boolean {
  if (!noticeVoteId) return false;
  return publicVoteId(item) === noticeVoteId || item.id === noticeVoteId;
}
