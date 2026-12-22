package com.silentfriend.localllm;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Android 占位：当前原生推理优先做 iOS。available=false，JS 可回退 WebView ORT。
 */
@CapacitorPlugin(name = "LocalLlm")
public class LocalLlmPlugin extends Plugin {

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("available", false);
        ret.put("platform", "android");
        ret.put("engine", "none");
        ret.put("detail", "Android native LLM 尚未接入；iOS 优先");
        call.resolve(ret);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("stage", "unsupported");
        ret.put("ready", false);
        ret.put("modelId", "");
        call.resolve(ret);
    }

    @PluginMethod
    public void ensureReady(PluginCall call) {
        call.reject("Android LocalLlm 尚未实现", "UNSUPPORTED");
    }

    @PluginMethod
    public void generate(PluginCall call) {
        call.reject("Android LocalLlm 尚未实现", "UNSUPPORTED");
    }

    @PluginMethod
    public void listModels(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("backend", "none");
        ret.put("activeId", "");
        ret.put("models", new com.getcapacitor.JSArray());
        call.resolve(ret);
    }

    @PluginMethod
    public void setActiveModel(PluginCall call) {
        call.reject("Android LocalLlm 尚未实现", "UNSUPPORTED");
    }

    @PluginMethod
    public void clearUnusedCache(PluginCall call) {
        JSObject ret = new JSObject();
        ret.put("removed", 0);
        ret.put("activeId", "");
        ret.put("models", new com.getcapacitor.JSArray());
        call.resolve(ret);
    }
}
