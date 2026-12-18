import { withPublicCors } from "@/lib/gallery-cors";
import type { AdminGuard } from "./admin-auth";
import { DEVICE_ID_HEADER, readVoteDeviceId } from "./device-id";
import { submitWriteAllowed, voteWriteAllowed } from "./limits";
import type { CaseService, ReviewInput } from "./service";
import { normalizeCaseSegment } from "./segment";
import type { SubmitBody } from "./types";

const FEEDBACK_KEYS = new Set(["mark", "deviceId"]);

const BODY_KEYS = new Set([
  "penName",
  "templateId",
  "templateName",
  "templateSummary",
  "segments",
  "clientNonce",
]);

const SEGMENT_KEYS = new Set(["writtenAt", "text", "replyText", "trueFeeling"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 有这个头、且不是本站或浏览器直接打开时，拒绝会改数据的请求。缺头则放行。 */
export function crossSiteWriteBlocked(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site === null || site === "") return false;
  return site !== "same-origin" && site !== "none";
}

function json(body: unknown, status: number): Response {
  return Response.json(body, { status });
}

export function parseSubmitBody(value: unknown): { ok: true; value: SubmitBody } | { ok: false; error: string } {
  if (!isRecord(value)) return { ok: false, error: "没有提交出去。" };
  for (const key of Object.keys(value)) {
    if (!BODY_KEYS.has(key)) return { ok: false, error: "这份提交里有不能上传的内容。" };
  }
  const { penName, templateId, templateName, templateSummary, segments, clientNonce } = value;
  if (
    typeof penName !== "string" ||
    typeof templateId !== "string" ||
    typeof templateName !== "string" ||
    typeof templateSummary !== "string" ||
    typeof clientNonce !== "string" ||
    !Array.isArray(segments)
  ) {
    return { ok: false, error: "没有提交出去。" };
  }
  if (segments.length === 0 || segments.length > 200) return { ok: false, error: "没有提交出去。" };
  if (clientNonce.length < 8 || clientNonce.length > 80) return { ok: false, error: "没有提交出去。" };
  const parsedSegments: SubmitBody["segments"] = [];
  let total = 0;
  for (const segment of segments) {
    if (!isRecord(segment)) return { ok: false, error: "没有提交出去。" };
    for (const key of Object.keys(segment)) {
      if (!SEGMENT_KEYS.has(key)) return { ok: false, error: "这份提交里有不能上传的内容。" };
    }
    if (typeof segment.text !== "string" || typeof segment.writtenAt !== "number" || !Number.isFinite(segment.writtenAt)) {
      return { ok: false, error: "没有提交出去。" };
    }
    if (segment.replyText !== undefined && typeof segment.replyText !== "string") {
      return { ok: false, error: "没有提交出去。" };
    }
    if (segment.trueFeeling !== undefined && segment.trueFeeling !== null && typeof segment.trueFeeling !== "string") {
      return { ok: false, error: "没有提交出去。" };
    }
    const replyText = typeof segment.replyText === "string" ? segment.replyText : "";
    const trueFeeling = typeof segment.trueFeeling === "string" ? segment.trueFeeling : null;
    if (segment.text.length > 8000 || replyText.length > 8000 || (trueFeeling?.length ?? 0) > 4000) {
      return { ok: false, error: "没有提交出去。" };
    }
    total += segment.text.length + replyText.length + (trueFeeling?.length ?? 0);
    const normalized = normalizeCaseSegment({
      writtenAt: segment.writtenAt,
      text: segment.text,
      replyText,
      trueFeeling,
    });
    if (!normalized) return { ok: false, error: "没有提交出去。" };
    parsedSegments.push(normalized);
  }
  if (total > 400_000) return { ok: false, error: "没有提交出去。" };
  return {
    ok: true,
    value: {
      penName,
      templateId,
      templateName,
      templateSummary,
      segments: parsedSegments,
      clientNonce,
    },
  };
}

export async function handleSubmit(request: Request, service: CaseService): Promise<Response> {
  if (crossSiteWriteBlocked(request)) return json({ error: "不能从别的网站提交。" }, 403);
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "没有提交出去。", published: false }, 400);
  }
  const parsed = parseSubmitBody(payload);
  if (!parsed.ok) return json({ error: parsed.error, published: false }, 400);
  const limited = await submitWriteAllowed({ request });
  if (!limited.ok) return json({ error: limited.error, published: false }, limited.status);
  const result = await service.submit(parsed.value);
  if (!result.ok) return json({ error: "没有提交出去。", published: false }, 400);
  const body = {
    id: result.id,
    ids: result.ids,
    items: result.items,
    status: result.status,
    published: false as const,
    duplicates: result.duplicates,
  };
  return json(body, result.ids.length > 0 ? 201 : 200);
}

