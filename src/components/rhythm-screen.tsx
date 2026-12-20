"use client";

import { useEffect, useRef } from "react";
import { buildRhythmLines, driftAt, growthAt, growthCycle, type RhythmLineInput } from "@/lib/rhythm-lines";
import { TREE_FEEDBACKS_LABEL, TREE_RECORDS_LABEL, WAVE_HINT } from "@/lib/copy";

/**
 * 点一下树洞后打开的全屏节律：每条记录一根**连续实线**（粗=有反馈，细=无反馈）。
 * 真机 WKWebView：避免 setLineDash 圆端点串成光点、避免每帧 hash(len) 重采样抖动、
 * 用稳定正弦 + round join 描边；devicePixelRatio 正确铺 backing store。
 */
export function RhythmScreen({
  records,
  feedbacks,
  entries,
  onClose,
}: {
  records: number;
  feedbacks: number;
  /** 全部记录的情绪与反馈状态，旧→新。 */
  entries: RhythmLineInput[];
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const entriesKey = entries
    .map((e) => {
      const words =
        e.feedbackEmotions && e.feedbackEmotions.length > 0
          ? e.feedbackEmotions.join("、")
          : (e.feedbackEmotion ?? "");
      return `${e.emotion ?? ""}:${e.hasFeedback ? 1 : 0}:${words}`;
    })
    .join("|");

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !ctx) return;
    const lines = buildRhythmLines(entries);

    let raf = 0;
    let width = 0;
    let height = 0;
    const resize = () => {
      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
      width = Math.max(1, window.innerWidth);
      height = Math.max(1, window.innerHeight);
      // 取整 CSS 尺寸，backing store 按 dpr；避免亚像素缓冲导致描边碎成点
      const cssW = Math.floor(width);
      const cssH = Math.floor(height);
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      width = cssW;
      height = cssH;
    };
    resize();
    window.addEventListener("resize", resize);

    const motes = Array.from({ length: 40 }, (_, k) => ({
      x: hash(k, 11),
      y: hash(k, 12),
      r: 1 + hash(k, 13) * 1.6,
      phase: hash(k, 14) * Math.PI * 2,
      speed: 0.008 + hash(k, 15) * 0.02,
    }));

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const SCROLL_SECONDS = 1.8;
    let scroll = 0;
    let scrollFrom = 0;
    let scrollTarget = 0;
    let scrollStart = -1;

    const draw = (now: number) => {
      const t = reduced ? 0 : (now - start) / 1000;
      if (scrollStart >= 0) {
        const p = Math.min(1, (t - scrollStart) / SCROLL_SECONDS);
        const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        scroll = scrollFrom + (scrollTarget - scrollFrom) * eased;
        if (p >= 1) scrollStart = -1;
      }
      ctx.clearRect(0, 0, width, height);

      const orbX = width * (0.5 + 0.18 * Math.sin(t * 0.21));
      const orbY = height * (0.42 + 0.1 * Math.cos(t * 0.17));
      const orbR = Math.min(width, height) * 0.55;
      const orb = ctx.createRadialGradient(orbX, orbY, 0, orbX, orbY, orbR);
      orb.addColorStop(0, "rgba(168, 198, 159, 0.09)");
      orb.addColorStop(1, "rgba(168, 198, 159, 0)");
      ctx.fillStyle = orb;
      ctx.fillRect(0, 0, width, height);

      for (const mote of motes) {
        const my = ((mote.y - t * mote.speed) % 1 + 1) % 1;
        ctx.globalAlpha = 0.2 + 0.28 * (0.5 + 0.5 * Math.sin(t * 1.3 + mote.phase));
        ctx.fillStyle = "#a8c69f";
        ctx.beginPath();
        ctx.arc(mote.x * width, my * height, mote.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      const n = lines.length;
      const glowScale = Math.min(1, 6 / Math.max(n, 1));
      const yBase = height * 0.88 + scroll;
      const edgeMargin = 34;
      const halfSpan = Math.max(0, width / 2 - edgeMargin);
      const cx = width / 2;
      let topTipY = Infinity;

      lines.forEach((line, i) => {
        const cycle = growthCycle(i, height);
        const { len, alpha } = growthAt(cycle, t);
        const tipY = yBase - len;
        if (alpha > 0.01 && len >= 6) topTipY = Math.min(topTipY, tipY);
        if (alpha <= 0.01 || len < 6 || tipY > height + 12) return;

        const driftPx = driftAt(cycle, t, halfSpan);
        const baseX = cx + driftPx;
        const maxLen = cycle.maxLen;
        const prox = halfSpan > 0 ? Math.min(1, Math.abs(driftPx) / halfSpan) : 0;
        const edgeEnv = 1 - Math.pow(prox, 1.4);
        const ampMax = 14 + hash(i, 2) * 10;
        const band = ((hash(i, 1) + i * 0.5) % 1 + 1) % 1;
        let deg = -14 + 28 * band;
        deg += deg >= 0 ? 4 : -4;
        const lean = Math.tan((deg * Math.PI) / 180);
        const leanRoom = Math.max(0, halfSpan / 1.4 - ampMax - 9);
        const leanBound =
          Math.sign(lean) * Math.min(Math.abs(lean), maxLen > 0 ? leanRoom / maxLen : 0);
        const leanX = (d: number) => edgeEnv * leanBound * maxLen * (1 - Math.exp(-d / maxLen));
        const k = (Math.PI * 2 * 1.5) / maxLen;
        const phase = hash(i, 3) * Math.PI * 2;
        // 连续正弦；不再加每段 hash 锯齿（真机会被描成离散光点）
        const amp = ampMax * edgeEnv * Math.min(1, len / (maxLen * 0.4));

        const pointAt = (d: number) => {
          const wave = Math.sin(d * k + t * 0.5 + phase);
          return {
            x: baseX + leanX(d) + amp * wave,
            y: yBase - d,
          };
        };

        // 细密取样 + 单路径连续 stroke；步长按 CSS 像素，不随 dpr 再碎
        const step = 1;
        const dStart = Math.max(0, yBase - (height + 8));
        const path = new Path2D();
        let first = true;
        for (let d = dStart; d <= len; d += step) {
          const p = pointAt(d);
          if (first) {
            path.moveTo(p.x, p.y);
            first = false;
          } else {
            path.lineTo(p.x, p.y);
          }
        }
        if (len > dStart) {
          const tip = pointAt(len);
          path.lineTo(tip.x, tip.y);
        }
        if (first) return;

        const tip = pointAt(len);
        const tipX = tip.x;
        const lineWidth = Math.max(line.thick ? 4 : 2, 1.5);

        // 实线：禁止 dash（圆 lineCap + dash 在 WKWebView 上会串成珍珠光点）
        ctx.setLineDash([]);
        ctx.lineCap = "round";
        ctx.lineJoin = "round";
        ctx.miterLimit = 2;
        ctx.strokeStyle = line.color;

        // 柔光：轻 shadow，避免大 blur 在真机上糊成断点
        ctx.globalAlpha = 0.22 * glowScale * alpha;
        ctx.lineWidth = lineWidth * (1 + 1.8 * glowScale);
        ctx.shadowColor = "transparent";
        ctx.shadowBlur = 0;
        ctx.stroke(path);

        ctx.globalAlpha = 0.96 * alpha;
        ctx.lineWidth = lineWidth;
        ctx.shadowColor = line.color;
        ctx.shadowBlur = 4 + 6 * glowScale;
        ctx.stroke(path);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;

        if (line.label) {
          const slope =
            leanBound * Math.exp(-len / maxLen) + amp * k * Math.cos(len * k + t * 0.5 + phase);
          const phi = Math.atan2(-1, slope);
          const side = tipX < 70 ? 1 : tipX > width - 70 ? -1 : i % 2 === 0 ? 1 : -1;
          const off = (line.thick ? 8 : 6) + (i % 4 >= 2 ? 5 : 0);
          const nx = Math.cos(phi + (side * Math.PI) / 2);
          const ny = Math.sin(phi + (side * Math.PI) / 2);
          const labelHang = 64;
          const topFade = Math.min(1, Math.max(0, tipY / 26));
          const bottomFade = Math.min(1, Math.max(0, (height - labelHang - tipY) / 28));
          const labelAlpha = alpha * 0.62 * Math.min(topFade, bottomFade);
          if (labelAlpha > 0.02) {
            ctx.save();
            ctx.translate(tipX + nx * off, tipY + ny * off);
            ctx.rotate(phi + Math.PI);
            ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.globalAlpha = labelAlpha;
            ctx.fillStyle = "#a9b8b0";
            ctx.shadowColor = "rgba(169, 184, 176, 0.9)";
            ctx.shadowBlur = 4;
            ctx.fillText(line.label, 3, 0);
            ctx.restore();
          }
        }
      });

      if (topTipY < height * 0.05 && scrollStart < 0 && !reduced) {
        scrollFrom = scroll;
        scrollTarget = scroll + (height * 2) / 3;
        scrollStart = t;
      }
      if (!reduced) raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entriesKey]);

  return (
    <div
      className="fixed inset-0 z-50"
      role="button"
      tabIndex={0}
      aria-label="回到记录"
      data-testid="rhythm-screen"
      style={{ background: "radial-gradient(ellipse at center, #14201a 0%, #0b120e 100%)" }}
      onClick={onClose}
      onKeyDown={(event) => {
        if (event.key === "Escape" || event.key === "Enter") onClose();
      }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" data-testid="rhythm-canvas" />
      <p
        className="absolute inset-x-0 text-center text-sm"
        style={{
          color: "#8aa583",
          top: "max(1.5rem, calc(env(safe-area-inset-top, 0px) + 0.5rem))",
        }}
      >
        {records} {TREE_RECORDS_LABEL} · {feedbacks} {TREE_FEEDBACKS_LABEL}
      </p>
      <p
        className="absolute inset-x-0 text-center text-sm"
        style={{
          color: "#8aa583",
          bottom: "max(1.5rem, calc(env(safe-area-inset-bottom, 0px) + 0.5rem))",
        }}
      >
        {WAVE_HINT}
      </p>
    </div>
  );
}

function hash(i: number, y: number): number {
  const v = Math.sin(i * 127.1 + y * 311.7) * 43758.5453;
  return v - Math.floor(v);
}
