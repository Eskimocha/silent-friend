import { test } from "node:test";
import assert from "node:assert/strict";
import { wavelengthToHex, WAVELENGTH_RED, WAVELENGTH_VIOLET } from "./spectrum";
import { hexToHsl } from "./rhythm-lines";

function rgb(hex: string): [number, number, number] {
  return [
    parseInt(hex.slice(1, 3), 16),
    parseInt(hex.slice(3, 5), 16),
    parseInt(hex.slice(5, 7), 16),
  ];
}

test("光谱两端：750nm 偏红，380nm 偏紫蓝", () => {
  const red = rgb(wavelengthToHex(WAVELENGTH_RED));
  assert.ok(red[0] > red[1] && red[0] > red[2], `红端 ${red}`);
  const violet = rgb(wavelengthToHex(WAVELENGTH_VIOLET));
  assert.ok(violet[2] >= violet[0] && violet[0] > violet[1], `紫端 ${violet}`);
});

test("中段：530nm 偏绿，470nm 偏蓝，585nm 偏金黄", () => {
  const green = rgb(wavelengthToHex(530));
  assert.ok(green[1] > green[0] && green[1] > green[2]);
  const blue = rgb(wavelengthToHex(470));
  assert.ok(blue[2] > blue[0] && blue[2] > blue[1]);
  const amber = rgb(wavelengthToHex(585));
  assert.ok(amber[0] > amber[2] && amber[1] > amber[2] && amber[0] >= amber[1]);
});

test("整条光谱冷淡但不灰：380–750 每隔 10nm 饱和度落在低位带、明度在发光带", () => {
  for (let nm = WAVELENGTH_VIOLET; nm <= WAVELENGTH_RED; nm += 10) {
    const { s, l } = hexToHsl(wavelengthToHex(nm));
    assert.ok(s >= 0.12 && s <= 0.45, `${nm}nm 饱和度 ${s}`);
    assert.ok(l >= 0.54 && l <= 0.66, `${nm}nm 明度 ${l}`);
  }
});

test("超界波长钳到光谱内", () => {
  assert.equal(wavelengthToHex(800), wavelengthToHex(WAVELENGTH_RED));
  assert.equal(wavelengthToHex(300), wavelengthToHex(WAVELENGTH_VIOLET));
});
