import type {
  AiProviderCapability,
  ClaudeDesktopMcpConfig,
  CursorMcpConfig,
  EndpointDescriptor,
  MaskApiKeyOptions,
  McpConfigOptions,
} from "./types";

export interface ProviderHint {
  placeholder: string;
  docsUrl: string;
  capabilities: AiProviderCapability[];
}

export const DEFAULT_AI_PROVIDER_HINTS: Readonly<Record<string, ProviderHint>> = {
  openai: {
    placeholder: "sk-proj-...",
    docsUrl: "https://platform.openai.com/api-keys",
    capabilities: ["chat", "tools", "vision", "reasoning"],
  },
  anthropic: {
    placeholder: "sk-ant-...",
    docsUrl: "https://console.anthropic.com/settings/keys",
    capabilities: ["chat", "tools", "vision", "reasoning"],
  },
  gemini: {
    placeholder: "AIza...",
    docsUrl: "https://aistudio.google.com/apikey",
    capabilities: ["chat", "tools", "vision", "reasoning"],
  },
  mistral: {
    placeholder: "mistral key...",
    docsUrl: "https://console.mistral.ai/api-keys",
    capabilities: ["chat", "tools"],
  },
  groq: {
    placeholder: "gsk_...",
    docsUrl: "https://console.groq.com/keys",
    capabilities: ["chat", "tools", "audio"],
  },
  openrouter: {
    placeholder: "sk-or-v1-...",
    docsUrl: "https://openrouter.ai/keys",
    capabilities: ["chat", "tools", "vision", "reasoning"],
  },
  deepseek: {
    placeholder: "sk-...",
    docsUrl: "https://platform.deepseek.com/api_keys",
    capabilities: ["chat", "reasoning"],
  },
  xai: {
    placeholder: "xai-...",
    docsUrl: "https://console.x.ai/",
    capabilities: ["chat", "vision", "reasoning"],
  },
};

