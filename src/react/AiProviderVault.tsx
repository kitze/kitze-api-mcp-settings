import * as React from "react";

import { DEFAULT_AI_PROVIDER_HINTS, maskApiKey } from "../core/helpers";
import type {
  AiProviderSummary,
  ProviderKeysAdapter,
  SaveProviderKeyResult,
} from "../core/types";
import {
  BotIcon,
  KeyRoundIcon,
  LockIcon,
  PlusIcon,
  RefreshIcon,
  ShieldCheckIcon,
  TrashIcon,
} from "./icons";
import { SettingsDialog, cx } from "./primitives";

export interface AiProviderVaultClassNames {
  root?: string;
  header?: string;
  list?: string;
  card?: string;
  securityNote?: string;
  error?: string;
}

export interface AiProviderVaultProps {
  providers: readonly AiProviderSummary[];
  adapter: ProviderKeysAdapter;
  title?: React.ReactNode;
  description?: React.ReactNode;
  securityNote?: React.ReactNode;
  onProviderSaved?: (
    provider: AiProviderSummary,
    result?: SaveProviderKeyResult | void,
  ) => void;
  onProviderRemoved?: (provider: AiProviderSummary) => void;
  className?: string;
  classNames?: AiProviderVaultClassNames;
}

const INPUT_CLASS =
  "h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100";

const BTN_OUTLINE =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-50 disabled:pointer-events-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800";

const BTN_PRIMARY =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200";

const BTN_DESTRUCTIVE =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-red-700 disabled:pointer-events-none disabled:opacity-50";

