/**
 * 避免「JS arrayBuffer 一份 + ORT wasm 再一份」的装入峰值。
 *
 * transformers.js 浏览器路径总会 `new Uint8Array(await response.arrayBuffer())`
 * 再交给其闭包里的 `InferenceSession.create`（来自 `onnxruntime-web/webgpu`）。
 * 注意：`env.backends.onnx` **没有** `.module`，不能往那里打补丁。
 *
 * 正确做法：直接 patch `onnxruntime-web/webgpu` 的 `InferenceSession.create`；
 * 仅在补丁生效后，OPFS 大权重的 arrayBuffer 才回哨兵并由 create 改吃 File/Blob。
 * 否则会把 16B 哨兵当 protobuf → ERROR_CODE 7 Failed to load model。
 */
const MAGIC = 0x53464f50; // SFOP
const SENTINEL_BYTES = 16;
const DEFER_MIN_BYTES = 8_000_000;

type StashEntry = { file: File; size: number };

const stash = new Map<number, StashEntry>();
let nextId = 1;
let patched = false;

function supportsJspi(): boolean {
  return typeof WebAssembly !== "undefined" && "Suspending" in WebAssembly;
}

function writeSentinel(id: number, size: number): ArrayBuffer {
  const buf = new ArrayBuffer(SENTINEL_BYTES);
  const view = new DataView(buf);
  view.setUint32(0, MAGIC, true);
  view.setUint32(4, id >>> 0, true);
  view.setUint32(8, size >>> 0, true);
  view.setUint32(12, Math.floor(size / 0x1_0000_0000) >>> 0, true);
  return buf;
}

function readSentinel(bytes: Uint8Array): { id: number; size: number } | null {
  if (bytes.byteLength !== SENTINEL_BYTES) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== MAGIC) return null;
  const id = view.getUint32(4, true);
  const size = view.getUint32(8, true) + view.getUint32(12, true) * 0x1_0000_0000;
  return { id, size };
}

function takeFileFromInput(input: unknown): File | null {
  let bytes: Uint8Array | null = null;
  if (input instanceof Uint8Array) bytes = input;
  else if (input instanceof ArrayBuffer) bytes = new Uint8Array(input);
  if (!bytes) return null;
  const meta = readSentinel(bytes);
  if (!meta) return null;
  const entry = stash.get(meta.id);
  if (!entry) return null;
  stash.delete(meta.id);
  if (entry.size !== meta.size) {
    console.warn("ort defer size mismatch", entry.size, meta.size);
  }
  return entry.file;
}

/**
 * OPFS 大权重：仅在 create 补丁已挂上且 JSPI 可用时，arrayBuffer 才不物化整包。
 * 补丁未就绪时绝不能回哨兵，否则 ORT ERROR_CODE 7。
 */
export function attachDeferredWeightReader(response: Response, file: File): void {
  if (!patched || !supportsJspi() || file.size < DEFER_MIN_BYTES) return;
  const id = nextId++;
  stash.set(id, { file, size: file.size });
  Object.defineProperty(response, "arrayBuffer", {
    configurable: true,
    enumerable: false,
    value: async () => writeSentinel(id, file.size),
  });
}

type SessionLike = {
  create: (bufferOrPath: unknown, options?: Record<string, unknown>) => Promise<unknown>;
};

function resolveCreateInput(input: unknown): unknown {
  return takeFileFromInput(input) ?? input;
}

/**
 * externalData.path 必须与 ONNX 内 location 一致（如 model_q4f16.onnx_data）。
 * 只替换 data，不改 path。
 */
function resolveExternalData(externalData: unknown): unknown {
  if (!Array.isArray(externalData)) return externalData;
  return externalData.map((ext) => {
    if (!ext || typeof ext !== "object") return ext;
    const record = ext as { data?: unknown; path?: string };
    const file = takeFileFromInput(record.data);
    if (!file) return ext;
    console.info("ort externalData", record.path, `File(${file.size})`);
    return { ...record, data: file };
  });
}

