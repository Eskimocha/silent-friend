import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { formatUnknownError } from "./format-error";

/** 浏览器：触发下载；iOS/Android 原生壳：写入缓存后打开系统分享面板。 */
export async function deliverExportBlob(
  blob: Blob,
  filename: string,
  dialogTitle: string,
): Promise<"shared" | "downloaded"> {
  if (Capacitor.isNativePlatform()) {
    await shareNativeFile(blob, filename, dialogTitle);
    return "shared";
  }
  downloadInBrowser(blob, filename);
  return "downloaded";
}

export function downloadInBrowser(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

async function shareNativeFile(blob: Blob, filename: string, dialogTitle: string): Promise<void> {
  const safeName = filename.replace(/[/\\?%*:|"<>]/g, "-");
  const path = `export/${Date.now()}-${safeName}`;
  const data = await blobToBase64(blob);
  await Filesystem.writeFile({
    path,
    data,
    directory: Directory.Cache,
    recursive: true,
  });
  const { uri } = await Filesystem.getUri({
    path,
    directory: Directory.Cache,
  });
  try {
    await Share.share({
      title: safeName,
      files: [uri],
      dialogTitle,
    });
  } catch (error) {
    if (isShareCanceled(error)) return;
    throw error;
  }
}

export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/** 用户关掉分享面板不算失败。 */
export function isShareCanceled(error: unknown): boolean {
  const text = formatUnknownError(error, 200).toLowerCase();
  return (
    text.includes("cancel") ||
    text.includes("cancell") ||
    text.includes("dismiss") ||
    text.includes("abort")
  );
}

export function formatExportFailure(error: unknown): string {
  return formatUnknownError(error, 240);
}
