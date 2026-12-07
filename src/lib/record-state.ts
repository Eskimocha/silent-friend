export type RecordMode =
  | "saving"
  | "loading-template"
  | "no-template"
  | "crisis"
  | "replied"
  | "empty"
  | "composing";

/**
 * 已有当前模板时，下载中不换掉当前画面。
 * 优先级：书写中，无模板时的下载，无模板，危机或已回应，空与书写。
 */
export function visibleRecordMode(input: {
  saving: boolean;
  loadingTemplate: boolean;
  hasTemplate: boolean;
  latestKind: "restatement" | "crisis" | null;
  hasDraft: boolean;
}): RecordMode {
  if (input.saving) return "saving";
  if (!input.hasTemplate && input.loadingTemplate) return "loading-template";
  if (!input.hasTemplate) return "no-template";
  if (input.latestKind === "crisis") return "crisis";
  if (input.latestKind === "restatement") return "replied";
  if (input.hasDraft) return "composing";
  return "empty";
}
