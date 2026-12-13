import * as React from "react";

import {
  buildDefaultEndpoints,
  formatClaudeDesktopConfig,
  formatCursorMcpConfig,
  joinEndpointPath,
  type DefaultEndpointsOptions,
} from "../core/helpers";
import type { EndpointDescriptor, McpConfigOptions } from "../core/types";
import { CheckIcon, CodeIcon, CopyIcon, ExternalLinkIcon } from "./icons";
import { copyToClipboard, cx, invokeObserver } from "./primitives";

export interface McpEndpointCardsClassNames {
  root?: string;
  header?: string;
  grid?: string;
  card?: string;
  snippetBlock?: string;
}

export interface McpEndpointCardsProps {
  /** Base origin (e.g. `https://app.example.com`) used to auto-build default MCP/OAuth/REST/OpenAPI/Scalar endpoints when `endpoints` is omitted. */
  baseUrl?: string;
  /** Custom path overrides when generating default endpoints from `baseUrl`. */
  endpointPaths?: DefaultEndpointsOptions;
  /** Explicit endpoint descriptors (overrides auto-generated `baseUrl` endpoints). */
  endpoints?: readonly EndpointDescriptor[];
  /** Explicit MCP endpoint URL for config snippets (inferred from MCP endpoint or `baseUrl` if omitted). */
  mcpUrl?: string;
  /** Server name slug inside `mcpServers`. */
  serverName?: string;
  /** Optional freshly created API key to interpolate into copyable MCP config snippets. */
  apiKey?: string | null;
  apiKeyPlaceholder?: string;
  authHeader?: string;
  authScheme?: string;
  /** Allow switching snippets between API Key and OAuth 2.1 auth modes. @default true */
  allowOAuthModeToggle?: boolean;
  defaultAuthMode?: "api-key" | "oauth";
  title?: React.ReactNode;
  description?: React.ReactNode;
  onCopy?: (value: string, label: string) => void;
  className?: string;
  classNames?: McpEndpointCardsClassNames;
}

type ClientSnippetId = "cursor" | "claude-desktop";

