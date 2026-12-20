import type { Metadata } from "next";
import { GalleryPage } from "@/components/gallery/gallery-page";
import { GALLERY_BRAND, GALLERY_TAGLINE } from "@/lib/gallery";

export const metadata: Metadata = {
  title: GALLERY_BRAND,
  description: GALLERY_TAGLINE,
};

export default function Page() {
  return <GalleryPage />;
}
