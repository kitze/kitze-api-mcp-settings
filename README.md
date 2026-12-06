# @kitze/api-mcp-settings

Framework-agnostic React 19 developer settings UI with zero runtime dependencies. Includes personal API keys management with one-time plaintext secret reveal, MCP / OAuth 2.1 / REST / OpenAPI / Scalar endpoint cards with copyable Cursor and Claude Desktop JSON configs, and a BYOK AI provider key vault.

## Features

- **Zero runtime dependencies:** Self-contained accessible modals, inline icons, dark-mode Tailwind classes, and `className` / `classNames` overrides.
- **API Keys Manager (`ApiKeysManager`):** List scoped API keys with masked previews, create dialog with scope checkboxes and expiration presets, one-time plaintext reveal modal with copy-to-clipboard and uncopied-dismiss safety guard, optional enable/disable toggle, and revoke confirmation.
- **MCP & API Endpoint Cards (`McpEndpointCards`):** Auto-generates or renders custom MCP, OAuth 2.1 discovery, REST, OpenAPI, and Scalar docs links with one-click copy and live-generated Cursor (`.cursor/mcp.json`) and Claude Desktop (`claude_desktop_config.json`) JSON snippets in both API Key and OAuth 2.1 modes.
- **BYOK AI Provider Vault (`AiProviderVault`):** Provider cards displaying masked `last4` badges, server-fallback state, capability pills (`chat`, `tools`, `vision`, `reasoning`), and save/rotate/remove modals.
- **Pure Config Builders (`@kitze/api-mcp-settings/core`):** RSC-safe helpers `buildCursorMcpConfig`, `buildClaudeDesktopConfig`, `maskApiKey`, and `buildDefaultEndpoints`.

## Install

```bash
pnpm add @kitze/api-mcp-settings
```

Peer dependencies: `react >= 19`, `react-dom >= 19`.

## Quick Start

### Next.js App Router

```tsx
"use client";

import { useRouter } from "next/navigation";
import {
  ApiMcpSettingsPanel,
  type AiProviderSummary,
  type ApiKeyRecord,
  type ApiKeysAdapter,
  type ProviderKeysAdapter,
} from "@kitze/api-mcp-settings";

export function DeveloperSettings({
  apiKeys,
  aiProviders,
}: {
  apiKeys: ApiKeyRecord[];
  aiProviders: AiProviderSummary[];
}) {
  const router = useRouter();

  const apiKeysAdapter: ApiKeysAdapter = {
    async createKey(input) {
      const res = await fetch("/api/settings/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Failed to create API key.");
      const data = await res.json();
      router.refresh();
      return data;
    },
    async revokeKey(id) {
      await fetch(`/api/settings/api-keys/${id}`, { method: "DELETE" });
      router.refresh();
    },
  };

  const providerKeysAdapter: ProviderKeysAdapter = {
    async saveKey(input) {
      const res = await fetch("/api/settings/ai-providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Failed to save provider key.");
      const data = await res.json();
      router.refresh();
      return data;
    },
    async removeKey(provider) {
      await fetch(`/api/settings/ai-providers/${provider}`, {
        method: "DELETE",
      });
      router.refresh();
    },
  };

  return (
    <ApiMcpSettingsPanel
      baseUrl="https://app.example.com"
      serverName="MyApp"
      apiKeys={apiKeys}
      apiKeysAdapter={apiKeysAdapter}
      aiProviders={aiProviders}
      providerKeysAdapter={providerKeysAdapter}
    />
  );
}
```

### TanStack Start

```tsx
import { useRouter } from "@tanstack/react-router";
import {
  ApiKeysManager,
  McpEndpointCards,
  type ApiKeyRecord,
  type ApiKeysAdapter,
} from "@kitze/api-mcp-settings";

export function ApiSettingsRoute({ apiKeys }: { apiKeys: ApiKeyRecord[] }) {
  const router = useRouter();

  const adapter: ApiKeysAdapter = {
    async createKey(input) {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const created = await res.json();
      await router.invalidate();
      return created;
    },
    async revokeKey(id) {
      await fetch(`/api/keys/${id}`, { method: "DELETE" });
      await router.invalidate();
    },
  };

  return (
    <div className="space-y-6">
      <McpEndpointCards baseUrl="https://app.example.com" serverName="MyApp" />
      <ApiKeysManager apiKeys={apiKeys} adapter={adapter} />
    </div>
  );
}
```

