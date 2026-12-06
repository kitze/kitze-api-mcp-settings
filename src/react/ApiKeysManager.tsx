import * as React from "react";

import { isApiKeyExpired, maskApiKey } from "../core/helpers";
import type {
  ApiKeyExpirationOption,
  ApiKeyRecord,
  ApiKeysAdapter,
  ApiScopeOption,
  CreateApiKeyResult,
} from "../core/types";
import {
  CheckIcon,
  CopyIcon,
  KeyRoundIcon,
  PlusIcon,
  ShieldAlertIcon,
  TrashIcon,
} from "./icons";
import { SettingsDialog, copyToClipboard, cx } from "./primitives";

export interface ApiKeysManagerClassNames {
  root?: string;
  header?: string;
  list?: string;
  item?: string;
  empty?: string;
  error?: string;
}

export interface ApiKeysManagerProps {
  apiKeys: readonly ApiKeyRecord[];
  adapter: ApiKeysAdapter;
  keyPrefixHint?: string;
  availableScopes?: readonly ApiScopeOption[];
  defaultScopes?: readonly string[];
  expirationOptions?: readonly ApiKeyExpirationOption[];
  defaultExpirationDays?: number | null;
  title?: React.ReactNode;
  description?: React.ReactNode;
  emptyTitle?: React.ReactNode;
  emptyDescription?: React.ReactNode;
  onKeyCreated?: (result: CreateApiKeyResult) => void;
  onKeyRevoked?: (record: ApiKeyRecord) => void;
  onKeyToggled?: (record: ApiKeyRecord, enabled: boolean) => void;
  onCopy?: (value: string, label: string) => void;
  className?: string;
  classNames?: ApiKeysManagerClassNames;
}

const DEFAULT_SCOPES: readonly ApiScopeOption[] = [
  { id: "read", label: "Read", description: "Read resources and metadata" },
  { id: "write", label: "Write", description: "Create and modify resources" },
  { id: "mcp", label: "MCP", description: "Invoke MCP tools and prompts" },
];

const DEFAULT_EXPIRATIONS: readonly ApiKeyExpirationOption[] = [
  { label: "Never expires", days: null },
  { label: "7 days", days: 7 },
  { label: "30 days", days: 30 },
  { label: "90 days", days: 90 },
  { label: "1 year", days: 365 },
];

const INPUT_CLASS =
  "h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-neutral-900 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100";

const BTN_OUTLINE =
  "inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-3 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-50 disabled:pointer-events-none disabled:opacity-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800";

const BTN_PRIMARY =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-neutral-900 px-3.5 text-xs font-medium text-white transition-colors hover:bg-neutral-800 disabled:pointer-events-none disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-950 dark:hover:bg-neutral-200";

const BTN_DESTRUCTIVE =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-3.5 text-xs font-medium text-white transition-colors hover:bg-red-700 disabled:pointer-events-none disabled:opacity-50";

