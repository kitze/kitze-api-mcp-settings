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
import {
  SettingsDialog,
  areApiKeysEqual,
  copyToClipboard,
  cx,
  invokeObserver,
} from "./primitives";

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
  /** Locale used for deterministic number and date formatting. @default "en-US" */
  locale?: string;
  /** IANA timezone used for deterministic expiration date formatting. @default "UTC" */
  timeZone?: string;
  /** Optional deterministic timestamp (ms since epoch) used during initial SSR render. */
  initialNow?: number;
  onApiKeysChange?: (apiKeys: ApiKeyRecord[]) => void;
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

const MAX_TIMEOUT_MS = 2_147_483_647;

function resolveExpirationDays(
  options: readonly ApiKeyExpirationOption[],
  preferred: number | null,
): number | null {
  if (options.some((option) => option.days === preferred)) {
    return preferred;
  }
  return options.length > 0 ? options[0]!.days : preferred;
}

function formatRequestCount(count: number, locale: string): string {
  return new Intl.NumberFormat(locale).format(count);
}

function formatExpirationDate(
  isoString: string,
  locale: string,
  timeZone: string,
): string {
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) {
    return isoString;
  }
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone,
  }).format(new Date(ts));
}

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
  locale = "en-US",
  timeZone = "UTC",
  initialNow,
  onApiKeysChange,
  onKeyCreated,
  onKeyRevoked,
  onKeyToggled,
  onCopy,
  className,
  classNames,
}: ApiKeysManagerProps): React.ReactElement {
  const keyNameId = React.useId();
  const expirationId = React.useId();

  const [items, setItems] = React.useState<ApiKeyRecord[]>(() => [...apiKeys]);
  const itemsRef = React.useRef<ApiKeyRecord[]>(items);
  const prevPropApiKeysRef = React.useRef<readonly ApiKeyRecord[]>(apiKeys);

  React.useEffect(() => {
    if (!areApiKeysEqual(prevPropApiKeysRef.current, apiKeys)) {
      prevPropApiKeysRef.current = apiKeys;
      const next = [...apiKeys];
      itemsRef.current = next;
      setItems(next);
    }
  }, [apiKeys]);

  const commitItems = (updater: (prev: ApiKeyRecord[]) => ApiKeyRecord[]) => {
    const next = updater(itemsRef.current);
    itemsRef.current = next;
    setItems(next);
    invokeObserver(() => onApiKeysChange?.(next));
  };

  const [now, setNow] = React.useState<number | null>(() => initialNow ?? null);

  React.useEffect(() => {
    if (now === null) {
      setNow(Date.now());
      return;
    }

    let nextExpirationTs = Number.POSITIVE_INFINITY;
    for (const record of items) {
      if (!record.expiresAt) {
        continue;
      }
      const ts = Date.parse(record.expiresAt);
      if (Number.isFinite(ts) && ts > now && ts < nextExpirationTs) {
        nextExpirationTs = ts;
      }
    }

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        setNow(Date.now());
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    let timerId: number | null = null;
    if (Number.isFinite(nextExpirationTs)) {
      const delay = Math.min(
        Math.max(1, nextExpirationTs - now),
        MAX_TIMEOUT_MS,
      );
      timerId = window.setTimeout(() => {
        setNow(Date.now());
      }, delay);
    }

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [items, now]);

  const initialSelectedScopes = React.useMemo(() => {
    if (defaultScopes && defaultScopes.length > 0) {
      return [...defaultScopes];
    }
    return availableScopes.map((s) => s.id);
  }, [defaultScopes, availableScopes]);

  const resolvedDefaultExpiration = React.useMemo(
    () => resolveExpirationDays(expirationOptions, defaultExpirationDays),
    [expirationOptions, defaultExpirationDays],
  );

  const [createOpen, setCreateOpen] = React.useState(false);
  const [keyName, setKeyName] = React.useState("");
  const [selectedScopes, setSelectedScopes] = React.useState<string[]>(
    initialSelectedScopes,
  );
  const [expiresInDays, setExpiresInDays] = React.useState<number | null>(
    () => resolvedDefaultExpiration,
  );
  const [creating, setCreating] = React.useState(false);
  const [listErrorMessage, setListErrorMessage] = React.useState<string | null>(
    null,
  );
  const [createErrorMessage, setCreateErrorMessage] = React.useState<
    string | null
  >(null);
  const [revokeErrorMessage, setRevokeErrorMessage] = React.useState<
    string | null
  >(null);

  React.useEffect(() => {
    if (
      expirationOptions.length > 0 &&
      !expirationOptions.some((option) => option.days === expiresInDays)
    ) {
      setExpiresInDays(resolvedDefaultExpiration);
    }
  }, [expirationOptions, expiresInDays, resolvedDefaultExpiration]);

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
  const [togglingIds, setTogglingIds] = React.useState<
    ReadonlySet<string | number>
  >(() => new Set());
  const togglingIdsRef = React.useRef<Set<string | number>>(new Set());

  const createGenRef = React.useRef(0);
  const revokeGenRef = React.useRef(0);

  const openCreateModal = () => {
    createGenRef.current += 1;
    setCreatedKey(null);
    setHasCopiedSecret(false);
    setConfirmDismissUnCopied(false);
    setKeyName("");
    setSelectedScopes(initialSelectedScopes);
    setExpiresInDays(resolvedDefaultExpiration);
    setCreateErrorMessage(null);
    setCreateOpen(true);
  };

  const requestCloseCreateModal = (force = false) => {
    if (creating) {
      return;
    }
    if (createdKey && !hasCopiedSecret && !force) {
      setConfirmDismissUnCopied(true);
      return;
    }
    createGenRef.current += 1;
    setCreateOpen(false);
    setCreatedKey(null);
    setHasCopiedSecret(false);
    setConfirmDismissUnCopied(false);
    setCreateErrorMessage(null);
  };

  const openRevokeModal = (record: ApiKeyRecord) => {
    if (revoking) {
      return;
    }
    revokeGenRef.current += 1;
    setRevokeErrorMessage(null);
    setRevokeTarget(record);
  };

  const closeRevokeModal = () => {
    if (revoking) {
      return;
    }
    revokeGenRef.current += 1;
    setRevokeTarget(null);
    setRevokeErrorMessage(null);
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

    const gen = createGenRef.current;
    const submittedExpiration = resolveExpirationDays(
      expirationOptions,
      expiresInDays,
    );
    setCreating(true);
    setCreateErrorMessage(null);

    let result: CreateApiKeyResult;
    try {
      result = await adapter.createKey({
        name: trimmed,
        scopes: selectedScopes,
        expiresInDays: submittedExpiration,
      });
    } catch (err) {
      if (createGenRef.current === gen) {
        setCreateErrorMessage(
          err instanceof Error ? err.message : "Failed to create API key.",
        );
        setCreating(false);
      }
      return;
    }

    commitItems((prev) => [
      result.record,
      ...prev.filter((item) => item.id !== result.record.id),
    ]);

    if (createGenRef.current === gen) {
      setCreatedKey(result.key);
      setHasCopiedSecret(false);
      setConfirmDismissUnCopied(false);
      setKeyName("");
      setCreateErrorMessage(null);
      setCreating(false);
    }

    invokeObserver(() => onKeyCreated?.(result));
  };

  const handleCopySecret = async () => {
    if (!createdKey) {
      return;
    }
    const ok = await copyToClipboard(createdKey);
    if (ok) {
      setCreateErrorMessage(null);
      setHasCopiedSecret(true);
      setConfirmDismissUnCopied(false);
      invokeObserver(() => onCopy?.(createdKey, "API key"));
    } else {
      setCreateErrorMessage(
        "Could not copy API key to clipboard. Please copy it manually.",
      );
    }
  };

  const handleRevoke = async () => {
    if (!revokeTarget || revoking) {
      return;
    }
    const target = revokeTarget;
    const gen = revokeGenRef.current;
    setRevoking(true);
    setRevokeErrorMessage(null);

    try {
      await adapter.revokeKey(target.id);
    } catch (err) {
      if (revokeGenRef.current === gen) {
        setRevokeErrorMessage(
          err instanceof Error ? err.message : "Could not revoke API key.",
        );
        setRevoking(false);
      }
      return;
    }

    commitItems((prev) => prev.filter((item) => item.id !== target.id));

    if (revokeGenRef.current === gen) {
      setRevokeTarget(null);
      setRevokeErrorMessage(null);
      setRevoking(false);
    }

    invokeObserver(() => onKeyRevoked?.(target));
  };

  const handleToggle = async (record: ApiKeyRecord) => {
    if (!adapter.toggleKey || togglingIdsRef.current.has(record.id)) {
      return;
    }
    const nextEnabled = !record.enabled;
    togglingIdsRef.current.add(record.id);
    setTogglingIds(new Set(togglingIdsRef.current));
    setListErrorMessage(null);

    try {
      await adapter.toggleKey(record.id, nextEnabled);
    } catch (err) {
      setListErrorMessage(
        err instanceof Error ? err.message : "Could not update API key status.",
      );
      togglingIdsRef.current.delete(record.id);
      setTogglingIds(new Set(togglingIdsRef.current));
      return;
    }

    commitItems((prev) =>
      prev.map((item) =>
        item.id === record.id ? { ...item, enabled: nextEnabled } : item,
      ),
    );
    togglingIdsRef.current.delete(record.id);
    setTogglingIds(new Set(togglingIdsRef.current));

    invokeObserver(() => onKeyToggled?.(record, nextEnabled));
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
        {listErrorMessage && (
          <div
            role="alert"
            className={cx(
              "mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.error,
            )}
          >
            {listErrorMessage}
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
              const expired =
                now !== null && isApiKeyExpired(record.expiresAt, now);
              const masked = maskApiKey({
                start: record.start,
                last4: record.last4,
                prefix: record.prefix,
              });

              return (
                <div
                  key={`${typeof record.id}:${record.id}`}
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
                          {formatRequestCount(record.requestCount, locale)}{" "}
                          requests
                        </span>
                      )}
                      {record.expiresAt && (
                        <span>
                          Expires{" "}
                          {formatExpirationDate(
                            record.expiresAt,
                            locale,
                            timeZone,
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {adapter.toggleKey && !expired && (
                      <button
                        type="button"
                        disabled={togglingIds.has(record.id)}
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
                      onClick={() => openRevokeModal(record)}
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
        closeOnOverlayClick={!creating && !createdKey}
        closeOnEscape={!creating && !createdKey}
        title={createdKey ? "Copy your new API key" : "Create API Key"}
        description={
          createdKey
            ? "Store this token somewhere safe. For security, it will never be shown again."
            : 'Give your key a descriptive name such as "Cursor MCP" or "CI Script".'
        }
      >
        {createErrorMessage && (
          <div
            role="alert"
            className={cx(
              "mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.error,
            )}
          >
            {createErrorMessage}
          </div>
        )}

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
                htmlFor={keyNameId}
                className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
              >
                Key name
              </label>
              <input
                id={keyNameId}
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
                  htmlFor={expirationId}
                  className="block text-sm font-medium text-neutral-900 dark:text-neutral-100"
                >
                  Expiration
                </label>
                <select
                  id={expirationId}
                  value={expiresInDays === null ? "never" : String(expiresInDays)}
                  onChange={(e) => {
                    const val = e.target.value;
                    setExpiresInDays(val === "never" ? null : Number(val));
                  }}
                  className={INPUT_CLASS}
                >
                  {expirationOptions.map((opt) => (
                    <option
                      key={`${opt.days ?? "never"}:${opt.label}`}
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
                disabled={creating}
                onClick={() => requestCloseCreateModal(false)}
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
            closeRevokeModal();
          }
        }}
        closeOnOverlayClick={!revoking}
        closeOnEscape={!revoking}
        title="Revoke this API key?"
        description={
          revokeTarget
            ? `Key "${revokeTarget.name}" (${maskApiKey({ start: revokeTarget.start, last4: revokeTarget.last4 })}) will stop working immediately for all REST and MCP requests.`
            : undefined
        }
      >
        {revokeErrorMessage && (
          <div
            role="alert"
            className={cx(
              "mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300",
              classNames?.error,
            )}
          >
            {revokeErrorMessage}
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={revoking}
            onClick={closeRevokeModal}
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
