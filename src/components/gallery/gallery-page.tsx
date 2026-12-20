"use client";

import Link from "next/link";
import { CaseGallery } from "@/components/gallery/case-gallery";
import { useGalleryTemplate } from "@/components/gallery/use-gallery-template";
import { GALLERY_BRAND, GALLERY_CASES_HEADING, GALLERY_TAGLINE } from "@/lib/gallery";

export function GalleryPage() {
  const { templateId, templateName } = useGalleryTemplate();

  return (
    <div className="gallery-root" data-testid="gallery-page">
      <div className="gallery-atmosphere" aria-hidden="true">
        <div className="gallery-mist gallery-mist--a" />
        <div className="gallery-mist gallery-mist--b" />
        <div className="gallery-grain" />
      </div>

      <header className="gallery-hero">
        <div className="gallery-hero__mark">
          {/* eslint-disable-next-line @next/next/no-img-element -- 手绘 SVG 树洞标，不走图片优化 */}
          <img src="/art/title-mark.svg" alt="" width={112} height={112} className="gallery-hero__mark-img" />
        </div>
        <h1 className="gallery-hero__brand">{GALLERY_BRAND}</h1>
        <p className="gallery-hero__tagline">{GALLERY_TAGLINE}</p>
        <p className="gallery-hero__scroll" aria-hidden="true">
          往下看案例
        </p>
      </header>

      <main className="gallery-main" id="cases">
        <h2 className="gallery-main__heading">{GALLERY_CASES_HEADING}</h2>
        <CaseGallery key={templateId} templateId={templateId} templateName={templateName} />
      </main>

      <footer className="gallery-foot">
        <Link href="/" className="gallery-foot__link">
          打开写下页
        </Link>
        <Link href={`/embed?templateId=${encodeURIComponent(templateId)}`} className="gallery-foot__link">
          嵌入页
        </Link>
      </footer>
    </div>
  );
}
