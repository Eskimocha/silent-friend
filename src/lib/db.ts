import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { CaseStatus } from "./case-share/types";
import { DETAIL_LIMIT } from "./details";
import type { Entry, Verdict } from "./entry";
import type { Template } from "./template";

export type StoredTemplate = {
  id: string;
  version: string;
  schemaVersion: 1;
  package: Template;
  summary: string;
  storedAt: number;
};

export type DetailRecord = {
  id: number;
  templateId: string;
  text: string;
  createdAt: number;
};

export type BriefRecord = {
  templateId: string;
  city: string;
  role: string;
  acknowledged: boolean;
  updatedAt: number;
};

type SettingRecord = {
  key: "currentTemplateId" | "penName";
  value: string;
};

/** 这台设备上的案例申请状态。只记编号和状态，不另存一份原文。 */
export type LocalCaseApplication = {
  id: string;
  templateId: string;
  status: CaseStatus;
  submittedAt: number;
};

/** 从反馈和导入里学来的示例：一段事情 + 一个感受词，进 few-shot 提示词。 */
export type ExampleRecord = {
  id: number;
  text: string;
  emotion: string;
  source: "feedback" | "import";
  createdAt: number;
};

interface SilentFriendSchema extends DBSchema {
  settings: {
    key: string;
    value: SettingRecord;
  };
  entries: {
    key: number;
    value: Entry;
    indexes: { templateId: string; createdAt: number };
  };
  details: {
    key: number;
    value: DetailRecord;
    indexes: { templateId: string };
  };
  briefs: {
    key: string;
    value: BriefRecord;
  };
  templates: {
    key: string;
    value: StoredTemplate;
  };
  examples: {
    key: number;
    value: ExampleRecord;
    indexes: { createdAt: number };
  };
  caseApplications: {
    key: string;
    value: LocalCaseApplication;
    indexes: { templateId: string };
  };
}

const DB_NAME = "silent-friend";
const DB_VERSION = 3;

let databasePromise: Promise<IDBPDatabase<SilentFriendSchema>> | null = null;

function requireIndexedDb(): IDBFactory {
  if (typeof indexedDB === "undefined") {
    throw new Error("没有 IndexedDB");
  }
  return indexedDB;
}

export function openDatabase(): Promise<IDBPDatabase<SilentFriendSchema>> {
  requireIndexedDb();
  if (!databasePromise) {
    databasePromise = openDB<SilentFriendSchema>(DB_NAME, DB_VERSION, {
      upgrade(database) {
        if (!database.objectStoreNames.contains("settings")) {
          database.createObjectStore("settings", { keyPath: "key" });
        }
        if (!database.objectStoreNames.contains("entries")) {
          const entries = database.createObjectStore("entries", {
            keyPath: "id",
            autoIncrement: true,
          });
          entries.createIndex("templateId", "templateId");
          entries.createIndex("createdAt", "createdAt");
        }
        if (!database.objectStoreNames.contains("details")) {
          const details = database.createObjectStore("details", {
            keyPath: "id",
            autoIncrement: true,
          });
          details.createIndex("templateId", "templateId");
        }
        if (!database.objectStoreNames.contains("briefs")) {
          database.createObjectStore("briefs", { keyPath: "templateId" });
        }
        if (!database.objectStoreNames.contains("templates")) {
          database.createObjectStore("templates", { keyPath: "id" });
        }
        if (!database.objectStoreNames.contains("examples")) {
          const examples = database.createObjectStore("examples", {
            keyPath: "id",
            autoIncrement: true,
          });
          examples.createIndex("createdAt", "createdAt");
        }
        if (!database.objectStoreNames.contains("caseApplications")) {
          const applications = database.createObjectStore("caseApplications", { keyPath: "id" });
          applications.createIndex("templateId", "templateId");
        }
      },
    });
  }
  return databasePromise;
}

