import type { Metadata, Viewport } from "next";
import { NativeFontShell } from "@/components/native-font-shell";
import "./globals.css";

// 应用图标：前景树沿用 icon-keep-this.png 的像素，只把花园底换成素色 #F6F3EC。不重绘树，不改主屏树洞图。
// 标题旁的树洞小标在 public/art/title-mark.svg，主屏标题处引用。

export const metadata: Metadata = {
  title: "寂静的朋友",
  description: "把事情写在这台设备上。先看到原文，再看到回应。",
};

/** iOS 刘海/状态栏：viewport-fit=cover 后 env(safe-area-inset-*) 才有值。 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full bg-background text-foreground">
        <NativeFontShell />
        {children}
      </body>
    </html>
  );
}
