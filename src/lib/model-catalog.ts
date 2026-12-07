/**
 * 本机模型目录。
 * iOS 原生壳走 GGUF（LocalLlm）；浏览器走 ORT / transformers.js。
 * 两边各自管理已下载缓存，互不混用。
 */

import { MODEL_ID, MODEL_REVISION, WEIGHTS_FILES } from "./model-hosts";

export type BrowserOrtModelSpec = {
  id: string;
  label: string;
  backend: "browser-ort";
  hfId: string;
  revision: string;
  weightsFiles: readonly string[];
};

/** 浏览器当前只挂一份已验证可用的 q4f16；无第二份时设置页仍展示当前项。 */
export const BROWSER_ORT_MODELS: readonly BrowserOrtModelSpec[] = [
  {
    id: "ort-qwen25-05b",
    label: "Qwen2.5 0.5B Instruct（浏览器 ORT）",
    backend: "browser-ort",
    hfId: MODEL_ID,
    revision: MODEL_REVISION,
    weightsFiles: WEIGHTS_FILES,
  },
];

export const DEFAULT_BROWSER_MODEL_ID = BROWSER_ORT_MODELS[0].id;

const BROWSER_ACTIVE_KEY = "silent-friend.browser-ort.active-model-id";

export function browserModelById(id: string): BrowserOrtModelSpec | undefined {
  return BROWSER_ORT_MODELS.find((item) => item.id === id);
}

export function resolveBrowserModel(id: string | null | undefined): BrowserOrtModelSpec {
  return browserModelById(id ?? "") ?? BROWSER_ORT_MODELS[0];
}

export function readBrowserActiveModelId(): string {
  if (typeof window === "undefined") return DEFAULT_BROWSER_MODEL_ID;
  try {
    return localStorage.getItem(BROWSER_ACTIVE_KEY) || DEFAULT_BROWSER_MODEL_ID;
  } catch {
    return DEFAULT_BROWSER_MODEL_ID;
  }
}

export function writeBrowserActiveModelId(id: string) {
  try {
    localStorage.setItem(BROWSER_ACTIVE_KEY, id);
  } catch {
    // 忽略隐私模式写失败
  }
}

export function getActiveBrowserModel(): BrowserOrtModelSpec {
  return resolveBrowserModel(readBrowserActiveModelId());
}
