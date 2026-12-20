import { Capacitor } from "@capacitor/core";
import { env, pipeline, type TextGenerationPipeline } from "@huggingface/transformers";
import { MODEL_CACHED, MODEL_FETCHING, MODEL_LOADING, MODEL_THINKING } from "./copy";
import { formatUnknownError } from "./format-error";
import { installLowMemModelCache } from "./model-cache.browser";
import { browserWeightsAlreadyCached, ensureWeightsCached } from "./model-download.browser";
import { getActiveBrowserModel } from "./model-catalog";
import { MODEL_HOSTS, weightsUrls } from "./model-hosts";
import { buildRefineMessages } from "./local-model-prompt";
import { installOrtZeroCopyLoad, ortZeroCopyPatched } from "./model-ort-load.browser";
import { LOAD_TIMEOUTS, StageTimeoutError, fetchWithTimeout, withTimeout } from "./model-timeout";
import { readModelLoadStage, setModelLoadStage } from "./pending-write";
import { reportRefineStatus } from "./refine-status";

/** 浏览器本机小模型（transformers.js / ORT）。原生壳见 local-model.native.ts。 */

const nativeShell = typeof window !== "undefined" && Capacitor.isNativePlatform();

/** iOS 原生壳禁止进入 ORT / pipeline create wasm（硬闸，防 refine 误 import）。 */
function assertBrowserOrtAllowed(): void {
  try {
    if (Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios") {
      throw new Error(
        "iOS 原生壳禁止 WKWebView ORT（pipeline create wasm）。请走 LocalLlm / llama.cpp。",
      );
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes("禁止 WKWebView ORT")) throw error;
    // Capacitor 异常时不误拦浏览器
  }
}

env.allowLocalModels = false;
// 大权重走 OPFS customCache（见 installLowMemModelCache）；关闭默认 Cache API，避免 WebKit 聚包双份。
env.useBrowserCache = false;
// 关闭 wasm 预缓存，让 ORT 直接从 /ort/ 读，避免再把 jspi.wasm 克隆进 Cache。
env.useWasmCache = false;
if (env.backends.onnx.wasm) {
  // 单线程：Safari/WKWebView 不支持 nested Worker；多线程只会静默卡住或抬高峰值。
  env.backends.onnx.wasm.numThreads = 1;
  // 主线程跑 wasm。WKWebView 上 proxy/worker 曾触发 Couldn't open / Permission denied 整页崩。
  env.backends.onnx.wasm.proxy = false;
}

/** 运行库放在本站，避免去境外 CDN。权重主机见 model-hosts.ts（国内镜像优先）。 */

function supportsJspi(): boolean {
  return typeof WebAssembly !== "undefined" && "Suspending" in WebAssembly;
}

/**
 * 压低装入峰值：关掉 CPU arena / mem pattern，并禁用图优化（减少 init 临时拷贝）。
 * 浏览器与原生壳共用；仍是本机 Qwen 推理，不改回应编排。
 */
const LOW_MEM_SESSION_OPTIONS = {
  enableCpuMemArena: false,
  enableMemPattern: false,
  graphOptimizationLevel: "disabled" as const,
};

const DETAIL_MAX = 400;

/** 真实错误在前；保留完整 ERROR_MESSAGE。缺 kernel / OOM 只附加短提示。 */
function memoryAwareDetail(detail: string): string {
  const lower = detail.toLowerCase();
  const oomLike =
    lower.includes("jetsam") ||
    lower.includes("outofmemory") ||
    lower.includes("out of memory") ||
    lower.includes("oom") ||
    lower.includes("enomem") ||
    lower.includes("array buffer allocation failed") ||
    lower.includes("exceeded memory");
  const missingKernel =
    lower.includes("kernel not found") ||
    lower.includes("gatherblockquantized") ||
    /error_code:\s*9\b/i.test(detail);
  let text = detail;
  if (missingKernel) {
    text = `${detail} · wasm CPU 无此算子，需换非 DQ 量化包`;
  } else if (oomLike) {
    text = `${detail} · 内存不足`;
  }
  if (text.length <= DETAIL_MAX) return text;
  const ort = /ERROR_CODE:\s*\d+\s*,\s*ERROR_MESSAGE:\s*[\s\S]+/i.exec(text);
  if (ort) {
    const tail = text.slice(ort.index).trim();
    if (tail.length >= DETAIL_MAX - 24) return tail.slice(0, DETAIL_MAX);
  }
  return text.slice(0, DETAIL_MAX);
}

