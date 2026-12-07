import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import { chooseCatalogItem, loadCatalog, mergeCatalog, builtinCatalogItem } from "./catalog";
import { INDEX_ERROR, DOWNLOAD_ERROR } from "./copy";
import { getCurrentTemplateId, getTemplate, putTemplate, resetDbForTests, setCurrentTemplateId } from "./db";
import type { Template } from "./template";
import { builtinTemplate } from "./template";

/** 内联夹具：模拟可下载的另一份合法包，不依赖 public 下的测试模板。 */
const altPackage = {
  ...builtinTemplate,
  id: "alt-template",
  name: "另一份测试模板",
  summary: "用来更换后看另一份说明。",
  version: "2026-11-17",
} satisfies Template;

beforeEach(async () => {
  await resetDbForTests();
});

describe("模板目录", () => {
  it("目录失败时仍保留内置模板", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = async () => {
      throw new Error("离线");
    };
    try {
      const catalog = await loadCatalog();
      assert.equal(catalog.error, INDEX_ERROR);
      assert.equal(catalog.items.some((item) => item.id === builtinTemplate.id), true);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("选择内置模板不发请求", async () => {
    const original = globalThis.fetch;
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      throw new Error("不应发请求");
    };
    try {
      const result = await chooseCatalogItem(builtinCatalogItem());
      assert.equal(result.ok, true);
      assert.equal(called, false);
      assert.equal(await getCurrentTemplateId(), builtinTemplate.id);
      assert.equal((await getTemplate(builtinTemplate.id))?.version, builtinTemplate.version);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("同一版本但缺回应槽位时，重选内置模板会换上现在的包，仍不下载", async () => {
    const stale = {
      ...builtinTemplate,
      reply: {
        crisisLines: ["", ""] as [string, string],
        crisisTerms: [],
        helpTerms: [],
        rankTerms: [],
      },
    } as unknown as Template;
    await putTemplate({
      id: builtinTemplate.id,
      version: builtinTemplate.version,
      schemaVersion: 1,
      package: stale,
      summary: "",
      storedAt: Date.now(),
    });
    await setCurrentTemplateId(builtinTemplate.id);
    const original = globalThis.fetch;
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      throw new Error("不应发请求");
    };
    try {
      const result = await chooseCatalogItem(builtinCatalogItem());
      assert.equal(result.ok, true);
      assert.equal(called, false);
      assert.equal(
        (await getTemplate(builtinTemplate.id))?.package.reply.acknowledgment?.summary.includes("{brief}"),
        true,
      );
    } finally {
      globalThis.fetch = original;
    }
  });

  it("已有同一版本时只切换，不再下载", async () => {
    await chooseCatalogItem(builtinCatalogItem());
    const original = globalThis.fetch;
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      throw new Error("不应发请求");
    };
    try {
      const result = await chooseCatalogItem({ ...builtinCatalogItem(), source: "index" });
      assert.equal(result.ok, true);
      assert.equal(called, false);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("下载另一份后切换，坏包和缺失包不切换", async () => {
    await chooseCatalogItem(builtinCatalogItem());
    const original = globalThis.fetch;
    globalThis.fetch = async (input) => {
      const url = String(input);
      if (url.includes("alt-template")) {
        return new Response(JSON.stringify(altPackage), { status: 200 });
      }
      if (url.includes("bad-schema")) {
        return new Response(JSON.stringify({ schemaVersion: 2, id: "bad-schema", version: "2026-11-17" }), {
          status: 200,
        });
      }
      return new Response("no", { status: 404 });
    };
    try {
      let started = false;
      const ok = await chooseCatalogItem(
        {
          id: "alt-template",
          name: "另一份测试模板",
          summary: "用来更换后看另一份说明。",
          version: "2026-11-17",
          source: "index",
        },
        { onDownloadStart: () => (started = true) },
      );
      assert.equal(ok.ok, true);
      assert.equal(started, true);
      assert.equal(await getCurrentTemplateId(), "alt-template");

      const bad = await chooseCatalogItem({
        id: "bad-schema",
        name: "无法通过校验的模板",
        summary: "",
        version: "2026-11-17",
        source: "index",
      });
      assert.deepEqual(bad, { ok: false, message: DOWNLOAD_ERROR });
      assert.equal(await getCurrentTemplateId(), "alt-template");
      assert.equal(await getTemplate("bad-schema"), undefined);

      const missing = await chooseCatalogItem({
        id: "missing-package",
        name: "没有文件的模板",
        summary: "",
        version: "2026-11-17",
        source: "index",
      });
      assert.deepEqual(missing, { ok: false, message: DOWNLOAD_ERROR });
      assert.equal(await getCurrentTemplateId(), "alt-template");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("目录和本机模板合并，内置模板排在前面", () => {
    const items = mergeCatalog(
      [
        {
          id: "alt-template",
          name: "另一份测试模板",
          summary: "用来更换后看另一份说明。",
          version: "2026-11-17",
        },
      ],
      [],
      builtinCatalogItem(),
    );
    assert.equal(items[0]?.id, builtinTemplate.id);
    assert.equal(items[1]?.id, "alt-template");
  });
});
