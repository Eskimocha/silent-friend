import { test } from "node:test";
import assert from "node:assert/strict";
import { buildRhythmLines, driftAt, growthAt, growthCycle, hexToHsl, MERGED_WAVELENGTH } from "./rhythm-lines";
import { emotionStyle } from "./emotion-style";
import { wavelengthToHex } from "./spectrum";

function inputs(count: number, emotion: string | null, hasFeedback: boolean) {
  return Array.from({ length: count }, () => ({ emotion, hasFeedback }));
}

test("无反馈是细线，有反馈是粗线，颜色按情绪", () => {
  const lines = buildRhythmLines([
    { emotion: "委屈", hasFeedback: false },
    { emotion: "委屈", hasFeedback: true },
    { emotion: "放松", hasFeedback: false },
  ]);
  assert.equal(lines.length, 3);
  assert.equal(lines[0].thick, false);
  assert.equal(lines[0].color, emotionStyle("委屈").color);
  assert.equal(lines[1].thick, true);
  assert.equal(lines[1].color, emotionStyle("委屈").color);
  assert.equal(lines[2].color, emotionStyle("放松").color);
  assert.ok(lines.every((line) => line.mergeLevel === 0));
});

test("正好 10 条不合并，超过 10 条才合并", () => {
  assert.equal(buildRhythmLines(inputs(10, "委屈", false)).length, 10);
  const eleven = buildRhythmLines(inputs(11, "委屈", false));
  assert.equal(eleven.length, 2);
});

test("11 条同色细线：每 10 条合成一根专属绿的细线，余下保持原样", () => {
  const source = emotionStyle("委屈");
  const lines = buildRhythmLines(inputs(11, "委屈", false));
  const [merged, remainder] = lines;
  assert.equal(merged.mergeLevel, 1);
  assert.equal(merged.thick, false, "合并层级本身仍是细线");
  assert.notEqual(merged.color, source.color);
  assert.equal(remainder.color, source.color);
  assert.equal(remainder.thick, false);
  assert.equal(remainder.mergeLevel, 0);
  assert.equal(merged.wavelength, MERGED_WAVELENGTH, "合并线固定专属绿波长，不再迁移");
  assert.equal(merged.color, wavelengthToHex(MERGED_WAVELENGTH));
});

test("合并线的绿色与未识别色明确区分，两者都在低饱和冷淡带", () => {
  const merged = buildRhythmLines(inputs(11, "委屈", false))[0];
  const unknown = emotionStyle(null);
  const mg = hexToHsl(merged.color);
  const ug = hexToHsl(unknown.color);
  const hueGap = Math.min(Math.abs(mg.h - ug.h), 360 - Math.abs(mg.h - ug.h));
  assert.ok(hueGap >= 120, `合并绿与未识别色色相差距 ${hueGap}°`);
  for (const { s, l } of [mg, ug]) {
    assert.ok(s >= 0.12 && s <= 0.45, `饱和度 ${s}`);
    assert.ok(l >= 0.54 && l <= 0.66, `明度 ${l}`);
  }
});

test("21 条同色细线合成两根，位置保持在原顺序里", () => {
  const lines = buildRhythmLines(inputs(21, "委屈", false));
  assert.equal(lines.length, 3);
  assert.deepEqual(lines.map((line) => line.mergeLevel), [1, 1, 0]);
});

test("粗线合并出来仍是细线，粗线本身不因此变细", () => {
  const lines = buildRhythmLines(inputs(11, "放松", true));
  const merged = lines.filter((line) => line.mergeLevel === 1);
  const originals = lines.filter((line) => line.mergeLevel === 0);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].thick, false, "合并层级是细线");
  assert.equal(originals.length, 1);
  assert.equal(originals[0].thick, true, "余下的有反馈记录仍是粗线");
});

test("合并出的绿线再超过 10 条会再合并，颜色保持绿不迁移", () => {
  // 115 = 11×10 + 5：11 根一级合并，再超 10，二级合并一次
  const lines = buildRhythmLines(inputs(115, "委屈", false));
  const byLevel = (level: number) => lines.filter((line) => line.mergeLevel === level);
  assert.equal(byLevel(0).length, 5);
  assert.equal(byLevel(1).length, 1);
  assert.equal(byLevel(2).length, 1);
  assert.equal(lines.length, 7);
  assert.equal(byLevel(2)[0].wavelength, MERGED_WAVELENGTH, "再合并仍是专属绿");
  assert.equal(byLevel(2)[0].color, byLevel(1)[0].color, "绿色不随层级变化");
  assert.equal(byLevel(2)[0].records, 100);
  assert.ok(byLevel(2)[0].thick === false && byLevel(1)[0].thick === false);
});

