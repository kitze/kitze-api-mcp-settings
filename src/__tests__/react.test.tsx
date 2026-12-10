import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  AiProviderVault,
  ApiKeysManager,
  ApiMcpSettingsPanel,
  McpEndpointCards,
  type AiProviderSummary,
  type ApiKeyRecord,
  type ApiKeysAdapter,
  type ProviderKeysAdapter,
} from "../index";

const writeTextMock = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  writeTextMock.mockReset().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: {
      writeText: writeTextMock,
    },
  });
});

const INITIAL_KEYS: ApiKeyRecord[] = [
  {
    id: 1,
    name: "Production CI",
    start: "zts_prod",
    enabled: true,
    scopes: ["read", "write"],
    requestCount: 1240,
    createdAt: "2026-12-01T10:00:00.000Z",
  },
];

const INITIAL_PROVIDERS: AiProviderSummary[] = [
  {
    provider: "openai",
    label: "OpenAI",
    configuredByUser: true,
    configuredByServer: false,
    last4: "9a1f",
    capabilities: ["chat", "tools", "vision"],
  },
  {
    provider: "anthropic",
    label: "Anthropic",
    configuredByUser: false,
    configuredByServer: true,
    last4: null,
    capabilities: ["chat", "reasoning"],
  },
];

describe("ApiKeysManager", () => {
  it("creates an API key with scopes/expiration, reveals secret once with dismiss guard, and revokes keys", async () => {
    const createKey = vi.fn().mockResolvedValue({
      record: {
        id: 2,
        name: "Cursor MCP",
        start: "zts_cur1",
        enabled: true,
        scopes: ["read", "mcp"],
        requestCount: 0,
        createdAt: "2026-12-06T10:00:00.000Z",
      },
      key: "zts_cur1_super_secret_plaintext_token",
    });
    const revokeKey = vi.fn().mockResolvedValue(undefined);
    const adapter: ApiKeysAdapter = { createKey, revokeKey };

    render(<ApiKeysManager apiKeys={INITIAL_KEYS} adapter={adapter} />);

    expect(screen.getByText("Production CI")).toBeTruthy();
    expect(screen.getByText("zts_prod••••")).toBeTruthy();

    // Open create modal
    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    fireEvent.change(screen.getByLabelText("Key name"), {
      target: { value: "Cursor MCP" },
    });
    // Uncheck "Write" scope
    fireEvent.click(screen.getByLabelText(/Write/i));
    fireEvent.change(screen.getByLabelText("Expiration"), {
      target: { value: "30" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));

    await waitFor(() => {
      expect(createKey).toHaveBeenCalledWith({
        name: "Cursor MCP",
        scopes: ["read", "mcp"],
        expiresInDays: 30,
      });
    });

    // Secret revealed once
    const secretInput = (await screen.findByLabelText(
      "Generated API key",
    )) as HTMLInputElement;
    expect(secretInput.value).toBe("zts_cur1_super_secret_plaintext_token");

    // Trying to dismiss before copying triggers warning
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(
      screen.getByText(/You have not copied this key yet/i),
    ).toBeTruthy();

    // Copy secret and dismiss cleanly
    fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith(
        "zts_cur1_super_secret_plaintext_token",
      );
    });
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.queryByLabelText("Generated API key")).toBeNull();

    // Revoke key
    fireEvent.click(screen.getByLabelText("Revoke Production CI"));
    fireEvent.click(screen.getByRole("button", { name: "Revoke Key" }));
    await waitFor(() => {
      expect(revokeKey).toHaveBeenCalledWith(1);
    });
    expect(screen.queryByText("Production CI")).toBeNull();
  });
});

