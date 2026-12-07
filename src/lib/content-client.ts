/** 内容服务客户端。地址只在这个文件里拼接。不接收用户正文。 */

export type IndexItem = {
  id: string;
  name: string;
  summary: string;
  version: string;
};

export function templateBase(): string {
  return (process.env.NEXT_PUBLIC_TEMPLATE_BASE ?? "").replace(/\/$/, "");
}

export function templateIndexUrl(base = templateBase()): string {
  return `${base}/v1/templates/index.json`;
}

export function templatePackageUrl(id: string, version: string, base = templateBase()): string {
  return `${base}/v1/templates/${encodeURIComponent(id)}/${encodeURIComponent(version)}.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseTemplateIndex(data: unknown): IndexItem[] {
  const list = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.templates)
      ? data.templates
      : null;
  if (!list) throw new Error("目录格式不对");
  return list.map((item) => {
    if (!isRecord(item)) throw new Error("目录格式不对");
    const { id, name, summary, version } = item;
    if (
      typeof id !== "string" ||
      id.length === 0 ||
      typeof name !== "string" ||
      name.length === 0 ||
      typeof summary !== "string" ||
      typeof version !== "string" ||
      version.length === 0
    ) {
      throw new Error("目录项不完整");
    }
    return { id, name, summary, version };
  });
}

async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { method: "GET", credentials: "omit" });
  if (!response.ok) throw new Error("没有取到");
  return response.json();
}

export async function fetchTemplateIndex(): Promise<IndexItem[]> {
  return parseTemplateIndex(await getJson(templateIndexUrl()));
}

export async function fetchTemplatePackage(id: string, version: string): Promise<unknown> {
  return getJson(templatePackageUrl(id, version));
}