export function slugifyServerName(
  name: string | undefined,
  fallback = "mcp-server",
): string {
  const slug = (name ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || fallback;
}

export function maskApiKey(
  input:
    | string
    | { start?: string | null; last4?: string | null; prefix?: string | null },
  options: MaskApiKeyOptions = {},
): string {
  const maskChar = options.maskChar ?? "•";
  const maskLength = Math.max(2, options.maskLength ?? 4);
  const mask = maskChar.repeat(maskLength);

  if (typeof input !== "string") {
    const start = input.start?.trim() || input.prefix?.trim() || "";
    const last4 = input.last4?.trim() || "";
    if (start && last4) {
      return `${start}${mask}${last4}`;
    }
    if (start) {
      return `${start}${mask}`;
    }
    if (last4) {
      return `${mask}${last4}`;
    }
    return mask;
  }

  const trimmed = input.trim();
  if (!trimmed) {
    return mask;
  }

  const visibleStart = Math.max(0, options.visibleStart ?? 4);
  const visibleEnd = Math.max(0, options.visibleEnd ?? 4);

  if (trimmed.length <= visibleStart + visibleEnd) {
    const tail = trimmed.slice(-Math.min(4, Math.max(1, Math.floor(trimmed.length / 2))));
    return `${mask}${tail}`;
  }

  const head = visibleStart > 0 ? trimmed.slice(0, visibleStart) : "";
  const tail = visibleEnd > 0 ? trimmed.slice(-visibleEnd) : "";
  return `${head}${mask}${tail}`;
}

function buildAuthHeaders(
  options: McpConfigOptions,
): Record<string, string> | undefined {
  const headers: Record<string, string> = { ...(options.extraHeaders ?? {}) };

  if (!options.oauth) {
    const headerName = options.authHeader ?? "x-api-key";
    const rawToken =
      options.apiKey?.trim() || options.apiKeyPlaceholder || "YOUR_API_KEY";
    const value = options.authScheme
      ? `${options.authScheme} ${rawToken}`
      : rawToken;
    headers[headerName] = value;
  }

  return Object.keys(headers).length > 0 ? headers : undefined;
}

export function buildCursorMcpConfig(
  options: McpConfigOptions,
): CursorMcpConfig {
  const key = slugifyServerName(options.serverName);
  const headers = buildAuthHeaders(options);

  return {
    mcpServers: {
      [key]: headers ? { url: options.mcpUrl, headers } : { url: options.mcpUrl },
    },
  };
}

export function formatCursorMcpConfig(
  options: McpConfigOptions,
  indent = 2,
): string {
  return JSON.stringify(buildCursorMcpConfig(options), null, indent);
}

export function buildClaudeDesktopConfig(
  options: McpConfigOptions,
): ClaudeDesktopMcpConfig {
  const key = slugifyServerName(options.serverName);
  const args: string[] = ["-y", "mcp-remote", options.mcpUrl];
  const headers = buildAuthHeaders(options);

  if (headers) {
    for (const [headerName, headerValue] of Object.entries(headers)) {
      args.push("--header", `${headerName}:${headerValue}`);
    }
  }

  return {
    mcpServers: {
      [key]: {
        command: "npx",
        args,
      },
    },
  };
}

export function formatClaudeDesktopConfig(
  options: McpConfigOptions,
  indent = 2,
): string {
  return JSON.stringify(buildClaudeDesktopConfig(options), null, indent);
}

export interface DefaultEndpointsOptions {
  mcpPath?: string;
  oauthMetadataPath?: string | null;
  restPath?: string | null;
  docsPath?: string | null;
  openApiPath?: string | null;
}

export function joinEndpointPath(base: string, path: string): string {
  const normalizedBase = base.replace(/\/+$/, "");
  const normalizedPath = path.replace(/^\/+/, "");
  return normalizedPath ? `${normalizedBase}/${normalizedPath}` : normalizedBase;
}

export function buildDefaultEndpoints(
  baseUrl: string,
  options: DefaultEndpointsOptions = {},
): EndpointDescriptor[] {
  const endpoints: EndpointDescriptor[] = [];

  const mcpPath = options.mcpPath ?? "/api/mcp";
  endpoints.push({
    id: "mcp",
    kind: "mcp",
    label: "MCP Server (OAuth 2.1 / API Key)",
    url: joinEndpointPath(baseUrl, mcpPath),
    badge: "MCP",
  });

  if (options.oauthMetadataPath !== null) {
    const oauthPath =
      options.oauthMetadataPath ?? "/.well-known/oauth-authorization-server";
    endpoints.push({
      id: "oauth",
      kind: "oauth",
      label: "OAuth 2.1 Discovery Metadata",
      url: joinEndpointPath(baseUrl, oauthPath),
      external: true,
      badge: "OAuth 2.1",
    });
  }

  if (options.restPath !== null) {
    const restPath = options.restPath ?? "/api/rest";
    endpoints.push({
      id: "rest",
      kind: "rest",
      label: "REST API Base",
      url: joinEndpointPath(baseUrl, restPath),
      badge: "REST",
    });
  }

  if (options.docsPath !== null) {
    const docsPath = options.docsPath ?? "/api/docs";
    endpoints.push({
      id: "docs",
      kind: "docs",
      label: "Interactive API Docs (Scalar)",
      url: joinEndpointPath(baseUrl, docsPath),
      external: true,
      badge: "Scalar",
    });
  }

  if (options.openApiPath !== null) {
    const openApiPath = options.openApiPath ?? "/api/openapi.json";
    endpoints.push({
      id: "openapi",
      kind: "openapi",
      label: "OpenAPI 3.1 Spec (JSON)",
      url: joinEndpointPath(baseUrl, openApiPath),
      external: true,
      badge: "OpenAPI",
    });
  }

  return endpoints;
}

export function isApiKeyExpired(
  expiresAt: string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (!expiresAt) {
    return false;
  }
  const ts = Date.parse(expiresAt);
  return Number.isFinite(ts) && ts <= now;
}