export function ApiKeysManager({
  apiKeys,
  adapter,
  keyPrefixHint,
  availableScopes = DEFAULT_SCOPES,
  defaultScopes,
  expirationOptions = DEFAULT_EXPIRATIONS,
  defaultExpirationDays = null,
  title = "Personal API Keys",
  description,
  emptyTitle = "No API keys yet",
  emptyDescription = "Create a scoped API key to call REST endpoints or connect an MCP client.",
  onKeyCreated,
  onKeyRevoked,
  onKeyToggled,
  onCopy,
  className,
  classNames,
}: ApiKeysManagerProps): React.ReactElement {
  const [items, setItems] = React.useState<ApiKeyRecord[]>(() => [...apiKeys]);
  React.useEffect(() => {
    setItems([...apiKeys]);
  }, [apiKeys]);

  const initialSelectedScopes = React.useMemo(() => {
    if (defaultScopes && defaultScopes.length > 0) {
      return [...defaultScopes];
    }
    return availableScopes.map((s) => s.id);
  }, [defaultScopes, availableScopes]);

  const [createOpen, setCreateOpen] = React.useState(false);
  const [keyName, setKeyName] = React.useState("");
  const [selectedScopes, setSelectedScopes] = React.useState<string[]>(
    initialSelectedScopes,
  );
  const [expiresInDays, setExpiresInDays] = React.useState<number | null>(
    defaultExpirationDays,
  );
  const [creating, setCreating] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // One-time plaintext reveal state
  const [createdKey, setCreatedKey] = React.useState<string | null>(null);
  const [hasCopiedSecret, setHasCopiedSecret] = React.useState(false);
  const [confirmDismissUnCopied, setConfirmDismissUnCopied] =
    React.useState(false);

  // Revoke state
  const [revokeTarget, setRevokeTarget] = React.useState<ApiKeyRecord | null>(
    null,
  );
  const [revoking, setRevoking] = React.useState(false);
  const [togglingId, setTogglingId] = React.useState<string | number | null>(
    null,
  );

  const openCreateModal = () => {
    setCreatedKey(null);
    setHasCopiedSecret(false);
    setConfirmDismissUnCopied(false);
    setKeyName("");
    setSelectedScopes(initialSelectedScopes);
    setExpiresInDays(defaultExpirationDays);
    setErrorMessage(null);
    setCreateOpen(true);
  };

  const requestCloseCreateModal = (force = false) => {
    if (createdKey && !hasCopiedSecret && !force) {
      setConfirmDismissUnCopied(true);
      return;
    }
    setCreateOpen(false);
    setCreatedKey(null);
    setHasCopiedSecret(false);
    setConfirmDismissUnCopied(false);
  };

  const toggleScope = (scopeId: string) => {
    setSelectedScopes((prev) =>
      prev.includes(scopeId)
        ? prev.filter((item) => item !== scopeId)
        : [...prev, scopeId],
    );
  };

  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmed = keyName.trim();
    if (!trimmed || creating) {
      return;
    }

    setCreating(true);
    setErrorMessage(null);

    try {
      const result = await adapter.createKey({
        name: trimmed,
        scopes: selectedScopes,
        expiresInDays,
      });
      setItems((prev) => [
        result.record,
        ...prev.filter((item) => String(item.id) !== String(result.record.id)),
      ]);
      setCreatedKey(result.key);
      setHasCopiedSecret(false);
      setConfirmDismissUnCopied(false);
      setKeyName("");
      onKeyCreated?.(result);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to create API key.",
      );
    } finally {
      setCreating(false);
    }
  };

  const handleCopySecret = async () => {
    if (!createdKey) {
      return;
    }
    const ok = await copyToClipboard(createdKey);
    if (ok) {
      setHasCopiedSecret(true);
      setConfirmDismissUnCopied(false);
      onCopy?.(createdKey, "API key");
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget || revoking) {
      return;
    }
    setRevoking(true);
    setErrorMessage(null);
    try {
      await adapter.revokeKey(revokeTarget.id);
      setItems((prev) =>
        prev.filter((item) => String(item.id) !== String(revokeTarget.id)),
      );
      onKeyRevoked?.(revokeTarget);
      setRevokeTarget(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not revoke API key.",
      );
    } finally {
      setRevoking(false);
    }
  };

  const handleToggle = async (record: ApiKeyRecord) => {
    if (!adapter.toggleKey || togglingId !== null) {
      return;
    }
    const nextEnabled = !record.enabled;
    setTogglingId(record.id);
    setErrorMessage(null);
    try {
      await adapter.toggleKey(record.id, nextEnabled);
      setItems((prev) =>
        prev.map((item) =>
          String(item.id) === String(record.id)
            ? { ...item, enabled: nextEnabled }
            : item,
        ),
      );
      onKeyToggled?.(record, nextEnabled);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Could not update API key status.",
      );
    } finally {
      setTogglingId(null);
    }
  };

  const resolvedDescription =
    description ??
    (keyPrefixHint
      ? `Scoped ${keyPrefixHint} keys for authenticating REST API and MCP requests.`
      : "Scoped keys for authenticating REST API and MCP requests.");

  return (
    <section
      data-slot="api-keys-manager"
      className={cx(
        "rounded-2xl border border-neutral-200 bg-white shadow-xs dark:border-neutral-800 dark:bg-neutral-950",
        className,
        classNames?.root,
      )}
    >
      <div
        className={cx(
          "flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 p-5 dark:border-neutral-800",
          classNames?.header,
        )}
      >
        <div>
          <h3 className="text-base font-semibold text-neutral-950 dark:text-neutral-50">
            {title}
          </h3>
          <p className="mt-0.5 text-xs text-neutral-600 dark:text-neutral-400">
            {resolvedDescription}
          </p>
        </div>

        <button
          type="button"
          data-slot="api-keys-create-trigger"
          onClick={openCreateModal}
          className={BTN_PRIMARY}
        >
          <PlusIcon className="size-4" />
          <span>Create API Key</span>
        </button>
      </div>

      <div className="p-5">
        {errorMessage && (
          <div
            role="alert"
            className={cx(
              "mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.error,
            )}
          >
            {errorMessage}
          </div>
        )}

        {items.length === 0 ? (
          <div
            data-slot="api-keys-empty"
            className={cx(
              "rounded-xl border border-dashed border-neutral-300 p-8 text-center dark:border-neutral-700",
              classNames?.empty,
            )}
          >
            <KeyRoundIcon className="mx-auto mb-2 size-6 text-neutral-400" />
            <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
              {emptyTitle}
            </p>
            <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
              {emptyDescription}
            </p>
          </div>
        ) : (
          <div
            data-slot="api-keys-list"
            className={cx(
              "divide-y divide-neutral-200 rounded-xl border border-neutral-200 dark:divide-neutral-800 dark:border-neutral-800",
              classNames?.list,
            )}
          >
            {items.map((record) => {
              const expired = isApiKeyExpired(record.expiresAt);
              const masked = maskApiKey({
                start: record.start,
                last4: record.last4,
                prefix: record.prefix,
              });

              return (
                <div
                  key={record.id}
                  data-slot="api-key-item"
                  className={cx(
                    "flex flex-col justify-between gap-3 p-4 sm:flex-row sm:items-center",
                    classNames?.item,
                  )}
                >
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-neutral-950 dark:text-neutral-50">
                        {record.name}
                      </span>
                      <code className="rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-[11px] text-neutral-700 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-300">
                        {masked}
                      </code>
                      {expired ? (
                        <span className="inline-flex rounded-full bg-red-500/15 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:text-red-300">
                          Expired
                        </span>
                      ) : record.enabled ? (
                        <span className="inline-flex rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                          Active
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-neutral-200 px-2 py-0.5 text-[11px] font-medium text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
                          Disabled
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                      {record.scopes.map((scope) => (
                        <span
                          key={scope}
                          className="rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
                        >
                          {scope}
                        </span>
                      ))}
                      {typeof record.requestCount === "number" && (
                        <span>
                          {record.requestCount.toLocaleString()} requests
                        </span>
                      )}
                      {record.expiresAt && (
                        <span>
                          Expires{" "}
                          {new Date(record.expiresAt).toLocaleDateString()}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {adapter.toggleKey && !expired && (
                      <button
                        type="button"
                        disabled={togglingId === record.id}
                        onClick={() => {
                          void handleToggle(record);
                        }}
                        className={BTN_OUTLINE}
                      >
                        {record.enabled ? "Disable" : "Enable"}
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label={`Revoke ${record.name}`}
                      onClick={() => setRevokeTarget(record)}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-2.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 dark:border-red-800 dark:bg-neutral-900 dark:text-red-300 dark:hover:bg-red-950/40"
                    >
                      <TrashIcon className="size-3.5" />
                      <span>Revoke</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Key & One-Time Secret Reveal Modal */}
      <SettingsDialog
        open={createOpen}
        onOpenChange={(open) => {
          if (!open) {
            requestCloseCreateModal(false);
          }
        }}
        closeOnOverlayClick={!createdKey}
        closeOnEscape={!createdKey}
        title={createdKey ? "Copy your new API key" : "Create API Key"}
        description={
          createdKey
            ? "Store this token somewhere safe. For security, it will never be shown again."
            : 'Give your key a descriptive name such as "Cursor MCP" or "CI Script".'
        }
      >
        {createdKey ? (
          <div data-slot="api-key-reveal" className="space-y-4">
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-950 dark:text-amber-100">
              <ShieldAlertIcon className="mt-0.5 text-amber-600 dark:text-amber-400" />
              <span>
                This API key is displayed <strong>once</strong>. Copy it now
                before closing this dialog.
              </span>
            </div>

            <div className="flex items-center gap-2">
              <input
                readOnly
                aria-label="Generated API key"
                value={createdKey}
                className={cx(INPUT_CLASS, "font-mono text-xs")}
              />
              <button
                type="button"
                data-slot="api-key-copy-secret"
                onClick={() => {
                  void handleCopySecret();
                }}
                className={BTN_OUTLINE}
              >
                {hasCopiedSecret ? (
                  <>
                    <CheckIcon className="size-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="size-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            {confirmDismissUnCopied && (
              <div
                role="alert"
                data-slot="api-key-dismiss-warning"
                className="space-y-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-800 dark:text-red-200"
              >
                <p>
                  You have not copied this key yet. Once closed, you cannot view
                  it again.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDismissUnCopied(false)}
                    className={BTN_OUTLINE}
                  >
                    Stay &amp; Copy
                  </button>
                  <button
                    type="button"
                    onClick={() => requestCloseCreateModal(true)}
                    className={BTN_DESTRUCTIVE}
                  >
                    Close Anyway
                  </button>
                </div>
              </div>
            )}

            {!confirmDismissUnCopied && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => requestCloseCreateModal(false)}
                  className={BTN_PRIMARY}
                >
                  Done
                </button>
              </div>
            )}
          </div>
        ) : (
          <form
            onSubmit={(event) => {
              void handleCreate(event);
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="new-api-key-name"
                className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
              >
                Key name
              </label>
              <input
                id="new-api-key-name"
                required
                maxLength={80}
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                placeholder="e.g. Cursor MCP, Local CLI"
                className={INPUT_CLASS}
              />
            </div>

            {availableScopes.length > 0 && (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Scopes
                </legend>
                <div className="grid gap-2">
                  {availableScopes.map((scope) => {
                    const checked = selectedScopes.includes(scope.id);
                    return (
                      <label
                        key={scope.id}
                        className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-neutral-200 px-3 py-2 text-xs hover:bg-neutral-50 dark:border-neutral-800 dark:hover:bg-neutral-900"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleScope(scope.id)}
                          className="mt-0.5"
                        />
                        <span>
                          <span className="font-mono font-medium text-neutral-900 dark:text-neutral-100">
                            {scope.label}
                          </span>
                          {scope.description && (
                            <span className="block text-neutral-500 dark:text-neutral-400">
                              {scope.description}
                            </span>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
            )}

            {expirationOptions.length > 0 && (
              <div className="space-y-1.5">
                <label
                  htmlFor="new-api-key-expiration"
                  className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
                >
                  Expiration
                </label>
                <select
                  id="new-api-key-expiration"
                  value={expiresInDays === null ? "never" : String(expiresInDays)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExpiresInDays(val === "never" ? null : Number(val));
                  }}
                  className={INPUT_CLASS}
                >
                  {expirationOptions.map((opt) => (
                    <option
                      key={opt.label}
                      value={opt.days === null ? "never" : String(opt.days)}
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className={BTN_OUTLINE}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={creating || !keyName.trim()}
                className={BTN_PRIMARY}
              >
                <KeyRoundIcon className="size-4" />
                <span>{creating ? "Creating..." : "Generate Key"}</span>
              </button>
            </div>
          </form>
        )}
      </SettingsDialog>

      {/* Revoke Confirmation Modal */}
      <SettingsDialog
        open={Boolean(revokeTarget)}
        onOpenChange={(open) => {
          if (!open) {
            setRevokeTarget(null);
          }
        }}
        title="Revoke this API key?"
        description={
          revokeTarget
            ? `Key "${revokeTarget.name}" (${maskApiKey({ start: revokeTarget.start, last4: revokeTarget.last4 })}) will stop working immediately for all REST and MCP requests.`
            : undefined
        }
      >
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={() => setRevokeTarget(null)}
            className={BTN_OUTLINE}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={revoking}
            onClick={() => {
              void handleRevoke();
            }}
            className={BTN_DESTRUCTIVE}
          >
            {revoking ? "Revoking..." : "Revoke Key"}
          </button>
        </div>
      </SettingsDialog>
    </section>
  );
}
