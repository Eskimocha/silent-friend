/**
 * 历史 key：旧版「写下进行中」标记。曾用于恢复时弹误报，已废弃。
 * 启动时只做清除，不再据此展示任何错误提示。
 */
export const PENDING_WRITE_KEY = "silent-friend-pending-write";

/**
 * 当前「写下」进行中。仅用于检测 WebView 杀进程/重载：
 * 重开后展示 MODEL_ERROR + WRITE_RELOAD_DETAIL，不用旧版误报句子。
 */
export const WRITE_ACTIVE_KEY = "silent-friend-write-active";

/** 主屏输入草稿。键盘弹出/壳层重挂时从 sessionStorage 找回，避免字被清掉。 */
export const DRAFT_KEY = "silent-friend-draft";

/**
 * 装入/推理阶段面包屑。重载后拼进 detail，避免只剩 jetsam 套话。
 * 由 local-model 写入；record-page 读取后可清。
 */
export const LOAD_STAGE_KEY = "silent-friend-model-load-stage";

export function setModelLoadStage(stage: string): void {
  try {
    sessionStorage.setItem(LOAD_STAGE_KEY, stage.slice(0, 120));
  } catch {
    // 忽略
  }
}

export function readModelLoadStage(): string {
  try {
    return sessionStorage.getItem(LOAD_STAGE_KEY)?.trim() ?? "";
  } catch {
    return "";
  }
}

export function clearModelLoadStage(): void {
  try {
    sessionStorage.removeItem(LOAD_STAGE_KEY);
  } catch {
    // 忽略
  }
}

/**
 * 重载后展示的 detail：优先中断阶段，其次才提内存上限。
 * 不要只重复 jetsam 说明。
 */
export function getWriteReloadDetail(): string {
  const stage = readModelLoadStage();
  if (stage) {
    return `写下中途页面被系统重载，模型未完成。中断阶段：${stage}。请再点「写下」；反复发生请反馈机型与控制台该阶段前后日志。`.slice(
      0,
      180,
    );
  }
  return "写下中途页面被系统重载，本机模型没跑完（常见于装入权重峰值过高）。请再点「写下」；反复发生请反馈机型、系统版本与控制台 pipeline/opfs/ort 日志。".slice(
    0,
    180,
  );
}

/** 静态导出：测试与旧引用；运行时 UI 请用 getWriteReloadDetail()。 */
export const WRITE_RELOAD_DETAIL =
  "写下中途页面被系统重载，本机模型没跑完（常见于装入权重峰值过高，真机 WebContent≈1GB）。请再点「写下」；反复发生请反馈机型、系统版本与控制台 pipeline/opfs/ort 日志。";
