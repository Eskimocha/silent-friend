import { BANNED_DISPLAY_TERMS } from "./template";

export type ValidationIssue = {
  path: string;
  message: string;
};

export type ValidateOptions = {
  id?: string;
  version?: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requireString(
  issues: ValidationIssue[],
  source: Record<string, unknown>,
  path: string,
  key: string,
  allowEmpty = false,
) {
  const value = source[key];
  if (typeof value !== "string" || (!allowEmpty && value.trim().length === 0)) {
    issues.push({ path, message: allowEmpty ? "必须是字符串" : "必须是非空字符串" });
  }
}

function requireStringList(issues: ValidationIssue[], value: unknown, path: string) {
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string" || item.length === 0)) {
    issues.push({ path, message: "必须是字符串数组" });
  }
}

function pushDisplay(push: (value: unknown) => void, value: unknown) {
  if (typeof value === "string") {
    push(value);
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) pushDisplay(push, item);
    return;
  }
  if (isRecord(value)) {
    for (const item of Object.values(value)) pushDisplay(push, item);
  }
}

function collectDisplay(input: Record<string, unknown>): string {
  const chunks: string[] = [];
  const push = (value: unknown) => {
    if (typeof value === "string") chunks.push(value);
  };
  push(input.name);
  push(input.summary);
  if (isRecord(input.record)) {
    for (const value of Object.values(input.record)) push(value);
  }
  if (isRecord(input.reply)) {
    if (Array.isArray(input.reply.crisisLines)) {
      for (const line of input.reply.crisisLines) push(line);
    }
    if (Array.isArray(input.reply.helpLines)) {
      for (const line of input.reply.helpLines) push(line);
    }
    if (isRecord(input.reply.acknowledgment)) {
      pushDisplay(push, input.reply.acknowledgment);
    }
    if (isRecord(input.reply.silence)) {
      pushDisplay(push, input.reply.silence);
    }
  }
  if (isRecord(input.support)) {
    push(input.support.title);
    push(input.support.intro);
    for (const key of ["options", "actions", "stories", "channels"] as const) {
      const list = input.support[key];
      if (!Array.isArray(list)) continue;
      for (const item of list) {
        if (!isRecord(item)) continue;
        for (const value of Object.values(item)) push(value);
      }
    }
  }
  if (isRecord(input.brief)) {
    push(input.brief.situation);
    push(input.brief.constraints);
  }
  if (isRecord(input.recordReminder)) {
    push(input.recordReminder.title);
    push(input.recordReminder.body);
  }
  return chunks.join("\n");
}

/**
 * 纯函数。不读库，不访问网络。
 * 危机两句的正文还没有确认，不能现编。两句同时留空、且危机词为空时可以通过。
 * 有危机词却没有两句正文，不通过。
 */