export async function resetDbForTests(): Promise<void> {
  if (databasePromise) {
    const database = await databasePromise;
    database.close();
    databasePromise = null;
  }
  if (typeof indexedDB === "undefined") return;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

export async function getCurrentTemplateId(): Promise<string | null> {
  const database = await openDatabase();
  const row = await database.get("settings", "currentTemplateId");
  return row?.value ?? null;
}

export async function setCurrentTemplateId(id: string): Promise<void> {
  const database = await openDatabase();
  await database.put("settings", { key: "currentTemplateId", value: id });
}

export async function getPenName(): Promise<string | null> {
  const database = await openDatabase();
  const row = await database.get("settings", "penName");
  return row?.value ?? null;
}

export async function setPenName(name: string): Promise<void> {
  const database = await openDatabase();
  await database.put("settings", { key: "penName", value: name });
}

export async function saveCaseApplication(row: LocalCaseApplication): Promise<void> {
  const database = await openDatabase();
  await database.put("caseApplications", row);
}

export async function listCaseApplications(templateId: string): Promise<LocalCaseApplication[]> {
  const database = await openDatabase();
  const rows = await database.getAllFromIndex("caseApplications", "templateId", templateId);
  rows.sort((a, b) => b.submittedAt - a.submittedAt || (a.id < b.id ? 1 : -1));
  return rows;
}

export async function putTemplate(row: StoredTemplate): Promise<void> {
  const database = await openDatabase();
  await database.put("templates", row);
}

export async function getTemplate(id: string): Promise<StoredTemplate | undefined> {
  const database = await openDatabase();
  return database.get("templates", id);
}

export async function listTemplates(): Promise<StoredTemplate[]> {
  const database = await openDatabase();
  return database.getAll("templates");
}

export async function latestEntry(templateId: string): Promise<Entry | null> {
  const database = await openDatabase();
  const rows = await database.getAllFromIndex("entries", "templateId", templateId);
  rows.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  return rows[0] ? normalizeEntry(rows[0]) : null;
}

function normalizeEntry(row: Entry): Entry {
  return {
    ...row,
    trueFeeling: row.trueFeeling ?? null,
    correctedEmotion: row.correctedEmotion ?? null,
  };
}

export async function updateVerdict(id: number, verdict: Verdict): Promise<void> {
  const database = await openDatabase();
  const current = await database.get("entries", id);
  if (!current) return;
  await database.put("entries", {
    ...normalizeEntry(current),
    verdict,
  });
}

/** 回应不合适时，把用户写下的真实感受一起记下；换感受时清空纠正词缓存，待再推理。 */
export async function updateFeedback(id: number, verdict: Verdict, trueFeeling: string | null): Promise<void> {
  const database = await openDatabase();
  const current = await database.get("entries", id);
  if (!current) return;
  const prev = normalizeEntry(current);
  const feelingChanged = (trueFeeling ?? null) !== (prev.trueFeeling ?? null);
  await database.put("entries", {
    ...prev,
    verdict,
    trueFeeling,
    correctedEmotion: feelingChanged ? null : prev.correctedEmotion,
  });
}

/** 写入本机模型从真实感受抽出的纠正情绪词（节律箭头缓存）。 */
export async function setCorrectedEmotion(id: number, correctedEmotion: string | null): Promise<void> {
  const database = await openDatabase();
  const current = await database.get("entries", id);
  if (!current) return;
  await database.put("entries", {
    ...normalizeEntry(current),
    correctedEmotion,
  });
}

/** 全部记录（跨模板），新的在前。内部/测试用；界面请用按模板过滤的列表。 */
export async function listAllEntries(): Promise<Entry[]> {
  const database = await openDatabase();
  const rows = await database.getAll("entries");
  rows.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  return rows.map(normalizeEntry);
}

/** 某一模板下的记录，新的在前。「查看所有记录」与主屏树洞统计用。 */
export async function listEntriesForTemplate(templateId: string): Promise<Entry[]> {
  const database = await openDatabase();
  const rows = await database.getAllFromIndex("entries", "templateId", templateId);
  rows.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  return rows.map(normalizeEntry);
}

/** 树洞的养分：写过多少条，收到过多少次回应反馈。 */
export async function treeStats(): Promise<{ records: number; feedbacks: number }> {
  const database = await openDatabase();
  const rows = await database.getAll("entries");
  return {
    records: rows.length,
    feedbacks: rows.filter((row) => row.verdict !== null && row.verdict !== undefined).length,
  };
}

/** 写进一条学来的示例。同一段事情已有示例时，换成新的感受词和来源。 */
export async function upsertExample(input: {
  text: string;
  emotion: string;
  source: ExampleRecord["source"];
  createdAt: number;
}): Promise<void> {
  const database = await openDatabase();
  const rows = await database.getAll("examples");
  const existing = rows.find((row) => row.text === input.text);
  if (existing) {
    await database.put("examples", {
      ...existing,
      emotion: input.emotion,
      source: input.source,
      createdAt: input.createdAt,
    });
    return;
  }
  await database.add("examples", input as ExampleRecord);
}

/** 学来的示例，新的在前。 */
export async function listLearnedExamples(limit = 100): Promise<ExampleRecord[]> {
  const database = await openDatabase();
  const rows = await database.getAll("examples");
  rows.sort((a, b) => b.createdAt - a.createdAt || b.id - a.id);
  return rows.slice(0, limit);
}

export async function deleteExample(id: number): Promise<void> {
  const database = await openDatabase();
  await database.delete("examples", id);
}

export async function listDetails(templateId: string): Promise<DetailRecord[]> {
  const database = await openDatabase();
  const rows = await database.getAllFromIndex("details", "templateId", templateId);
  rows.sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  return rows;
}

// briefs 存储还留在结构里，版本号不动，老用户的库照常打开；文字稿模块已砍，只剩清空时会碰到它。
export type NewEntry = Omit<Entry, "id">;
export type NewDetail = Omit<DetailRecord, "id">;

/** 写入一条记录，并在同一事务里把该模板的短句裁到 5 条。不打开 templates。 */
export async function addSubmission(input: {
  entry: NewEntry;
  details: NewDetail[];
}): Promise<Entry> {
  const database = await openDatabase();
  const tx = database.transaction(["entries", "details"], "readwrite");
  const id = await tx.objectStore("entries").add(input.entry as Entry);
  for (const detail of input.details) {
    await tx.objectStore("details").add(detail as DetailRecord);
  }
  const existing = await tx.objectStore("details").index("templateId").getAll(input.entry.templateId);
  existing.sort((a, b) => a.createdAt - b.createdAt || a.id - b.id);
  const overflow = existing.length - DETAIL_LIMIT;
  for (let index = 0; index < overflow; index += 1) {
    const row = existing[index];
    if (row) await tx.objectStore("details").delete(row.id);
  }
  await tx.done;
  return normalizeEntry({ ...input.entry, id });
}

/** 清空原文、回应、短句和文字稿手填。不打开 templates，也不改当前模板编号。 */
export async function clearRecords(): Promise<void> {
  const database = await openDatabase();
  const tx = database.transaction(["entries", "details", "briefs"], "readwrite");
  await tx.objectStore("entries").clear();
  await tx.objectStore("details").clear();
  await tx.objectStore("briefs").clear();
  await tx.done;
}
