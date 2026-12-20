import { builtinTemplate } from "@/lib/template";

export const GALLERY_DEFAULT_TEMPLATE_ID = builtinTemplate.id;
export const GALLERY_DEFAULT_TEMPLATE_NAME = builtinTemplate.name;

export const GALLERY_BRAND = "寂静的朋友";
export const GALLERY_TAGLINE = "已通过审核的公开案例。不必登录，也可以说回应准不准。";
export const GALLERY_CASES_HEADING = "公开案例";
export const GALLERY_EMBED_HINT = "案例分享";
export const GALLERY_LOAD_MORE = "继续往下";
export const GALLERY_FOOT_NOTE = "只展示脱敏后、审核通过的文字。没有评论，也没有账号。";

export function resolveGalleryTemplateId(raw: string | null | undefined): string {
  const value = raw?.trim() ?? "";
  return value.length > 0 ? value : GALLERY_DEFAULT_TEMPLATE_ID;
}
