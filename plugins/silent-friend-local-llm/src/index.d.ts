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
  modelPath?: string;
  bytesDownloaded?: number;
  bytesTotal?: number;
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

export interface LocalLlmPlugin {
  isAvailable(): Promise<LocalLlmAvailability>;
  getStatus(): Promise<LocalLlmStatus>;
  ensureReady(): Promise<LocalLlmStatus>;
  generate(options: LocalLlmGenerateOptions): Promise<LocalLlmGenerateResult>;
}

export declare const LocalLlm: LocalLlmPlugin;
