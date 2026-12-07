/**
 * 节律竖线的颜色与粗细。只用现有情绪词表分档（reply.ts 的 EMOTION_VOCAB
 * 加少量自有词），判断不了强度的一律中等，不发明心理量表。
 * 颜色按可见光谱取波长（spectrum.ts），不要灰色。
 */

import { wavelengthToHex } from "./spectrum";

export type EmotionGroup = "warm" | "heavy" | "anxious" | "unknown";

export interface EmotionLineStyle {
  group: EmotionGroup;
  tier: 1 | 2 | 3;
  color: string;
  /** 该组在可见光谱上的波长（nm）。 */
  wavelength: number;
  width: number;
}

/** 各组波长（nm）：暖=585 金黄，沉=640 红，焦虑=470 蓝，未识别=390 紫罗兰。
 * 绿色 530 已让给合并线做专属色（rhythm-lines.ts），未识别改用离绿最远的紫端。 */
const GROUP_WAVELENGTHS: Record<EmotionGroup, number> = {
  warm: 585,
  heavy: 640,
  anxious: 470,
  unknown: 390,
};

const TIER_WIDTHS: Record<1 | 2 | 3, number> = { 1: 2, 2: 3.5, 3: 5 };

const WARM_3 = ["幸福", "爱慕", "心动", "惊喜"];
const WARM_2 = [
  "开心", "高兴", "欣慰", "感动", "感激", "温暖", "自豪", "骄傲",
  "释怀", "喜欢", "喜悦", "甜蜜", "暖心", "热爱", "庆幸",
];
const WARM_1 = ["放松", "轻松", "平静", "踏实", "希望", "期待", "安慰", "害羞", "满足"];

const HEAVY_3 = ["愤怒", "绝望", "心碎"];
const HEAVY_2 = ["生气", "难过", "伤心", "郁闷", "憋屈", "委屈", "悲伤", "厌恶", "无力"];
const HEAVY_1 = ["恼火", "窝火", "失落", "沮丧", "失望", "遗憾", "后悔", "懊恼", "麻木"];

const ANXIOUS_3 = ["恐慌", "恐惧"];
const ANXIOUS_2 = ["焦虑", "紧张", "不安", "心慌", "发慌", "羞耻", "内疚", "愧疚", "压抑"];
const ANXIOUS_1 = ["尴尬", "难堪", "迷茫", "烦闷", "烦躁", "疲惫", "孤独", "寂寞", "累"];

const TIER_TABLE: [EmotionGroup, 1 | 2 | 3, string[]][] = [
  ["warm", 3, WARM_3],
  ["warm", 2, WARM_2],
  ["warm", 1, WARM_1],
  ["heavy", 3, HEAVY_3],
  ["heavy", 2, HEAVY_2],
  ["heavy", 1, HEAVY_1],
  ["anxious", 3, ANXIOUS_3],
  ["anxious", 2, ANXIOUS_2],
  ["anxious", 1, ANXIOUS_1],
];

const LOOKUP = new Map<string, { group: EmotionGroup; tier: 1 | 2 | 3 }>();
for (const [group, tier, words] of TIER_TABLE) {
  for (const word of words) LOOKUP.set(word, { group, tier });
}

export function emotionStyle(word: string | null | undefined): EmotionLineStyle {
  const hit = word ? LOOKUP.get(word) : undefined;
  const group = hit?.group ?? "unknown";
  const tier = hit?.tier ?? 2;
  const wavelength = GROUP_WAVELENGTHS[group];
  return { group, tier, color: wavelengthToHex(wavelength), wavelength, width: TIER_WIDTHS[tier] };
}
