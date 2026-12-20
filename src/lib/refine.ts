import { Capacitor } from "@capacitor/core";
import { MODEL_CACHED, MODEL_FETCHING, MODEL_THINKING } from "./copy";
import { formatUnknownError } from "./format-error";
import { LOAD_TIMEOUTS, withTimeout } from "./model-timeout";
import { reportRefineStatus } from "./refine-status";

/**
 * 本机精炼接口。
 * 记录回应每次都把原文交给本机小模型推理，不靠感受词表决定停不停。
 * 不指责，不反驳，不另加情节，不提供建议、做法或电话。
 * 不得把「抢功劳」写成「对方把奖金给我」。
 * 小事和故事只润色模板里已有的那一条。
 * 不调用云端模型。原文不发到服务器。
 *
 * 路由：iOS Capacitor 原生壳 **只**走 LocalLlm（进程内 llama.cpp）；
 * 失败必须抛错，**禁止**回落 WKWebView ORT / pipeline create wasm。
 */
export const REFINE_CONTRACT = [
  "根据用户写下的事情本身推理，不要等句子里出现感受词。",
  "只输出一个情绪词，不要解释，不要复述，不要建议，不要电话。",
  "不得把「抢功劳」写成「对方把奖金给我」。",
  "小事和故事只润色模板里已有的那一条，不另编。",
].join("\n");

export type RefineTask = {
  kind: "record" | "action" | "story";
  text: string;
  contract: string;
  /** 第几次尝试。重试时本机模型换一组示例顺序；第三次带一组冷热平衡的候选词。 */
  attempt?: number;
  /** 从反馈和导入里学来的示例。进提示词时插在模板示范队尾之前，避免同情绪堆在最后。 */
  examples?: ReadonlyArray<readonly [string, string]>;
  /** 当前模板里的推理示范（原 FEWSHOT）；缺省则模型侧只用学来的示例。 */
  fewshot?: ReadonlyArray<readonly [string, string]>;
  /**
   * 覆盖最后一问。二次细辨 / 挑战提问用短候选名单，不走开放 FINAL_ASK。
   * 第一次开放生成不要设此字段。
   */
  finalAsk?: string;
};

export type Refiner = (task: RefineTask) => Promise<string>;

export class LocalModelUnavailable extends Error {
  /** 底层异常摘要，便于真机对照日志（可展示在错误行下方）。 */
  readonly detail: string | null;

  constructor(detail?: string) {
    super(detail ? `本机小模型这次没有跑起来（${detail}）` : "本机小模型这次没有跑起来");
    this.name = "LocalModelUnavailable";
    this.detail = detail ?? null;
  }
}

let overrideForTests: Refiner | null = null;

export function setRefineOverrideForTests(refiner: Refiner | null) {
  overrideForTests = refiner;
}

/** Capacitor 检测为 iOS 原生壳时，refine / preload 不得 import ORT。 */
export function isIosNativeShell(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "ios";
  } catch {
    return false;
  }
}

export async function refineLocal(task: RefineTask): Promise<string> {
  if (task.kind !== "record") throw new LocalModelUnavailable();
  if (overrideForTests) return overrideForTests(task);
  if (typeof window === "undefined") throw new LocalModelUnavailable();
  // 按需加载：先提示并让出一帧，再动态 import；失败必须抛出给「写下」捕获，不可静默。
  reportRefineStatus(MODEL_FETCHING);
  await new Promise<void>((resolve) => {
    window.setTimeout(resolve, 32);
  });
  try {
    // iOS 原生壳：只走进程内 LocalLlm。插件不可用 / generate 失败一律抛错，绝不回落 ORT。
    if (isIosNativeShell()) {
      const native = await withTimeout(
        import("./local-model.native"),
        LOAD_TIMEOUTS.moduleImportMs,
        "加载本机推理脚本",
      );
      reportRefineStatus(MODEL_THINKING);
      return await native.generateOnNative(
        task.text,
        task.contract,
        task.attempt ?? 0,
        task.examples,
        task.fewshot,
        task.finalAsk,
      );
    }
    try {
      const { browserWeightsAlreadyCached } = await import("./model-download.browser");
      if (await browserWeightsAlreadyCached()) reportRefineStatus(MODEL_CACHED);
    } catch {
      // 缓存探测失败不影响后续装入
    }
    const { generateInBrowser } = await withTimeout(
      import("./local-model.browser"),
      LOAD_TIMEOUTS.moduleImportMs,
      "加载本机推理脚本",
    );
    reportRefineStatus(MODEL_THINKING);
    return await generateInBrowser(
      task.text,
      task.contract,
      task.attempt ?? 0,
      task.examples,
      task.fewshot,
      task.finalAsk,
    );
  } catch (error) {
    if (error instanceof LocalModelUnavailable) throw error;
    const message = formatUnknownError(error);
    console.error("refineLocal failed", message, error);
    throw new LocalModelUnavailable(message);
  }
}

export function preloadLocalModel(): Promise<void> {
  if (typeof window === "undefined" || overrideForTests) return Promise.resolve();
  if (isIosNativeShell()) {
    return import("./local-model.native").then((native) => native.preloadNativeModel());
  }
  return import("./local-model.browser").then((mod) => mod.preloadLocalModel());
}
