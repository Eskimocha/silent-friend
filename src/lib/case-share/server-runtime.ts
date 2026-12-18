import { getIdentity } from "../../../cursor/identity";
import { sql, sqlRunner } from "../app-db";
import { createAdminGuard, type AdminGuard } from "./admin-auth";
import { bindDailySubmitStore, createSqlDailySubmitStore } from "./limits";
import { createCaseService, type CaseService } from "./service";
import { createSqlFeedbackStore, createSqlQueueStore } from "./sql-stores";

let service: CaseService | null = null;

/**
 * 分享队列和公开反馈各用各的表。设备去重记在 public_feedback_devices。
 * 有 DATABASE_URL 时走 Postgres；本机没设时用 PGlite。
 * 已发布的站点没有 DATABASE_URL 就拒绝，不用会在重启时丢掉的文件。
 */
export function getCaseService(): CaseService {
  if (!service) {
    const runner = sqlRunner();
    bindDailySubmitStore(createSqlDailySubmitStore(sql));
    service = createCaseService({
      queue: createSqlQueueStore(runner),
      feedback: createSqlFeedbackStore(runner),
    });
  }
  return service;
}

/** 管理入口的门：读平台签名的 Cursor 登录身份。 */
export const adminGuard: AdminGuard = createAdminGuard(getIdentity);
