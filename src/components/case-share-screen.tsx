"use client";

import { useEffect } from "react";
import { CaseGallery } from "@/components/gallery/case-gallery";
import { BACK_HOME, CASE_SHARE_TITLE } from "@/lib/copy";

/** 点主屏入口后打开的公开案例层，视觉跟 /gallery，关掉回到写下页。 */
export function CaseShareScreen({
  templateId,
  templateName,
  onClose,
}: {
  templateId: string;
  templateName: string;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="case-share-screen gallery-root"
      role="dialog"
      aria-modal="true"
      aria-label={CASE_SHARE_TITLE}
      data-testid="case-share-screen"
    >
      <div className="gallery-atmosphere" aria-hidden="true">
        <div className="gallery-mist gallery-mist--a" />
        <div className="gallery-mist gallery-mist--b" />
        <div className="gallery-grain" />
      </div>

      <header className="case-share-screen__bar">
        <h1 className="gallery-main__heading case-share-screen__title">{CASE_SHARE_TITLE}</h1>
        <button
          type="button"
          className="gallery-foot__link case-share-screen__back"
          data-testid="case-share-back"
          onClick={onClose}
        >
          {BACK_HOME}
        </button>
      </header>

      <main className="gallery-main case-share-screen__main">
        <CaseGallery key={templateId} templateId={templateId} templateName={templateName} />
      </main>
    </div>
  );
}
