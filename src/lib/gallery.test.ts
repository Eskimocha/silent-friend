import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { builtinTemplate } from "./template";
import {
  GALLERY_BRAND,
  GALLERY_DEFAULT_TEMPLATE_ID,
  resolveGalleryTemplateId,
} from "./gallery";
import { publicCorsHeaders, publicCorsPreflight, withPublicCors } from "./gallery-cors";

describe("gallery helpers", () => {
  it("defaults template id to the builtin package", () => {
    assert.equal(GALLERY_DEFAULT_TEMPLATE_ID, builtinTemplate.id);
    assert.equal(resolveGalleryTemplateId(null), builtinTemplate.id);
    assert.equal(resolveGalleryTemplateId("  "), builtinTemplate.id);
    assert.equal(resolveGalleryTemplateId("custom-template"), "custom-template");
  });

  it("keeps the product brand title", () => {
    assert.equal(GALLERY_BRAND, "寂静的朋友");
  });
});

describe("gallery public CORS", () => {
  it("echoes Origin on list responses and answers OPTIONS", () => {
    const request = new Request("http://local/api/cases?templateId=x", {
      headers: { origin: "https://blog.example" },
    });
    const headers = publicCorsHeaders(request);
    assert.equal(headers.get("Access-Control-Allow-Origin"), "https://blog.example");
    assert.equal(headers.get("Access-Control-Allow-Methods"), "GET, OPTIONS");

    const preflight = publicCorsPreflight(request);
    assert.equal(preflight.status, 204);

    const wrapped = withPublicCors(request, Response.json({ items: [] }));
    assert.equal(wrapped.headers.get("Access-Control-Allow-Origin"), "https://blog.example");
  });
});
