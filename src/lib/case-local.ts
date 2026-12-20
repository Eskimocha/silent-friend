import { createPenName, PEN_NAME_PATTERN } from "./case-share/pen-name";
import type { CaseStatus } from "./case-share/types";
import {
  getPenName,
  listCaseApplications,
  saveCaseApplication,
  setPenName,
  type LocalCaseApplication,
} from "./db";

/** 第一次申请时生成并记住。先不分享也会留下这个名字。 */
export async function ensurePenName(): Promise<string> {
  const existing = await getPenName();
  if (existing && PEN_NAME_PATTERN.test(existing)) return existing;
  const created = createPenName();
  await setPenName(created);
  return created;
}

export async function rememberCaseApplication(row: LocalCaseApplication): Promise<void> {
  await saveCaseApplication(row);
}

export async function caseApplicationsFor(templateId: string): Promise<LocalCaseApplication[]> {
  return listCaseApplications(templateId);
}

export async function refreshCaseStatuses(
  templateId: string,
  incoming: readonly { id: string; status: CaseStatus }[],
): Promise<LocalCaseApplication[]> {
  const current = await listCaseApplications(templateId);
  const byId = new Map(incoming.map((item) => [item.id, item.status]));
  for (const row of current) {
    const status = byId.get(row.id);
    if (status && status !== row.status) {
      await saveCaseApplication({ ...row, status });
    }
  }
  return listCaseApplications(templateId);
}
