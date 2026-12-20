/** 与隐私政策页、独立 HTML 上的生效日期一致。这天开始（上海时间）才能申请成为案例。 */
export const PRIVACY_POLICY_EFFECTIVE_LABEL = "2026年12月11日";

const EFFECTIVE_AT = Date.parse("2026-12-11T00:00:00+08:00");

export function caseSharePrivacyReady(now: Date = new Date()): boolean {
  return now.getTime() >= EFFECTIVE_AT;
}

/** 2026年12月16日起补充公开投票和限流的说明。申请成为案例仍从 12 月 11 日起可用。 */
export const PRIVACY_POLICY_UPDATED_LABEL = "2026年12月16日";

export const PRIVACY_REQUIRED_SENTENCES = [
  "确认后的脱敏写下、对应回应，以及有则真实感受，会按所属模板提交审核，通过后才公开。",
  "确认层可以改将要提交的脱敏写下、对应回应和真实感受。改过的文字会再脱敏后写回确认层，本机日记原文不改。",
  "一次确认里勾选的多条记录，会一条一条提交，通过后也一条一条出现，不会合成一篇。",
  "同一笔名下已经申请过的相同内容，不会再提交，也不会再展示。",
  "服务器做敏感词过滤，人工再审社会安定和社会治安。敏感词在你点「确认分享」时由服务器判断。",
  "公开页的两种回应进入单独的公开反馈库。",
  "公开投票会上传并保存这台设备的匿名编号，用来保证同一设备对同一篇只记一次。",
  "提交和投票时，服务器会短暂使用连接的 IP 地址做次数限制。",
  "原文和个人判定不上传。确认分享时离开设备的，是脱敏后的写下、对应回应和有则真实感受。",
  "没有账号，不接入 Apple 或 Google 登录。",
] as const;