export function AiProviderVault({
  providers,
  adapter,
  title = "BYOK AI Providers",
  description = "Bring your own API keys for AI model providers. Keys are encrypted at rest and never returned in plaintext.",
  securityNote = "Zero plaintext exposure: once encrypted, only the trailing 4 characters (last4) are retained for identification. Rotate or remove any key at any time.",
  onProviderSaved,
  onProviderRemoved,
  className,
  classNames,
}: AiProviderVaultProps): React.ReactElement {
  const [items, setItems] = React.useState<AiProviderSummary[]>(() => [
    ...providers,
  ]);
  React.useEffect(() => {
    setItems([...providers]);
  }, [providers]);

  const [editing, setEditing] = React.useState<AiProviderSummary | null>(null);
  const [apiKeyInput, setApiKeyInput] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const [removing, setRemoving] = React.useState<AiProviderSummary | null>(
    null,
  );
  const [deleting, setDeleting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const openSaveDialog = (provider: AiProviderSummary) => {
    setEditing(provider);
    setApiKeyInput("");
    setErrorMessage(null);
  };

  const handleSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (!editing || !trimmed || saving) {
      return;
    }

    setSaving(true);
    setErrorMessage(null);

    try {
      const result = await adapter.saveKey({
        provider: editing.provider,
        apiKey: trimmed,
      });
      const derivedLast4 =
        result && typeof result === "object" && "last4" in result
          ? result.last4
          : trimmed.slice(-4);
      const updatedAt =
        result && typeof result === "object" && "updatedAt" in result
          ? (result.updatedAt ?? new Date().toISOString())
          : new Date().toISOString();

      setItems((prev) =>
        prev.map((item) =>
          item.provider === editing.provider
            ? {
                ...item,
                configuredByUser: true,
                last4: derivedLast4,
                updatedAt,
              }
            : item,
        ),
      );

      onProviderSaved?.(editing, result);
      setApiKeyInput("");
      setEditing(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to save provider key.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRemove = async () => {
    if (!removing || deleting) {
      return;
    }

    setDeleting(true);
    setErrorMessage(null);

    try {
      await adapter.removeKey(removing.provider);
      setItems((prev) =>
        prev.map((item) =>
          item.provider === removing.provider
            ? {
                ...item,
                configuredByUser: false,
                last4: null,
                updatedAt: null,
              }
            : item,
        ),
      );
      onProviderRemoved?.(removing);
      setRemoving(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not remove provider key.",
      );
    } finally {
      setDeleting(false);
    }
  };

  const editingHint = editing
    ? DEFAULT_AI_PROVIDER_HINTS[editing.provider.toLowerCase()]
    : undefined;
  const editingDocsUrl = editing?.docsUrl ?? editingHint?.docsUrl ?? null;
  const editingPlaceholder =
    editing?.placeholder ?? editingHint?.placeholder ?? "Paste API key...";

  return (
    <section
      data-slot="ai-provider-vault"
      className={cx(
        "rounded-2xl border border-neutral-200 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      <div
        className={cx(
          "border-b border-neutral-200 p-5 dark:border-neutral-800",
          classNames?.header,
        )}
      >
        <div className="flex items-center gap-2">
          <BotIcon className="text-neutral-700 dark:text-neutral-300" />
          <h3 className="text-base font-semibold text-neutral-950 dark:text-neutral-50">
            {title}
          </h3>
        </div>
        {description && (
          <p className="mt-1 text-xs text-neutral-600 dark:text-neutral-400">
            {description}
          </p>
        )}
      </div>

      <div className={cx("space-y-3 p-5", classNames?.list)}>
        {errorMessage && (
          <div
            role="alert"
            className={cx(
              "rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.error,
            )}
          >
            {errorMessage}
          </div>
        )}

        {items.map((item) => {
          const hint = DEFAULT_AI_PROVIDER_HINTS[item.provider.toLowerCase()];
          const capabilities = item.capabilities ?? hint?.capabilities ?? [];
          const statusCopy =
            item.description ??
            (item.configuredByUser
              ? "Using your encrypted personal BYOK key for this provider."
              : item.configuredByServer
                ? "Falling back to server-managed credentials."
                : "Add your API key to use models from this provider.");

          return (
            <div
              key={item.provider}
              data-slot="ai-provider-card"
              data-provider={item.provider}
              className={cx(
                "flex flex-col justify-between gap-3 rounded-xl border border-neutral-200 p-4 sm:flex-row sm:items-center dark:border-neutral-800",
                classNames?.card,
              )}
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-neutral-950 dark:text-neutral-50">
                    {item.label}
                  </span>
                  <span className="rounded border border-neutral-200 px-1.5 py-0.5 font-mono text-[10px] uppercase text-neutral-600 dark:border-neutral-700 dark:text-neutral-300">
                    {item.provider}
                  </span>

                  {item.configuredByUser && item.last4 && (
                    <span
                      data-slot="ai-provider-last4"
                      className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-medium text-emerald-700 dark:text-emerald-300"
                    >
                      <LockIcon className="size-3" />
                      <span>{maskApiKey({ last4: item.last4 })}</span>
                    </span>
                  )}

                  {item.configuredByServer && (
                    <span className="inline-flex rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                      Server Fallback Active
                    </span>
                  )}

                  {!item.configuredByUser && !item.configuredByServer && (
                    <span className="inline-flex rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                      Not Configured
                    </span>
                  )}
                </div>

                <p className="text-xs text-neutral-600 dark:text-neutral-400">
                  {statusCopy}
                </p>

                {capabilities.length > 0 && (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {capabilities.map((cap) => (
                      <span
                        key={cap}
                        data-slot="ai-provider-capability"
                        className="rounded-md bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300"
                      >
                        {cap}
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <button
                  type="button"
                  aria-label={
                    item.configuredByUser
                      ? `Rotate ${item.label} key`
                      : `Add ${item.label} key`
                  }
                  onClick={() => openSaveDialog(item)}
                  className={item.configuredByUser ? BTN_OUTLINE : BTN_PRIMARY}
                >
                  {item.configuredByUser ? (
                    <>
                      <RefreshIcon className="size-3.5" />
                      <span>Rotate Key</span>
                    </>
                  ) : (
                    <>
                      <PlusIcon className="size-3.5" />
                      <span>Add Key</span>
                    </>
                  )}
                </button>

                {item.configuredByUser && (
                  <button
                    type="button"
                    aria-label={`Remove ${item.label} key`}
                    onClick={() => setRemoving(item)}
                    className="inline-flex size-8 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-red-50 hover:text-red-600 dark:text-neutral-400 dark:hover:bg-red-950/40 dark:hover:text-red-300"
                  >
                    <TrashIcon className="size-4" />
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {securityNote && (
          <div
            data-slot="ai-provider-security-note"
            className={cx(
              "flex items-start gap-2.5 rounded-xl border border-neutral-200 bg-neutral-50 p-3.5 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900/60 dark:text-neutral-400",
              classNames?.securityNote,
            )}
          >
            <ShieldCheckIcon className="mt-0.5 text-neutral-700 dark:text-neutral-300" />
            <p className="leading-relaxed">{securityNote}</p>
          </div>
        )}
      </div>

      {/* Save / Rotate Dialog */}
      <SettingsDialog
        open={Boolean(editing)}
        onOpenChange={(open) => {
          if (!open) {
            setEditing(null);
            setApiKeyInput("");
          }
        }}
        title={
          editing
            ? `${editing.configuredByUser ? "Rotate" : "Add"} ${editing.label} API Key`
            : "Configure Provider Key"
        }
        description="Your key will be encrypted immediately at rest on the server."
      >
        <form
          onSubmit={(event) => {
            void handleSave(event);
          }}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="byok-provider-api-key"
                className="text-sm font-medium text-neutral-900 dark:text-neutral-100"
              >
                API Key
              </label>
              {editingDocsUrl && (
                <a
                  href={editingDocsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-neutral-700 underline underline-offset-4 hover:text-neutral-950 dark:text-neutral-300 dark:hover:text-neutral-50"
                >
                  Get key ↗
                </a>
              )}
            </div>

            <input
              id="byok-provider-api-key"
              type="password"
              required
              autoComplete="off"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder={editingPlaceholder}
              className={cx(INPUT_CLASS, "font-mono")}
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setApiKeyInput("");
              }}
              className={BTN_OUTLINE}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !apiKeyInput.trim()}
              className={cx(BTN_PRIMARY, "h-9 px-3.5")}
            >
              <KeyRoundIcon className="size-4" />
              <span>{saving ? "Encrypting..." : "Save Encrypted Key"}</span>
            </button>
          </div>
        </form>
      </SettingsDialog>

      {/* Remove Key Confirmation */}
      <SettingsDialog
        open={Boolean(removing)}
        onOpenChange={(open) => {
          if (!open) {
            setRemoving(null);
          }
        }}
        title="Remove encrypted API key?"
        description={
          removing
            ? `Your stored ${removing.label} key (${removing.last4 ? maskApiKey({ last4: removing.last4 }) : "BYOK"}) will be permanently deleted.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRemoving(null)}
            className={BTN_OUTLINE}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => {
              void handleConfirmRemove();
            }}
            className={BTN_DESTRUCTIVE}
          >
            {deleting ? "Removing..." : "Remove Key"}
          </button>
        </div>
      </SettingsDialog>
    </section>
  );
}
