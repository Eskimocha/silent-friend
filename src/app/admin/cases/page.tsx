"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRecordTime } from "@/lib/export-md";
import type { CaseSegment, CaseStatus } from "@/lib/case-share/types";

type AdminRecord = {
  id: string;
  penName: string;
  templateId: string;
  templateName: string;
  submittedAt: number;
  approvedAt: number | null;
  status: CaseStatus;
  segments: CaseSegment[];
};

const STATUS_LABEL: Record<CaseStatus, string> = {
  pending_review: "等待人工审核",
  machine_rejected: "机器拒绝",
  template_rejected: "与模板无关，未公开",
  human_rejected: "人工未通过",
  approved: "已出现在案例分享",
};

const ADMIN_TOKEN_KEY = "silent-friend-case-admin-token";

function adminHeaders(extra?: Record<string, string>): HeadersInit {
  const token = typeof sessionStorage === "undefined" ? "" : (sessionStorage.getItem(ADMIN_TOKEN_KEY) ?? "");
  return {
    ...(token ? { authorization: `Bearer ${token}` } : {}),
    ...extra,
  };
}

export default function AdminCasesPage() {
  const [ready, setReady] = useState(false);
  const [needsToken, setNeedsToken] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [records, setRecords] = useState<AdminRecord[]>([]);
  const [extraWords, setExtraWords] = useState<string[]>([]);
  const [word, setWord] = useState("");
  const [checks, setChecks] = useState<Record<string, { noSensitiveInfo: boolean; publicOrderOk: boolean; publicSafetyOk: boolean }>>({});

  const load = useCallback(async () => {
    const response = await fetch("/api/admin/cases", { headers: adminHeaders() });
    const data = (await response.json().catch(() => ({}))) as {
      error?: string;
      records?: AdminRecord[];
      extraWords?: string[];
    };
    if (!response.ok) {
      setReady(false);
      setNeedsToken(response.status === 401 && (data.error ?? "").includes("口令"));
      setError(data.error ?? "管理员入口打不开。");
      return;
    }
    setNeedsToken(false);
    setError(null);
    setRecords(data.records ?? []);
    setExtraWords(data.extraWords ?? []);
    setReady(true);
  }, []);

  useEffect(() => {
    // 打开页面就向服务器取列表；状态只在请求返回后才改。
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function flags(id: string) {
    return checks[id] ?? { noSensitiveInfo: false, publicOrderOk: false, publicSafetyOk: false };
  }

  async function review(id: string, decision: "approve" | "reject") {
    const current = flags(id);
    const body =
      decision === "reject"
        ? { decision }
        : { decision, ...current };
    const response = await fetch(`/api/admin/cases/${id}/review`, {
      method: "POST",
      headers: adminHeaders({ "content-type": "application/json" }),
      body: JSON.stringify(body),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error ?? "没有完成审核。");
      return;
    }
    await load();
  }

  async function addWord() {
    const response = await fetch("/api/admin/sensitive-words", {
      method: "POST",
      headers: adminHeaders({ "content-type": "application/json" }),
      body: JSON.stringify({ word }),
    });
    const data = (await response.json()) as { error?: string };
    if (!response.ok) {
      setError(data.error ?? "没有加上。");
      return;
    }
    setWord("");
    await load();
  }

  return (
    <main className="mx-auto flex w-full max-w-[40rem] flex-col gap-4 px-4 py-8">
      <h1 className="font-serif text-[1.75rem] leading-tight">案例审核</h1>
      <p className="text-sm leading-6 text-muted-foreground">
        这里只看已经确认过的脱敏写下、对应回应和真实感受。日记原文和个人判定不会出现。机器拒绝的不能改判到公开页。通过必须同时满足：没有敏感信息，不影响社会安定，不影响社会治安。
      </p>
      {error ? (
        <p className="text-sm leading-6" role="alert">
          {error}
        </p>
      ) : null}
      {needsToken ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(event) => {
            event.preventDefault();
            sessionStorage.setItem(ADMIN_TOKEN_KEY, tokenInput.trim());
            void load();
          }}
        >
          <Input
            type="password"
            value={tokenInput}
            aria-label="审核口令"
            placeholder="审核口令"
            autoComplete="current-password"
            onChange={(event) => setTokenInput(event.target.value)}
          />
          <Button type="submit">打开审核</Button>
        </form>
      ) : null}
      {ready ? (
        <>
          <form
            className="flex flex-col gap-2 sm:flex-row"
            onSubmit={(event) => {
              event.preventDefault();
              void addWord();
            }}
          >
            <Input
              value={word}
              aria-label="添加敏感词"
              placeholder="添加机器敏感词"
              onChange={(event) => setWord(event.target.value)}
            />
            <Button type="submit" variant="outline">
              加入词表
            </Button>
          </form>
          {extraWords.length > 0 ? (
            <p className="text-sm leading-6 text-muted-foreground">已添加：{extraWords.join("、")}</p>
          ) : null}
          {records.length === 0 ? <p className="text-sm">还没有分享记录。</p> : null}
          {records.map((record) => {
            const current = flags(record.id);
            const pending = record.status === "pending_review";
            const canApprove = current.noSensitiveInfo && current.publicOrderOk && current.publicSafetyOk;
            return (
              <article key={record.id} className="flex flex-col gap-3 rounded-lg border border-border p-4" data-testid="admin-case">
                <p className="text-sm">
                  {record.penName} · {record.templateName}
                </p>
                <p className="text-sm text-muted-foreground">
                  提交时间 {formatRecordTime(record.submittedAt)} · {STATUS_LABEL[record.status]}
                </p>
                {record.segments.map((segment, index) => (
                  <div key={`${segment.writtenAt}-${index}`} className="flex flex-col gap-1 text-sm leading-6">
                    <p className="text-muted-foreground">{formatRecordTime(segment.writtenAt)}</p>
                    <p className="whitespace-pre-wrap">你写下：{segment.text}</p>
                    {segment.replyText ? <p className="whitespace-pre-wrap">我回应：{segment.replyText}</p> : null}
                    {segment.trueFeeling ? <p className="whitespace-pre-wrap">真实感受：{segment.trueFeeling}</p> : null}
                  </div>
                ))}
                {record.status === "machine_rejected" ? (
                  <p className="text-sm" data-testid="admin-machine-rejected">
                    机器已经拒绝，不能改判到公开页。
                  </p>
                ) : null}
                {pending ? (
                  <div className="flex flex-col gap-2 text-sm">
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={current.noSensitiveInfo}
                        onChange={(event) =>
                          setChecks((prev) => ({ ...prev, [record.id]: { ...current, noSensitiveInfo: event.target.checked } }))
                        }
                      />
                      没有敏感信息
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={current.publicOrderOk}
                        onChange={(event) =>
                          setChecks((prev) => ({ ...prev, [record.id]: { ...current, publicOrderOk: event.target.checked } }))
                        }
                      />
                      不影响社会安定
                    </label>
                    <label className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={current.publicSafetyOk}
                        onChange={(event) =>
                          setChecks((prev) => ({ ...prev, [record.id]: { ...current, publicSafetyOk: event.target.checked } }))
                        }
                      />
                      不影响社会治安
                    </label>
                    <div className="flex gap-2">
                      <Button type="button" data-testid="admin-approve" disabled={!canApprove} onClick={() => void review(record.id, "approve")}>
                        通过
                      </Button>
                      <Button type="button" variant="outline" data-testid="admin-reject" onClick={() => void review(record.id, "reject")}>
                        不通过
                      </Button>
                    </div>
                  </div>
                ) : null}
              </article>
            );
          })}
        </>
      ) : null}
    </main>
  );
}
