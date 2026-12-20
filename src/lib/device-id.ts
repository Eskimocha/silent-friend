import { normalizeDeviceId } from "./case-share/device-id";

/** 本机匿名设备编号。网页记在 localStorage；原生壳若有 Preferences 插件则两边都记住。 */
export const DEVICE_ID_STORAGE_KEY = "silentFriendDeviceId";

type KeyValueStore = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

type PreferencesPlugin = {
  get(options: { key: string }): Promise<{ value: string | null }>;
  set(options: { key: string; value: string }): Promise<void>;
};

let memoryId: string | null = null;
let pending: Promise<string> | null = null;

function browserStore(): KeyValueStore | null {
  try {
    if (typeof localStorage === "undefined") return null;
    return localStorage;
  } catch {
    return null;
  }
}

async function nativePreferences(): Promise<PreferencesPlugin | null> {
  try {
    const { Capacitor } = await import("@capacitor/core");
    if (!Capacitor.isNativePlatform()) return null;
    const plugins = Capacitor as unknown as {
      Plugins?: { Preferences?: PreferencesPlugin };
    };
    const preferences = plugins.Plugins?.Preferences;
    if (!preferences || typeof preferences.get !== "function" || typeof preferences.set !== "function") {
      return null;
    }
    return preferences;
  } catch {
    return null;
  }
}

function readStored(store: KeyValueStore | null): string | null {
  if (!store) return null;
  try {
    return normalizeDeviceId(store.getItem(DEVICE_ID_STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeStored(store: KeyValueStore | null, value: string): void {
  if (!store) return;
  try {
    store.setItem(DEVICE_ID_STORAGE_KEY, value);
  } catch {
    // 隐私模式或配额满时仍用本次内存里的编号。
  }
}

function createDeviceId(): string {
  return crypto.randomUUID();
}

/** 同步读写，给测试和网页用。同一浏览器配置里编号保持不变。 */
export function readOrCreateDeviceId(store: KeyValueStore | null = browserStore()): string {
  const existing = readStored(store) ?? (memoryId && normalizeDeviceId(memoryId));
  if (existing) {
    memoryId = existing;
    writeStored(store, existing);
    return existing;
  }
  const created = createDeviceId();
  memoryId = created;
  writeStored(store, created);
  return created;
}

async function loadDeviceId(): Promise<string> {
  const preferences = await nativePreferences();
  if (preferences) {
    try {
      const stored = normalizeDeviceId((await preferences.get({ key: DEVICE_ID_STORAGE_KEY })).value);
      if (stored) {
        memoryId = stored;
        writeStored(browserStore(), stored);
        return stored;
      }
    } catch {
      // Preferences 读失败时退回 localStorage。
    }
  }
  const id = readOrCreateDeviceId();
  if (preferences) {
    try {
      await preferences.set({ key: DEVICE_ID_STORAGE_KEY, value: id });
    } catch {
      // 插件写失败不影响这次投票带上编号。
    }
  }
  return id;
}

/** 投票请求前调用。同一页面并发只会生成一次。 */
export function ensureDeviceId(): Promise<string> {
  pending ??= loadDeviceId().finally(() => {
    pending = null;
  });
  return pending;
}

export function resetDeviceIdForTests(): void {
  memoryId = null;
  pending = null;
}
