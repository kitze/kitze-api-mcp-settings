import { describe, expect, it } from "vitest";

import {
  buildClaudeDesktopConfig,
  buildCursorMcpConfig,
  buildDefaultEndpoints,
  formatClaudeDesktopConfig,
  formatCursorMcpConfig,
  isApiKeyExpired,
  joinEndpointPath,
  maskApiKey,
  slugifyServerName,
} from "../core";

describe("@kitze/api-mcp-settings core", () => {
  it("masks plaintext API keys and metadata objects safely", () => {
    expect(maskApiKey("zts_1234567890abcd")).toBe("zts_••••abcd");
    expect(maskApiKey({ start: "zts_ab12" })).toBe("zts_ab12••••");
    expect(maskApiKey({ last4: "9f2a" })).toBe("••••9f2a");
    expect(maskApiKey({ start: "sk_live", last4: "4242" })).toBe(
      "sk_live••••4242",
    );
    expect(maskApiKey("short")).toBe("••••rt");
    expect(maskApiKey("")).toBe("••••");
  });

  it("builds Cursor MCP config for API key and OAuth 2.1 modes", () => {
    const apiKeyCfg = buildCursorMcpConfig({
      serverName: "My SaaS App!",
      mcpUrl: "https://app.example.com/api/mcp",
      apiKey: "zts_secret_123",
    });

    expect(apiKeyCfg).toEqual({
      mcpServers: {
        "my-saas-app": {
          url: "https://app.example.com/api/mcp",
          headers: {
            "x-api-key": "zts_secret_123",
          },
        },
      },
    });

    const bearerCfg = buildCursorMcpConfig({
      serverName: "Acme",
      mcpUrl: "https://acme.dev/api/mcp",
      authHeader: "Authorization",
      authScheme: "Bearer",
      apiKeyPlaceholder: "acme_YOUR_KEY",
    });
    expect(bearerCfg.mcpServers.acme?.headers?.Authorization).toBe(
      "Bearer acme_YOUR_KEY",
    );

    const oauthCfg = buildCursorMcpConfig({
      serverName: "Acme",
      mcpUrl: "https://acme.dev/api/mcp",
      oauth: true,
    });
    expect(oauthCfg.mcpServers.acme).toEqual({
      url: "https://acme.dev/api/mcp",
    });
    expect(formatCursorMcpConfig({ mcpUrl: "https://acme.dev/api/mcp" })).toContain(
      "mcpServers",
    );
  });

  it("builds Claude Desktop mcp-remote config cleanly", () => {
    const cfg = buildClaudeDesktopConfig({
      serverName: "Zero To Shipped",
      mcpUrl: "https://zts.example.com/api/mcp",
      apiKey: "zts_live_999",
    });

    expect(cfg).toEqual({
      mcpServers: {
        "zero-to-shipped": {
          command: "npx",
          args: [
            "-y",
            "mcp-remote",
            "https://zts.example.com/api/mcp",
            "--header",
            "x-api-key:zts_live_999",
          ],
        },
      },
    });

    const oauthCfg = buildClaudeDesktopConfig({
      serverName: "ZTS",
      mcpUrl: "https://zts.example.com/api/mcp",
      oauth: true,
    });
    expect(oauthCfg.mcpServers.zts?.args).toEqual([
      "-y",
      "mcp-remote",
      "https://zts.example.com/api/mcp",
    ]);
    expect(formatClaudeDesktopConfig({ mcpUrl: "https://zts.example.com/api/mcp" })).toContain(
      "mcp-remote",
    );
  });

  it("builds default MCP/OAuth/REST/Scalar/OpenAPI endpoints and detects expiration", () => {
    const endpoints = buildDefaultEndpoints("https://app.example.com/");
    expect(endpoints.map((e) => e.url)).toEqual([
      "https://app.example.com/api/mcp",
      "https://app.example.com/.well-known/oauth-authorization-server",
      "https://app.example.com/api/rest",
      "https://app.example.com/api/docs",
      "https://app.example.com/api/openapi.json",
    ]);

    expect(slugifyServerName("   ")).toBe("mcp-server");
    const now = Date.parse("2026-12-06T12:00:00.000Z");
    expect(isApiKeyExpired("2026-12-05T00:00:00.000Z", now)).toBe(true);
    expect(isApiKeyExpired("2026-12-07T00:00:00.000Z", now)).toBe(false);
    expect(isApiKeyExpired(null, now)).toBe(false);
  });

  it("normalizes endpoint path joining across slash combinations and path prefixes", () => {
    expect(joinEndpointPath("https://app.example.com", "api/mcp")).toBe(
      "https://app.example.com/api/mcp",
    );
    expect(joinEndpointPath("https://app.example.com/", "/api/mcp")).toBe(
      "https://app.example.com/api/mcp",
    );
    expect(joinEndpointPath("https://app.example.com///", "///api/mcp")).toBe(
      "https://app.example.com/api/mcp",
    );
    expect(joinEndpointPath("https://app.example.com/", "")).toBe(
      "https://app.example.com",
    );
    expect(joinEndpointPath("https://app.example.com/subpath/", "api/mcp")).toBe(
      "https://app.example.com/subpath/api/mcp",
    );

    const customEndpoints = buildDefaultEndpoints(
      "https://app.example.com/tenant",
      {
        mcpPath: "api/mcp",
        oauthMetadataPath: ".well-known/oauth-authorization-server",
        restPath: "v1/rest",
        docsPath: "docs",
        openApiPath: "openapi.json",
      },
    );
    expect(customEndpoints.map((e) => e.url)).toEqual([
      "https://app.example.com/tenant/api/mcp",
      "https://app.example.com/tenant/.well-known/oauth-authorization-server",
      "https://app.example.com/tenant/v1/rest",
      "https://app.example.com/tenant/docs",
      "https://app.example.com/tenant/openapi.json",
    ]);
  });
});
