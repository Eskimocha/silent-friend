/**
 * 情绪正典词表运行时模块。
 * 数据来自 docs/emotion-lexicon.md（抽出为 emotion-lexicon-data.json）。
 *
 * 接入策略（用户裁定）：正典 / 近义进入**解析白名单**与**二次细辨候选**；
 * 第一次开放生成仍不塞整表。模板 cue 展示名行为保持：如「害怕」经 cue 仍展示为「恐惧」。
 */
import lexiconData from "./emotion-lexicon-data.json";

export type EmotionFamily = {
  id: number;
  name: string;
  canonicals: string[];
  synonyms: Record<string, string>;
};

// JSON 各族 synonyms 形状不一，TS 会推断成联合字面量；经 unknown 收成运行时结构。
const data = lexiconData as unknown as {
  version: number;
  source: string;
  families: EmotionFamily[];
  canonicals: string[];
  synonyms: Record<string, string>;
};

/** 正典词全集（104）。 */
export const LEXICON_CANONICALS: readonly string[] = data.canonicals;

/** 近义 → 正典（481）。源词全局唯一。 */
export const LEXICON_SYNONYMS: Readonly<Record<string, string>> = data.synonyms;

/** 词族列表。 */
export const LEXICON_FAMILIES: readonly EmotionFamily[] = data.families;

const CANONICAL_SET = new Set(LEXICON_CANONICALS);

/**
 * 高覆盖粗桶：第一次开放生成可以落到这些词，但应触发二次细辨。
 * 含 cue 展示名「悲伤」（模型答「难过」时经 cue 归并为此）。
 */
export const COARSE_EMOTION_BUCKETS = [
  "焦虑",
  "难过",
  "伤心",
  "难受",
  "悲伤",
  "郁闷",
  "紧张",
  "不安",
  "担心",
  "烦闷",
  "沮丧",
] as const;

const COARSE_SET = new Set<string>(COARSE_EMOTION_BUCKETS);

/**
 * 确定轴二次细辨的默认细词候选（正典）。
 * 对齐 subtle-emotion-distinction：害怕 / 委屈 / 愤怒 / 无力。
 * 展示侧：「害怕」仍可能经模板 cue 归并为「恐惧」——与现网一致，见 applyCueDisplayName。
 */
export const CERTAIN_AXIS_FINE_CANDIDATES = ["害怕", "委屈", "愤怒", "无力"] as const;

/** 不确定轴上可保留的粗/细焦虑邻域。 */
export const UNCERTAIN_AXIS_KEEP = ["焦虑", "担心", "不安", "紧张"] as const;

export function isLexiconCanonical(word: string): boolean {
  return CANONICAL_SET.has(word);
}

export function isCoarseEmotionBucket(emotion: string): boolean {
  return COARSE_SET.has(emotion);
}

/**
 * 把模型输出或用户词归到正典：先查近义映射，再认正典本身。
 * 不处理模板 cue 展示名（那是 reply.readInferredEmotion 的职责）。
 */
export function resolveLexiconCanonical(raw: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  const mapped = LEXICON_SYNONYMS[text];
  if (mapped) return mapped;
  if (CANONICAL_SET.has(text)) return text;
  return null;
}

/**
 * 解析白名单：现有 EMOTION_VOCAB ∪ 正典 ∪ 近义源词。
 * 调用方按长度降序匹配。
 */
export function lexiconParseWhitelist(extra: readonly string[] = []): string[] {
  return [...new Set([...extra, ...LEXICON_CANONICALS, ...Object.keys(LEXICON_SYNONYMS)])];
}

/** 按正典词找到所属族名；找不到返回 null。 */
export function familyNameForCanonical(canonical: string): string | null {
  for (const family of LEXICON_FAMILIES) {
    if (family.canonicals.includes(canonical)) return family.name;
  }
  return null;
}

/**
 * 二次细辨候选：默认确定轴四词，并可并入粗桶同大类的邻族正典（保守，不扩到整表）。
 */
export function fineCandidatesForSecondary(coarseEmotion: string): string[] {
  const base: string[] = [...CERTAIN_AXIS_FINE_CANDIDATES];
  // 难过/悲伤粗桶时，委屈族已在 base；再补「憋屈」等同族正典供模型选用
  if (coarseEmotion === "难过" || coarseEmotion === "伤心" || coarseEmotion === "难受" || coarseEmotion === "悲伤") {
    for (const word of ["憋屈", "心酸"]) {
      if (!base.includes(word)) base.push(word);
    }
  }
  if (coarseEmotion === "焦虑" || coarseEmotion === "担心" || coarseEmotion === "不安" || coarseEmotion === "紧张") {
    for (const word of ["后怕", "恐慌"]) {
      if (CANONICAL_SET.has(word) && !base.includes(word)) base.push(word);
    }
  }
  return base;
}
