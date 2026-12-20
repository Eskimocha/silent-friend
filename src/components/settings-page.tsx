"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Column } from "@/components/column";
import { Button } from "@/components/ui/button";
import {
  SETTINGS_ACTIVE_PREFIX,
  SETTINGS_BACKEND_PREFIX,
  SETTINGS_BACK,
  SETTINGS_BUSY,
  SETTINGS_CLEAR_DONE,
  SETTINGS_CLEAR_UNUSED,
  SETTINGS_ERROR,
  SETTINGS_INSTALLED,
  SETTINGS_MODEL_HINT,
  SETTINGS_MODEL_SECTION,
  SETTINGS_NO_OTHER,
  SETTINGS_NOT_INSTALLED,
  SETTINGS_TITLE,
  SETTINGS_USE_MODEL,
  SETTINGS_USING,
} from "@/lib/copy";
import {
  clearUnusedModelCache,
  getModelManagementSnapshot,
  selectManagedModel,
  type ModelManagementSnapshot,
} from "@/lib/model-manager";

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function SettingsPage() {
  const [snapshot, setSnapshot] = useState<ModelManagementSnapshot | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const next = await getModelManagementSnapshot();
        if (!cancelled) setSnapshot(next);
      } catch {
        if (!cancelled) setError(SETTINGS_ERROR);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onSelect(id: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const next = await selectManagedModel(id);
      setSnapshot(next);
      setMessage(`已切换为「${next.activeLabel}」。`);
    } catch {
      setError(SETTINGS_ERROR);
    } finally {
      setBusy(false);
    }
  }

  async function onClearUnused() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { removed, snapshot: next } = await clearUnusedModelCache();
      setSnapshot(next);
      setMessage(SETTINGS_CLEAR_DONE(removed));
    } catch {
      setError(SETTINGS_ERROR);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Column>
      <div className="flex shrink-0 items-center justify-between gap-3">
        <h1 className="font-serif text-[1.5rem] leading-tight tracking-tight">{SETTINGS_TITLE}</h1>
        <Link
          href="/"
          className="inline-flex h-8 items-center px-2 text-sm underline-offset-4 hover:underline"
          data-testid="settings-back"
        >
          {SETTINGS_BACK}
        </Link>
      </div>

      <section className="flex min-h-0 flex-1 flex-col gap-3" aria-label={SETTINGS_MODEL_SECTION}>
        <div className="flex flex-col gap-1">
          <h2 className="text-base font-semibold">{SETTINGS_MODEL_SECTION}</h2>
          <p className="text-sm leading-6 text-muted-foreground">{SETTINGS_MODEL_HINT}</p>
        </div>

        {snapshot ? (
          <div className="flex flex-col gap-2 rounded-lg border border-border p-3" data-testid="settings-model-panel">
            <p className="text-sm" data-testid="settings-backend">
              {SETTINGS_BACKEND_PREFIX}
              {snapshot.backendLabel}
            </p>
            <p className="text-sm font-medium" data-testid="settings-active">
              {SETTINGS_ACTIVE_PREFIX}
              {snapshot.activeLabel}
            </p>
            {!snapshot.canSwitch ? (
              <p className="text-xs text-muted-foreground" data-testid="settings-no-other">
                {SETTINGS_NO_OTHER}
              </p>
            ) : null}

            <ul className="mt-1 flex flex-col gap-2">
              {snapshot.models.map((model) => (
                <li
                  key={model.id}
                  className="flex flex-col gap-2 rounded-md border border-border/80 px-3 py-2"
                  data-testid={`settings-model-${model.id}`}
                >
                  <div className="flex flex-col gap-0.5">
                    <span className="text-sm font-medium">{model.label}</span>
                    <span className="text-xs text-muted-foreground">
                      {model.installed ? SETTINGS_INSTALLED : SETTINGS_NOT_INSTALLED}
                      {model.bytes > 0 ? ` · ${formatBytes(model.bytes)}` : ""}
                      {model.active ? ` · ${SETTINGS_USING}` : ""}
                    </span>
                  </div>
                  <Button
                    type="button"
                    variant={model.active ? "secondary" : "outline"}
                    className="h-9 w-full"
                    disabled={busy || model.active}
                    data-testid={`settings-use-${model.id}`}
                    onClick={() => void onSelect(model.id)}
                  >
                    {model.active ? SETTINGS_USING : SETTINGS_USE_MODEL}
                  </Button>
                </li>
              ))}
            </ul>

            <Button
              type="button"
              variant="outline"
              className="mt-1 h-10 w-full"
              disabled={busy}
              data-testid="settings-clear-unused"
              onClick={() => void onClearUnused()}
            >
              {busy ? SETTINGS_BUSY : SETTINGS_CLEAR_UNUSED}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">{SETTINGS_BUSY}</p>
        )}

        {message ? (
          <p className="text-sm" data-testid="settings-message" role="status">
            {message}
          </p>
        ) : null}
        {error ? (
          <p className="text-sm text-destructive" data-testid="settings-error" role="alert">
            {error}
          </p>
        ) : null}
      </section>
    </Column>
  );
}
