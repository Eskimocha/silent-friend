import { deidentify } from "../deidentify";
import { PEN_NAME_PATTERN } from "./pen-name";
import { containsSensitive, BUILTIN_SENSITIVE_WORDS } from "./sensitive";
import { normalizeDeviceId } from "./device-id";
import { caseContentKey, normalizeCaseSegment, occupiesShare } from "./segment";
import { DuplicateDeviceVoteError, type FeedbackStore, type QueueStore } from "./stores";
import { assessTemplateFit } from "./template-fit";
import {
  PUBLIC_PAGE_SIZE,
  type CaseSegment,
  type CaseStatus,
  type DuplicateSkip,
  type PublicCase,
  type PublicMark,
  type ShareRecord,
  type SubmitBody,
} from "./types";

export type SubmitItem = { id: string; status: CaseStatus };

export type SubmitResult =
  | {
      ok: true;
      id: string;
      ids: string[];
      items: SubmitItem[];
      status: CaseStatus;
      published: false;
      duplicates: DuplicateSkip[];
    }
  | { ok: false; error: "empty" | "pen-name" | "template" };

function cleanSegment(segment: CaseSegment): CaseSegment | null {
  const text = deidentify(segment.text).trim();
  if (!text) return null;
  const replyText = deidentify(segment.replyText ?? "").trim();
  const feeling = segment.trueFeeling ? deidentify(segment.trueFeeling).trim() : "";
  return {
    writtenAt: segment.writtenAt,
    text,
    replyText,
    trueFeeling: feeling.length > 0 ? feeling : null,
  };
}

function publicSegments(record: ShareRecord): CaseSegment[] {
  return record.segments
    .map((segment) => normalizeCaseSegment(segment))
    .filter((segment): segment is CaseSegment => segment !== null);
}

function batchRecords(records: readonly ShareRecord[], nonce: string): ShareRecord[] {
  return records.filter(
    (record) => record.clientNonce === nonce || (record.clientNonce?.startsWith(`${nonce}:`) ?? false),
  );
}

export type ReviewInput =
  | {
      decision: "approve";
      noSensitiveInfo: boolean;
      publicOrderOk: boolean;
      publicSafetyOk: boolean;
    }
  | { decision: "reject" };

export type ReviewResult =
  | { ok: true; status: CaseStatus }
  | { ok: false; error: "missing" | "machine-final" | "not-pending" };

export type VoteResult =
  | { ok: true; accurate: number; inaccurate: number }
  | { ok: false; error: "mark" | "not-public" | "device" | "duplicate" };

type Cursor = { approvedAt: number; id: string };

function encodeCursor(approvedAt: number, id: string): string {
  return Buffer.from(`${approvedAt}:${id}`, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): Cursor | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    const splitAt = raw.indexOf(":");
    if (splitAt <= 0) return null;
    const approvedAt = Number(raw.slice(0, splitAt));
    const id = raw.slice(splitAt + 1);
    if (!Number.isFinite(approvedAt) || !id) return null;
    return { approvedAt, id };
  } catch {
    return null;
  }
}

function comesAfter(record: ShareRecord, cursor: Cursor): boolean {
  const at = record.approvedAt ?? 0;
  if (at < cursor.approvedAt) return true;
  if (at > cursor.approvedAt) return false;
  return record.id < cursor.id;
}

