"use client";

import { CaseGallery } from "@/components/gallery/case-gallery";
import { useGalleryTemplate } from "@/components/gallery/use-gallery-template";
import { GALLERY_BRAND, GALLERY_EMBED_HINT } from "@/lib/gallery";

export function EmbedPage() {
  const { templateId, templateName } = useGalleryTemplate();

  return (
    <div className="gallery-root gallery-root--embed" data-testid="embed-page">
      <div className="gallery-atmosphere gallery-atmosphere--embed" aria-hidden="true">
        <div className="gallery-mist gallery-mist--a" />
        <div className="gallery-grain" />
      </div>

      <header className="gallery-embed-head">
        {/* eslint-disable-next-line @next/next/no-img-element -- 手绘 SVG 树洞标，不走图片优化 */}
        <img src="/art/title-mark.svg" alt="" width={40} height={40} className="gallery-embed-head__mark" />
        <div>
          <p className="gallery-embed-head__brand">{GALLERY_BRAND}</p>
          <p className="gallery-embed-head__hint">{GALLERY_EMBED_HINT}</p>
        </div>
      </header>

      <main className="gallery-embed-main">
        <CaseGallery key={templateId} templateId={templateId} templateName={templateName} compact />
      </main>
    </div>
  );
}
