import type { Metadata } from "next";
import { EmbedPage } from "@/components/gallery/embed-page";
import { GALLERY_BRAND, GALLERY_EMBED_HINT } from "@/lib/gallery";

export const metadata: Metadata = {
  title: `${GALLERY_BRAND} · ${GALLERY_EMBED_HINT}`,
  description: GALLERY_EMBED_HINT,
  robots: { index: false, follow: true },
};

export default function Page() {
  return <EmbedPage />;
}
