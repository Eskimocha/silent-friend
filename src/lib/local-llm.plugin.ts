import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

/** 与原生 `jsName = "LocalLlm"` 对齐的 Capacitor 插件类型。 */

export type LocalLlmAvailability = {
  available: boolean;
  platform: string;
  engine: string;
  detail?: string;
};

export type LocalLlmStatus = {
  stage: string;
  ready: boolean;
  modelId: string;
  modelLabel?: string;
  modelPath?: string;
  bytesDownloaded?: number;
  bytesTotal?: number;
  progress?: number;
  engine?: string;
  engineLinked?: boolean;
};

export type LocalLlmChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export type LocalLlmGenerateOptions = {
  messages: LocalLlmChatMessage[];
  maxNewTokens?: number;
  temperature?: number;
};

export type LocalLlmGenerateResult = {
  text: string;
  engine: string;
};

export type LocalLlmModelRow = {
  id: string;
  label: string;
  fileName?: string;
  installed: boolean;
  active: boolean;
  bytes?: number;
};

export type LocalLlmModelList = {
  backend: string;
  activeId: string;
  models: LocalLlmModelRow[];
};

export type LocalLlmSetActiveResult = {
  ok: boolean;
  activeId: string;
  models: LocalLlmModelRow[];
  status?: LocalLlmStatus;
};

export type LocalLlmClearUnusedResult = {
  removed: number;
  activeId: string;
  models: LocalLlmModelRow[];
};

export interface LocalLlmPlugin {
  isAvailable(): Promise<LocalLlmAvailability>;
  getStatus(): Promise<LocalLlmStatus>;
  ensureReady(): Promise<LocalLlmStatus>;
  generate(options: LocalLlmGenerateOptions): Promise<LocalLlmGenerateResult>;
  listModels(): Promise<LocalLlmModelList>;
  setActiveModel(options: { id: string; downloadIfNeeded?: boolean }): Promise<LocalLlmSetActiveResult>;
  clearUnusedCache(): Promise<LocalLlmClearUnusedResult>;
  addListener(
    eventName: "localLlmProgress",
    listenerFunc: (event: LocalLlmStatus) => void,
  ): Promise<PluginListenerHandle>;
}

export const LocalLlm = registerPlugin<LocalLlmPlugin>("LocalLlm", {
  web: () => ({
    async isAvailable() {
      return {
        available: false,
        platform: "web",
        engine: "none",
        detail: "Web 使用 transformers.js / ORT，不走原生 LocalLlm",
      };
    },
    async getStatus() {
      return { stage: "web", ready: false, modelId: "" };
    },
    async ensureReady() {
      throw new Error("LocalLlm.ensureReady 仅用于原生壳");
    },
    async generate() {
      throw new Error("LocalLlm.generate 仅用于原生壳");
    },
    async listModels() {
      return { backend: "web", activeId: "", models: [] };
    },
    async setActiveModel() {
      throw new Error("LocalLlm.setActiveModel 仅用于原生壳");
    },
    async clearUnusedCache() {
      return { removed: 0, activeId: "", models: [] };
    },
    async addListener() {
      return { remove: () => undefined };
    },
  }),
});
