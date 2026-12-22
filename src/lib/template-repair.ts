import { getTemplate, putTemplate, type StoredTemplate } from "./db";
import { builtinTemplate, type Template } from "./template";
import { validateTemplate } from "./validate";

export function templatePackageReady(pkg: Template, id: string, version: string): boolean {
  return validateTemplate(pkg, { id, version }).length === 0;
}

/**
 * 这台设备可能还存着旧版内置模板（缺槽位，或版本落后于随应用发的这份）。
 * 内置模板直接换成现在这份，不发请求。其它模板原样返回，由目录再下载。
 */
export async function repairStoredBuiltin(id: string | null): Promise<StoredTemplate | undefined> {
  if (!id) return undefined;
  const stored = await getTemplate(id);
  if (!stored) return undefined;
  const isBuiltin = stored.id === builtinTemplate.id;
  const outdatedBuiltin = isBuiltin && stored.version !== builtinTemplate.version;
  if (!outdatedBuiltin && templatePackageReady(stored.package, stored.id, stored.version)) return stored;
  if (!isBuiltin) return stored;
  const row: StoredTemplate = {
    id: builtinTemplate.id,
    version: builtinTemplate.version,
    schemaVersion: 1,
    package: builtinTemplate,
    summary: builtinTemplate.summary ?? "",
    storedAt: Date.now(),
  };
  await putTemplate(row);
  return row;
}
