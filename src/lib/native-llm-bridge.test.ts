import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";

const root = join(import.meta.dirname, "../..");

describe("iOS 原生推理桥（llama.cpp）", () => {
  it("iOS Capacitor 为真时 refine 只走 LocalLlm，源码无回落 ORT", () => {
    const refine = readFileSync(join(root, "src/lib/refine.ts"), "utf8");
    assert.equal(refine.includes('getPlatform() === "ios"'), true);
    assert.equal(refine.includes("isIosNativeShell"), true);
    assert.equal(refine.includes("local-model.native"), true);
    assert.equal(refine.includes("generateOnNative"), true);
    assert.equal(refine.includes("local-model.browser"), true);
    // 不得再按 isNativeLlmAvailable 决定是否回落浏览器 ORT
    assert.equal(refine.includes("isNativeLlmAvailable"), false);
    assert.match(refine, /禁止.*回落|绝不回落|不得.*ORT/);
    // iOS 分支后直接 return native，中间不能再无条件 import browser
    const iosBlock = refine.slice(
      refine.indexOf("if (isIosNativeShell())"),
      refine.indexOf("const { generateInBrowser }"),
    );
    assert.equal(iosBlock.includes("generateOnNative"), true);
    assert.equal(iosBlock.includes("generateInBrowser"), false);
    assert.equal(iosBlock.includes("return await native.generateOnNative"), true);
  });

  it("browser ORT 入口在 iOS 原生壳硬拒绝", () => {
    const browser = readFileSync(join(root, "src/lib/local-model.browser.ts"), "utf8");
    assert.equal(browser.includes("assertBrowserOrtAllowed"), true);
    assert.equal(browser.includes("禁止 WKWebView ORT"), true);
    assert.equal(browser.includes("pipeline create wasm"), true);
  });

  it("LocalLlmPlugin ensureReady/generate 不在 Task 闭包直接捕获 self", () => {
    const plugin = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LocalLlmPlugin.swift"),
      "utf8",
    );
    assert.equal(plugin.includes("nonisolated(unsafe) let plugin = self"), true);
    assert.equal(plugin.includes("nonisolated(unsafe) let pluginCall = call"), true);
    assert.equal(plugin.includes("@Sendable"), false); // progress 标在 ModelStore
    assert.equal(plugin.includes("[weak self]"), false);
    assert.equal(plugin.includes("PluginCallResultData"), true);
  });

  it("Package.swift 已链接 mattt/llama.swift，工厂返回 LlamaCpp 引擎", () => {
    const engine = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LocalLlmEngine.swift"),
      "utf8",
    );
    const llama = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LlamaCppLocalLlmEngine.swift"),
      "utf8",
    );
    const plugin = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LocalLlmPlugin.swift"),
      "utf8",
    );
    const pkg = readFileSync(join(root, "plugins/silent-friend-local-llm/Package.swift"), "utf8");
    assert.equal(plugin.includes('jsName = "LocalLlm"'), true);
    assert.equal(engine.includes("LlamaCppLocalLlmEngine()"), true);
    assert.equal(llama.includes("import LlamaSwift"), true);
    assert.equal(llama.includes("LocalLlmModelStore.modelURL.path"), true);
    assert.equal(llama.includes("llama_decode"), true);
    assert.equal(pkg.includes("mattt/llama.swift.git"), true);
    assert.equal(pkg.includes('exact: "3.0.0"'), true);
  });

  it("LocalLlm 支持 listModels / setActiveModel / clearUnusedCache", () => {
    const plugin = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LocalLlmPlugin.swift"),
      "utf8",
    );
    const store = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LocalLlmModelStore.swift"),
      "utf8",
    );
    const js = readFileSync(join(root, "src/lib/local-llm.plugin.ts"), "utf8");
    assert.equal(plugin.includes('name: "listModels"'), true);
    assert.equal(plugin.includes('name: "setActiveModel"'), true);
    assert.equal(plugin.includes('name: "clearUnusedCache"'), true);
    assert.equal(store.includes("clearUnused"), true);
    assert.equal(store.includes("setActiveModelId"), true);
    assert.equal(js.includes("listModels"), true);
    assert.equal(js.includes("clearUnusedCache"), true);
  });

  it("原生 JS 失败路径会抛错，不静默", () => {
    const native = readFileSync(join(root, "src/lib/local-model.native.ts"), "utf8");
    assert.equal(native.includes("原生推理失败"), true);
    assert.equal(native.includes("throw new Error"), true);
    // preload 不得在插件失败时 silent return
    assert.equal(native.includes("if (!(await isNativeLlmAvailable())) return"), false);
  });

  it("GGUF 指向 Qwen2.5-0.5B Instruct", () => {
    const store = readFileSync(
      join(root, "plugins/silent-friend-local-llm/ios/Sources/LocalLlmPlugin/LocalLlmModelStore.swift"),
      "utf8",
    );
    assert.equal(store.includes("qwen2.5-0.5b-instruct-q4_k_m.gguf"), true);
    assert.equal(store.includes("qwen2.5-0.5b-instruct-q5_k_m.gguf"), true);
    assert.equal(store.includes("modelscope.cn"), true);
  });

  it("主屏有设置齿轮，副标题读 templateSummary", () => {
    const page = readFileSync(join(root, "src/components/record-page.tsx"), "utf8");
    const settings = readFileSync(join(root, "src/components/settings-page.tsx"), "utf8");
    assert.equal(page.includes('href="/settings"'), true);
    assert.equal(page.includes("templateSummary(template)"), true);
    assert.equal(page.includes("你的情绪自己写"), false);
    assert.equal(settings.includes("getModelManagementSnapshot"), true);
    assert.equal(settings.includes("clearUnusedModelCache"), true);
  });

  it("CapApp / Xcode 部署目标 ≥ iOS 16", () => {
    const cap = readFileSync(join(root, "ios/App/CapApp-SPM/Package.swift"), "utf8");
    const pbx = readFileSync(join(root, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
    assert.equal(cap.includes(".iOS(.v16)"), true);
    assert.equal(pbx.includes("IPHONEOS_DEPLOYMENT_TARGET = 16.0"), true);
  });

  it("主屏弹窗与节律图照顾真机安全区 / 连续线", () => {
    const dialog = readFileSync(join(root, "src/components/ui/dialog.tsx"), "utf8");
    const rhythm = readFileSync(join(root, "src/components/rhythm-screen.tsx"), "utf8");
    const column = readFileSync(join(root, "src/components/column.tsx"), "utf8");
    assert.equal(dialog.includes("safe-area-inset-top"), true);
    assert.equal(dialog.includes("top-8"), false);
    assert.equal(column.includes("min-h-dvh"), true);
    assert.equal(rhythm.includes("setLineDash([])"), true);
    assert.equal(rhythm.includes("devicePixelRatio"), true);
    // 不得再按反馈数画虚线串点
    assert.equal(rhythm.includes("FEEDBACKS_FOR_SMOOTH"), false);
  });
});