export function validateTemplate(input: unknown, options: ValidateOptions = {}): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  if (!isRecord(input)) {
    return [{ path: "", message: "模板不是对象" }];
  }

  if (input.schemaVersion !== 1) {
    issues.push({ path: "schemaVersion", message: "只能是 1" });
  }

  requireString(issues, input, "id", "id");
  requireString(issues, input, "name", "name");
  requireString(issues, input, "version", "version");
  if ("summary" in input && typeof input.summary !== "string") {
    issues.push({ path: "summary", message: "必须是字符串" });
  }

  if (options.id && input.id !== options.id) {
    issues.push({ path: "id", message: "与地址里的模板编号不一致" });
  }
  if (options.version && input.version !== options.version) {
    issues.push({ path: "version", message: "与地址里的版本不一致" });
  }

  if (!isRecord(input.record)) {
    issues.push({ path: "record", message: "必填" });
  } else {
    const record = input.record;
    requireString(issues, record, "record.intro", "intro");
    requireString(issues, record, "record.placeholderEmpty", "placeholderEmpty");
    requireString(issues, record, "record.placeholderContinue", "placeholderContinue");
    requireString(issues, record, "record.verdictQuestion", "verdictQuestion", true);
    requireString(issues, record, "record.verdictAccurate", "verdictAccurate");
    requireString(issues, record, "record.verdictUnsuitable", "verdictUnsuitable");
    requireString(issues, record, "record.needActionLabel", "needActionLabel");
  }

  if (!isRecord(input.reply)) {
    issues.push({ path: "reply", message: "必填" });
  } else {
    validatePairedLines(
      issues,
      input.reply.crisisLines,
      "reply.crisisLines",
      input.reply.crisisTerms,
      "有危机词时必须有两句非空回应",
    );
    validatePairedLines(
      issues,
      input.reply.helpLines,
      "reply.helpLines",
      input.reply.helpTerms,
      "有求助词时必须有两句非空回应",
    );
    requireStringList(issues, input.reply.crisisTerms, "reply.crisisTerms");
    requireStringList(issues, input.reply.helpTerms, "reply.helpTerms");
    requireStringList(issues, input.reply.rankTerms, "reply.rankTerms");
    validateAcknowledgment(issues, input.reply.acknowledgment);
    validateSilence(issues, input.reply.silence);
  }

  if (!isRecord(input.support)) {
    issues.push({ path: "support", message: "必填" });
  } else {
    const support = input.support;
    requireString(issues, support, "support.title", "title");
    requireString(issues, support, "support.intro", "intro");
    const options = support.options;
    if (!Array.isArray(options) || options.length !== 3) {
      issues.push({ path: "support.options", message: "长度必须是 3" });
    } else {
      options.forEach((option, index) => {
        if (!isRecord(option)) {
          issues.push({ path: `support.options.${index}`, message: "必须是对象" });
          return;
        }
        requireString(issues, option, `support.options.${index}.title`, "title");
        requireString(issues, option, `support.options.${index}.detail`, "detail");
      });
    }
    validateActions(issues, support.actions);
    validateStories(issues, support.stories);
    validateChannels(issues, support.channels);
  }

  if (!isRecord(input.brief)) {
    issues.push({ path: "brief", message: "必填" });
  } else {
    requireString(issues, input.brief, "brief.situation", "situation", true);
    requireString(issues, input.brief, "brief.constraints", "constraints", true);
  }

  if ("poster" in input) {
    validatePoster(issues, input.poster);
  }

  if ("recordReminder" in input) {
    validateRecordReminder(issues, input.recordReminder);
  }

  if (!Array.isArray(input.inferenceExamples)) {
    issues.push({ path: "inferenceExamples", message: "必须是数组" });
  } else {
    input.inferenceExamples.forEach((example, index) => {
      if (!isRecord(example)) {
        issues.push({ path: `inferenceExamples.${index}`, message: "必须是对象" });
        return;
      }
      requireString(issues, example, `inferenceExamples.${index}.userText`, "userText");
      requireString(issues, example, `inferenceExamples.${index}.emotion`, "emotion");
    });
  }

  if (!Array.isArray(input.examples)) {
    issues.push({ path: "examples", message: "必须是数组" });
  } else {
    input.examples.forEach((example, index) => {
      if (!isRecord(example)) {
        issues.push({ path: `examples.${index}`, message: "必须是对象" });
        return;
      }
      requireString(issues, example, `examples.${index}.userText`, "userText");
      requireString(issues, example, `examples.${index}.replyText`, "replyText");
      if (example.kind !== "restatement" && example.kind !== "crisis") {
        issues.push({ path: `examples.${index}.kind`, message: "只能是 restatement 或 crisis" });
      }
    });
  }

  const shown = collectDisplay(input);
  for (const term of BANNED_DISPLAY_TERMS) {
    if (shown.includes(term)) {
      issues.push({ path: "display", message: `含有不能展示的词：${term}` });
    }
  }

  return issues;
}

function validateAcknowledgment(issues: ValidationIssue[], value: unknown) {
  if (!isRecord(value)) {
    issues.push({ path: "reply.acknowledgment", message: "必填" });
    return;
  }
  requireString(issues, value, "reply.acknowledgment.summary", "summary");
  requireString(issues, value, "reply.acknowledgment.emotionKept", "emotionKept");
  requireString(issues, value, "reply.acknowledgment.emotionOwn", "emotionOwn");
  requireString(issues, value, "reply.acknowledgment.emotionOnly", "emotionOnly");
  requireString(issues, value, "reply.acknowledgment.emotionUnnamed", "emotionUnnamed");
  requireString(issues, value, "reply.acknowledgment.responseNamed", "responseNamed");
  requireString(issues, value, "reply.acknowledgment.responseUnnamed", "responseUnnamed");
  if (typeof value.summary === "string" && !value.summary.includes("{brief}")) {
    issues.push({ path: "reply.acknowledgment.summary", message: "要留出 {brief}" });
  }
  if (typeof value.emotionKept === "string" && (!value.emotionKept.includes("{feeling}") || !value.emotionKept.includes("{emotion}"))) {
    issues.push({ path: "reply.acknowledgment.emotionKept", message: "要留出 {feeling} 和 {emotion}" });
  }
  if (typeof value.emotionOwn === "string" && !value.emotionOwn.includes("{feeling}")) {
    issues.push({ path: "reply.acknowledgment.emotionOwn", message: "要留出 {feeling}" });
  }
  if (typeof value.emotionOnly === "string" && !value.emotionOnly.includes("{emotion}")) {
    issues.push({ path: "reply.acknowledgment.emotionOnly", message: "要留出 {emotion}" });
  }
  if (typeof value.responseNamed === "string" && !value.responseNamed.includes("{emotion}")) {
    issues.push({ path: "reply.acknowledgment.responseNamed", message: "要留出 {emotion}" });
  }
  if (!Array.isArray(value.cues) || value.cues.length === 0) {
    issues.push({ path: "reply.acknowledgment.cues", message: "至少要有一种情绪" });
  } else {
    value.cues.forEach((cue, index) => {
      if (!isRecord(cue)) {
        issues.push({ path: `reply.acknowledgment.cues.${index}`, message: "必须是对象" });
        return;
      }
      requireString(issues, cue, `reply.acknowledgment.cues.${index}.name`, "name");
      requireFeelings(issues, cue.feelings, `reply.acknowledgment.cues.${index}.feelings`);
      requireStringList(issues, cue.meanings, `reply.acknowledgment.cues.${index}.meanings`);
    });
  }
  requireStringList(issues, value.ownWords, "reply.acknowledgment.ownWords");
}

