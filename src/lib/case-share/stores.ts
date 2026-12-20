import type { PublicDeviceVote, PublicVote, ShareRecord } from "./types";

export type QueueData = {
  records: ShareRecord[];
  extraWords: string[];
};

export type FeedbackData = {
  votes: PublicVote[];
  deviceVotes: PublicDeviceVote[];
};

export class DuplicateDeviceVoteError extends Error {
  constructor() {
    super("duplicate-device-vote");
    this.name = "DuplicateDeviceVoteError";
  }
}

export function deviceVoteKey(caseId: string, deviceId: string): string {
  return `${caseId}\0${deviceId}`;
}

export function assertUniqueDeviceVotes(votes: readonly PublicDeviceVote[]): void {
  const seen = new Set<string>();
  for (const vote of votes) {
    const key = deviceVoteKey(vote.caseId, vote.deviceId);
    if (seen.has(key)) throw new DuplicateDeviceVoteError();
    seen.add(key);
  }
}

export interface QueueStore {
  snapshot(): Promise<QueueData>;
  update(mutator: (data: QueueData) => void): Promise<QueueData>;
}

export interface FeedbackStore {
  snapshot(): Promise<FeedbackData>;
  update(mutator: (data: FeedbackData) => void): Promise<FeedbackData>;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

export function createMemoryQueueStore(): QueueStore {
  let data: QueueData = { records: [], extraWords: [] };
  return {
    async snapshot() {
      return clone(data);
    },
    async update(mutator) {
      const next = clone(data);
      mutator(next);
      data = next;
      return clone(data);
    },
  };
}

export function createMemoryFeedbackStore(): FeedbackStore {
  let data: FeedbackData = { votes: [], deviceVotes: [] };
  return {
    async snapshot() {
      return clone(data);
    },
    async update(mutator) {
      const next = clone(data);
      mutator(next);
      assertUniqueDeviceVotes(next.deviceVotes);
      data = next;
      return clone(data);
    },
  };
}

