import type { SqlQuery, SqlRunner } from "../app-db";
import { normalizeCaseSegment } from "./segment";
import type { CaseSegment, CaseStatus, ShareRecord } from "./types";
import type { PublicDeviceVote, PublicMark } from "./types";
import {
  DuplicateDeviceVoteError,
  assertUniqueDeviceVotes,
  deviceVoteKey,
  type FeedbackData,
  type FeedbackStore,
  type QueueData,
  type QueueStore,
} from "./stores";

type RecordRow = {
  id: string;
  pen_name: string;
  template_id: string;
  template_name: string;
  template_summary: string;
  segments: string | CaseSegment[];
  submitted_at: number | string;
  approved_at: number | string | null;
  status: CaseStatus;
  client_nonce: string | null;
};

type WordRow = { word: string };

type VoteRow = {
  case_id: string;
  template_id: string;
  accurate: number | string;
  inaccurate: number | string;
};

type DeviceVoteRow = {
  case_id: string;
  device_id: string;
  mark: string;
  voted_at: number | string;
};

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = "code" in error ? String((error as { code?: unknown }).code ?? "") : "";
  const message = error instanceof Error ? error.message : String(error);
  return code === "23505" || /duplicate key|unique constraint|UNIQUE constraint/i.test(message);
}

function asSegments(value: string | CaseSegment[]): CaseSegment[] {
  const raw = typeof value === "string" ? (JSON.parse(value) as unknown) : value;
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => normalizeCaseSegment(item)).filter((item): item is CaseSegment => item !== null);
}

function asNumber(value: number | string): number {
  return typeof value === "number" ? value : Number(value);
}

async function readQueue(query: SqlQuery): Promise<QueueData> {
  const records = await query<RecordRow>(
    `select id, pen_name, template_id, template_name, template_summary, segments,
            submitted_at, approved_at, status, client_nonce
     from case_share_records`,
  );
  const words = await query<WordRow>("select word from case_share_sensitive_words order by word");
  return {
    extraWords: words.map((row) => row.word),
    records: records.map((row) => ({
      id: row.id,
      penName: row.pen_name,
      templateId: row.template_id,
      templateName: row.template_name,
      templateSummary: row.template_summary,
      segments: asSegments(row.segments),
      submittedAt: asNumber(row.submitted_at),
      approvedAt: row.approved_at == null ? null : asNumber(row.approved_at),
      status: row.status,
      clientNonce: row.client_nonce,
    })),
  };
}

const RECORD_COLUMNS = [
  "pen_name",
  "template_id",
  "template_name",
  "template_summary",
  "segments",
  "submitted_at",
  "approved_at",
  "status",
  "client_nonce",
] as const;

function recordValues(record: ShareRecord): unknown[] {
  return [
    record.penName,
    record.templateId,
    record.templateName,
    record.templateSummary,
    JSON.stringify(record.segments),
    record.submittedAt,
    record.approvedAt,
    record.status,
    record.clientNonce,
  ];
}

/** 只写变了的行：新增 INSERT，改动 UPDATE，被移走的才 DELETE。不会清空整张表。 */
async function writeQueue(query: SqlQuery, before: QueueData, after: QueueData): Promise<void> {
  const previous = new Map(before.records.map((record) => [record.id, JSON.stringify(recordValues(record))]));
  const kept = new Set<string>();
  for (const record of after.records) {
    kept.add(record.id);
    const values = recordValues(record);
    const old = previous.get(record.id);
    if (old === undefined) {
      await query(
        `insert into case_share_records (id, ${RECORD_COLUMNS.join(", ")})
         values ($1, ${RECORD_COLUMNS.map((_, index) => `$${index + 2}`).join(", ")})`,
        [record.id, ...values],
      );
    } else if (old !== JSON.stringify(values)) {
      await query(
        `update case_share_records set ${RECORD_COLUMNS.map((column, index) => `${column} = $${index + 2}`).join(", ")}
         where id = $1`,
        [record.id, ...values],
      );
    }
  }
  for (const record of before.records) {
    if (!kept.has(record.id)) await query("delete from case_share_records where id = $1", [record.id]);
  }
  const oldWords = new Set(before.extraWords);
  const newWords = new Set(after.extraWords);
  for (const word of newWords) {
    if (!oldWords.has(word)) {
      await query("insert into case_share_sensitive_words (word) values ($1) on conflict (word) do nothing", [word]);
    }
  }
  for (const word of oldWords) {
    if (!newWords.has(word)) await query("delete from case_share_sensitive_words where word = $1", [word]);
  }
}