test("不同颜色或不同粗细不互相合并", () => {
  const lines = buildRhythmLines([
    ...inputs(6, "委屈", false),
    ...inputs(6, "放松", false),
    ...inputs(6, "委屈", true),
  ]);
  assert.equal(lines.length, 18);
  assert.ok(lines.every((line) => line.mergeLevel === 0));
});

test("光谱色冷淡但不灰：各情绪组与合并色都在低饱和带", () => {
  for (const word of ["开心", "委屈", "焦虑", null] as const) {
    const { s, l } = hexToHsl(emotionStyle(word).color);
    assert.ok(s >= 0.12 && s <= 0.45, `${word ?? "未识别"} 的颜色饱和度 ${s}`);
    assert.ok(l >= 0.54 && l <= 0.66, `${word ?? "未识别"} 的明度 ${l}`);
  }
  const merged = buildRhythmLines(inputs(11, "委屈", false))[0];
  assert.ok(hexToHsl(merged.color).s <= 0.45, "合并色同样冷淡");
});

test("线端标注：细线写 AI 情绪，粗线有纠正写两个词，一致就只写一个", () => {
  const [thin, thickAgree, thickCorrected] = buildRhythmLines([
    { emotion: "放松", hasFeedback: false },
    { emotion: "委屈", hasFeedback: true },
    { emotion: "愤怒", hasFeedback: true, feedbackEmotion: "委屈" },
  ]);
  assert.equal(thin.label, "放松");
  assert.equal(thickAgree.label, "委屈");
  assert.equal(thickCorrected.label, "愤怒→委屈");
  // 纠正词和 AI 词一致时不重复写
  const [same] = buildRhythmLines([{ emotion: "委屈", hasFeedback: true, feedbackEmotion: "委屈" }]);
  assert.equal(same.label, "委屈");
  // 多种真实感受：与原情绪相同的也保留在箭头右侧
  const [multi] = buildRhythmLines([
    { emotion: "悲伤", hasFeedback: true, feedbackEmotions: ["悲伤", "受挫"] },
  ]);
  assert.equal(multi.label, "悲伤→悲伤、受挫");
  // 认不出情绪的线没有标注
  const [unknown] = buildRhythmLines([{ emotion: null, hasFeedback: false }]);
  assert.equal(unknown.label, null);
});

test("合并线标注写主导情绪「XX等情绪」，频次最高者当选", () => {
  const [merged] = buildRhythmLines(inputs(11, "委屈", false));
  assert.equal(merged.records, 10);
  assert.equal(merged.label, "委屈等情绪");
  const level2 = buildRhythmLines(inputs(115, "委屈", false)).filter((line) => line.mergeLevel === 2);
  assert.equal(level2[0].records, 100);
  assert.equal(level2[0].label, "委屈等情绪");
});

test("主导情绪：混色同组按频次取，并列取先出现的，全未识别则无标注", () => {
  // 6 悲伤 + 5 难过：同组同色（都是沉 640），合并后 悲伤 6 票主导
  const mixed = buildRhythmLines([...inputs(6, "悲伤", false), ...inputs(5, "难过", false)]);
  assert.equal(mixed.length, 2);
  assert.equal(mixed[0].label, "悲伤等情绪");
  assert.equal(mixed[0].records, 10);
  // 5 悲伤 + 5 难过并列：先出现的 悲伤 当选
  const tied = buildRhythmLines([...inputs(5, "悲伤", false), ...inputs(6, "难过", false)]);
  assert.equal(tied[0].label, "悲伤等情绪");
  // 二级合并跨颜色混编：委屈（沉）与放松（暖）的合集再合并，票数按原始记录累计
  const deep = buildRhythmLines([...inputs(11, "委屈", false), ...inputs(115, "放松", false)]);
  const level2 = deep.filter((line) => line.mergeLevel === 2);
  assert.equal(level2.length, 1);
  assert.equal(level2[0].label, "放松等情绪");
  // 11 条全未识别：合并成绿线但没有任何情绪可写
  const [unknownMerged] = buildRhythmLines(inputs(11, null, false));
  assert.equal(unknownMerged.mergeLevel, 1);
  assert.equal(unknownMerged.color, wavelengthToHex(MERGED_WAVELENGTH));
  assert.equal(unknownMerged.label, null);
});

