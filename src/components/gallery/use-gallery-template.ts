"use client";

import { useSyncExternalStore } from "react";
import {
  GALLERY_DEFAULT_TEMPLATE_ID,
  GALLERY_DEFAULT_TEMPLATE_NAME,
  resolveGalleryTemplateId,
} from "@/lib/gallery";

function subscribe(onStoreChange: () => void): () => void {
  window.addEventListener("popstate", onStoreChange);
  return () => window.removeEventListener("popstate", onStoreChange);
}

function getSearch(): string {
  return window.location.search;
}

function getServerSearch(): string {
  return "";
}

/** 从地址栏读模板；SSR / 静态壳用默认模板，客户端与 URL 对齐。 */
export function useGalleryTemplate(): { templateId: string; templateName: string } {
  const search = useSyncExternalStore(subscribe, getSearch, getServerSearch);
  const params = new URLSearchParams(search);
  const name = params.get("templateName")?.trim();
  return {
    templateId: resolveGalleryTemplateId(params.get("templateId") ?? GALLERY_DEFAULT_TEMPLATE_ID),
    templateName: name && name.length > 0 ? name : GALLERY_DEFAULT_TEMPLATE_NAME,
  };
}