async function readFeedback(query: SqlQuery): Promise<FeedbackData> {
  const votes = await query<VoteRow>(
    "select case_id, template_id, accurate, inaccurate from public_feedback",
  );
  const deviceVotes = await query<DeviceVoteRow>(
    "select case_id, device_id, mark, voted_at from public_feedback_devices",
  );
  return {
    votes: votes.map((row) => ({
      caseId: row.case_id,
      templateId: row.template_id,
      accurate: asNumber(row.accurate),
      inaccurate: asNumber(row.inaccurate),
    })),
    deviceVotes: deviceVotes.flatMap((row) =>
      row.mark === "accurate" || row.mark === "inaccurate"
        ? [
            {
              caseId: row.case_id,
              deviceId: row.device_id,
              mark: row.mark as PublicMark,
              votedAt: asNumber(row.voted_at),
            } satisfies PublicDeviceVote,
          ]
        : [],
    ),
  };
}

async function writeFeedback(query: SqlQuery, before: FeedbackData, after: FeedbackData): Promise<void> {
  const previous = new Map(before.votes.map((vote) => [vote.caseId, vote]));
  const kept = new Set<string>();
  for (const vote of after.votes) {
    kept.add(vote.caseId);
    const old = previous.get(vote.caseId);
    if (old === undefined) {
      await query(
        `insert into public_feedback (case_id, template_id, accurate, inaccurate)
         values ($1, $2, $3, $4)`,
        [vote.caseId, vote.templateId, vote.accurate, vote.inaccurate],
      );
    } else if (
      old.templateId !== vote.templateId ||
      old.accurate !== vote.accurate ||
      old.inaccurate !== vote.inaccurate
    ) {
      await query(
        `update public_feedback set template_id = $2, accurate = $3, inaccurate = $4
         where case_id = $1`,
        [vote.caseId, vote.templateId, vote.accurate, vote.inaccurate],
      );
    }
  }
  for (const vote of before.votes) {
    if (!kept.has(vote.caseId)) await query("delete from public_feedback where case_id = $1", [vote.caseId]);
  }
  // 设备票只追加，不改次数表以外的历史票。冲突交给主键，事务回滚后次数也不变。
  assertUniqueDeviceVotes(after.deviceVotes);
  const previousDevices = new Set(before.deviceVotes.map((vote) => deviceVoteKey(vote.caseId, vote.deviceId)));
  for (const vote of after.deviceVotes) {
    if (previousDevices.has(deviceVoteKey(vote.caseId, vote.deviceId))) continue;
    try {
      await query(
        `insert into public_feedback_devices (case_id, device_id, mark, voted_at)
         values ($1, $2, $3, $4)`,
        [vote.caseId, vote.deviceId, vote.mark, vote.votedAt],
      );
    } catch (error) {
      if (isUniqueViolation(error)) throw new DuplicateDeviceVoteError();
      throw error;
    }
  }
}

function locked<T>(run: () => Promise<T>, chain: { current: Promise<unknown> }): Promise<T> {
  const next = chain.current.then(run, run);
  chain.current = next.then(
    () => undefined,
    () => undefined,
  );
  return next;
}

/** 分享队列：案例记录和机器词表。不写公开反馈表。 */
export function createSqlQueueStore(runner: SqlRunner): QueueStore {
  const chain = { current: Promise.resolve() };
  return {
    snapshot() {
      return locked(() => readQueue(runner.query), chain);
    },
    update(mutator) {
      return locked(
        () =>
          runner.transaction(async (query) => {
            const before = await readQueue(query);
            const data = structuredClone(before);
            mutator(data);
            await writeQueue(query, before, data);
            return structuredClone(data);
          }),
        chain,
      );
    },
  };
}

/** 公开反馈库。次数和设备去重分开记，不存正文。 */
export function createSqlFeedbackStore(runner: SqlRunner): FeedbackStore {
  const chain = { current: Promise.resolve() };
  return {
    snapshot() {
      return locked(() => readFeedback(runner.query), chain);
    },
    update(mutator) {
      return locked(
        () =>
          runner.transaction(async (query) => {
            const before = await readFeedback(query);
            const data = structuredClone(before);
            mutator(data);
            await writeFeedback(query, before, data);
            return structuredClone(data);
          }),
        chain,
      );
    },
  };
}