test("生长：只长不褪、顶端逐帧连续、只有苗头淡入", () => {
  const cycle = growthCycle(3, 800);
  let prev = growthAt(cycle, -cycle.phase);
  assert.equal(prev.len, 0);
  assert.equal(prev.alpha, 0);
  const maxStep = (cycle.speed + cycle.modAmp * cycle.modOmega) * 0.05;
  for (let u = 0.05; u <= 300; u += 0.05) {
    const cur = growthAt(cycle, u - cycle.phase);
    // 单调增长、无回卷无跳变（步长不超过最高瞬时速率 × 间隔）
    assert.ok(cur.len > prev.len, `只长不褪 (u=${u})`);
    assert.ok(cur.len - prev.len <= maxStep + 1e-9, `连续无跳变 (u=${u})`);
    assert.ok(Math.abs(cur.alpha - prev.alpha) <= 0.85 * 0.05 + 1e-9, `透明度连续 (u=${u})`);
    prev = cur;
  }
  // 300 秒后仍在长：没有到顶淡出
  assert.ok(prev.alpha === 1);
});

test("生长：速率随时间低频起伏，时快时慢但恒为正、长期均值贴近基准", () => {
  const cycle = growthCycle(5, 800);
  assert.ok((Math.PI * 2) / cycle.modOmega >= 40, "调制周期足够慢，不抖");
  assert.ok(cycle.modAmp * cycle.modOmega > cycle.speed * 0.3, "变速幅度足够大，快慢真的互换");
  // 瞬时速率 = speed + modAmp·ω·cos(ωu+φ)：整周期采样应同时出现快于和慢于基准的段
  let faster = 0;
  let slower = 0;
  const dt = 0.05;
  for (let u = 0; u <= 240; u += dt) {
    const rate = (growthAt(cycle, u + dt - cycle.phase).len - growthAt(cycle, u - cycle.phase).len) / dt;
    assert.ok(rate > 0, `速率恒为正 (u=${u})`);
    if (rate > cycle.speed * 1.05) faster++;
    if (rate < cycle.speed * 0.95) slower++;
  }
  assert.ok(faster > 100 && slower > 100, `快段 ${faster} 慢段 ${slower} 交替出现`);
  // 长期（多个整周期）平均长度贴近基准速度推算值：振荡整周期抵消
  const period = (Math.PI * 2) / cycle.modOmega;
  const u0 = 10;
  const span = period * 3;
  const grown = growthAt(cycle, u0 + span - cycle.phase).len - growthAt(cycle, u0 - cycle.phase).len;
  assert.ok(Math.abs(grown - cycle.speed * span) < 1e-6, "均值回归基准");
});

test("生长：所有线共用基准速度，差距有界、领跑者随时间更替", () => {
  const height = 844;
  const cycles = Array.from({ length: 8 }, (_, i) => growthCycle(i, height));
  const [a, b] = cycles;
  assert.equal(a.speed, b.speed, "基准速度共用，不给任何线固定偏置");
  // 任意两线的长度差有界：常数相位差 + 两边振荡全程摆幅（各 2×modAmp）
  const bound = a.speed * Math.abs(a.phase - b.phase) + 2 * (a.modAmp + b.modAmp);
  for (let t = 0; t <= 900; t += 3) {
    const gap = Math.abs(growthAt(a, t).len - growthAt(b, t).len);
    assert.ok(gap <= bound + 1e-9, `长度差有界 (t=${t})`);
  }
  // 差距有界且远小于一屏：慢线不会被永久甩出可视区
  assert.ok(bound < height * 0.9, `最坏差距 ${bound.toFixed(0)}px 仍在一屏内`);
  // 领跑者更替：前 8 条线十分钟内最长得主多次换人（落后的追上并超过）
  const leaders = new Set<number>();
  let prevLeader = -1;
  let switches = 0;
  for (let t = 0; t <= 600; t += 5) {
    let best = -1;
    let bestLen = -1;
    cycles.forEach((cycle, i) => {
      const { len } = growthAt(cycle, t);
      if (len > bestLen) {
        bestLen = len;
        best = i;
      }
    });
    leaders.add(best);
    if (prevLeader >= 0 && best !== prevLeader) switches += 1;
    prevLeader = best;
  }
  assert.ok(leaders.size >= 3, `领跑者应有多个，实际 ${leaders.size}`);
  assert.ok(switches >= 6, `领跑者应多次易位，实际 ${switches}`);
});