export function McpEndpointCards({
  baseUrl = "",
  endpointPaths,
  endpoints: endpointsProp,
  mcpUrl: mcpUrlProp,
  serverName = "app",
  apiKey = null,
  apiKeyPlaceholder = "YOUR_API_KEY",
  authHeader = "x-api-key",
  authScheme,
  allowOAuthModeToggle = true,
  defaultAuthMode = "api-key",
  title = "REST, MCP & OpenAPI Endpoints",
  description = "Connect external apps, scripts, Cursor, or Claude Desktop directly to your API and MCP server.",
  onCopy,
  className,
  classNames,
}: McpEndpointCardsProps): React.ReactElement {
  const [clientTab, setClientTab] = React.useState<ClientSnippetId>("cursor");
  const [authMode, setAuthMode] = React.useState<"api-key" | "oauth">(
    defaultAuthMode,
  );
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null);
  const [copyError, setCopyError] = React.useState<string | null>(null);
  const copyTimerRef = React.useRef<number | null>(null);
  const mountedRef = React.useRef(true);

  React.useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
    };
  }, []);

  const endpoints = React.useMemo<readonly EndpointDescriptor[]>(() => {
    if (endpointsProp !== undefined) {
      return endpointsProp;
    }
    if (!baseUrl) {
      return [];
    }
    return buildDefaultEndpoints(baseUrl, endpointPaths);
  }, [endpointsProp, baseUrl, endpointPaths]);

  const resolvedMcpUrl = React.useMemo(() => {
    if (mcpUrlProp) {
      return mcpUrlProp;
    }
    const mcpDescriptor = endpoints.find((ep) => ep.kind === "mcp");
    if (mcpDescriptor) {
      return mcpDescriptor.url;
    }
    if (baseUrl) {
      return joinEndpointPath(baseUrl, endpointPaths?.mcpPath ?? "/api/mcp");
    }
    return "https://example.com/api/mcp";
  }, [mcpUrlProp, endpoints, baseUrl, endpointPaths?.mcpPath]);

  const configOptions: McpConfigOptions = React.useMemo(
    () => ({
      serverName,
      mcpUrl: resolvedMcpUrl,
      apiKey,
      apiKeyPlaceholder,
      authHeader,
      authScheme,
      oauth: authMode === "oauth",
    }),
    [
      serverName,
      resolvedMcpUrl,
      apiKey,
      apiKeyPlaceholder,
      authHeader,
      authScheme,
      authMode,
    ],
  );

  const snippetText = React.useMemo(() => {
    return clientTab === "cursor"
      ? formatCursorMcpConfig(configOptions)
      : formatClaudeDesktopConfig(configOptions);
  }, [clientTab, configOptions]);

  const snippetFilename =
    clientTab === "cursor" ? ".cursor/mcp.json" : "claude_desktop_config.json";
  const snippetCopyKey = `snippet:${clientTab}:${authMode}:${snippetText}`;

  React.useEffect(() => {
    setCopiedKey((current) =>
      current && current.startsWith("snippet:") && current !== snippetCopyKey
        ? null
        : current,
    );
  }, [snippetCopyKey]);

  const handleCopy = async (value: string, key: string, label: string) => {
    const ok = await copyToClipboard(value);
    if (!mountedRef.current) {
      return;
    }
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    if (ok) {
      setCopyError(null);
      setCopiedKey(key);
      invokeObserver(() => onCopy?.(value, label));
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        if (mountedRef.current) {
          setCopiedKey((current) => (current === key ? null : current));
        }
      }, 1800);
    } else {
      setCopiedKey(null);
      setCopyError(`Could not copy ${label}. Please copy it manually.`);
    }
  };

  return (
    <section
      data-slot="mcp-endpoint-cards"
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
          <CodeIcon className="text-neutral-700 dark:text-neutral-300" />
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

      <div className="space-y-5 p-5">
        {copyError && (
          <div
            role="alert"
            className="rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
          >
            {copyError}
          </div>
        )}

        {endpoints.length > 0 && (
          <div
            data-slot="mcp-endpoints-grid"
            className={cx("grid gap-2.5 sm:grid-cols-2", classNames?.grid)}
          >
            {endpoints.map((ep) => {
              const id = ep.id ?? ep.url;
              const epCopyKey = `ep:${id}:${ep.url}`;
              return (
                <div
                  key={id}
                  data-slot="mcp-endpoint-card"
                  className={cx(
                    "flex items-center justify-between gap-2 rounded-xl border border-neutral-200 px-3.5 py-2.5 dark:border-neutral-800",
                    classNames?.card,
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium text-neutral-900 dark:text-neutral-100">
                        {ep.label}
                      </span>
                      {ep.badge && (
                        <span className="shrink-0 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600 dark:bg-neutral-800 dark:text-neutral-300">
                          {ep.badge}
                        </span>
                      )}
                    </div>
                    <div className="truncate font-mono text-[11px] text-neutral-500 dark:text-neutral-400">
                      {ep.url}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {ep.external && (
                      <a
                        href={ep.url}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Open ${ep.label}`}
                        className="inline-flex size-7 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                      >
                        <ExternalLinkIcon className="size-3.5" />
                      </a>
                    )}
                    <button
                      type="button"
                      aria-label={`Copy ${ep.label}`}
                      onClick={() => {
                        void handleCopy(ep.url, epCopyKey, ep.label);
                      }}
                      className="inline-flex size-7 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100"
                    >
                      {copiedKey === epCopyKey ? (
                        <CheckIcon className="size-3.5 text-emerald-500" />
                      ) : (
                        <CopyIcon className="size-3.5" />
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div
          data-slot="mcp-config-snippets"
          className={cx("space-y-2.5", classNames?.snippetBlock)}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="MCP client configuration"
              className="inline-flex rounded-lg border border-neutral-200 bg-neutral-100/80 p-0.5 text-xs dark:border-neutral-800 dark:bg-neutral-900"
            >
              <button
                type="button"
                role="tab"
                aria-selected={clientTab === "cursor"}
                onClick={() => {
                  setClientTab("cursor");
                  setCopyError(null);
                }}
                className={cx(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  clientTab === "cursor"
                    ? "bg-white text-neutral-950 shadow-xs dark:bg-neutral-950 dark:text-neutral-50"
                    : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-400",
                )}
              >
                Cursor
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={clientTab === "claude-desktop"}
                onClick={() => {
                  setClientTab("claude-desktop");
                  setCopyError(null);
                }}
                className={cx(
                  "rounded-md px-2.5 py-1 font-medium transition-colors",
                  clientTab === "claude-desktop"
                    ? "bg-white text-neutral-950 shadow-xs dark:bg-neutral-950 dark:text-neutral-50"
                    : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-400",
                )}
              >
                Claude Desktop
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {allowOAuthModeToggle && (
                <div className="inline-flex rounded-lg border border-neutral-200 p-0.5 text-[11px] dark:border-neutral-800">
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("api-key");
                      setCopyError(null);
                    }}
                    className={cx(
                      "rounded-md px-2 py-0.5 font-medium",
                      authMode === "api-key"
                        ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950"
                        : "text-neutral-600 dark:text-neutral-400",
                    )}
                  >
                    API Key
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthMode("oauth");
                      setCopyError(null);
                    }}
                    className={cx(
                      "rounded-md px-2 py-0.5 font-medium",
                      authMode === "oauth"
                        ? "bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-950"
                        : "text-neutral-600 dark:text-neutral-400",
                    )}
                  >
                    OAuth 2.1
                  </button>
                </div>
              )}

              <button
                type="button"
                data-slot="mcp-copy-snippet"
                onClick={() => {
                  void handleCopy(snippetText, snippetCopyKey, snippetFilename);
                }}
                className="inline-flex h-7 items-center gap-1.5 rounded-lg border border-neutral-300 bg-white px-2.5 text-xs font-medium text-neutral-900 transition-colors hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:bg-neutral-800"
              >
                {copiedKey === snippetCopyKey ? (
                  <>
                    <CheckIcon className="size-3.5 text-emerald-500" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="size-3.5" />
                    <span>Copy JSON</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
            Save to <code className="font-mono">{snippetFilename}</code>
          </div>

          <pre className="overflow-x-auto rounded-xl border border-neutral-800 bg-neutral-950 p-4 font-mono text-xs leading-relaxed text-neutral-100">
            <code>{snippetText}</code>
          </pre>
        </div>
      </div>
    </section>
  );
}
