import Foundation
import Capacitor

/**
 Capacitor 桥：JS `LocalLlm.*` → 原生进程内推理。
 绕开 WKWebView + onnxruntime-web（WebContent jetsam ≈1GB）。

 Swift 6：`Task` / `ensureModel` 的闭包是 sending；不得直接捕获 self。
 这里用 `nonisolated(unsafe)` 拷出 plugin/call 引用，并先拷出发送所需的值。
 */
@objc(LocalLlmPlugin)
public class LocalLlmPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LocalLlmPlugin"
    public let jsName = "LocalLlm"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "ensureReady", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "generate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "listModels", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setActiveModel", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clearUnusedCache", returnType: CAPPluginReturnPromise)
    ]

    private let engine: LocalLlmEngine = LocalLlmEngineFactory.makeEngine()
    private var stage: String = "idle"
    private var bytesDownloaded: Int64 = 0
    private var bytesTotal: Int64 = 0

    @objc func isAvailable(_ call: CAPPluginCall) {
        let engineId = engine.engineId
        let linked = engine.isLinked
        call.resolve([
            "available": true,
            "platform": "ios",
            "engine": engineId,
            "detail": linked
                ? "native on-device LLM"
                : "plugin ready; inference backend not linked yet (GGUF download works)"
        ])
    }

    @objc func getStatus(_ call: CAPPluginCall) {
        call.resolve(statusObject())
    }

    @objc func listModels(_ call: CAPPluginCall) {
        call.resolve([
            "backend": "native-gguf",
            "activeId": LocalLlmModelStore.activeSpec.id,
            "models": LocalLlmModelStore.listInstalled()
        ])
    }

    @objc func setActiveModel(_ call: CAPPluginCall) {
        guard let id = call.getString("id"), !id.isEmpty else {
            call.reject("id 必填", "INVALID_ARGS")
            return
        }
        let downloadIfNeeded = call.getBool("downloadIfNeeded") ?? true

        stage = "setActiveModel"
        notifyListeners("localLlmProgress", data: statusObject())

        nonisolated(unsafe) let plugin = self
        nonisolated(unsafe) let pluginCall = call
        let modelId = id
        let shouldDownload = downloadIfNeeded

        Task {
            do {
                if shouldDownload {
                    try await LocalLlmModelStore.ensureModel(specId: modelId) { pct, written, total in
                        plugin.bytesDownloaded = written
                        plugin.bytesTotal = total
                        plugin.stage = pct >= 1 ? "modelReady" : "downloading"
                        plugin.notifyListeners(
                            "localLlmProgress",
                            data: plugin.statusObject(progress: pct)
                        )
                    }
                } else if let spec = LocalLlmModelStore.catalog.first(where: { $0.id == modelId }),
                          !LocalLlmModelStore.isModelPresent(spec: spec) {
                    throw NSError(
                        domain: "LocalLlm",
                        code: 4,
                        userInfo: [NSLocalizedDescriptionKey: "模型尚未下载：\(modelId)"]
                    )
                }
                try LocalLlmModelStore.setActiveModelId(modelId)
                plugin.stage = plugin.engine.isLinked ? "ready" : "modelReadyUnlinked"
                let payload: PluginCallResultData = [
                    "ok": true,
                    "activeId": LocalLlmModelStore.activeSpec.id,
                    "models": LocalLlmModelStore.listInstalled(),
                    "status": plugin.statusObject()
                ]
                plugin.notifyListeners("localLlmProgress", data: plugin.statusObject())
                pluginCall.resolve(payload)
            } catch {
                plugin.stage = "error"
                pluginCall.reject(
                    error.localizedDescription,
                    "SET_ACTIVE_FAILED",
                    error,
                    plugin.statusObject()
                )
            }
        }
    }

    @objc func clearUnusedCache(_ call: CAPPluginCall) {
        do {
            let removed = try LocalLlmModelStore.clearUnused()
            call.resolve([
                "removed": removed,
                "activeId": LocalLlmModelStore.activeSpec.id,
                "models": LocalLlmModelStore.listInstalled()
            ])
        } catch {
            call.reject(error.localizedDescription, "CLEAR_UNUSED_FAILED", error)
        }
    }

    @objc func ensureReady(_ call: CAPPluginCall) {
        stage = "ensureReady"
        notifyListeners("localLlmProgress", data: statusObject())

        // 先拷出发送闭包需要的值 / 引用，避免 Task 闭包捕获 self
        nonisolated(unsafe) let plugin = self
        nonisolated(unsafe) let pluginCall = call
        let engineLinked = engine.isLinked

        Task {
            do {
                try await LocalLlmModelStore.ensureModel { pct, written, total in
                    plugin.bytesDownloaded = written
                    plugin.bytesTotal = total
                    plugin.stage = pct >= 1 ? "modelReady" : "downloading"
                    plugin.notifyListeners(
                        "localLlmProgress",
                        data: plugin.statusObject(progress: pct)
                    )
                }
                plugin.stage = engineLinked ? "ready" : "modelReadyUnlinked"
                let payload = plugin.statusObject()
                plugin.notifyListeners("localLlmProgress", data: payload)
                pluginCall.resolve(payload)
            } catch {
                plugin.stage = "error"
                pluginCall.reject(
                    error.localizedDescription,
                    "ENSURE_READY_FAILED",
                    error,
                    plugin.statusObject()
                )
            }
        }
    }

    @objc func generate(_ call: CAPPluginCall) {
        guard let messages = call.getArray("messages", JSObject.self) else {
            call.reject("messages 必填", "INVALID_ARGS")
            return
        }
        let maxNewTokens = call.getInt("maxNewTokens") ?? 12
        var mapped: [[String: String]] = []
        for item in messages {
            let role = item["role"] as? String ?? "user"
            let content = item["content"] as? String ?? ""
            mapped.append(["role": role, "content": content])
        }

        stage = "generate"
        notifyListeners("localLlmProgress", data: statusObject())

        nonisolated(unsafe) let plugin = self
        nonisolated(unsafe) let pluginCall = call
        nonisolated(unsafe) let engineRef = engine
        let engineId = engine.engineId
        let modelId = LocalLlmModelStore.modelId
        // messages / maxNewTokens 已是值类型，可安全送入 Task
        let promptMessages = mapped
        let tokenLimit = maxNewTokens

        Task {
            do {
                if !LocalLlmModelStore.isModelPresent() {
                    try await LocalLlmModelStore.ensureModel { pct, written, total in
                        plugin.bytesDownloaded = written
                        plugin.bytesTotal = total
                        plugin.stage = pct >= 1 ? "modelReady" : "downloading"
                        plugin.notifyListeners(
                            "localLlmProgress",
                            data: plugin.statusObject(progress: pct)
                        )
                    }
                }
                let text = try await engineRef.generate(
                    messages: promptMessages,
                    maxNewTokens: tokenLimit
                )
                plugin.stage = "idle"
                pluginCall.resolve([
                    "text": text,
                    "engine": engineId
                ])
            } catch {
                plugin.stage = "error"
                pluginCall.reject(
                    error.localizedDescription,
                    "GENERATE_FAILED",
                    error,
                    [
                        "engine": engineId,
                        "stage": plugin.stage,
                        "modelId": modelId
                    ]
                )
            }
        }
    }

    /// Capacitor `resolve` / `notifyListeners` 要的是 `[String: Any]`（PluginCallResultData）。
    fileprivate func statusObject(progress: Double? = nil) -> PluginCallResultData {
        var obj: PluginCallResultData = [
            "stage": stage,
            "ready": LocalLlmModelStore.isModelPresent() && engine.isLinked,
            "modelId": LocalLlmModelStore.modelId,
            "modelLabel": LocalLlmModelStore.activeSpec.label,
            "modelPath": LocalLlmModelStore.modelURL.path,
            "bytesDownloaded": NSNumber(value: bytesDownloaded),
            "bytesTotal": NSNumber(value: bytesTotal),
            "engine": engine.engineId,
            "engineLinked": engine.isLinked
        ]
        if let progress {
            obj["progress"] = progress
        }
        return obj
    }
}
