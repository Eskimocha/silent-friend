import { RHYTHM_DOMINANT_LABEL } from "./copy";
import { emotionStyle } from "./emotion-style";
import { rhythmCorrectionLabel } from "./feeling-infer";
import { wavelengthToHex } from "./spectrum";

export interface RhythmLineInput {
  /** AI 识别出的情绪（认不出是 null），颜色也用它。 */
  emotion: string | null;
  /** 有反馈的记录是粗线，没有是细线。 */
  hasFeedback: boolean;
  /**
   * 反馈里抽出的情绪词（可多个）。
   * 与 AI 全一致不画箭头；有多出来的词则「原情绪→词1、词2」（含与原情绪相同的词）。
   * 旧字段 feedbackEmotion 仍可用（单词）。
   */
  feedbackEmotions?: string[] | null;
  /** @deprecated 单词；优先用 feedbackEmotions */
  feedbackEmotion?: string | null;
}

export interface RhythmLine {
  color: string;
  /** 在可见光谱上的波长（nm）；合并线固定为专属绿波长，不再迁移。 */
  wavelength: number;
  /** 粗线=有反馈的记录；合并出来的线一律是细线。 */
  thick: boolean;
  /** 0=单个记录；≥1=合并层级，颜色始终是专属绿，只有合集规模随层级变大。 */
  mergeLevel: number;
  /** 合并进这条线的原始记录数（未合并=1）。 */
  records: number;
  /** 线端标注：单个记录写情绪（有纠正就「AI词→用户词」），合并线写主导情绪「XX等情绪」。 */
  label: string | null;
  /** 合集内各情绪的票数和（按记录数计），仅合并逻辑用来取主导情绪。 */
  votes: Record<string, number>;
}

/** 相同颜色且相同粗细的线超过这个数，每这么多条合并成一根。 */
export const MERGE_EVERY = 10;

/** 合并线的专属波长（nm）：530 绿。未识别情绪已让出绿色（见 emotion-style.ts）。 */
export const MERGED_WAVELENGTH = 530;

/**
 * 节律线条：每条记录一根（粗=有反馈，细=无反馈，颜色按情绪光谱）。
 * 同色同粗超过 10 条后，每 10 条按原顺序合并成一根专属绿的细线；
 * 绿色线再超过 10 条就再合并，颜色保持绿、不再向紫端迁移。
 * 合并线标注取合集内的主导情绪：按记录数计频次最高者；
 * 并列时取合集中最先出现（原顺序首个达到并列最高频次）的那个。
 */
export function buildRhythmLines(inputs: RhythmLineInput[]): RhythmLine[] {
  let lines: RhythmLine[] = inputs.map((input) => {
    const style = emotionStyle(input.emotion);
    const words =
      input.feedbackEmotions && input.feedbackEmotions.length > 0
        ? input.feedbackEmotions
        : input.feedbackEmotion
          ? [input.feedbackEmotion]
          : [];
    const corrected = input.hasFeedback ? rhythmCorrectionLabel(input.emotion, words) : null;
    return {
      color: style.color,
      wavelength: style.wavelength,
      thick: input.hasFeedback,
      mergeLevel: 0,
      records: 1,
      label: corrected ?? input.emotion,
      votes: input.emotion ? { [input.emotion]: 1 } : {},
    };
  });
  for (let guard = 0; guard < 8; guard++) {
    const groups = new Map<string, number[]>();
    lines.forEach((line, idx) => {
      const key = `${line.color}|${line.thick ? 1 : 0}`;
      const group = groups.get(key);
      if (group) group.push(idx);
      else groups.set(key, [idx]);
    });
    const replace = new Map<number, RhythmLine[]>();
    let didMerge = false;
    for (const idxs of groups.values()) {
      if (idxs.length <= MERGE_EVERY) continue;
      didMerge = true;
      const count = Math.floor(idxs.length / MERGE_EVERY);
      const mergedColor = wavelengthToHex(MERGED_WAVELENGTH);
      idxs.forEach((idx, ordinal) => {
        if ((ordinal + 1) % MERGE_EVERY === 0) {
          const records = MERGE_EVERY * lines[idx].records;
          // 票数直接累加：每条线的 votes 总和恒等于它代表的记录数，不用再加权
          const votes: Record<string, number> = {};
          for (let back = MERGE_EVERY - 1; back >= 0; back--) {
            const part = lines[idxs[ordinal - back]];
            for (const [word, num] of Object.entries(part.votes)) {
              votes[word] = (votes[word] ?? 0) + num;
            }
          }
          // 主导情绪：频次最高；严格大于才替换，并列时保留先出现的那个
          let dominant: string | null = null;
          let top = 0;
          for (const [word, num] of Object.entries(votes)) {
            if (num > top) {
              top = num;
              dominant = word;
            }
          }
          replace.set(idx, [
            {
              color: mergedColor,
              wavelength: MERGED_WAVELENGTH,
              thick: false,
              mergeLevel: lines[idx].mergeLevel + 1,
              records,
              label: dominant ? RHYTHM_DOMINANT_LABEL(dominant) : null,
              votes,
            },
          ]);
        } else if (ordinal < count * MERGE_EVERY) {
          replace.set(idx, []);
        }
      });
    }
    if (!didMerge) break;
    const next: RhythmLine[] = [];
    lines.forEach((line, idx) => {
      const rep = replace.get(idx);
      if (rep) next.push(...rep);
      else next.push(line);
    });
    lines = next;
  }
  return lines;
}