export async function handlePublicList(request: Request, service: CaseService): Promise<Response> {
  const url = new URL(request.url);
  const templateId = url.searchParams.get("templateId")?.trim() ?? "";
  if (!templateId) return withPublicCors(request, json({ error: "现在看不了案例分享。" }, 400));
  const cursor = url.searchParams.get("cursor");
  const page = await service.listPublic(templateId, cursor && cursor.length > 0 ? cursor : null);
  return withPublicCors(request, json(page, 200));
}

export async function handleStatus(request: Request, service: CaseService): Promise<Response> {
  const url = new URL(request.url);
  const ids = (url.searchParams.get("ids") ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);
  const items = await service.statuses(ids);
  return json({ items }, 200);
}

export async function handleFeedback(request: Request, service: CaseService, id: string): Promise<Response> {
  if (crossSiteWriteBlocked(request)) return json({ error: "不能从别的网站提交。" }, 403);
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "这次没有记上。" }, 400);
  }
  if (!isRecord(payload) || Object.keys(payload).some((key) => !FEEDBACK_KEYS.has(key)) || typeof payload.mark !== "string") {
    return json({ error: "这次没有记上。" }, 400);
  }
  const deviceId = readVoteDeviceId(request.headers.get(DEVICE_ID_HEADER), payload.deviceId);
  if (!deviceId) return json({ error: "这次没有记上。" }, 400);
  const limited = voteWriteAllowed({ request, caseId: id, deviceId });
  if (!limited.ok) return json({ error: limited.error }, limited.status);
  const result = await service.vote(id, payload.mark, deviceId);
  if (!result.ok) {
    if (result.error === "duplicate") return json({ error: "这台设备已经投过一次。" }, 409);
    return json({ error: "这次没有记上。" }, 400);
  }
  return json({ accurate: result.accurate, inaccurate: result.inaccurate }, 200);
}

function parseReview(value: unknown): ReviewInput | null {
  if (!isRecord(value) || (value.decision !== "approve" && value.decision !== "reject")) return null;
  if (value.decision === "reject") return { decision: "reject" };
  if (
    typeof value.noSensitiveInfo !== "boolean" ||
    typeof value.publicOrderOk !== "boolean" ||
    typeof value.publicSafetyOk !== "boolean"
  ) {
    return null;
  }
  return {
    decision: "approve",
    noSensitiveInfo: value.noSensitiveInfo,
    publicOrderOk: value.publicOrderOk,
    publicSafetyOk: value.publicSafetyOk,
  };
}

export async function handleReview(
  request: Request,
  service: CaseService,
  guard: AdminGuard,
  id: string,
): Promise<Response> {
  if (crossSiteWriteBlocked(request)) return json({ error: "不能从别的网站提交。" }, 403);
  const refused = await guard(request);
  if (refused) return refused;
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "没有完成审核。" }, 400);
  }
  const decision = parseReview(payload);
  if (!decision) return json({ error: "没有完成审核。" }, 400);
  const result = await service.review(id, decision);
  if (!result.ok) {
    const message =
      result.error === "machine-final" ? "机器已经拒绝，不能改判到公开页。" : "这条不能这样审核。";
    return json({ error: message }, 409);
  }
  return json({ id, status: result.status }, 200);
}

export async function handleAdminList(request: Request, service: CaseService, guard: AdminGuard): Promise<Response> {
  const refused = await guard(request);
  if (refused) return refused;
  return Response.json(await service.listAdmin(), { status: 200, headers: { "cache-control": "private, no-store" } });
}

export async function handleAddWord(request: Request, service: CaseService, guard: AdminGuard): Promise<Response> {
  if (crossSiteWriteBlocked(request)) return json({ error: "不能从别的网站提交。" }, 403);
  const refused = await guard(request);
  if (refused) return refused;
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json({ error: "没有加上。" }, 400);
  }
  if (!isRecord(payload) || typeof payload.word !== "string") return json({ error: "没有加上。" }, 400);
  const result = await service.addSensitiveWord(payload.word);
  if (!result.ok) return json({ error: "没有加上。" }, 400);
  return json({ ok: true }, 200);
}