function pointWasmAtApp() {
  const wasm = env.backends.onnx.wasm;
  if (!wasm) return;
  wasm.proxy = false;
  wasm.numThreads = 1;
  // 有 JSPI 用 jspi（Safari 峰值显著低于 asyncify）；否则用非 asyncify threaded。
  const suffix = supportsJspi() ? ".jspi" : "";
  wasm.wasmPaths = {
    mjs: `/ort/ort-wasm-simd-threaded${suffix}.mjs`,
    wasm: `/ort/ort-wasm-simd-threaded${suffix}.wasm`,
  };
  console.info("onnx wasm build", suffix || "threaded", "jspi", supportsJspi(), "native", nativeShell);
}

function yieldToPaint(ms = 32): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(resolve, ms);
  });
}

async function yieldForGc(): Promise<void> {
  await yieldToPaint(48);
  await yieldToPaint(48);
  await yieldToPaint(48);
}

/** 让 React 有机会把状态文案画上屏，再进入可能堵主线程的 ORT create。 */
async function yieldForStatusPaint(): Promise<void> {
  await yieldToPaint(64);
  await yieldToPaint(64);
  await yieldToPaint(64);
}

function stageTimeoutDetail(error: unknown): string {
  const stage = readModelLoadStage() || "未知阶段";
  if (error instanceof StageTimeoutError) {
    return memoryAwareDetail(`${error.message}（当前记录阶段：${stage}）`);
  }
  return memoryAwareDetail(`${formatUnknownError(error)}（阶段：${stage}）`);
}

/** 长时间 create 时心跳刷新状态，避免一直停在「准备好」。 */
function startStageHeartbeat(label: string): () => void {
  const started = Date.now();
  const timer = window.setInterval(() => {
    const sec = Math.round((Date.now() - started) / 1000);
    reportRefineStatus(`${label}（已 ${sec}s，请稍候…）`);
    setModelLoadStage(`${label} ${sec}s`);
  }, 3000);
  return () => window.clearInterval(timer);
}

/**
 * 原生 WKWebView：即使 navigator.gpu.requestAdapter() 有时非空，WebGPU EP 仍不稳定，
 * 真机日志见 preference=webgpu 后于 modelscope 装入阶段 WebProcess Crash。
 * 原生壳直接 wasm，不先 webgpu 再崩。桌面浏览器仍可试 webgpu。
 */
