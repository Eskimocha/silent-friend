import type { Identity } from "../../../cursor/identity";

/** 返回 null 表示放行；否则是要原样返回给浏览器的拒绝响应。 */
export type AdminGuard = (request: Request) => Promise<Response | null>;

type IdentityReader = (request: Request) => Promise<Identity>;

function refuse(status: 401 | 403, error: string): Response {
  return Response.json({ error }, { status, headers: { "cache-control": "private, no-store" } });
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
