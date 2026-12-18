/** 本机小模型 ID 与下载主机。纯数据，方便单测，不碰网络。 */

/**
 * 真机 WKWebView 用 onnxruntime-web **wasm CPU** EP。
 *
 * `Qwen3-0.6B-DQ-ONNX` 图含 `com.microsoft.GatherBlockQuantized`，
 * wasm CPU 无该 kernel → ERROR_CODE 9（Kernel not found）。不可用。
 *
 * 改回标准 q4f16（MatMulNBits，无 GatherBlockQuantized）：
 * `onnx-community/Qwen2.5-0.5B-Instruct` ≈483MB 单文件，中文 Instruct。
 * 配合 ORT File/Blob 零拷贝装入（model-ort-load.browser.ts）压双份峰值；
 * 业务仍是本机生成式推理情绪词，不改回应编排。
 *
 * 盘古：无 transformers.js / ONNX 浏览器合用小包，不换。
 */
export const MODEL_ID = "onnx-community/Qwen2.5-0.5B-Instruct";
export const MODEL_REVISION = "22942cb7d7ba4cc81bb4673549ca4d4614469b5e";

/**
 * 权重与配置文件的远程主机，按优先级排列。
 * 浏览器分块缓存与 transformers.js 都走同一套 remoteHost / remotePathTemplate。
 *
 * 顺序：ModelScope（国内 CDN）→ hf-mirror → huggingface.co。
 * ModelScope resolve 只能用 master/main（HF commit SHA 会 404）。
 */
export const MODEL_HOSTS = [
  {
    remoteHost: "https://www.modelscope.cn/models/",
    remotePathTemplate: "{model}/resolve/master/",
  },
  {
    remoteHost: "https://hf-mirror.com/",
    remotePathTemplate: "{model}/resolve/{revision}/",
  },
  {
    remoteHost: "https://huggingface.co/",
    remotePathTemplate: "{model}/resolve/{revision}/",
  },
] as const;

export type ModelHost = (typeof MODEL_HOSTS)[number];

/**
 * 标准 q4f16 为单文件（无 external .onnx_data）。
 * 勿改用 *-DQ-ONNX：其 GatherBlockQuantized 在 wasm CPU 上无 kernel。
 */
export const WEIGHTS_FILES = ["onnx/model_q4f16.onnx"] as const;

/** @deprecated 兼容旧单测别名；请用 WEIGHTS_FILES[0] */
export const WEIGHTS_FILE = WEIGHTS_FILES[0];

export function weightsUrls(host: ModelHost): string[] {
  const base = host.remotePathTemplate
    .replaceAll("{model}", MODEL_ID)
    .replaceAll("{revision}", encodeURIComponent(MODEL_REVISION));
  return WEIGHTS_FILES.map((file) => `${host.remoteHost}${base}${file}`);
}

export function weightsUrl(host: ModelHost, file: string = WEIGHTS_FILES[0]): string {
  const base = host.remotePathTemplate
    .replaceAll("{model}", MODEL_ID)
    .replaceAll("{revision}", encodeURIComponent(MODEL_REVISION));
  return `${host.remoteHost}${base}${file}`;
}
