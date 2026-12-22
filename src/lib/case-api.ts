import { Capacitor, CapacitorHttp } from "@capacitor/core";
import { DEVICE_ID_HEADER } from "./case-share/device-id";
import type { CaseStatus, PublicCase, SubmitBody } from "./case-share/types";
import { ensureDeviceId } from "./device-id";

export function caseShareOrigin(): string {
  return (process.env.NEXT_PUBLIC_CASE_SHARE_ORIGIN ?? "").replace(/\/$/, "");
}

/**
 * 网页：空 origin 表示同源相对路径 /api/...
 * Capacitor 静态壳没有本地接口，必须在打包时写入已部署站点地址。
 */
export function caseShareRequestUrl(path: string): string | null {
  const origin = caseShareOrigin();
  if (!origin && Capacitor.isNativePlatform()) return null;
  return `${origin}${path}`;
}

type CaseHttpResult = { ok: boolean; status: number; data: unknown } | null;

/**
 * 原生壳用 CapacitorHttp（原生网络栈，不受 WKWebView CORS 限制）。
 * 网页仍用 fetch；不把全局 fetch 打补丁，避免动到模型下载等其它请求。
 */
export async function caseShareRequest(
  path: string,
  init?: { method?: string; headers?: Record<string, string>; body?: unknown },
): Promise<CaseHttpResult> {
  const target = caseShareRequestUrl(path);
  if (!target) return null;
  const method = init?.method ?? "GET";
  const headers = {
    ...(init?.body !== undefined ? { "content-type": "application/json" } : {}),
    ...(init?.headers ?? {}),
  };
  try {
    if (Capacitor.isNativePlatform()) {
      const response = await CapacitorHttp.request({
        url: target,
        method,
        headers: Object.keys(headers).length > 0 ? headers : undefined,
        data: init?.body,
        responseType: "json",
      });
      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status,
        data: response.data,
      };
    }
    const response = await fetch(target, {
      method,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
      credentials: "same-origin",
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
    });
    const data = await response.json().catch(() => null);
    return { ok: response.ok, status: response.status, data };
  } catch {
    return null;
  }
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
  const response = await caseShareRequest("/api/cases", { method: "POST", body });
  if (!response?.ok || !response.data || typeof response.data !== "object") return { ok: false };
  const data = response.data as {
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
}

export async function fetchCaseStatuses(ids: readonly string[]): Promise<{ id: string; status: CaseStatus }[] | null> {
  if (ids.length === 0) return [];
  const response = await caseShareRequest(`/api/cases/status?ids=${encodeURIComponent(ids.join(","))}`);
  if (!response?.ok || !response.data || typeof response.data !== "object") return null;
  const data = response.data as { items?: { id?: unknown; status?: unknown }[] };
  if (!Array.isArray(data.items)) return null;
  return data.items.flatMap((item) =>
    typeof item.id === "string" && typeof item.status === "string"
      ? [{ id: item.id, status: item.status as CaseStatus }]
      : [],
  );
}

export type PublicPage = { items: PublicCase[]; nextCursor: string | null } | null;

export async function fetchPublicCases(templateId: string, cursor: string | null): Promise<PublicPage> {
  const query = new URLSearchParams({ templateId });
  if (cursor) query.set("cursor", cursor);
  const response = await caseShareRequest(`/api/cases?${query.toString()}`);
  if (!response?.ok || !response.data || typeof response.data !== "object") return null;
  const data = response.data as { items?: unknown; nextCursor?: unknown };
  if (!Array.isArray(data.items)) return null;
  const items: PublicCase[] = [];
  for (const item of data.items) {
    if (!item || typeof item !== "object") return null;
    const row = item as PublicCase;
    if (typeof row.id !== "string" || typeof row.penName !== "string" || !Array.isArray(row.segments)) return null;
    items.push({ ...row, voteId: typeof row.voteId === "string" && row.voteId ? row.voteId : row.id });
  }
  return { items, nextCursor: typeof data.nextCursor === "string" ? data.nextCursor : null };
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
    const response = await caseShareRequest(`/api/cases/${encodeURIComponent(caseId)}/feedback`, {
      method: "POST",
      headers: { [DEVICE_ID_HEADER]: deviceId },
      body: { mark, deviceId },
    });
    if (response?.status === 409) return { ok: false, reason: "duplicate" };
    if (!response?.ok || !response.data || typeof response.data !== "object") {
      return { ok: false, reason: "failed" };
    }
    const data = response.data as { accurate?: unknown; inaccurate?: unknown };
    if (typeof data.accurate !== "number" || typeof data.inaccurate !== "number") {
      return { ok: false, reason: "failed" };
    }
    return { ok: true, accurate: data.accurate, inaccurate: data.inaccurate };
  } catch {
    return { ok: false, reason: "failed" };
  }
}
