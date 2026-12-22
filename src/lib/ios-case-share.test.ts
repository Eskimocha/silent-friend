import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { Capacitor } from "@capacitor/core";
import { caseShareOrigin, caseShareRequestUrl } from "./case-api";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

describe("iOS 案例分享合入", () => {
  it("原生壳案例请求走 CapacitorHttp，不打全局 fetch 补丁", () => {
    const api = readFileSync(join(root, "src/lib/case-api.ts"), "utf8");
    assert.equal(api.includes("CapacitorHttp.request"), true);
    assert.equal(api.includes("Capacitor.isNativePlatform()"), true);
    assert.equal(api.includes("DEVICE_ID_HEADER"), true);
    assert.equal(api.includes("deviceId"), true);

    const cap = readFileSync(join(root, "capacitor.config.ts"), "utf8");
    assert.equal(cap.includes("CapacitorHttp"), false);

    const exportScript = readFileSync(join(root, "scripts/with-static-export.mjs"), "utf8");
    assert.equal(exportScript.includes("NEXT_PUBLIC_CASE_SHARE_ORIGIN"), true);
    assert.equal(exportScript.includes('path.join(holdRoot, "admin")'), true);
    assert.equal(exportScript.includes('path.join(holdRoot, "api")'), true);
  });

  it("未配置 origin 时网页仍拼相对接口；测试环境不是原生壳", () => {
    assert.equal(Capacitor.isNativePlatform(), false);
    assert.equal(caseShareRequestUrl("/api/cases"), `${caseShareOrigin()}/api/cases`);
  });

  it("主屏与记录页仍挂着案例分享入口，端侧推理路由未改", () => {
    const home = readFileSync(join(root, "src/components/record-page.tsx"), "utf8");
    assert.equal(home.includes("CaseShareEntry"), true);
    assert.equal(home.includes("CaseShareScreen"), true);
    const records = readFileSync(join(root, "src/components/records-page.tsx"), "utf8");
    assert.equal(records.includes("apply-case"), true);
    assert.equal(records.includes("APPLY_CASE"), true);
    assert.equal(records.includes("导出图片"), false);
    const copy = readFileSync(join(root, "src/lib/copy.ts"), "utf8");
    assert.equal(copy.includes('APPLY_CASE = "申请成为案例"'), true);

    const refine = readFileSync(join(root, "src/lib/refine.ts"), "utf8");
    assert.equal(refine.includes('Capacitor.getPlatform() === "ios"'), true);
    assert.equal(refine.includes("generateOnNative"), true);
    const native = readFileSync(join(root, "src/lib/local-model.native.ts"), "utf8");
    assert.equal(native.includes("LocalLlm"), true);
  });
});
