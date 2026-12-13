import * as React from "react";

import type {
  AiProviderSummary,
  ApiKeyRecord,
  ApiKeysAdapter,
  CreateApiKeyResult,
  EndpointDescriptor,
  ProviderKeysAdapter,
} from "../core/types";
import { AiProviderVault, type AiProviderVaultProps } from "./AiProviderVault";
import { ApiKeysManager, type ApiKeysManagerProps } from "./ApiKeysManager";
import {
  McpEndpointCards,
  type McpEndpointCardsProps,
} from "./McpEndpointCards";
import { BotIcon, CodeIcon, KeyRoundIcon } from "./icons";
import {
  areApiKeysEqual,
  areProvidersEqual,
  cx,
  invokeObserver,
} from "./primitives";

export type ApiMcpSettingsTabId = "api-mcp" | "ai-providers";

export interface ApiMcpSettingsPanelProps {
  apiKeys: readonly ApiKeyRecord[];
  apiKeysAdapter: ApiKeysAdapter;
  aiProviders: readonly AiProviderSummary[];
  providerKeysAdapter: ProviderKeysAdapter;
  baseUrl?: string;
  endpoints?: readonly EndpointDescriptor[];
  serverName?: string;
  activeTab?: ApiMcpSettingsTabId;
  defaultTab?: ApiMcpSettingsTabId;
  onTabChange?: (tab: ApiMcpSettingsTabId) => void;
  apiKeysProps?: Partial<Omit<ApiKeysManagerProps, "apiKeys" | "adapter">>;
  endpointCardsProps?: Partial<
    Omit<McpEndpointCardsProps, "baseUrl" | "endpoints" | "serverName">
  >;
  providerVaultProps?: Partial<
    Omit<AiProviderVaultProps, "providers" | "adapter">
  >;
  className?: string;
}

export function ApiMcpSettingsPanel({
  apiKeys,
  apiKeysAdapter,
  aiProviders,
  providerKeysAdapter,
  baseUrl,
  endpoints,
  serverName,
  activeTab: controlledTab,
  defaultTab = "api-mcp",
  onTabChange,
  apiKeysProps,
  endpointCardsProps,
  providerVaultProps,
  className,
}: ApiMcpSettingsPanelProps): React.ReactElement {
  const [uncontrolledTab, setUncontrolledTab] =
    React.useState<ApiMcpSettingsTabId>(defaultTab);
  const [latestCreatedKey, setLatestCreatedKey] = React.useState<{
    id: string | number;
    key: string;
  } | null>(null);

  const [managedApiKeys, setManagedApiKeys] = React.useState<ApiKeyRecord[]>(
    () => [...apiKeys],
  );
  const prevPropApiKeysRef = React.useRef<readonly ApiKeyRecord[]>(apiKeys);

  React.useEffect(() => {
    if (!areApiKeysEqual(prevPropApiKeysRef.current, apiKeys)) {
      prevPropApiKeysRef.current = apiKeys;
      setManagedApiKeys([...apiKeys]);
    }
  }, [apiKeys]);

  const [managedProviders, setManagedProviders] = React.useState<
    AiProviderSummary[]
  >(() => [...aiProviders]);
  const prevPropProvidersRef =
    React.useRef<readonly AiProviderSummary[]>(aiProviders);

  React.useEffect(() => {
    if (!areProvidersEqual(prevPropProvidersRef.current, aiProviders)) {
      prevPropProvidersRef.current = aiProviders;
      setManagedProviders([...aiProviders]);
    }
  }, [aiProviders]);

  const currentTab = controlledTab ?? uncontrolledTab;

  const setTab = (next: ApiMcpSettingsTabId) => {
    if (controlledTab === undefined) {
      setUncontrolledTab(next);
    }
    onTabChange?.(next);
  };

  const handleApiKeysChange = (nextKeys: ApiKeyRecord[]) => {
    setManagedApiKeys(nextKeys);
    invokeObserver(() => apiKeysProps?.onApiKeysChange?.(nextKeys));
  };

  const handleProvidersChange = (nextProviders: AiProviderSummary[]) => {
    setManagedProviders(nextProviders);
    invokeObserver(() => providerVaultProps?.onProvidersChange?.(nextProviders));
  };

  const handleKeyCreated = (result: CreateApiKeyResult) => {
    setLatestCreatedKey({ id: result.record.id, key: result.key });
    invokeObserver(() => apiKeysProps?.onKeyCreated?.(result));
  };

  const handleKeyRevoked = (record: ApiKeyRecord) => {
    setLatestCreatedKey((current) =>
      current && current.id === record.id ? null : current,
    );
    invokeObserver(() => apiKeysProps?.onKeyRevoked?.(record));
  };

  const configuredProvidersCount = managedProviders.filter(
    (p) => p.configuredByUser,
  ).length;

  return (
    <div
      data-slot="api-mcp-settings-panel"
      className={cx("space-y-5", className)}
    >
      <div
        role="tablist"
        aria-label="Developer API and AI provider settings"
        data-slot="api-mcp-tabs-list"
        className="inline-flex max-w-full flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-100/80 p-1 dark:border-neutral-800 dark:bg-neutral-900/80"
      >
        <button
          type="button"
          role="tab"
          aria-selected={currentTab === "api-mcp"}
          data-slot="api-mcp-tab"
          data-tab="api-mcp"
          onClick={() => setTab("api-mcp")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
            currentTab === "api-mcp"
              ? "bg-white text-neutral-950 shadow-xs dark:bg-neutral-950 dark:text-neutral-50"
              : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100",
          )}
        >
          <CodeIcon className="size-3.5" />
          <span>API &amp; MCP</span>
          <span className="rounded-full bg-neutral-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
            {managedApiKeys.length}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={currentTab === "ai-providers"}
          data-slot="api-mcp-tab"
          data-tab="ai-providers"
          onClick={() => setTab("ai-providers")}
          className={cx(
            "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors",
            currentTab === "ai-providers"
              ? "bg-white text-neutral-950 shadow-xs dark:bg-neutral-950 dark:text-neutral-50"
              : "text-neutral-600 hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-100",
          )}
        >
          <BotIcon className="size-3.5" />
          <span>AI Providers (BYOK)</span>
          <span className="inline-flex items-center gap-0.5 rounded-full bg-neutral-200/80 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300">
            <KeyRoundIcon className="size-2.5" />
            {configuredProvidersCount}/{managedProviders.length}
          </span>
        </button>
      </div>

      <div role="tabpanel" data-slot="api-mcp-tab-panel" data-tab={currentTab}>
        {currentTab === "api-mcp" ? (
          <div className="space-y-6">
            <McpEndpointCards
              {...endpointCardsProps}
              baseUrl={baseUrl}
              endpoints={endpoints}
              serverName={serverName}
              apiKey={
                endpointCardsProps?.apiKey ?? latestCreatedKey?.key ?? null
              }
            />
            <ApiKeysManager
              {...apiKeysProps}
              apiKeys={managedApiKeys}
              adapter={apiKeysAdapter}
              onApiKeysChange={handleApiKeysChange}
              onKeyCreated={handleKeyCreated}
              onKeyRevoked={handleKeyRevoked}
            />
          </div>
        ) : (
          <AiProviderVault
            {...providerVaultProps}
            providers={managedProviders}
            adapter={providerKeysAdapter}
            onProvidersChange={handleProvidersChange}
          />
        )}
      </div>
    </div>
  );
}