function describeInput(input: unknown): string {
  if (input instanceof File) return `File(${input.size})`;
  if (typeof Blob !== "undefined" && input instanceof Blob) return `Blob(${input.size})`;
  if (input instanceof Uint8Array) return `Uint8Array(${input.byteLength})`;
  if (typeof input === "string") return `path:${input.slice(0, 48)}`;
  return typeof input;
}

function summarizeExternal(options?: Record<string, unknown>): string {
  const ext = options?.externalData;
  if (!Array.isArray(ext) || ext.length === 0) return "externalData=0";
  return `externalData=${ext
    .map((item) => {
      if (!item || typeof item !== "object") return "?";
      const rec = item as { path?: string; data?: unknown };
      return `${rec.path ?? "?"}:${describeInput(rec.data)}`;
    })
    .join(",")}`;
}

async function createWithFallback(
  orig: SessionLike["create"],
  bufferOrPath: unknown,
  options?: Record<string, unknown>,
): Promise<unknown> {
  const resolved = resolveCreateInput(bufferOrPath);
  const opts = options
    ? { ...options, externalData: resolveExternalData(options.externalData) }
    : options;
  console.info("ort create input", describeInput(resolved), summarizeExternal(opts), "jspi", supportsJspi());

  const isBlobLike = typeof Blob !== "undefined" && resolved instanceof Blob;
  try {
    return await orig(resolved, opts);
  } catch (error) {
    if (!isBlobLike) throw error;
    // Blob/File 路径失败时退回真实字节（会抬峰值，仅兜底）。挂起由外层 withTimeout 打断。
    console.warn("ort Blob/File create failed; falling back to arrayBuffer", error);
    const main = new Uint8Array(await resolved.arrayBuffer());
    let fallbackOpts = opts;
    if (opts?.externalData && Array.isArray(opts.externalData)) {
      fallbackOpts = {
        ...opts,
        externalData: await Promise.all(
          opts.externalData.map(async (ext) => {
            if (!ext || typeof ext !== "object") return ext;
            const record = ext as { data?: unknown; path?: string };
            if (record.data instanceof Blob) {
              const data = new Uint8Array(await record.data.arrayBuffer());
              console.info("ort externalData fallback", record.path, data.byteLength);
              return { ...record, data };
            }
            return ext;
          }),
        ),
      };
    }
    return orig(main, fallbackOpts);
  }
}

function patchSessionCreate(Session: SessionLike): boolean {
  if ((Session as SessionLike & { __sfZeroCopy?: boolean }).__sfZeroCopy) {
    patched = true;
    return true;
  }
  if (typeof Session.create !== "function") return false;
  const orig = Session.create.bind(Session);
  Session.create = (bufferOrPath: unknown, options?: Record<string, unknown>) =>
    createWithFallback(orig, bufferOrPath, options);
  (Session as SessionLike & { __sfZeroCopy?: boolean }).__sfZeroCopy = true;
  patched = true;
  console.info("ort zero-copy File/Blob load installed", "jspi", supportsJspi());
  return true;
}

/**
 * Patch transformers 实际调用的 InferenceSession（onnxruntime-web/webgpu）。
 * 必须在 pipeline 读权重之前 await 完成；失败则 patched=false，权重走完整 arrayBuffer。
 */
export async function installOrtZeroCopyLoad(_unused?: unknown): Promise<boolean> {
  try {
    const ort = await import("onnxruntime-web/webgpu");
    const Session = ort.InferenceSession as unknown as SessionLike | undefined;
    if (!Session) {
      console.warn("onnxruntime-web InferenceSession missing; skip zero-copy");
      patched = false;
      return false;
    }
    return patchSessionCreate(Session);
  } catch (error) {
    console.warn("installOrtZeroCopyLoad failed; weights will arrayBuffer normally", error);
    patched = false;
    return false;
  }
}

export function ortZeroCopyPatched(): boolean {
  return patched;
}

/** 测试用：强制标记补丁状态。 */
export function setOrtZeroCopyPatchedForTest(value: boolean): void {
  patched = value;
}

export function ortDeferMinBytesForTest(): number {
  return DEFER_MIN_BYTES;
}