test("横移：全程扫过可用宽度、到边回头、平滑有界", () => {
  const halfSpan = 161; // 390 窄屏的半跨（中心到边沿留白）
  const a = growthCycle(0, 800);
  const b = growthCycle(1, 800);
  assert.notEqual(a.driftPhase, b.driftPhase, "各线横移相位不同，才会交替");
  const period = (Math.PI * 2) / a.driftOmega;
  assert.ok(period >= 360 && period <= 576, `一个来回 ${period.toFixed(1)}s，约为上一版 120–192s 的三分之一速度`);
  assert.ok(a.driftAmp2Ratio > 0.1 && a.driftAmp2Ratio < 0.35, "第二谐波让运动像游动");
  assert.ok(a.driftGainPos > 0 && a.driftGainNeg > 0, "两半波各自归一");
  // 有界：归一化坐标永不越过 ±1（边沿），两个半波怎么叠加都不出画
  for (let t = 0; t <= 300; t += 0.37) {
    assert.ok(Math.abs(driftAt(a, t, halfSpan)) <= halfSpan * 1.0001 + 1e-9);
  }
  // 平滑：相邻 50ms 位移增量有界（raw 角速度 ≤ ω(1+r)，增益过渡带再加 0.5 余量）
  const maxGain = Math.max(a.driftGainPos, a.driftGainNeg);
  const maxStep = halfSpan * a.driftOmega * (1 + a.driftAmp2Ratio) * (maxGain + 0.5) * 0.05;
  for (let t = 0; t <= 120; t += 0.05) {
    assert.ok(
      Math.abs(driftAt(a, t + 0.05, halfSpan) - driftAt(a, t, halfSpan)) <= maxStep + 1e-9,
      `不瞬移 (t=${t})`,
    );
  }
});

test("横移：每条线每个周期都从左边缘走到右边缘再回来", () => {
  const halfSpan = 161;
  for (let i = 0; i < 8; i++) {
    const cycle = growthCycle(i, 800);
    const period = (Math.PI * 2) / cycle.driftOmega;
    const previous = 120 + 72 * ((i * 0.61803398875) % 1);
    assert.ok(Math.abs(period - previous * 3) < 1e-6, `线${i} 来回 ${period.toFixed(2)}s 应为上一版 ${previous.toFixed(2)}s 的三倍`);
    let hi = -Infinity;
    let lo = Infinity;
    for (let t = 0; t <= period; t += 0.02) {
      const v = driftAt(cycle, t, halfSpan);
      if (v > hi) hi = v;
      if (v < lo) lo = v;
    }
    // 正/负半波分别归一：两侧边沿每个周期都恰好到达（实测缺口 <0.001px）
    assert.ok(hi >= halfSpan * 0.999, `线${i} 到达右边沿（峰值 ${hi.toFixed(1)}/${halfSpan}）`);
    assert.ok(lo <= -halfSpan * 0.999, `线${i} 到达左边沿（谷值 ${lo.toFixed(1)}/${halfSpan}）`);
  }
});