### Laravel (Go / Rust / PHP) + Inertia.js

```tsx
import { router } from "@inertiajs/react";
import {
  ApiMcpSettingsPanel,
  type AiProviderSummary,
  type ApiKeyRecord,
  type ApiKeysAdapter,
  type ProviderKeysAdapter,
} from "@kitze/api-mcp-settings";

export default function SettingsApiPage({
  appUrl,
  appName,
  apiKeys,
  aiProviders,
}: {
  appUrl: string;
  appName: string;
  apiKeys: ApiKeyRecord[];
  aiProviders: AiProviderSummary[];
}) {
  const apiKeysAdapter: ApiKeysAdapter = {
    async createKey(input) {
      const res = await fetch("/settings/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Failed to generate API key.");
      const data = await res.json();
      router.reload({ only: ["apiKeys"] });
      return data;
    },
    revokeKey: (id) =>
      new Promise((resolve, reject) => {
        router.delete(`/settings/api-keys/${id}`, {
          preserveScroll: true,
          onSuccess: () => resolve(),
          onError: () => reject(new Error("Could not revoke API key.")),
        });
      }),
  };

  const providerKeysAdapter: ProviderKeysAdapter = {
    async saveKey(input) {
      const res = await fetch("/settings/ai-providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      if (!res.ok) throw new Error("Failed to encrypt provider key.");
      const data = await res.json();
      router.reload({ only: ["aiProviders"] });
      return data;
    },
    removeKey: (provider) =>
      new Promise((resolve, reject) => {
        router.delete(`/settings/ai-providers/${provider}`, {
          preserveScroll: true,
          onSuccess: () => resolve(),
          onError: () => reject(new Error("Could not remove provider key.")),
        });
      }),
  };

  return (
    <ApiMcpSettingsPanel
      baseUrl={appUrl}
      serverName={appName}
      apiKeys={apiKeys}
      apiKeysAdapter={apiKeysAdapter}
      aiProviders={aiProviders}
      providerKeysAdapter={providerKeysAdapter}
    />
  );
}
```

## API Reference

### Components (`@kitze/api-mcp-settings` / `@kitze/api-mcp-settings/react`)

| Export | Description |
| --- | --- |
| `ApiKeysManager` | Full API key CRUD with scope & expiration selection, one-time plaintext reveal modal with uncopied-dismiss guard, and revoke confirmation. |
| `McpEndpointCards` | Copyable MCP, OAuth 2.1, REST, OpenAPI, and Scalar endpoint cards plus tabbed Cursor & Claude Desktop JSON configuration snippets. |
| `AiProviderVault` | BYOK AI provider vault displaying masked `last4` badges, capability pills, server fallback indicators, and save/rotate/remove modals. |
| `ApiMcpSettingsPanel` | Composed tabbed panel wiring newly created plaintext keys directly into `McpEndpointCards` alongside `AiProviderVault`. |

### Pure Core Utilities (`@kitze/api-mcp-settings/core`, RSC/Node safe)

| Export | Description |
| --- | --- |
| `buildCursorMcpConfig` / `formatCursorMcpConfig` | Generates `.cursor/mcp.json` configuration for API Key or OAuth 2.1 mode. |
| `buildClaudeDesktopConfig` / `formatClaudeDesktopConfig` | Generates `claude_desktop_config.json` using `npx -y mcp-remote`. |
| `maskApiKey` | Masks raw tokens or `{ start, last4 }` metadata safely. |
| `buildDefaultEndpoints` | Builds standard MCP, OAuth 2.1 discovery, REST, Scalar, and OpenAPI endpoint descriptors from a base URL. |
| `isApiKeyExpired` | Checks if an ISO `expiresAt` timestamp has passed. |

## License

MIT. See [LICENSE](LICENSE).
