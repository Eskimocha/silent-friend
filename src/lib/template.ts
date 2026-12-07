import builtinPackage from "../../public/v1/templates/personal-growth-trauma-repair/2026-12-03.json";

export type RecordCopy = {
  intro: string;
  placeholderEmpty: string;
  placeholderContinue: string;
  verdictQuestion: string;
  verdictAccurate: string;
  verdictUnsuitable: string;
  needActionLabel: string;
};

export type FeelingTerm = {
  term: string;
  word: string;
};

export type EmotionCue = {
  name: string;
  feelings: FeelingTerm[];
  meanings: string[];
};

/**
 * 三条回应的槽位。
 * 第一句填 {brief}。有用户自己的感受词时用 emotionKept 或 emotionOwn。
 * 只有情境线索时用 emotionOnly。对不上就不另起名字。
 */
export type AcknowledgmentSlots = {
  summary: string;
  emotionKept: string;
  emotionOwn: string;
  emotionOnly: string;
  emotionUnnamed: string;
  responseNamed: string;
  responseUnnamed: string;
  cues: EmotionCue[];
  ownWords: string[];
};

/**
 * 分不清情绪时的沉默句式。
 * summary 填 {brief}（调用方已去掉 brief 尾标点）；response 可含 {verdictUnsuitable}。
 */
export type SilenceSlots = {
  summary: string;
  response: string;
};

export type ReplyLexicon = {
  crisisLines: [string, string];
  crisisTerms: string[];
  /** 命中求助词时用的两句正文；与 crisisLines 一样，两句同有或同空。 */
  helpLines: [string, string];
  helpTerms: string[];
  rankTerms: string[];
  acknowledgment: AcknowledgmentSlots;
  silence: SilenceSlots;
};

export type SupportOption = {
  title: string;
  detail: string;
};

export type SupportAction = {
  title: string;
  detail: string;
};

export type SupportStory = {
  title: string;
  body: string;
};

export type SupportChannel = {
  name: string;
  phone: string;
  note: string;
};

export type SupportCopy = {
  title: string;
  intro: string;
  options: [SupportOption, SupportOption, SupportOption];
  actions: SupportAction[];
  stories: SupportStory[];
  channels: SupportChannel[];
};

export type BriefCopy = {
  situation: string;
  constraints: string;
};

export type TemplateExample = {
  userText: string;
  replyText: string;
  kind: "restatement" | "crisis";
};

/** 本机小模型 few-shot：示范只教感受词，不改写事实。挂在模板上便于修订。 */
export type InferenceExample = {
  userText: string;
  emotion: string;
};

/**
 * 不定时提醒记录。与 Android / iOS 共用字段名。
 * 缺省视为不提醒；有对象时各字段都要齐。
 * 免打扰为本地时区 [quietHoursStartHour, quietHoursEndHour)，可跨午夜。
 */
export type RecordReminder = {
  enabled: boolean;
  /** 一天最多提醒次数；产品当前为 1。 */
  maxPerDay: number;
  quietHoursStartHour: number;
  quietHoursEndHour: number;
  title: string;
  body: string;
};

/** 回应弹窗贴图；缺省时弹窗不渲染贴图，不崩溃。 */
export type TemplatePoster = {
  artSrc: string;
  artAlt: string;
  titleLines: string[];
  bridge?: string;
  footerLines: string[];
  chinese: string;
  note: string;
};

export type Template = {
  schemaVersion: 1;
  id: string;
  name: string;
  summary?: string;
  version: string;
  record: RecordCopy;
  reply: ReplyLexicon;
  support: SupportCopy;
  brief: BriefCopy;
  /** 不定时提醒；与原生本地通知共用。 */
  recordReminder?: RecordReminder;
  /** 推理示范；运行时读这里，不再硬编码在模型文件里。 */
  inferenceExamples: InferenceExample[];
  examples: TemplateExample[];
  /** 庆祝弹窗贴图与说明；各模板自定，可缺省。 */
  poster?: TemplatePoster;
};

export const BANNED_DISPLAY_TERMS = [
  "治愈",
  "诊断",
  "保证康复",
  "保证不辞退",
  "心理咨询师",
] as const;

export const builtinTemplate = builtinPackage as unknown as Template;

export const BUILTIN_TEMPLATE_ID = builtinTemplate.id;

/** 把模板里的推理示范转成模型提示词用的 [原文, 感受词] 对。 */
export function inferencePairs(
  template: Template,
): ReadonlyArray<readonly [string, string]> {
  return template.inferenceExamples
    .filter((row) => row.userText.trim() && row.emotion.trim())
    .map((row) => [row.userText.trim(), row.emotion.trim()] as const);
}

/** 把求助渠道格式化成可附在危机/求助回应后的纯文本。 */
export function formatSupportChannels(channels: readonly SupportChannel[]): string {
  const lines: string[] = [];
  for (const channel of channels) {
    const name = channel.name.trim();
    if (!name) continue;
    const phone = channel.phone.trim();
    const note = channel.note.trim();
    if (phone && note) lines.push(`· ${name} ${phone}（${note}）`);
    else if (phone) lines.push(`· ${name} ${phone}`);
    else if (note) lines.push(`· ${name}（${note}）`);
    else lines.push(`· ${name}`);
  }
  if (lines.length === 0) return "";
  return ["求助渠道：", ...lines].join("\n");
}
