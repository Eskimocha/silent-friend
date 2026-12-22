import { Capacitor } from "@capacitor/core";
import { MODEL_FETCHING, MODEL_LOADING, MODEL_THINKING } from "./copy";
import { formatUnknownError } from "./format-error";
import { LocalLlm } from "./local-llm.plugin";
import { buildRefineMessages } from "./local-model-prompt";
import { setModelLoadStage } from "./pending-write";
import { reportRefineStatus } from "./refine-status";

/**
 * iOS 原生壳本机推理：Capacitor LocalLlm → 进程内 llama.cpp/MLX（不经 WebView ORT）。
 * 浏览器请用 local-model.browser.ts。
 */

const DETAIL_MAX = 400;

export async function isNativeLlmAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  if (Capacitor.getPlatform() !== "ios") return false;
  try {
    const info = await LocalLlm.isAvailable();
    return !!info.available;
  } catch (error) {
    console.warn("LocalLlm.isAvailable failed", formatUnknownError(error));
    return false;
  }
}

export async function preloadNativeModel(): Promise<void> {
  // iOS 壳只预热 LocalLlm；插件失败必须抛出，不得 silent no-op 后让调用方误走 ORT。
  reportRefineStatus(MODEL_FETCHING);
  setModelLoadStage("原生 ensureReady");
  try {
    await LocalLlm.addListener("localLlmProgress", (ev) => {
      const stage = ev?.stage ?? "native";
      const pct = typeof ev?.progress === "number" ? Math.round(ev.progress * 100) : null;
      if (pct !== null && pct < 100) {
        reportRefineStatus(`正在下载本机小模型（${pct}%）。`);
      } else if (stage === "downloading") {
        reportRefineStatus(MODEL_LOADING);
      }
      setModelLoadStage(`原生 ${stage}${pct !== null ? ` ${pct}%` : ""}`);
    });
  } catch {
    // listener 可选
  }
  try {
    await LocalLlm.ensureReady();
  } catch (error) {
    const detail = formatUnknownError(error).slice(0, DETAIL_MAX);
    setModelLoadStage(`原生准备失败：${detail.slice(0, 100)}`);
    throw new Error(`原生模型准备失败：${detail}`);
  }
}

export async function generateOnNative(
  userText: string,
  contract: string,
  attempt = 0,
  learned: ReadonlyArray<readonly [string, string]> = [],
  fewshot: ReadonlyArray<readonly [string, string]> = [],
  finalAsk?: string,
): Promise<string> {
  reportRefineStatus(MODEL_LOADING);
  setModelLoadStage("原生 ensureReady");
  try {
    await LocalLlm.addListener("localLlmProgress", (ev) => {
      const stage = ev?.stage ?? "native";
      const pct = typeof ev?.progress === "number" ? Math.round(ev.progress * 100) : null;
      if (pct !== null && pct < 100) {
        reportRefineStatus(`正在下载本机小模型（${pct}%）。`);
      }
      setModelLoadStage(`原生 ${stage}${pct !== null ? ` ${pct}%` : ""}`);
    });
  } catch {
    // 忽略
  }

  try {
    await LocalLlm.ensureReady();
  } catch (error) {
    const detail = formatUnknownError(error).slice(0, DETAIL_MAX);
    setModelLoadStage(`原生准备失败：${detail.slice(0, 100)}`);
    throw new Error(`原生模型准备失败：${detail}`);
  }

  reportRefineStatus(MODEL_THINKING);
  setModelLoadStage(`原生推理 attempt=${attempt}`);
  const messages = buildRefineMessages(userText, contract, attempt, learned, fewshot, {
    finalAsk,
  });
  try {
    const result = await LocalLlm.generate({
      messages,
      maxNewTokens: 12,
      temperature: 0,
    });
    const text = (result.text ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
    if (!text) throw new Error("原生模型没有返回文字");
    setModelLoadStage("原生推理完成");
    console.info("generateOnNative ok", { attempt, chars: text.length, engine: result.engine });
    return text;
  } catch (error) {
    const detail = formatUnknownError(error).slice(0, DETAIL_MAX);
    setModelLoadStage(`原生推理失败：${detail.slice(0, 100)}`);
    console.error("generateOnNative failed", detail, error);
    throw new Error(`原生推理失败：${detail}`);
  }
}
