import type { Template } from "./template";

/** 渲染层只读模板槽位。签名里没有用户原文。 */

export function templateName(template: Template): string {
  return template.name;
}

export function templateSummary(template: Template): string {
  return template.summary ?? "";
}

export function templateVersion(template: Template): string {
  return template.version;
}

export function recordIntro(template: Template): string {
  return template.record.intro;
}

/** 记录页实际展示的开场。有 intro 库时由打开时的轮换结果覆盖模板里的固定句。 */
export function recordIntroOrOverride(template: Template, override: string | null): string {
  return override?.trim() ? override : template.record.intro;
}

export function placeholderEmpty(template: Template): string {
  return template.record.placeholderEmpty;
}

export function placeholderContinue(template: Template): string {
  return template.record.placeholderContinue;
}

export function verdictQuestion(template: Template): string {
  return template.record.verdictQuestion;
}

export function verdictAccurate(template: Template): string {
  return template.record.verdictAccurate;
}

export function verdictUnsuitable(template: Template): string {
  return template.record.verdictUnsuitable;
}

export function needActionLabel(template: Template): string {
  return template.record.needActionLabel;
}

/** 庆祝弹窗贴图；模板未定义时返回 null（弹窗不渲染贴图）。 */
export function templatePoster(template: Template) {
  return template.poster ?? null;
}