function validateSilence(issues: ValidationIssue[], value: unknown) {
  if (!isRecord(value)) {
    issues.push({ path: "reply.silence", message: "必填" });
    return;
  }
  requireString(issues, value, "reply.silence.summary", "summary");
  requireString(issues, value, "reply.silence.response", "response");
  if (typeof value.summary === "string" && !value.summary.includes("{brief}")) {
    issues.push({ path: "reply.silence.summary", message: "要留出 {brief}" });
  }
}

/** 可选贴图；有则字段齐全。缺省时弹窗不画贴图。 */
function validatePoster(issues: ValidationIssue[], value: unknown) {
  if (!isRecord(value)) {
    issues.push({ path: "poster", message: "必须是对象" });
    return;
  }
  requireString(issues, value, "poster.artSrc", "artSrc");
  requireString(issues, value, "poster.artAlt", "artAlt");
  requireString(issues, value, "poster.chinese", "chinese");
  requireString(issues, value, "poster.note", "note");
  if ("bridge" in value && typeof value.bridge !== "string") {
    issues.push({ path: "poster.bridge", message: "必须是字符串" });
  }
  requireStringList(issues, value.titleLines, "poster.titleLines");
  requireStringList(issues, value.footerLines, "poster.footerLines");
}

/** 可选块；一旦出现，字段齐全且数值合法。与 Android / iOS 字段名一致。 */
function validateRecordReminder(issues: ValidationIssue[], value: unknown) {
  if (!isRecord(value)) {
    issues.push({ path: "recordReminder", message: "必须是对象" });
    return;
  }
  if (typeof value.enabled !== "boolean") {
    issues.push({ path: "recordReminder.enabled", message: "必须是布尔值" });
  }
  if (
    typeof value.maxPerDay !== "number" ||
    !Number.isInteger(value.maxPerDay) ||
    value.maxPerDay < 1
  ) {
    issues.push({ path: "recordReminder.maxPerDay", message: "必须是正整数" });
  }
  requireHour(issues, value.quietHoursStartHour, "recordReminder.quietHoursStartHour");
  requireHour(issues, value.quietHoursEndHour, "recordReminder.quietHoursEndHour");
  requireString(issues, value, "recordReminder.title", "title");
  requireString(issues, value, "recordReminder.body", "body");
}

function requireHour(issues: ValidationIssue[], value: unknown, path: string) {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > 23) {
    issues.push({ path, message: "必须是 0–23 的整数" });
  }
}

function validatePairedLines(
  issues: ValidationIssue[],
  lines: unknown,
  path: string,
  terms: unknown,
  termsNeedLinesMessage: string,
) {
  if (!Array.isArray(lines) || lines.length !== 2 || lines.some((line) => typeof line !== "string")) {
    issues.push({ path, message: "必须是两句字符串" });
    return;
  }
  const empty = lines.map((line) => (line as string).trim() === "");
  if (empty[0] !== empty[1]) {
    issues.push({ path, message: "两句要同时有正文，或同时留空" });
  }
  if (Array.isArray(terms) && terms.length > 0 && empty[0]) {
    issues.push({ path, message: termsNeedLinesMessage });
  }
}

function requireFeelings(issues: ValidationIssue[], value: unknown, path: string) {
  if (!Array.isArray(value)) {
    issues.push({ path, message: "必须是数组" });
    return;
  }
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      issues.push({ path: `${path}.${index}`, message: "必须是对象" });
      return;
    }
    requireString(issues, item, `${path}.${index}.term`, "term");
    requireString(issues, item, `${path}.${index}.word`, "word");
  });
}

function validateActions(issues: ValidationIssue[], value: unknown) {
  if (!Array.isArray(value)) {
    issues.push({ path: "support.actions", message: "必须是数组" });
    return;
  }
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      issues.push({ path: `support.actions.${index}`, message: "必须是对象" });
      return;
    }
    requireString(issues, item, `support.actions.${index}.title`, "title");
    requireString(issues, item, `support.actions.${index}.detail`, "detail");
  });
}

function validateStories(issues: ValidationIssue[], value: unknown) {
  if (!Array.isArray(value)) {
    issues.push({ path: "support.stories", message: "必须是数组" });
    return;
  }
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      issues.push({ path: `support.stories.${index}`, message: "必须是对象" });
      return;
    }
    requireString(issues, item, `support.stories.${index}.title`, "title");
    requireString(issues, item, `support.stories.${index}.body`, "body");
  });
}

function validateChannels(issues: ValidationIssue[], value: unknown) {
  if (!Array.isArray(value)) {
    issues.push({ path: "support.channels", message: "必须是数组" });
    return;
  }
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      issues.push({ path: `support.channels.${index}`, message: "必须是对象" });
      return;
    }
    requireString(issues, item, `support.channels.${index}.name`, "name");
    requireString(issues, item, `support.channels.${index}.phone`, "phone", true);
    requireString(issues, item, `support.channels.${index}.note`, "note", true);
  });
}
