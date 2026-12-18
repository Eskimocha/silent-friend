/** 当前模型在各镜像下的权重 URL。缓存按完整 URL 落盘，查找时必须扫全部镜像。 */

import { MODEL_HOSTS, WEIGHTS_FILES, weightsUrl } from "./model-hosts";

export function weightFileTail(url: string): string {
  const clean = url.split("?")[0]?.split("#")[0] ?? url;
  return clean.slice(clean.lastIndexOf("/") + 1);
}

/** 当前模型、全部镜像、全部权重文件的 URL。 */
export function allCurrentWeightUrls(): string[] {
  const urls: string[] = [];
  for (const host of MODEL_HOSTS) {
    for (const file of WEIGHTS_FILES) {
      urls.push(weightsUrl(host, file));
    }
  }
  return urls;
}

/**
 * 同一权重文件在各镜像下的 URL。请求 URL 放最前，便于先试当前主机。
 * 只匹配当前 MODEL_ID 的镜像地址，避免误用旧模型留下的同名 .onnx。
 */
export function siblingWeightUrls(requestUrl: string): string[] {
  const tail = weightFileTail(requestUrl);
  const siblings = allCurrentWeightUrls().filter((url) => weightFileTail(url) === tail);
  const ordered = [requestUrl, ...siblings.filter((url) => url !== requestUrl)];
  return [...new Set(ordered)];
}