test("横移：任意 216 秒窗口都大幅在动，有来有回、各线不同步", () => {
  const halfSpan = 161;
  // 再降到三分之一后，216 秒窗口走的是上一版 72 秒窗口的同一段路程。
  // 峰谷差不因减速而缩小（最早 12 秒窗实测最坏 44.9px，留足余量）
  for (let i = 0; i < 8; i++) {
    const cycle = growthCycle(i, 800);
    let minSwing = Infinity;
    for (let t0 = 0; t0 <= 1152; t0 += 36) {
      let lo = Infinity;
      let hi = -Infinity;
      for (let t = t0; t <= t0 + 216; t += 1.8) {
        const v = driftAt(cycle, t, halfSpan);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      minSwing = Math.min(minSwing, hi - lo);
    }
    assert.ok(minSwing >= 30, `线${i} 最不利 216 秒窗口峰谷 ${minSwing.toFixed(1)}px`);
    // 1350 秒 = 上一版 450 秒观察窗的三倍，方向反转次数应保持（来回游，不是漂向一边）
    let reversals = 0;
    let prevSign = 0;
    for (let t = 0; t <= 1350; t += 4.5) {
      const sign = Math.sign(driftAt(cycle, t + 4.5, halfSpan) - driftAt(cycle, t, halfSpan));
      if (sign !== 0 && prevSign !== 0 && sign !== prevSign) reversals += 1;
      if (sign !== 0) prevSign = sign;
    }
    assert.ok(reversals >= 4, `线${i} 1350 秒反转 ${reversals} 次`);
  }
  // 各线不同步：两两横移序列相关性都不能接近 1（不是整屏一起平移；观察窗随时长再乘 3）
  const series = Array.from({ length: 8 }, (_, i) => {
    const cycle = growthCycle(i, 800);
    return Array.from({ length: 241 }, (_, k) => driftAt(cycle, k * 9, halfSpan));
  });
  const corr = (xs: number[], ys: number[]) => {
    const n = xs.length;
    const mx = xs.reduce((s, v) => s + v, 0) / n;
    const my = ys.reduce((s, v) => s + v, 0) / n;
    let cov = 0;
    let vx = 0;
    let vy = 0;
    for (let k = 0; k < n; k++) {
      cov += (xs[k] - mx) * (ys[k] - my);
      vx += (xs[k] - mx) ** 2;
      vy += (ys[k] - my) ** 2;
    }
    return cov / Math.sqrt(vx * vy);
  };
  for (let i = 0; i < series.length; i++) {
    for (let j = i + 1; j < series.length; j++) {
      assert.ok(Math.abs(corr(series[i], series[j])) < 0.95, `线${i}/线${j} 不应长期同步`);
    }
  }
});

test("生长参数：基准速度共用，振荡/横移参数错开且速率恒正有据", () => {
  const a = growthCycle(0, 800);
  const b = growthCycle(1, 800);
  assert.equal(a.speed, b.speed);
  assert.equal(a.speed, (800 * 0.62) / 38);
  assert.ok(a.maxLen >= 800 * 0.55 && a.maxLen <= 800 * 0.75);
  assert.notEqual(a.modPhase, b.modPhase);
  assert.notEqual(a.modOmega, b.modOmega);
  for (let i = 0; i < 12; i++) {
    const cycle = growthCycle(i, 800);
    // 构造保证：modAmp·modOmega ≤ 0.85·speed，瞬时速率最低留在基准的 15%
    assert.ok(cycle.modAmp * cycle.modOmega <= 0.85 * cycle.speed + 1e-9, `线${i} 速率恒为正`);
    assert.ok(cycle.phase >= 0 && cycle.phase <= 10, `线${i} 起始相位有界`);
    assert.ok(cycle.driftAmp2Ratio > 0 && cycle.driftAmp2Ratio < 1, `线${i} 第二谐波占比`);
    const driftPeriod = (Math.PI * 2) / cycle.driftOmega;
    assert.ok(driftPeriod >= 360 && driftPeriod <= 576, `线${i} 一个来回 ${driftPeriod.toFixed(1)}s`);
    // 增益 = 半波峰值的倒数：峰值 ≤(1−r)+r=1 故增益 ≥1；峰值 ≥1−2r 故增益 ≤1/(1−2r)
    assert.ok(cycle.driftGainPos >= 1 - 1e-9 && cycle.driftGainPos <= 1 / (1 - 2 * cycle.driftAmp2Ratio) + 1e-6, `线${i} 正半波增益 ${cycle.driftGainPos}`);
    assert.ok(cycle.driftGainNeg >= 1 - 1e-9 && cycle.driftGainNeg <= 1 / (1 - 2 * cycle.driftAmp2Ratio) + 1e-6, `线${i} 负半波增益 ${cycle.driftGainNeg}`);
  }
});
