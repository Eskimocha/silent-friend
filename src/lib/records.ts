import {
  clearRecords,
  deleteExample,
  getCurrentTemplateId,
  latestEntry,
  listEntriesForTemplate,
  listLearnedExamples,
  treeStats,
  updateFeedback,
  updateVerdict,
  type ExampleRecord,
} from "./db";
import type { Entry, Verdict } from "./entry";
import {
  backfillMissingCorrectedEmotions,
  ensureCorrectedEmotion,
  flushFeelingInferQueue,
} from "./feeling-infer";
import type { Template } from "./template";
import { repairStoredBuiltin } from "./template-repair";

export async function loadLocalSession(): Promise<{
  template: Template | null;
  entry: Entry | null;
}> {
  const id = await getCurrentTemplateId();
  if (!id) return { template: null, entry: null };
  const stored = await repairStoredBuiltin(id);
  if (!stored) return { template: null, entry: null };
  return { template: stored.package, entry: await latestEntry(id) };
}

export async function setEntryVerdict(id: number, verdict: Verdict): Promise<void> {
  await updateVerdict(id, verdict);
}

export async function setEntryFeedback(id: number, verdict: Verdict, trueFeeling: string | null): Promise<void> {
  await updateFeedback(id, verdict, trueFeeling);
}

/**
 * 记下「不合适」真实感受后：本机抽纠正情绪词并缓存；模型未就绪则排队。
 * 返回当前可用的纠正词（模型结果或词表过渡）。
 */
export async function persistUnsuitableFeeling(
  id: number,
  trueFeeling: string,
): Promise<string | null> {
  return ensureCorrectedEmotion(id, trueFeeling);
}

export async function retryPendingFeelingInfer(): Promise<void> {
  await flushFeelingInferQueue();
}

/** 打开节律 / 刷树洞：给缺缓存的历史「不合适」感受补推理（未就绪仍排队）。 */
export async function backfillFeelingInfer(entries: Entry[]): Promise<void> {
  await backfillMissingCorrectedEmotions(entries);
}

/** 只列当前模板的记录；切模板后看不到另一份。主屏 latest 仍走 loadLocalSession。 */
export async function listEntries(): Promise<Entry[]> {
  const id = await getCurrentTemplateId();
  if (!id) return [];
  return listEntriesForTemplate(id);
}

export async function loadRecentEntries(limit: number): Promise<Entry[]> {
  const all = await listEntries();
  return all.slice(0, limit).reverse();
}

export async function loadTreeStats(): Promise<{ records: number; feedbacks: number }> {
  return treeStats();
}

export async function deleteDeviceRecords(): Promise<void> {
  await clearRecords();
}

export async function loadLearnedExamples(limit?: number): Promise<ExampleRecord[]> {
  return listLearnedExamples(limit);
}

export async function removeExample(id: number): Promise<void> {
  await deleteExample(id);
}
