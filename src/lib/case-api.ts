import { DEVICE_ID_HEADER } from "./case-share/device-id";
import type { CaseStatus, PublicCase, SubmitBody } from "./case-share/types";
import { ensureDeviceId } from "./device-id";

export function caseShareOrigin(): string {
  return (process.env.NEXT_PUBLIC_CASE_SHARE_ORIGIN ?? "").replace(/\/$/, "");
}

function url(path: string): string {
  return `${caseShareOrigin()}${path}`;
}

export type SubmitDuplicate = { writtenAt: number; text: string };

export type SubmitCaseResult =
  | {
      ok: true;
      id: string;
      ids: string[];
      items: { id: string; status: CaseStatus }[];
      status: CaseStatus;
      published: false;
      duplicates: SubmitDuplicate[];
    }
  | { ok: false };

export async function submitCase(body: SubmitBody): Promise<SubmitCaseResult> {
  try {
    const response = await fetch(url("/api/cases"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify(body),
    });
    if (!response.ok) return { ok: false };
    const data = (await response.json()) as {
      id?: unknown;
      ids?: unknown;
      items?: unknown;
      status?: unknown;
      published?: unknown;
      duplicates?: unknown;
    };
    if (data.published !== false || typeof data.id !== "string" || typeof data.status !== "string") {
      return { ok: false };
    }
    const items = Array.isArray(data.items)
      ? data.items.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const row = item as { id?: unknown; status?: unknown };
          return typeof row.id === "string" && typeof row.status === "string"
            ? [{ id: row.id, status: row.status as CaseStatus }]
            : [];
        })
      : data.id
        ? [{ id: data.id, status: data.status as CaseStatus }]
        : [];
    const ids = Array.isArray(data.ids)
      ? data.ids.filter((id): id is string => typeof id === "string")
      : items.map((item) => item.id);
    const duplicates = Array.isArray(data.duplicates)
      ? data.duplicates.flatMap((item) => {
          if (!item || typeof item !== "object") return [];
          const row = item as { writtenAt?: unknown; text?: unknown };
          return typeof row.writtenAt === "number" && typeof row.text === "string"
            ? [{ writtenAt: row.writtenAt, text: row.text }]
            : [];
        })
      : [];
    return {
      ok: true,
      id: data.id,
      ids,
      items,
      status: data.status as CaseStatus,
      published: false,
      duplicates,
    };
  } catch {
    return { ok: false };
  }
}

export async function fetchCaseStatuses(ids: readonly string[]): Promise<{ id: string; status: CaseStatus }[] | null> {
  if (ids.length === 0) return [];
  try {
    const response = await fetch(url(`/api/cases/status?ids=${encodeURIComponent(ids.join(","))}`), {
      method: "GET",
      credentials: "same-origin",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { items?: { id?: unknown; status?: unknown }[] };
    if (!Array.isArray(data.items)) return null;
    return data.items.flatMap((item) =>
      typeof item.id === "string" && typeof item.status === "string"
        ? [{ id: item.id, status: item.status as CaseStatus }]
        : [],
    );
  } catch {
    return null;
  }
}

export type PublicPage = { items: PublicCase[]; nextCursor: string | null } | null;

export async function fetchPublicCases(templateId: string, cursor: string | null): Promise<PublicPage> {
  const query = new URLSearchParams({ templateId });
  if (cursor) query.set("cursor", cursor);
  try {
    const response = await fetch(url(`/api/cases?${query.toString()}`), {
      method: "GET",
      credentials: "same-origin",
    });
    if (!response.ok) return null;
    const data = (await response.json()) as { items?: unknown; nextCursor?: unknown };
    if (!Array.isArray(data.items)) return null;
    const items: PublicCase[] = [];
    for (const item of data.items) {
      if (!item || typeof item !== "object") return null;
      const row = item as PublicCase;
      if (typeof row.id !== "string" || typeof row.penName !== "string" || !Array.isArray(row.segments)) return null;
      items.push({ ...row, voteId: typeof row.voteId === "string" && row.voteId ? row.voteId : row.id });
    }
    return { items, nextCursor: typeof data.nextCursor === "string" ? data.nextCursor : null };
  } catch {
    return null;
  }
}

export type PublicMarkResult =
  | { ok: true; accurate: number; inaccurate: number }
  | { ok: false; reason: "duplicate" | "failed" };

export async function sendPublicMark(
  caseId: string,
  mark: "accurate" | "inaccurate",
): Promise<PublicMarkResult> {
  try {
    const deviceId = await ensureDeviceId();
    const response = await fetch(url(`/api/cases/${encodeURIComponent(caseId)}/feedback`), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        [DEVICE_ID_HEADER]: deviceId,
      },
      credentials: "same-origin",
      body: JSON.stringify({ mark, deviceId }),
    });
    if (response.status === 409) return { ok: false, reason: "duplicate" };
    if (!response.ok) return { ok: false, reason: "failed" };
    const data = (await response.json()) as { accurate?: unknown; inaccurate?: unknown };
    if (typeof data.accurate !== "number" || typeof data.inaccurate !== "number") {
      return { ok: false, reason: "failed" };
    }
    return { ok: true, accurate: data.accurate, inaccurate: data.inaccurate };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
