import { timingSafeEqual } from "node:crypto";
import type { Identity } from "../../../cursor/identity";

/** 返回 null 表示放行；否则是要原样返回给浏览器的拒绝响应。 */
export type AdminGuard = (request: Request) => Promise<Response | null>;

type IdentityReader = (request: Request) => Promise<Identity>;

function refuse(status: 401 | 403, error: string): Response {
  return Response.json({ error }, { status, headers: { "cache-control": "private, no-store" } });
}

const ADMIN_TOKEN_MIN = 16;

function tokensEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) {
    timingSafeEqual(a, a);
    return false;
  }
  return timingSafeEqual(a, b);
}

function readAdminToken(request: Request): string {
  const header = request.headers.get("x-case-admin-token")?.trim() ?? "";
  if (header !== "") return header;
  const auth = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S.*)$/i.exec(auth);
  return match?.[1]?.trim() ?? "";
}

/** AI Builders 等没有 Cursor 登录门的站点：审核只认 CASE_ADMIN_TOKEN。 */
export function createTokenAdminGuard(expected: string): AdminGuard {
  const token = expected.trim();
  return async (request) => {
    if (token.length < ADMIN_TOKEN_MIN) return refuse(401, "审核口令太短，不能打开审核。");
    const provided = readAdminToken(request);
    if (provided === "" || !tokensEqual(provided, token)) return refuse(401, "请输入审核口令。");
    return null;
  };
}

/**
 * Grok Build 已发布站点继续认 Cursor 登录身份。
 * 其它生产环境（含 AI Builders）没有这道门，必须设 CASE_ADMIN_TOKEN；
 * 否则开发用的模拟查看者会让任何人打开审核页。
 */
export function createRuntimeAdminGuard(readIdentity: IdentityReader): AdminGuard {
  const token = process.env.CASE_ADMIN_TOKEN?.trim() ?? "";
  if (token !== "") return createTokenAdminGuard(token);
  const cursorPublished = (process.env.CURSOR_APP_ID?.trim() ?? "") !== "";
  if (cursorPublished || process.env.NODE_ENV !== "production") {
    return createAdminGuard(readIdentity);
  }
  return async () => refuse(401, "审核入口还没有配置。");
}

export function productionDatabaseBound(): boolean {
  return (process.env.DATABASE_URL?.trim() ?? "") !== "";
}

/**
 * 管理入口只认平台签名过的 Cursor 登录身份：
 * - 没有有效身份：401。
 * - API 密钥不是人，不能审核：403。
 * - 团队应用里只有团队管理员能审核；私有应用能打开的就是应用主人。
 * - 预览 stage 的身份不能读写已接上的正式库。
 */
export function createAdminGuard(
  readIdentity: IdentityReader,
  options?: { productionData?: boolean },
): AdminGuard {
  return async (request) => {
    const identity = await readIdentity(request);
    if (!identity.verified) return refuse(401, "请先用 Cursor 账号登录。");
    const productionData = options?.productionData ?? productionDatabaseBound();
    if (identity.stage === "preview" && productionData) {
      return refuse(403, "预览环境不能查看或改动正式审核数据。");
    }
    if (identity.kind !== "person") return refuse(403, "这个入口只对已登录的应用主人开放。");
    if (identity.appVisibility === "team" && identity.teamRole !== "admin") {
      return refuse(403, "这个入口只对应用的管理员开放。");
    }
    return null;
  };
}