/**
 * 一条线的生长参数：从共用基线长个儿，不回卷——
 * 任一条到顶后整个坐标系平滑上移（组件负责），线本身只长不褪。
 * 所有线共用同一个基准速度：长度差距有界，慢线不会被快线越甩越远，
 * 坐标系上移多少轮慢线都留在画面里。领先/落后靠每条线各自的有界振荡
 * 交替互换——快的会变慢、慢的会变快，落后的能追上并适当超过，
 * 而不是每条线背一个固定的速度偏置（旧设计下快线永久领先）。
 * 横坐标在整条可用宽度里全程扫掠：每条线都从左边沿游到右边沿再游
 * 回来，不是小幅游动。波形 = (1−r)·sinθ + r·sin(2θ+δ)，第二谐波与
 * 主谐波锁相（2θ 同周期），正/负半波分别归一——无论谐波比例如何，
 * 每个周期都恰好触及 ±1（两侧边沿），走到边就回头。各线一个来回
 * 360–576 秒（在 120–192 秒上再降到三分之一，幅度不缩小）、相位按黄金比
 * 摊派：互不同步、相对位置一直流动，各游各的，不是整屏一起平移。
 * 组件把归一化坐标乘上半跨（halfSpan）得到像素，并按靠边程度收紧
 * 波幅/斜向，线身与标注都不会被裁出画外。
 */
export interface GrowthCycle {
  /** 基准生长速度 px/s：所有线共用同一基准，差距只靠振荡拉开。 */
  speed: number;
  /** 自然长度（正弦波密度、斜向累积上限按它取）。 */
  maxLen: number;
  /** 起始相位（秒），让各线初始长度错开；只是有界常数偏移，振荡能抹平。 */
  phase: number;
  /** 长度振荡幅度 px（有界）：领先/落后随它互换。 */
  modAmp: number;
  /** 振荡角频率 rad/s：周期约 46–78 秒，足够慢才不会抖。 */
  modOmega: number;
  /** 振荡相位（弧度），各线错开。 */
  modPhase: number;
  /** 横移主谐波角频率 rad/s：一个来回 360–576 秒（120–192 再降到三分之一），半个周期内从一侧边沿游到另一侧。 */
  driftOmega: number;
  /** 横移主谐波相位（弧度），各线错开才交替。 */
  driftPhase: number;
  /** 第二谐波的幅度占比（0–1）：同周期锁相的倍频分量，让扫掠像游动不像钟摆。 */
  driftAmp2Ratio: number;
  /** 第二谐波相位（弧度，与主谐波锁相成 2θ+δ）。 */
  driftPhase2: number;
  /** 正半波归一化增益：raw≥0 时乘它，保证正峰恰好到 +1（右侧边沿）。 */
  driftGainPos: number;
  /** 负半波归一化增益：raw<0 时乘它，保证负峰恰好到 −1（左侧边沿）。 */
  driftGainNeg: number;
}

/**
 * 横移的周期与相位不按哈希随机、按黄金比摊派：随机抽签会让两条线撞上
 * 相近周期而长期同步（整屏一起平移感）；黄金比序列让任意两条线的周期
 * 都错开，相对相位随时间流动，各线各游各的。
 */
const DRIFT_PERIOD_GOLDEN = 0.61803398875;
const DRIFT_PHASE_GOLDEN = 2.39996322972865332;

