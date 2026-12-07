import { Capacitor } from "@capacitor/core";
import { isIosNativeShell } from "./refine";
import {
  BROWSER_ORT_MODELS,
  getActiveBrowserModel,
  readBrowserActiveModelId,
  resolveBrowserModel,
  writeBrowserActiveModelId,
  type BrowserOrtModelSpec,
} from "./model-catalog";
import { MODEL_HOSTS, weightsUrls } from "./model-hosts";
import {
  opfsDeleteWeight,
  opfsFileNamesForUrls,
  opfsHasWeights,
  opfsListWeights,
} from "./model-opfs.browser";
import { LocalLlm, type LocalLlmModelRow } from "./local-llm.plugin";

export type ManagedModelRow = {
  id: string;
  label: string;
  installed: boolean;
  active: boolean;
  bytes: number;
};

export type ModelManagementSnapshot = {
  backend: "native-gguf" | "browser-ort";
  backendLabel: string;
  activeId: string;
  activeLabel: string;
  models: ManagedModelRow[];
  canSwitch: boolean;
};

async function browserInstalledBytes(_spec: BrowserOrtModelSpec): Promise<number> {
  const listed = await opfsListWeights();
  for (const host of MODEL_HOSTS) {
    const hostUrls = weightsUrls(host);
    const names = opfsFileNamesForUrls(hostUrls);
    let hostOk = true;
    for (const url of hostUrls) {
      if (!(await opfsHasWeights(url))) {
        hostOk = false;
        break;
      }
    }
    if (!hostOk) continue;
    let hostBytes = 0;
    for (const entry of listed) {
      if (names.has(entry.name)) hostBytes += entry.bytes;
    }
    return hostBytes;
  }
  return 0;
}

async function snapshotBrowser(): Promise<ModelManagementSnapshot> {
  const active = getActiveBrowserModel();
  const models: ManagedModelRow[] = [];
  for (const spec of BROWSER_ORT_MODELS) {
    const bytes = await browserInstalledBytes(spec);
    models.push({
      id: spec.id,
      label: spec.label,
      installed: bytes > 0,
      active: spec.id === active.id,
      bytes,
    });
  }
  return {
    backend: "browser-ort",
    backendLabel: "浏览器 ORT（transformers.js）",
    activeId: active.id,
    activeLabel: active.label,
    models,
    canSwitch: models.length > 1,
  };
}

function mapNativeRows(rows: LocalLlmModelRow[]): ManagedModelRow[] {
  return rows.map((row) => ({
    id: row.id,
    label: row.label,
    installed: !!row.installed,
    active: !!row.active,
    bytes: typeof row.bytes === "number" ? row.bytes : 0,
  }));
}

async function snapshotNative(): Promise<ModelManagementSnapshot> {
  const list = await LocalLlm.listModels();
  const models = mapNativeRows(list.models ?? []);
  const active = models.find((m) => m.active) ?? models[0];
  return {
    backend: "native-gguf",
    backendLabel: "iOS LocalLlm（llama.cpp / GGUF）",
    activeId: list.activeId || active?.id || "",
    activeLabel: active?.label || list.activeId || "未命名模型",
    models,
    canSwitch: models.length > 1,
  };
}

/** 当前壳对应的模型管理快照；单模型时仍可打开并显示当前项。 */
export async function getModelManagementSnapshot(): Promise<ModelManagementSnapshot> {
  if (isIosNativeShell()) {
    try {
      return await snapshotNative();
    } catch (error) {
      console.warn("native listModels failed", error);
      return {
        backend: "native-gguf",
        backendLabel: "iOS LocalLlm（llama.cpp / GGUF）",
        activeId: "",
        activeLabel: "无法读取原生模型列表",
        models: [],
        canSwitch: false,
      };
    }
  }
  return snapshotBrowser();
}

/**
 * 选用模型。iOS：可触发 GGUF 下载；浏览器：写偏好并丢掉已装 pipeline。
 * 不在此路径触发 ORT pipeline create（等下次「写下」再装）。
 */
export async function selectManagedModel(id: string): Promise<ModelManagementSnapshot> {
  if (isIosNativeShell()) {
    await LocalLlm.setActiveModel({ id, downloadIfNeeded: true });
    return snapshotNative();
  }
  const spec = resolveBrowserModel(id);
  writeBrowserActiveModelId(spec.id);
  const { resetBrowserModelPipeline } = await import("./local-model.browser");
  resetBrowserModelPipeline();
  return snapshotBrowser();
}

/** 只清未使用的缓存；正在用的那份保留。 */
export async function clearUnusedModelCache(): Promise<{
  removed: number;
  snapshot: ModelManagementSnapshot;
}> {
  if (isIosNativeShell()) {
    const result = await LocalLlm.clearUnusedCache();
    return { removed: result.removed ?? 0, snapshot: await snapshotNative() };
  }

  // 所有镜像下当前模型权重文件名都保留。
  const keep = new Set<string>();
  for (const host of MODEL_HOSTS) {
    for (const name of opfsFileNamesForUrls(weightsUrls(host))) {
      keep.add(name);
    }
  }
  void readBrowserActiveModelId;

  const listed = await opfsListWeights();
  let removed = 0;
  for (const entry of listed) {
    if (keep.has(entry.name)) continue;
    if (await opfsDeleteWeight(entry.name)) removed += 1;
  }

  try {
    if (typeof caches !== "undefined") {
      await caches.delete("silent-friend-meta-cache");
    }
  } catch {
    // 忽略
  }

  return { removed, snapshot: await snapshotBrowser() };
}

/** 是否 Capacitor 原生壳；设置页文案用。 */
export function isCapacitorNativeShell(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}
