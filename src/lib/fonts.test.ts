import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const root = new URL("../..", import.meta.url);

function read(path: string) {
  return readFileSync(new URL(path, root), "utf8");
}

describe("统一字体", () => {
  it("全局 CSS 保留案例分享页的宋体栈和雅黑栈，并去掉楷体手写栈", () => {
    const css = read("src/app/globals.css");
    assert.equal(
      css.includes(
        '--font-sans: "PingFang SC", "Hiragino Sans GB", "Noto Sans SC", "Source Han Sans SC", "Microsoft YaHei", sans-serif;',
      ),
      true,
    );
    assert.equal(
      css.includes(
        '--font-serif: "Songti SC", "Noto Serif SC", "Source Han Serif SC", "PMingLiU", "Palatino Linotype", serif;',
      ),
      true,
    );
    assert.equal(css.includes("--font-hand"), false);
    assert.equal(css.includes("Kaiti SC"), false);
    assert.equal(css.includes("KaiTi"), false);
    assert.equal(css.includes(".gallery-main__heading"), true);
    assert.equal(css.includes(".gallery-case__text"), true);
    assert.equal(css.includes("font-family: var(--font-serif);"), true);
    assert.equal(css.includes(".gallery-vote"), true);
    assert.equal(css.includes("html.native-shell"), true);
    assert.equal(css.includes("--font-system:"), true);
  });

  it("写下页开场问句和输入不再用手写体，正文与案例分享正文同一套", () => {
    const page = read("src/components/record-page.tsx");
    assert.equal(page.includes("--font-hand"), false);
    assert.equal(page.includes("draft-hand-placeholder"), false);
    assert.equal(page.includes('data-testid="record-intro"'), true);
    assert.equal(page.includes("font-serif text-base leading-6 font-semibold"), true);
    assert.equal(page.includes("font-body"), true);
    assert.equal(page.includes("draft-placeholder"), true);
  });

  it("记录页正文走 font-body，案例分享入口标题仍是宋体", () => {
    const records = read("src/components/records-page.tsx");
    const entry = read("src/components/case-share-entry.tsx");
    assert.equal(records.includes("font-body whitespace-pre-wrap leading-7"), true);
    assert.equal(entry.includes("font-serif"), true);
  });

  it("原生壳组件只在 Capacitor 原生平台加上 native-shell", () => {
    const shell = read("src/components/native-font-shell.tsx");
    const layout = read("src/app/layout.tsx");
    assert.equal(shell.includes("Capacitor.isNativePlatform()"), true);
    assert.equal(shell.includes("native-shell"), true);
    assert.equal(layout.includes("<NativeFontShell />"), true);
  });
});