export function growthCycle(i: number, height: number): GrowthCycle {
  const maxLen = height * (0.55 + hash01(i, 23) * 0.2);
  const speed = (height * 0.62) / 38;
  const modOmega = (Math.PI * 2) / (46 + hash01(i, 32) * 32);
  // 振幅按 modAmp·modOmega ≤ 0.85·speed 封顶：瞬时速率最低也留在基准的 15%
  // 以上（只长不褪），同时振幅足够大，领先/落后确实会随时间互换
  const modAmp = ((0.5 + hash01(i, 31) * 0.35) * 0.85 * speed) / modOmega;
  const driftR = 0.15 + hash01(i, 44) * 0.13;
  const driftP2 = (i * DRIFT_PHASE_GOLDEN * 1.7 + hash01(i, 45) * 0.4) % (Math.PI * 2);
  return {
    speed,
    maxLen,
    phase: hash01(i, 21) * 10,
    modAmp,
    modOmega,
    modPhase: hash01(i, 33) * Math.PI * 2,
    driftOmega: (Math.PI * 2) / (360 + 216 * ((i * DRIFT_PERIOD_GOLDEN) % 1)),
    driftPhase: (i * DRIFT_PHASE_GOLDEN + hash01(i, 43) * 0.4) % (Math.PI * 2),
    driftAmp2Ratio: driftR,
    driftPhase2: driftP2,
    ...driftGains(i, driftR, driftP2),
  };
}

/**
 * 正/负半波各自归一：两半波峰值一般不相等（第二谐波让它们不对称），
 * 分别取倒数做增益，两侧边沿才都恰好走到。峰值只取决于 (r, δ)，
 * 与主相位无关；按线索引缓存，免得每帧重算。
 */
const driftGainCache = new Map<number, { driftGainPos: number; driftGainNeg: number }>();
function driftGains(i: number, r: number, phase2: number) {
  let gains = driftGainCache.get(i);
  if (!gains) {
    let hi = 0;
    let lo = 0;
    for (let k = 0; k < 1440; k++) {
      const theta = (k / 1440) * Math.PI * 2;
      const v = (1 - r) * Math.sin(theta) + r * Math.sin(2 * theta + phase2);
      if (v > hi) hi = v;
      if (v < lo) lo = v;
    }
    gains = { driftGainPos: 1 / hi, driftGainNeg: 1 / Math.abs(lo) };
    driftGainCache.set(i, gains);
  }
  return gains;
}

/**
 * t 秒时的长度与透明度。长度 = 共用基准生长 + 有界振荡：
 * len = speed·u + modAmp·(sin(ωu+φ)−sinφ)，u=0 时归零；瞬时速率
 * speed + modAmp·ω·cos(ωu+φ) 恒为正——只长不褪、连续无跳变，
 * 且任何两条线的长度差有界（常数相位差加两边振幅），名次随振荡互换。
 * 只有苗头 1.2 秒淡入，之后不再淡出。
 */
export function growthAt(cycle: GrowthCycle, t: number): { len: number; alpha: number } {
  const u = Math.max(0, t + cycle.phase);
  const osc = cycle.modAmp * (Math.sin(cycle.modOmega * u + cycle.modPhase) - Math.sin(cycle.modPhase));
  return { len: cycle.speed * u + osc, alpha: Math.min(1, u / 1.2) };
}

/**
 * t 秒时整条线的横移量 px：归一化扫掠坐标（±1=两侧边沿）×halfSpan
 * （可用宽度的一半）。波形每周期恰好触及 ±1 各一次，走到边就回头。
 * 正/负半波分别归一，两个增益在过零附近用 smoothstep 平滑过渡，
 * 速率连续无衔接感。平移作用于整条线（底端仍锚在基线上，只是
 * x 缓动），平滑缓慢、不瞬移。
 */
export function driftAt(cycle: GrowthCycle, t: number, halfSpan: number): number {
  const r = cycle.driftAmp2Ratio;
  const theta = cycle.driftOmega * t + cycle.driftPhase;
  const raw = (1 - r) * Math.sin(theta) + r * Math.sin(2 * theta + cycle.driftPhase2);
  // 增益过渡带 |raw|<0.08：远低于两侧峰值，边沿到达不受影响
  const eps = 0.08;
  let w = 0;
  if (raw >= eps) w = 1;
  else if (raw > -eps) {
    const p = (raw / eps + 1) / 2;
    w = p * p * (3 - 2 * p);
  }
  const gain = cycle.driftGainNeg + (cycle.driftGainPos - cycle.driftGainNeg) * w;
  return halfSpan * raw * gain;
}

function hash01(i: number, k: number): number {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

export { hexToHsl } from "./spectrum";