async function pickDevice(): Promise<"webgpu" | "wasm"> {
  if (nativeShell) {
    console.info("model device preference wasm (native WKWebView skips webgpu)");
    return "wasm";
  }
  try {
    const gpu = (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu;
    if (!gpu?.requestAdapter) return "wasm";
    const adapter = await gpu.requestAdapter();
    if (adapter) return "webgpu";
  } catch (error) {
    console.warn("webgpu adapter unavailable", formatUnknownError(error));
  }
  return "wasm";
}

/** 装入前确认 /ort 运行库可取；失败立刻抛错，避免 ORT 半截装入把进程打死。 */
async function assertOrtRuntimeReachable(): Promise<void> {
  const wasm = env.backends.onnx.wasm;
  const paths = wasm?.wasmPaths;
  if (!paths || typeof paths === "string") return;
  const mjs = typeof paths.mjs === "string" ? paths.mjs : "";
  const binary = typeof paths.wasm === "string" ? paths.wasm : "";
  for (const url of [mjs, binary]) {
    if (!url || url.startsWith("blob:")) continue;
    let response: Response;
    try {
      response = await fetchWithTimeout(
        url,
        { method: "GET", cache: "force-cache" },
        LOAD_TIMEOUTS.ortRuntimeMs,
        `读取 ORT ${url}`,
      );
    } catch (error) {
      throw new Error(`ORT 运行库无法读取 ${url}: ${formatUnknownError(error)}`);
    }
    if (!response.ok) {
      throw new Error(`ORT 运行库 HTTP ${response.status}：${url}`);
    }
    // 只读头几个字节确认不是空壳 HTML，避免把整份 17MB 再拷进堆。
    try {
      await response.body?.cancel();
    } catch {
      // 忽略
    }
  }
}

let generatorPromise: Promise<TextGenerationPipeline> | null = null;

/** 设置页切换模型后丢掉已装 pipeline，下次「写下」再按新选用装入。 */
export function resetBrowserModelPipeline() {
  generatorPromise = null;
}

async function createPipeline(device: "webgpu" | "wasm"): Promise<TextGenerationPipeline> {
  // 标准 q4f16（MatMulNBits）。勿用 DQ/GatherBlockQuantized：wasm CPU 无该 kernel。
  // 装入不传 progress_callback 以降峰值。
  const model = getActiveBrowserModel();
  return pipeline("text-generation", model.hfId, {
    dtype: "q4f16",
    device,
    revision: model.revision,
    session_options: LOW_MEM_SESSION_OPTIONS,
  });
}

function loadGenerator(): Promise<TextGenerationPipeline> {
  assertBrowserOrtAllowed();
  if (!generatorPromise) {
    const model = getActiveBrowserModel();
    setModelLoadStage(`准备 ${model.hfId}`);
    pointWasmAtApp();
    generatorPromise = (async () => {
      const cached = await browserWeightsAlreadyCached().catch(() => false);
      reportRefineStatus(cached ? MODEL_CACHED : MODEL_FETCHING);
      if (cached) setModelLoadStage(`缓存命中 ${model.hfId}`);
      await yieldToPaint();
      // 必须先 patch 真正的 InferenceSession，再装 customCache；否则哨兵会变成 ERROR_CODE 7。
      setModelLoadStage("安装 ORT File 装入补丁");
      reportRefineStatus("正在初始化本机推理运行库…");
      const zeroCopy = await withTimeout(
        installOrtZeroCopyLoad(),
        LOAD_TIMEOUTS.ortPatchMs,
        "安装 ORT File 装入补丁",
      );
      console.info("ort zero-copy ready", zeroCopy, "patched", ortZeroCopyPatched());
      installLowMemModelCache();

      const hostErrors: string[] = [];
      let device: "webgpu" | "wasm" = "wasm";
      try {
        device = await withTimeout(pickDevice(), LOAD_TIMEOUTS.devicePickMs, "选择推理设备");
      } catch (error) {
        console.warn("device pick timed out; falling back to wasm", formatUnknownError(error));
        device = "wasm";
      }
      console.info("model device preference", device, "model", model.hfId);

      try {
        setModelLoadStage("检查 ORT 运行库");
        reportRefineStatus("正在检查本机 ORT 运行库…");
        await withTimeout(assertOrtRuntimeReachable(), LOAD_TIMEOUTS.ortRuntimeMs, "检查 ORT 运行库");
      } catch (error) {
        const detail = stageTimeoutDetail(error);
        console.error("ort runtime preflight failed", detail, error);
        throw new Error(detail);
      }

      // 顺序见 model-hosts.ts：ModelScope（国内 CDN）→ hf-mirror → huggingface.co
      for (const host of MODEL_HOSTS) {
        env.remoteHost = host.remoteHost;
        env.remotePathTemplate = host.remotePathTemplate;
        console.info("model download host", host.remoteHost);
        reportRefineStatus(MODEL_LOADING);
        await yieldForStatusPaint();

        const urls = weightsUrls(host);
        setModelLoadStage(`下载/校验 OPFS ${host.remoteHost.replace(/^https?:\/\//, "").slice(0, 24)}`);
        // 分块写入 OPFS（主图 + external data）；失败换镜像，绝不让库整包进内存。
        try {
          await ensureWeightsCached(urls, (pct) => {
            reportRefineStatus(
              pct <= 0
                ? MODEL_LOADING
                : pct >= 100
                  ? "本机小模型权重已就绪，准备装入…"
                  : `正在下载本机小模型（${pct}%）。`,
            );
            setModelLoadStage(
              `下载权重 ${pct}% @ ${host.remoteHost.replace(/^https?:\/\//, "").slice(0, 20)}`,
            );
          });
          console.info("weights cached in OPFS for host", host.remoteHost, urls.length);
        } catch (error) {
          const detail = stageTimeoutDetail(error);
          console.warn("分块/OPFS 未完成，跳过本镜像整包下载", host.remoteHost, detail, error);
          hostErrors.push(`${host.remoteHost} 分块: ${detail}`);
          continue;
        }

        const devices: Array<"webgpu" | "wasm"> =
          device === "webgpu" ? ["webgpu", "wasm"] : ["wasm"];
        for (const tryDevice of devices) {
          const loadLabel = `正在装入本机小模型（${tryDevice}）`;
          reportRefineStatus(`${loadLabel}…`);
          setModelLoadStage(`pipeline create ${tryDevice}`);
          // 先让「装入中」上屏，再进可能堵主线程的 InferenceSession.create
          await yieldForStatusPaint();
          await yieldForGc();

          const stopHeartbeat = startStageHeartbeat(loadLabel);
          try {
            console.info("pipeline create start", host.remoteHost, tryDevice, model.hfId);
            const pipe = await withTimeout(
              createPipeline(tryDevice),
              LOAD_TIMEOUTS.pipelineCreateMs,
              `InferenceSession.create ${tryDevice}`,
            );
            console.info("pipeline create ok", host.remoteHost, tryDevice);
            setModelLoadStage(`装入完成 ${tryDevice}`);
            reportRefineStatus("本机小模型已装入");
            return pipe;
          } catch (error) {
            const detail = stageTimeoutDetail(error);
            console.warn("model pipeline failed", host.remoteHost, tryDevice, detail, error);
            hostErrors.push(`${host.remoteHost} ${tryDevice}: ${detail}`);
            setModelLoadStage(`装入失败 ${tryDevice}: ${detail.slice(0, 120)}`);
            await yieldForGc();
          } finally {
            stopHeartbeat();
          }
        }
      }
      const joined = hostErrors.length > 0 ? hostErrors.join(" | ") : "模型没有下载下来";
      throw new Error(memoryAwareDetail(`${model.hfId} 装入失败：${joined}`));
    })().catch((error: unknown) => {
      generatorPromise = null;
      const detail = stageTimeoutDetail(error);
      setModelLoadStage(`失败：${detail.slice(0, 160)}`);
      throw new Error(detail);
    });
  } else {
    void browserWeightsAlreadyCached()
      .then((cached) => {
        reportRefineStatus(cached ? MODEL_CACHED : MODEL_LOADING);
      })
      .catch(() => {
        reportRefineStatus(MODEL_LOADING);
      });
  }
  return generatorPromise;
}

export function preloadLocalModel(): Promise<void> {
  assertBrowserOrtAllowed();
  return loadGenerator().then(() => undefined);
}

function assistantText(generated: unknown): string {
  if (typeof generated === "string") return generated;
  if (!Array.isArray(generated)) return "";
  const last = generated[generated.length - 1] as { content?: unknown } | undefined;
  if (!last) return "";
  if (typeof last.content === "string") return last.content;
  if (Array.isArray(last.content)) {
    return last.content
      .map((part) => (typeof part === "string" ? part : part && typeof part === "object" && "text" in part ? String(part.text ?? "") : ""))
      .join("");
  }
  return "";
}

export async function generateInBrowser(
  userText: string,
  contract: string,
  attempt = 0,
  learned: ReadonlyArray<readonly [string, string]> = [],
  fewshot: ReadonlyArray<readonly [string, string]> = [],
  finalAsk?: string,
): Promise<string> {
  assertBrowserOrtAllowed();
  const generator = await loadGenerator();
  reportRefineStatus(MODEL_THINKING);
  setModelLoadStage(`推理 attempt=${attempt}`);
  await yieldToPaint();
  const messages = buildRefineMessages(userText, contract, attempt, learned, fewshot, {
    finalAsk,
  });
  console.info("generateInBrowser start", { attempt, messageCount: messages.length });
  const stopHeartbeat = startStageHeartbeat(MODEL_THINKING);
  let output: Awaited<ReturnType<TextGenerationPipeline>>;
  try {
    output = await withTimeout(
      generator(messages, {
        max_new_tokens: 12,
        do_sample: false,
        tokenizer_encode_kwargs: { enable_thinking: false },
      } as Parameters<TextGenerationPipeline["call"]>[1]),
      LOAD_TIMEOUTS.inferenceMs,
      `推理 attempt=${attempt}`,
    );
  } catch (error) {
    const message = stageTimeoutDetail(error);
    console.error("generateInBrowser inference failed", message, error);
    setModelLoadStage(`推理失败：${message.slice(0, 80)}`);
    throw new Error(`推理失败：${message}`.slice(0, DETAIL_MAX));
  } finally {
    stopHeartbeat();
  }
  const text = assistantText(output[0]?.generated_text).replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  if (!text) throw new Error("模型没有返回文字");
  console.info("generateInBrowser ok", { attempt, chars: text.length });
  setModelLoadStage("推理完成");
  return text;
}
