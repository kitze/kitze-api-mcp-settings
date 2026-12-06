export interface ApiKeyRecord {
  id: string | number;
  name: string;
  prefix?: string | null;
  start: string;
  last4?: string | null;
  enabled: boolean;
  scopes: string[];
  requestCount?: number | null;
  lastUsedAt?: string | null;
  expiresAt?: string | null;
  createdAt: string;
}

export interface ApiScopeOption {
  id: string;
  label: string;
  description?: string;
}

export interface ApiKeyExpirationOption {
  label: string;
  /** Number of days until expiration, or `null` for non-expiring keys. */
  days: number | null;
}

export interface CreateApiKeyInput {
  name: string;
  scopes: string[];
  expiresInDays: number | null;
}

export interface CreateApiKeyResult {
  record: ApiKeyRecord;
  /** One-time plaintext secret key returned immediately after creation. */
  key: string;
}

export interface ApiKeysAdapter {
  listKeys?: () => Promise<ApiKeyRecord[]> | ApiKeyRecord[];
  createKey: (
    input: CreateApiKeyInput,
  ) => Promise<CreateApiKeyResult> | CreateApiKeyResult;
  revokeKey: (id: string | number) => Promise<void> | void;
  toggleKey?: (id: string | number, enabled: boolean) => Promise<void> | void;
}

export type AiProviderCapability =
  | "chat"
  | "vision"
  | "tools"
  | "reasoning"
  | "embeddings"
  | "audio"
  | "image"
  | (string & {});

export interface AiProviderSummary {
  provider: string;
  label: string;
  configuredByUser: boolean;
  configuredByServer?: boolean;
  last4: string | null;
  updatedAt?: string | null;
  capabilities?: AiProviderCapability[];
  docsUrl?: string | null;
  placeholder?: string | null;
  description?: string | null;
}

export interface SaveProviderKeyInput {
  provider: string;
  apiKey: string;
}

export interface SaveProviderKeyResult {
  provider: string;
  last4: string;
  updatedAt?: string | null;
}

export interface ProviderKeysAdapter {
  listProviders?: () => Promise<AiProviderSummary[]> | AiProviderSummary[];
  saveKey: (
    input: SaveProviderKeyInput,
  ) => Promise<SaveProviderKeyResult | void> | SaveProviderKeyResult | void;
  removeKey: (provider: string) => Promise<void> | void;
}

export type EndpointKind =
  | "mcp"
  | "oauth"
  | "rest"
  | "openapi"
  | "docs"
  | "webhook"
  | "custom";

export interface EndpointDescriptor {
  id?: string;
  label: string;
  url: string;
  kind?: EndpointKind;
  description?: string;
  external?: boolean;
  badge?: string;
}

export interface McpConfigOptions {
  /** Human or slug server name used as key inside `mcpServers`. */
  serverName?: string;
  /** Full MCP endpoint URL (e.g. `https://app.example.com/api/mcp`). */
  mcpUrl: string;
  /** Optional API key inserted into config headers; falls back to `apiKeyPlaceholder`. */
  apiKey?: string | null;
  /** Placeholder token shown when no live API key is supplied. @default "YOUR_API_KEY" */
  apiKeyPlaceholder?: string;
  /** Auth header name for API key mode. @default "x-api-key" */
  authHeader?: string;
  /** Optional prefix such as `"Bearer"` for `Authorization` headers. */
  authScheme?: string;
  /** Additional static HTTP headers. */
  extraHeaders?: Record<string, string>;
  /** Omit static API key header when using OAuth 2.1 interactive auth. @default false */
  oauth?: boolean;
}

export interface CursorMcpConfig {
  mcpServers: Record<
    string,
    {
      url: string;
      headers?: Record<string, string>;
    }
  >;
}

export interface ClaudeDesktopMcpConfig {
  mcpServers: Record<
    string,
    {
      command: string;
      args: string[];
      env?: Record<string, string>;
    }
  >;
}

export interface MaskApiKeyOptions {
  visibleStart?: number;
  visibleEnd?: number;
  maskChar?: string;
  maskLength?: number;
}
