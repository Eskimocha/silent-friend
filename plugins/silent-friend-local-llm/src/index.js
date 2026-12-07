const { registerPlugin } = require("@capacitor/core");

/**
 * JS 名必须与 Swift `jsName = "LocalLlm"` 一致。
 * Web 回退：浏览器不走此插件（见 src/lib/refine.ts）。
 */
const LocalLlm = registerPlugin("LocalLlm", {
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
  }),
});

module.exports = { LocalLlm };
