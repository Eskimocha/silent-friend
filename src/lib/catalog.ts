import { DOWNLOAD_ERROR, INDEX_ERROR } from "./copy";
import { fetchTemplateIndex, fetchTemplatePackage, type IndexItem } from "./content-client";
import { getTemplate, listTemplates, putTemplate, setCurrentTemplateId } from "./db";
import { builtinTemplate, type Template } from "./template";
import { templatePackageReady } from "./template-repair";
import { validateTemplate } from "./validate";

export type CatalogItem = IndexItem & {
  source: "builtin" | "local" | "index";
};

export function builtinCatalogItem(): CatalogItem {
  return {
    id: builtinTemplate.id,
    name: builtinTemplate.name,
    summary: builtinTemplate.summary ?? "",
    version: builtinTemplate.version,
    source: "builtin",
  };
}

export function mergeCatalog(
  indexItems: IndexItem[] | null,
  localItems: CatalogItem[],
  builtin: CatalogItem,
): CatalogItem[] {
  const map = new Map<string, CatalogItem>();
  map.set(builtin.id, builtin);
  for (const item of localItems) {
    if (!map.has(item.id)) map.set(item.id, item);
  }
  if (indexItems) {
    for (const item of indexItems) {
      map.set(item.id, { ...item, source: "index" });
    }
  }
  return [...map.values()];
}

export async function loadCatalog(): Promise<{ items: CatalogItem[]; error: string | null }> {
  const local = await listTemplates();
  const localItems: CatalogItem[] = local.map((row) => ({
    id: row.id,
    name: row.package.name,
    summary: row.summary || row.package.summary || "",
    version: row.version,
    source: "local",
  }));
  try {
    const index = await fetchTemplateIndex();
    return { items: mergeCatalog(index, localItems, builtinCatalogItem()), error: null };
  } catch {
    return { items: mergeCatalog(null, localItems, builtinCatalogItem()), error: INDEX_ERROR };
  }
}

async function storeAndSelect(id: string, version: string, pkg: Template, summary: string) {
  await putTemplate({
    id,
    version,
    schemaVersion: 1,
    package: pkg,
    summary,
    storedAt: Date.now(),
  });
  await setCurrentTemplateId(id);
}

/**
 * 本机已有同一版本就只切换。内置包不下载。
 * 下载或校验失败时不写入、不切换。
 */
export async function chooseCatalogItem(
  item: CatalogItem,
  hooks?: { onDownloadStart?: () => void },
): Promise<{ ok: true } | { ok: false; message: string }> {
  const cached = await getTemplate(item.id);
  if (
    cached &&
    cached.version === item.version &&
    templatePackageReady(cached.package, cached.id, cached.version)
  ) {
    await setCurrentTemplateId(item.id);
    return { ok: true };
  }

  if (item.id === builtinTemplate.id && item.version === builtinTemplate.version) {
    const issues = validateTemplate(builtinTemplate, {
      id: builtinTemplate.id,
      version: builtinTemplate.version,
    });
    if (issues.length > 0) return { ok: false, message: DOWNLOAD_ERROR };
    await storeAndSelect(
      builtinTemplate.id,
      builtinTemplate.version,
      builtinTemplate,
      builtinTemplate.summary ?? "",
    );
    return { ok: true };
  }

  hooks?.onDownloadStart?.();
  try {
    const payload = await fetchTemplatePackage(item.id, item.version);
    const issues = validateTemplate(payload, { id: item.id, version: item.version });
    if (issues.length > 0) return { ok: false, message: DOWNLOAD_ERROR };
    const pkg = payload as Template;
    await storeAndSelect(item.id, item.version, { ...pkg, id: item.id, version: item.version }, item.summary);
    return { ok: true };
  } catch {
    return { ok: false, message: DOWNLOAD_ERROR };
  }
}
