/**
 * 可见光谱取色：红端约 620–750nm，紫端约 380–450nm。
 * 情绪颜色按波长在这条光谱上取；合并线有专属绿（rhythm-lines.ts），不再沿光谱迁移。
 * 渲染统一做冷淡处理：降饱和、轻轻向冷灰靠，但保持色相身份和发光明度带，
 * 看起来是冷而通透的光，不是艳色也不是灰。
 */

/** 光谱两端（nm）。 */
export const WAVELENGTH_VIOLET = 380;
export const WAVELENGTH_RED = 750;

/** 发光亮度带：所有光谱色换算后落在这个明度区间，看起来在发光。 */
const LUMINOUS_MIN = 0.56;
const LUMINOUS_MAX = 0.64;

/** 冷淡处理：饱和度保留比例，以及向冷灰靠的混合比与目标色。 */
const COOL_SATURATION = 0.4;
const COOL_MIX = 0.12;
const COOL_TINT: [number, number, number] = [0.6, 0.68, 0.78];

/**
 * 波长(nm) → HEX 颜色。经典波长→RGB 分段近似（380–750nm），
 * 两端按视觉灵敏度衰减，gamma 0.8，再提到发光亮度带并做冷淡处理。
 */
export function wavelengthToHex(nm: number): string {
  const w = Math.min(WAVELENGTH_RED, Math.max(WAVELENGTH_VIOLET, nm));
  let r = 0;
  let g = 0;
  let b = 0;
  if (w < 440) {
    r = (440 - w) / 60;
    b = 1;
  } else if (w < 490) {
    g = (w - 440) / 50;
    b = 1;
  } else if (w < 510) {
    g = 1;
    b = (510 - w) / 20;
  } else if (w < 580) {
    r = (w - 510) / 70;
    g = 1;
  } else if (w < 645) {
    r = 1;
    g = (645 - w) / 65;
  } else {
    r = 1;
  }
  // 光谱两端人眼灵敏度衰减
  let factor = 1;
  if (w > 700) factor = 0.35 + (0.65 * (WAVELENGTH_RED - w)) / 50;
  else if (w < 420) factor = 0.35 + (0.65 * (w - WAVELENGTH_VIOLET)) / 40;
  const chan = (v: number) => Math.pow(v * factor, 0.8);
  const { h, s } = rgbToHsl(chan(r), chan(g), chan(b));
  const l = Math.min(LUMINOUS_MAX, Math.max(LUMINOUS_MIN, 0.5));
  const [vr, vg, vb] = hslToRgb(h, s * COOL_SATURATION, l);
  const mix = (v: number, t: number) => v + (t - v) * COOL_MIX;
  const to = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0");
  return `#${to(mix(vr, COOL_TINT[0]))}${to(mix(vg, COOL_TINT[1]))}${to(mix(vb, COOL_TINT[2]))}`;
}

/** HEX 转 HSL（h 0–360，s/l 0–1）。 */
export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  return rgbToHsl(r, g, b);
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h: number;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return { h, s, l };
}

/** HSL（h 0–360，s/l 0–1）转 RGB（各通道 0–1）。 */
function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const hue = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = l - c / 2;
  let rgb: [number, number, number];
  if (hue < 60) rgb = [c, x, 0];
  else if (hue < 120) rgb = [x, c, 0];
  else if (hue < 180) rgb = [0, c, x];
  else if (hue < 240) rgb = [0, x, c];
  else if (hue < 300) rgb = [x, 0, c];
  else rgb = [c, 0, x];
  return [rgb[0] + m, rgb[1] + m, rgb[2] + m];
}

/** HSL（h 0–360，s/l 0–1）转 HEX。 */
export function hslToHex(h: number, s: number, l: number): string {
  const [r, g, b] = hslToRgb(h, s, l);
  const to = (v: number) => Math.round(v * 255).toString(16).padStart(2, "0");
  return `#${to(r)}${to(g)}${to(b)}`;
}
