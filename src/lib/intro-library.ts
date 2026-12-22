import libraryPackage from "../../public/v1/templates/personal-growth-trauma-repair/intros.json";
import { WRITE_ACTIVE_KEY, DRAFT_KEY } from "./pending-write";
import { localDayKey } from "./record-reminder";
import { BANNED_DISPLAY_TERMS, type Template } from "./template";

export type IntroPrompt = {
  id: string;
  /** 前端开场和当天通知只展示这一句。 */
  question: string;
  /** 原来跟在问句后面的祈使句。留在库里，前端不展示。 */
  hint?: string;
};

export type IntroLibrary = {
  schemaVersion: 1;
  templateId: string;
  prompts: IntroPrompt[];
};

export type IntroOpenStore = {
  getCursor(): number | null;
  setCursor(index: number): void;
  getLastOpenDay(): string | null;
  setLastOpenDay(day: string): void;
  getSessionText(): string | null;
  setSessionText(text: string): void;
};

const CURSOR_KEY = "silent-friend.intro.cursor";
const LAST_OPEN_DAY_KEY = "silent-friend.intro.lastOpenDay";
const SESSION_TEXT_KEY = "silent-friend.intro.sessionText";

const BANNED_INTRO_TERMS = [
  ...BANNED_DISPLAY_TERMS,
  "保证治好",
  "一定会好",
  "包治",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseIntroLibrary(input: unknown): IntroLibrary {
  if (!isRecord(input)) throw new Error("intro 库不是对象");
  if (input.schemaVersion !== 1) throw new Error("intro 库 schemaVersion 只能是 1");
  if (typeof input.templateId !== "string" || input.templateId.trim().length === 0) {
    throw new Error("intro 库缺少 templateId");
  }
  if (!Array.isArray(input.prompts) || input.prompts.length === 0) {
    throw new Error("intro 库至少要有一条提示");
  }
  const seen = new Set<string>();
  const prompts: IntroPrompt[] = input.prompts.map((item, index) => {
    if (!isRecord(item)) throw new Error(`intro 库第 ${index} 条不是对象`);
    if (typeof item.id !== "string" || item.id.trim().length === 0) {
      throw new Error(`intro 库第 ${index} 条缺少 id`);
    }
    if (typeof item.question !== "string" || item.question.trim().length === 0) {
      throw new Error(`intro 库第 ${index} 条缺少 question`);
    }
    if ("hint" in item && item.hint !== undefined && typeof item.hint !== "string") {
      throw new Error(`intro 库第 ${index} 条 hint 必须是字符串`);
    }
    const id = item.id.trim();
    const question = item.question.trim();
    const hint = typeof item.hint === "string" ? item.hint.trim() : "";
    if (seen.has(id)) throw new Error(`intro 库 id 重复：${id}`);
    seen.add(id);
    for (const term of BANNED_INTRO_TERMS) {
      if (question.includes(term) || hint.includes(term)) {
        throw new Error(`intro 库含有不能展示的词：${term}`);
      }
    }
    return hint ? { id, question, hint } : { id, question };
  });
  return { schemaVersion: 1, templateId: input.templateId.trim(), prompts };
}

export const builtinIntroLibrary = parseIntroLibrary(libraryPackage);

export function introLibraryForTemplate(templateId: string): IntroLibrary | null {
  if (templateId === builtinIntroLibrary.templateId) return builtinIntroLibrary;
  return null;
}

/** 本地日历日对应的库内下标。通知和当天第一次打开都用这一条。 */
export function dayPromptIndex(day: string, length: number): number {
  if (length <= 0) return 0;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return 0;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  const dayNumber = Math.floor(Date.UTC(year, month - 1, date) / 86_400_000);
  return ((dayNumber % length) + length) % length;
}

export function promptForLocalDay(
  library: IntroLibrary,
  now: Date = new Date(),
): IntroPrompt {
  const index = dayPromptIndex(localDayKey(now), library.prompts.length);
  return library.prompts[index] ?? library.prompts[0]!;
}

export function reminderBodyForTemplate(
  template: Pick<Template, "id" | "record" | "recordReminder">,
  fireAt: Date,
  library: IntroLibrary | null = introLibraryForTemplate(template.id),
): string {
  if (library && library.prompts.length > 0) {
    return promptForLocalDay(library, fireAt).question;
  }
  return template.recordReminder?.body ?? template.record.intro;
}

function readStorage(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  key: string,
): string | null {
  if (!storage) return null;
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(
  storage: Pick<Storage, "getItem" | "setItem"> | null,
  key: string,
  value: string,
) {
  if (!storage) return;
  try {
    storage.setItem(key, value);
  } catch {
    // 存不住时下次仍按日期取当天那一条
  }
}

export function browserIntroOpenStore(
  local: Pick<Storage, "getItem" | "setItem"> | null = typeof localStorage !== "undefined"
    ? localStorage
    : null,
  session: Pick<Storage, "getItem" | "setItem"> | null = typeof sessionStorage !== "undefined"
    ? sessionStorage
    : null,
): IntroOpenStore {
  return {
    getCursor() {
      const raw = readStorage(local, CURSOR_KEY);
      if (raw === null || raw === "") return null;
      const value = Number(raw);
      return Number.isInteger(value) ? value : null;
    },
    setCursor(index: number) {
      writeStorage(local, CURSOR_KEY, String(index));
    },
    getLastOpenDay() {
      return readStorage(local, LAST_OPEN_DAY_KEY);
    },
    setLastOpenDay(day: string) {
      writeStorage(local, LAST_OPEN_DAY_KEY, day);
    },
    getSessionText() {
      return readStorage(session, SESSION_TEXT_KEY);
    },
    setSessionText(text: string) {
      writeStorage(session, SESSION_TEXT_KEY, text);
    },
  };
}

export function memoryIntroOpenStore(): IntroOpenStore {
  let cursor: number | null = null;
  let lastOpenDay: string | null = null;
  let sessionText: string | null = null;
  return {
    getCursor: () => cursor,
    setCursor: (index) => {
      cursor = index;
    },
    getLastOpenDay: () => lastOpenDay,
    setLastOpenDay: (day) => {
      lastOpenDay = day;
    },
    getSessionText: () => sessionText,
    setSessionText: (text) => {
      sessionText = text;
    },
  };
}

/** 同一次页面装入只推进一次，避免 React 重跑 effect 连换两条。 */
let consumedDocumentOpen = false;

export function resetIntroOpenForTests() {
  consumedDocumentOpen = false;
}

function displayQuestion(library: IntroLibrary, stored: string): string {
  for (const prompt of library.prompts) {
    if (stored === prompt.question) return prompt.question;
    if (prompt.hint && stored === `${prompt.question}${prompt.hint}`) return prompt.question;
  }
  return stored;
}

function writingInProgress(
  session: Pick<Storage, "getItem"> | null = typeof sessionStorage !== "undefined"
    ? sessionStorage
    : null,
): boolean {
  if (!session) return false;
  try {
    const draft = session.getItem(DRAFT_KEY)?.trim() ?? "";
    const active = session.getItem(WRITE_ACTIVE_KEY)?.trim() ?? "";
    return draft.length > 0 || active.length > 0;
  } catch {
    return false;
  }
}

export type TakeIntroOptions = {
  now?: Date;
  store?: IntroOpenStore;
  /** 从后台回到前台。同一文档里的再次打开。 */
  resume?: boolean;
  keepIfWriting?: boolean;
  session?: Pick<Storage, "getItem"> | null;
};

/**
 * 打开 app 时取一条 intro。
 * 当天第一次打开用日期对应的那一条，和当天通知正文相同。
 * 同一天再次打开换下一条。写到一半的 WebView 重挂保持当前这条。
 */
export function takeIntroForOpen(
  template: Pick<Template, "id" | "record">,
  options: TakeIntroOptions = {},
): string {
  const library = introLibraryForTemplate(template.id);
  if (!library || library.prompts.length === 0) return template.record.intro;

  const now = options.now ?? new Date();
  const store = options.store ?? browserIntroOpenStore();
  const today = localDayKey(now);
  const keepIfWriting = options.keepIfWriting ?? true;
  const sessionText = store.getSessionText();

  if (keepIfWriting && sessionText && writingInProgress(options.session)) {
    return displayQuestion(library, sessionText);
  }

  if (!options.resume && !options.store && consumedDocumentOpen && sessionText) {
    return displayQuestion(library, sessionText);
  }

  const lastOpenDay = store.getLastOpenDay();
  const length = library.prompts.length;
  let index: number;

  if (lastOpenDay !== today) {
    index = dayPromptIndex(today, length);
  } else {
    const current = store.getCursor();
    const base = current === null ? dayPromptIndex(today, length) : current;
    index = (base + 1) % length;
  }

  const prompt = library.prompts[index] ?? library.prompts[0]!;
  store.setCursor(index);
  store.setLastOpenDay(today);
  store.setSessionText(prompt.question);
  if (!options.store) consumedDocumentOpen = true;
  return prompt.question;
}

