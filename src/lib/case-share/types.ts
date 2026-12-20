/** 案例分享在服务器上的状态。确认本身不会变成已公开。 */
export type CaseStatus =
  | "pending_review"
  | "machine_rejected"
  | "template_rejected"
  | "human_rejected"
  | "approved";

export type CaseSegment = {
  writtenAt: number;
  /** 脱敏后的写下。 */
  text: string;
  /** 脱敏后的对应回应。旧记录没有这一栏时是空字符串。 */
  replyText: string;
  /** 脱敏后的真实感受。没有则是 null。 */
  trueFeeling: string | null;
};

export type DuplicateSkip = {
  writtenAt: number;
  text: string;
};

/** 确认分享时允许离开设备的字段。原文和个人判定不上传。 */
export type SubmitBody = {
  penName: string;
  templateId: string;
  templateName: string;
  templateSummary: string;
  segments: CaseSegment[];
  clientNonce: string;
};

export type ShareRecord = {
  id: string;
  penName: string;
  templateId: string;
  templateName: string;
  templateSummary: string;
  segments: CaseSegment[];
  submittedAt: number;
  approvedAt: number | null;
  status: CaseStatus;
  clientNonce: string | null;
};

export type PublicMark = "accurate" | "inaccurate";

export type PublicCase = {
  id: string;
  /** 投票记在所属分享记录上。旧的多段记录拆开展示时，各条共用这一编号。 */
  voteId: string;
  penName: string;
  templateId: string;
  templateName: string;
  approvedAt: number;
  segments: CaseSegment[];
  accurate: number;
  inaccurate: number;
};

export type PublicVote = {
  caseId: string;
  templateId: string;
  accurate: number;
  inaccurate: number;
};

/** 一台设备对一篇公开案例的一次投票。不进公开列表。 */
export type PublicDeviceVote = {
  caseId: string;
  deviceId: string;
  mark: PublicMark;
  votedAt: number;
};

export const PUBLIC_MARKS: readonly PublicMark[] = ["accurate", "inaccurate"];

export const PUBLIC_PAGE_SIZE = 8;
