import { GALLERY_BRAND, GALLERY_DEFAULT_TEMPLATE_ID, resolveGalleryTemplateId } from "@/lib/gallery";
import { publicCorsPreflight, withPublicCors } from "@/lib/gallery-cors";

/** WordPress 等博客发现用的 oEmbed：返回可 iframe 的嵌入页信息。 */
export async function GET(request: Request) {
  const incoming = new URL(request.url);
  const target = incoming.searchParams.get("url")?.trim() ?? "";
  const maxwidth = Number(incoming.searchParams.get("maxwidth") ?? "720");
  const maxheight = Number(incoming.searchParams.get("maxheight") ?? "900");
  const width = Number.isFinite(maxwidth) && maxwidth > 0 ? Math.min(maxwidth, 960) : 720;
  const height = Number.isFinite(maxheight) && maxheight > 0 ? Math.min(maxheight, 1400) : 900;

  let templateId = GALLERY_DEFAULT_TEMPLATE_ID;
  let embedPath = "/embed";
  if (target.length > 0) {
    try {
      const parsed = new URL(target);
      templateId = resolveGalleryTemplateId(parsed.searchParams.get("templateId"));
      if (parsed.pathname.includes("/gallery") || parsed.pathname.includes("/embed")) {
        embedPath = "/embed";
      }
    } catch {
      return withPublicCors(request, Response.json({ error: "url" }, { status: 400 }));
    }
  }

  const configured = (process.env.NEXT_PUBLIC_CASE_SHARE_ORIGIN ?? process.env.GALLERY_PUBLIC_ORIGIN ?? "").replace(
    /\/$/,
    "",
  );
  const origin = configured || incoming.origin.replace("://0.0.0.0", "://127.0.0.1");
  const src = `${origin}${embedPath}?templateId=${encodeURIComponent(templateId)}`;
  const html = `<iframe src="${src}" width="${width}" height="${height}" loading="lazy" title="${GALLERY_BRAND}" style="border:0;width:100%;max-width:${width}px;min-height:${height}px;border-radius:12px;background:transparent;" allow="clipboard-write"></iframe>`;

  return withPublicCors(
    request,
    Response.json({
      version: "1.0",
      type: "rich",
      provider_name: GALLERY_BRAND,
      provider_url: origin,
      title: GALLERY_BRAND,
      width,
      height,
      html,
    }),
  );
}

export async function OPTIONS(request: Request) {
  return publicCorsPreflight(request);
}