export function createCaseService(deps: {
  queue: QueueStore;
  feedback: FeedbackStore;
  now?: () => number;
}) {
  const now = deps.now ?? (() => Date.now());
  const queue = deps.queue;
  const feedback = deps.feedback;

  return {
    async submit(input: SubmitBody): Promise<SubmitResult> {
      const nonce = input.clientNonce.trim();
      if (nonce) {
        const existing = batchRecords((await queue.snapshot()).records, nonce);
        if (existing.length > 0) {
          const items = existing.map((record) => ({ id: record.id, status: record.status }));
          return {
            ok: true,
            id: items[0]?.id ?? "",
            ids: items.map((item) => item.id),
            items,
            status: items[0]?.status ?? "pending_review",
            published: false,
            duplicates: [],
          };
        }
      }

      const segments = input.segments
        .map((segment) => cleanSegment(segment))
        .filter((segment): segment is CaseSegment => segment !== null)
        .sort((a, b) => a.writtenAt - b.writtenAt);
      if (segments.length === 0) return { ok: false, error: "empty" };

      const penName = input.penName.trim();
      if (!PEN_NAME_PATTERN.test(penName)) return { ok: false, error: "pen-name" };
      const templateId = input.templateId.trim();
      const templateName = input.templateName.trim();
      if (!templateId || !templateName) return { ok: false, error: "template" };
      const templateSummary = input.templateSummary.trim();

      const snapshot = await queue.snapshot();
      const occupied = new Set<string>();
      for (const record of snapshot.records) {
        if (record.penName !== penName || record.templateId !== templateId || !occupiesShare(record.status)) continue;
        for (const segment of publicSegments(record)) occupied.add(caseContentKey(segment));
      }

      const duplicates: DuplicateSkip[] = [];
      const fresh: CaseSegment[] = [];
      const seen = new Set(occupied);
      for (const segment of segments) {
        const key = caseContentKey(segment);
        if (seen.has(key)) {
          duplicates.push({ writtenAt: segment.writtenAt, text: segment.text });
          continue;
        }
        seen.add(key);
        fresh.push(segment);
      }

      if (fresh.length === 0) {
        return {
          ok: true,
          id: "",
          ids: [],
          items: [],
          status: "pending_review",
          published: false,
          duplicates,
        };
      }

      const words = [...BUILTIN_SENSITIVE_WORDS, ...snapshot.extraWords];
      const submittedAt = now();
      const created: ShareRecord[] = fresh.map((segment, index) => {
        const sensitive = containsSensitive(
          `${penName}\n${segment.text}\n${segment.replyText}\n${segment.trueFeeling ?? ""}`,
          words,
        );
        const fit = assessTemplateFit({ name: templateName, summary: templateSummary }, [segment.text]);
        let status: CaseStatus = "pending_review";
        if (sensitive) status = "machine_rejected";
        else if (fit === "unrelated") status = "template_rejected";
        return {
          id: crypto.randomUUID(),
          penName,
          templateId,
          templateName,
          templateSummary,
          segments: [segment],
          submittedAt,
          approvedAt: null,
          status,
          clientNonce: nonce ? (index === 0 ? nonce : `${nonce}:${index}`) : null,
        };
      });

      await queue.update((data) => {
        if (nonce && batchRecords(data.records, nonce).length > 0) return;
        data.records.push(...created);
      });
      const saved = nonce
        ? batchRecords((await queue.snapshot()).records, nonce)
        : (await queue.snapshot()).records.filter((record) => created.some((item) => item.id === record.id));
      if (saved.length === 0) return { ok: false, error: "empty" };
      const items = saved.map((record) => ({ id: record.id, status: record.status }));
      return {
        ok: true,
        id: items[0]?.id ?? "",
        ids: items.map((item) => item.id),
        items,
        status: items.some((item) => item.status === "pending_review")
          ? "pending_review"
          : (items[0]?.status ?? "pending_review"),
        published: false,
        duplicates,
      };
    },

    async review(id: string, decision: ReviewInput): Promise<ReviewResult> {
      let result: ReviewResult = { ok: false, error: "missing" };
      await queue.update((data) => {
        const record = data.records.find((item) => item.id === id);
        if (!record) {
          result = { ok: false, error: "missing" };
          return;
        }
        if (record.status === "machine_rejected") {
          result = { ok: false, error: "machine-final" };
          return;
        }
        if (record.status !== "pending_review") {
          result = { ok: false, error: "not-pending" };
          return;
        }
        const pass =
          decision.decision === "approve" &&
          decision.noSensitiveInfo === true &&
          decision.publicOrderOk === true &&
          decision.publicSafetyOk === true;
        if (pass) {
          record.status = "approved";
          record.approvedAt = now();
        } else {
          record.status = "human_rejected";
          record.approvedAt = null;
        }
        result = { ok: true, status: record.status };
      });
      return result;
    },

    async listPublic(templateId: string, cursorText: string | null, limit = PUBLIC_PAGE_SIZE) {
      const [queued, votes] = await Promise.all([queue.snapshot(), feedback.snapshot()]);
      const approved = queued.records
        .filter(
          (record) =>
            record.status === "approved" &&
            record.templateId === templateId &&
            record.approvedAt !== null,
        )
        .sort((a, b) => {
          const byTime = (b.approvedAt ?? 0) - (a.approvedAt ?? 0);
          if (byTime !== 0) return byTime;
          return a.id < b.id ? 1 : a.id > b.id ? -1 : 0;
        });
      const cursor = cursorText ? decodeCursor(cursorText) : null;
      const filtered = cursor ? approved.filter((record) => comesAfter(record, cursor)) : approved;
      const page = filtered.slice(0, limit);
      const shown = new Set<string>();
      if (cursor) {
        for (const record of approved) {
          if (comesAfter(record, cursor)) continue;
          for (const segment of publicSegments(record)) {
            shown.add(`${record.penName}\n${caseContentKey(segment)}`);
          }
        }
      }
      const items: PublicCase[] = [];
      for (const record of page) {
        const vote = votes.votes.find((item) => item.caseId === record.id);
        const segments = publicSegments(record);
        segments.forEach((segment, index) => {
          const key = `${record.penName}\n${caseContentKey(segment)}`;
          if (shown.has(key)) return;
          shown.add(key);
          items.push({
            id: segments.length === 1 ? record.id : `${record.id}:${index}`,
            voteId: record.id,
            penName: record.penName,
            templateId: record.templateId,
            templateName: record.templateName,
            approvedAt: record.approvedAt ?? 0,
            segments: [segment],
            accurate: vote?.accurate ?? 0,
            inaccurate: vote?.inaccurate ?? 0,
          });
        });
      }
      const last = page[page.length - 1];
      const nextCursor =
        filtered.length > limit && last?.approvedAt != null
          ? encodeCursor(last.approvedAt, last.id)
          : null;
      return { items, nextCursor };
    },

    async vote(caseId: string, mark: string, deviceId: string): Promise<VoteResult> {
      if (mark !== "accurate" && mark !== "inaccurate") return { ok: false, error: "mark" };
      const device = normalizeDeviceId(deviceId);
      if (!device) return { ok: false, error: "device" };
      const voteId = caseId.includes(":") ? caseId.slice(0, caseId.indexOf(":")) : caseId;
      const record = (await queue.snapshot()).records.find((item) => item.id === voteId);
      if (!record || record.status !== "approved") return { ok: false, error: "not-public" };
      const chosen = mark as PublicMark;
      let accurate = 0;
      let inaccurate = 0;
      let duplicate = false;
      try {
        await feedback.update((data) => {
          if (data.deviceVotes.some((item) => item.caseId === voteId && item.deviceId === device)) {
            duplicate = true;
            return;
          }
          data.deviceVotes.push({
            caseId: voteId,
            deviceId: device,
            mark: chosen,
            votedAt: now(),
          });
          let row = data.votes.find((item) => item.caseId === voteId);
          if (!row) {
            row = { caseId: voteId, templateId: record.templateId, accurate: 0, inaccurate: 0 };
            data.votes.push(row);
          }
          row[chosen] += 1;
          accurate = row.accurate;
          inaccurate = row.inaccurate;
        });
      } catch (error) {
        if (error instanceof DuplicateDeviceVoteError) return { ok: false, error: "duplicate" };
        throw error;
      }
      if (duplicate) return { ok: false, error: "duplicate" };
      return { ok: true, accurate, inaccurate };
    },

    async statuses(ids: readonly string[]) {
      const wanted = new Set(ids.slice(0, 50));
      const records = (await queue.snapshot()).records;
      return records
        .filter((record) => wanted.has(record.id))
        .map((record) => ({ id: record.id, status: record.status }));
    },

    async listAdmin() {
      const data = await queue.snapshot();
      const records = [...data.records].sort((a, b) => b.submittedAt - a.submittedAt);
      return {
        extraWords: [...data.extraWords],
        records: records.map((record) => ({
          id: record.id,
          penName: record.penName,
          templateId: record.templateId,
          templateName: record.templateName,
          submittedAt: record.submittedAt,
          approvedAt: record.approvedAt,
          status: record.status,
          segments: publicSegments(record),
        })),
      };
    },

    async addSensitiveWord(word: string): Promise<{ ok: true } | { ok: false; error: "word" }> {
      const trimmed = word.trim();
      if (trimmed.length < 2 || trimmed.length > 32) return { ok: false, error: "word" };
      await queue.update((data) => {
        if (!data.extraWords.includes(trimmed)) data.extraWords.push(trimmed);
      });
      return { ok: true };
    },
  };
}

export type CaseService = ReturnType<typeof createCaseService>;