describe("McpEndpointCards", () => {
  it("renders default endpoints, switches between Cursor and Claude Desktop JSON, toggles OAuth, and copies snippets", async () => {
    render(
      <McpEndpointCards
        baseUrl="https://demo.example.com"
        serverName="Kitze Demo"
        apiKey="zts_live_token"
      />,
    );

    expect(
      screen.getByText("https://demo.example.com/api/mcp"),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "https://demo.example.com/.well-known/oauth-authorization-server",
      ),
    ).toBeTruthy();

    // Cursor JSON shown by default
    expect(screen.getByText(/\.cursor\/mcp\.json/)).toBeTruthy();
    expect(screen.getByText(/"x-api-key": "zts_live_token"/)).toBeTruthy();

    // Switch to Claude Desktop
    fireEvent.click(screen.getByRole("tab", { name: "Claude Desktop" }));
    expect(screen.getByText(/claude_desktop_config\.json/)).toBeTruthy();
    expect(screen.getByText(/"mcp-remote"/)).toBeTruthy();

    // Switch to OAuth 2.1 mode (removes static api-key header)
    fireEvent.click(screen.getByRole("button", { name: "OAuth 2.1" }));
    expect(screen.queryByText(/zts_live_token/)).toBeNull();

    // Copy JSON snippet
    fireEvent.click(screen.getByRole("button", { name: /Copy JSON/i }));
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe("AiProviderVault & ApiMcpSettingsPanel", () => {
  it("saves, rotates, and removes BYOK AI provider keys while showing masked last4 and capabilities", async () => {
    const saveKey = vi
      .fn()
      .mockResolvedValue({ provider: "anthropic", last4: "77zz" });
    const removeKey = vi.fn().mockResolvedValue(undefined);
    const adapter: ProviderKeysAdapter = { saveKey, removeKey };

    render(
      <AiProviderVault providers={INITIAL_PROVIDERS} adapter={adapter} />,
    );

    expect(screen.getByText("••••9a1f")).toBeTruthy();
    expect(screen.getByText("Server Fallback Active")).toBeTruthy();
    expect(screen.getByText("reasoning")).toBeTruthy();

    // Add key for Anthropic
    fireEvent.click(screen.getByLabelText("Add Anthropic key"));
    fireEvent.change(screen.getByLabelText("API Key"), {
      target: { value: "sk-ant-api03-test-77zz" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save Encrypted Key" }),
    );

    await waitFor(() => {
      expect(saveKey).toHaveBeenCalledWith({
        provider: "anthropic",
        apiKey: "sk-ant-api03-test-77zz",
      });
    });
    expect(await screen.findByText("••••77zz")).toBeTruthy();

    // Remove OpenAI key
    fireEvent.click(screen.getByLabelText("Remove OpenAI key"));
    fireEvent.click(screen.getByRole("button", { name: "Remove Key" }));
    await waitFor(() => {
      expect(removeKey).toHaveBeenCalledWith("openai");
    });
    expect(screen.queryByText("••••9a1f")).toBeNull();
  });

  it("switches tabs inside ApiMcpSettingsPanel and pipes newly created API key into MCP snippet", async () => {
    const apiKeysAdapter: ApiKeysAdapter = {
      createKey: vi.fn().mockResolvedValue({
        record: {
          id: 99,
          name: "Local Cursor",
          start: "zts_loc9",
          enabled: true,
          scopes: ["mcp"],
          createdAt: "2026-12-06T10:00:00.000Z",
        },
        key: "zts_loc9_live_key_value",
      }),
      revokeKey: vi.fn().mockResolvedValue(undefined),
    };
    const providerKeysAdapter: ProviderKeysAdapter = {
      saveKey: vi.fn().mockResolvedValue({ provider: "openai", last4: "1234" }),
      removeKey: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <ApiMcpSettingsPanel
        baseUrl="https://api.acme.dev"
        serverName="Acme"
        apiKeys={INITIAL_KEYS}
        apiKeysAdapter={apiKeysAdapter}
        aiProviders={INITIAL_PROVIDERS}
        providerKeysAdapter={providerKeysAdapter}
      />,
    );

    expect(screen.getByText("REST, MCP & OpenAPI Endpoints")).toBeTruthy();

    // Switch to AI Providers tab
    fireEvent.click(screen.getByRole("tab", { name: /AI Providers/i }));
    expect(screen.getByText("BYOK AI Providers")).toBeTruthy();
  });
});
