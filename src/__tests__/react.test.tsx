import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  AiProviderVault,
  ApiKeysManager,
  ApiMcpSettingsPanel,
  McpEndpointCards,
  SettingsDialog,
  copyToClipboard,
  type AiProviderSummary,
  type ApiKeyRecord,
  type ApiKeysAdapter,
  type CreateApiKeyResult,
  type ProviderKeysAdapter,
  type SaveProviderKeyResult,
} from "../index";

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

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

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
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

  it("prevents dismissing the creation dialog while createKey is pending so the one-time secret is never lost", async () => {
    const deferred = createDeferred<CreateApiKeyResult>();
    const createKey = vi.fn().mockReturnValue(deferred.promise);
    const adapter: ApiKeysAdapter = {
      createKey,
      revokeKey: vi.fn().mockResolvedValue(undefined),
    };

    render(<ApiKeysManager apiKeys={INITIAL_KEYS} adapter={adapter} />);

    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    fireEvent.change(screen.getByLabelText("Key name"), {
      target: { value: "Pending Key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));

    const dialog = screen.getByRole("dialog");
    const cancelButton = within(dialog).getByRole("button", { name: "Cancel" }) as HTMLButtonElement;
    expect(cancelButton.disabled).toBe(true);

    // Attempt every dismissal path while pending
    fireEvent.click(cancelButton);
    const overlay = document.querySelector('[data-slot="settings-dialog-overlay"]')!;
    fireEvent.click(overlay);
    fireEvent.keyDown(document, { key: "Escape" });

    expect(screen.getByRole("dialog")).toBeTruthy();

    await act(async () => {
      deferred.resolve({
        record: {
          id: 9,
          name: "Pending Key",
          start: "zts_pend",
          enabled: true,
          scopes: ["read", "write", "mcp"],
          createdAt: "2026-12-06T10:00:00.000Z",
        },
        key: "zts_pend_secret_token",
      });
    });

    const secretInput = (await screen.findByLabelText(
      "Generated API key",
    )) as HTMLInputElement;
    expect(secretInput.value).toBe("zts_pend_secret_token");
  });

  it("preserves local mutations across unrelated rerenders with newly allocated identical prop arrays", async () => {
    const adapter: ApiKeysAdapter = {
      createKey: vi.fn().mockResolvedValue({
        record: {
          id: 2,
          name: "New Key",
          start: "zts_new2",
          enabled: true,
          scopes: ["read"],
          createdAt: "2026-12-06T10:00:00.000Z",
        },
        key: "zts_new2_secret",
      }),
      revokeKey: vi.fn().mockResolvedValue(undefined),
    };

    const { rerender } = render(
      <ApiKeysManager apiKeys={[...INITIAL_KEYS]} adapter={adapter} />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    fireEvent.change(screen.getByLabelText("Key name"), {
      target: { value: "New Key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));
    await screen.findByLabelText("Generated API key");

    // Parent rerenders with a fresh array instance carrying unchanged records
    rerender(<ApiKeysManager apiKeys={INITIAL_KEYS.map((k) => ({ ...k }))} adapter={adapter} />);
    expect(screen.getByText("New Key")).toBeTruthy();

    // When parent supplies genuinely updated records, sync applies
    rerender(
      <ApiKeysManager
        apiKeys={[
          ...INITIAL_KEYS,
          {
            id: 3,
            name: "Synced From Server",
            start: "zts_srv3",
            enabled: true,
            scopes: ["read"],
            createdAt: "2026-12-07T10:00:00.000Z",
          },
        ]}
        adapter={adapter}
      />,
    );
    expect(screen.getByText("Synced From Server")).toBeTruthy();
  });

  it("resolves expiration selection to an available option when defaultExpirationDays is omitted or unavailable", async () => {
    const createKey = vi.fn().mockResolvedValue({
      record: {
        id: 5,
        name: "Short Key",
        start: "zts_shrt",
        enabled: true,
        scopes: ["read"],
        createdAt: "2026-12-06T10:00:00.000Z",
      },
      key: "zts_shrt_secret",
    });
    const adapter: ApiKeysAdapter = {
      createKey,
      revokeKey: vi.fn().mockResolvedValue(undefined),
    };
    const customOptions = [
      { label: "7 days", days: 7 },
      { label: "30 days", days: 30 },
    ];

    const { rerender } = render(
      <ApiKeysManager
        apiKeys={[]}
        adapter={adapter}
        expirationOptions={customOptions}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    const select = screen.getByLabelText("Expiration") as HTMLSelectElement;
    expect(select.value).toBe("7");

    fireEvent.change(screen.getByLabelText("Key name"), {
      target: { value: "Short Key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));

    await waitFor(() => {
      expect(createKey).toHaveBeenCalledWith(
        expect.objectContaining({ expiresInDays: 7 }),
      );
    });

    // Also test unavailable numeric default and dynamic option update
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Anyway" }));

    rerender(
      <ApiKeysManager
        apiKeys={[]}
        adapter={adapter}
        expirationOptions={customOptions}
        defaultExpirationDays={90}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    expect((screen.getByLabelText("Expiration") as HTMLSelectElement).value).toBe("7");

    rerender(
      <ApiKeysManager
        apiKeys={[]}
        adapter={adapter}
        expirationOptions={[{ label: "30 days", days: 30 }]}
        defaultExpirationDays={90}
      />,
    );
    expect((screen.getByLabelText("Expiration") as HTMLSelectElement).value).toBe("30");
  });

  it("isolates throwing and rejecting observer callbacks from committed mutations", async () => {
    const createKey = vi.fn().mockResolvedValue({
      record: {
        id: 11,
        name: "Callback Key",
        start: "zts_cb11",
        enabled: true,
        scopes: ["read"],
        createdAt: "2026-12-06T10:00:00.000Z",
      },
      key: "zts_cb11_secret",
    });
    const revokeKey = vi.fn().mockResolvedValue(undefined);
    const adapter: ApiKeysAdapter = { createKey, revokeKey };

    render(
      <ApiKeysManager
        apiKeys={INITIAL_KEYS}
        adapter={adapter}
        onKeyCreated={() => {
          throw new Error("observer boom");
        }}
        onKeyRevoked={() => Promise.reject(new Error("async observer boom")) as unknown as void}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    fireEvent.change(screen.getByLabelText("Key name"), {
      target: { value: "Callback Key" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));

    expect(await screen.findByLabelText("Generated API key")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(createKey).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Anyway" }));

    fireEvent.click(screen.getByLabelText("Revoke Production CI"));
    fireEvent.click(screen.getByRole("button", { name: "Revoke Key" }));

    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.queryByText("Production CI")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("distinguishes numeric and string IDs strictly and supports concurrent toggles on independent keys", async () => {
    const toggleDeferredNum = createDeferred<void>();
    const toggleDeferredStr = createDeferred<void>();
    const toggleKey = vi.fn().mockImplementation((id: string | number) => {
      return typeof id === "number"
        ? toggleDeferredNum.promise
        : toggleDeferredStr.promise;
    });
    const revokeKey = vi.fn().mockResolvedValue(undefined);

    const mixedKeys: ApiKeyRecord[] = [
      {
        id: 1,
        name: "Numeric Key",
        start: "zts_num1",
        enabled: true,
        scopes: ["read"],
        createdAt: "2026-12-01T10:00:00.000Z",
      },
      {
        id: "1",
        name: "String Key",
        start: "zts_str1",
        enabled: true,
        scopes: ["read"],
        createdAt: "2026-12-02T10:00:00.000Z",
      },
    ];

    render(
      <ApiKeysManager
        apiKeys={mixedKeys}
        adapter={{
          createKey: vi.fn(),
          revokeKey,
          toggleKey,
        }}
      />,
    );

    const rows = document.querySelectorAll('[data-slot="api-key-item"]');
    expect(rows).toHaveLength(2);
    const numToggleBtn = within(rows[0] as HTMLElement).getByRole("button", {
      name: "Disable",
    }) as HTMLButtonElement;
    const strToggleBtn = within(rows[1] as HTMLElement).getByRole("button", {
      name: "Disable",
    }) as HTMLButtonElement;

    fireEvent.click(numToggleBtn);
    expect(numToggleBtn.disabled).toBe(true);
    expect(strToggleBtn.disabled).toBe(false);

    // Clicking the other enabled toggle button executes concurrently
    fireEvent.click(strToggleBtn);
    expect(strToggleBtn.disabled).toBe(true);
    expect(toggleKey).toHaveBeenCalledWith(1, false);
    expect(toggleKey).toHaveBeenCalledWith("1", false);

    await act(async () => {
      toggleDeferredNum.resolve(undefined);
    });
    expect(within(rows[0] as HTMLElement).getByText("Disabled")).toBeTruthy();
    expect(within(rows[1] as HTMLElement).getByText("Active")).toBeTruthy();

    await act(async () => {
      toggleDeferredStr.resolve(undefined);
    });
    expect(within(rows[1] as HTMLElement).getByText("Disabled")).toBeTruthy();

    // Revoking numeric 1 leaves string "1" intact
    fireEvent.click(screen.getByLabelText("Revoke Numeric Key"));
    fireEvent.click(screen.getByRole("button", { name: "Revoke Key" }));
    await waitFor(() => {
      expect(revokeKey).toHaveBeenCalledWith(1);
    });
    expect(screen.queryByText("Numeric Key")).toBeNull();
    expect(screen.getByText("String Key")).toBeTruthy();
  });

  it("renders create, copy-secret, and revoke errors inside the active modal dialog", async () => {
    writeTextMock.mockRejectedValue(new Error("Clipboard denied"));
    const originalExecCommand = document.execCommand;
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: vi.fn().mockImplementation(() => {
        throw new Error("execCommand unavailable");
      }),
    });

    try {
      const createKey = vi
        .fn()
        .mockRejectedValueOnce(new Error("Quota exceeded"))
        .mockResolvedValueOnce({
          record: {
            id: 22,
            name: "Retry Key",
            start: "zts_ret2",
            enabled: true,
            scopes: ["read"],
            createdAt: "2026-12-06T10:00:00.000Z",
          },
          key: "zts_ret2_secret",
        });
      const revokeKey = vi.fn().mockRejectedValue(new Error("Revoke failed"));

      render(
        <ApiKeysManager
          apiKeys={INITIAL_KEYS}
          adapter={{ createKey, revokeKey }}
        />,
      );

      fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
      fireEvent.change(screen.getByLabelText("Key name"), {
        target: { value: "Retry Key" },
      });
      fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));

      const createDialog = screen.getByRole("dialog");
      expect(
        (await within(createDialog).findByRole("alert")).textContent,
      ).toContain("Quota exceeded");

      // Form remains usable after error
      fireEvent.click(within(createDialog).getByRole("button", { name: "Generate Key" }));
      await within(createDialog).findByLabelText("Generated API key");

      // Clipboard failure inside reveal dialog surfaces an alert
      fireEvent.click(within(createDialog).getByRole("button", { name: "Copy" }));
      expect(
        (await within(createDialog).findByRole("alert")).textContent,
      ).toMatch(/Could not copy API key/i);

      fireEvent.click(within(createDialog).getByRole("button", { name: "Done" }));
      fireEvent.click(within(createDialog).getByRole("button", { name: "Close Anyway" }));

      // Revoke failure renders alert inside revoke dialog
      fireEvent.click(screen.getByLabelText("Revoke Production CI"));
      const revokeDialog = screen.getByRole("dialog");
      fireEvent.click(within(revokeDialog).getByRole("button", { name: "Revoke Key" }));
      expect(
        (await within(revokeDialog).findByRole("alert")).textContent,
      ).toContain("Revoke failed");
    } finally {
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: originalExecCommand,
      });
    }
  });

  it("updates expiration status and hides toggle controls automatically when time passes", () => {
    vi.useFakeTimers();
    const baseTime = Date.parse("2026-12-06T12:00:00.000Z");
    vi.setSystemTime(baseTime);

    const expiringKey: ApiKeyRecord = {
      id: 42,
      name: "Ephemeral Key",
      start: "zts_eph4",
      enabled: true,
      scopes: ["read"],
      expiresAt: new Date(baseTime + 5_000).toISOString(),
      createdAt: "2026-12-06T10:00:00.000Z",
    };

    render(
      <ApiKeysManager
        apiKeys={[expiringKey]}
        adapter={{
          createKey: vi.fn(),
          revokeKey: vi.fn(),
          toggleKey: vi.fn().mockResolvedValue(undefined),
        }}
      />,
    );

    expect(screen.getByText("Active")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Disable" })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(5_000);
    });

    expect(screen.getByText("Expired")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Disable" })).toBeNull();
  });

  it("hydrates deterministically without mismatches across server and client environments", () => {
    const keyWithDates: ApiKeyRecord = {
      id: 7,
      name: "SSR Key",
      start: "zts_ssr7",
      enabled: true,
      scopes: ["read"],
      requestCount: 1234567,
      expiresAt: "2026-12-31T23:30:00.000Z",
      createdAt: "2026-12-01T10:00:00.000Z",
    };
    const adapter: ApiKeysAdapter = {
      createKey: vi.fn(),
      revokeKey: vi.fn(),
    };

    const html = renderToString(
      <ApiKeysManager apiKeys={[keyWithDates]} adapter={adapter} />,
    );
    expect(html).toContain("1,234,567");
    expect(html).toContain("Dec 31, 2026");

    const container = document.createElement("div");
    container.innerHTML = html;
    document.body.appendChild(container);

    const recoverableErrors: unknown[] = [];
    let root: ReturnType<typeof hydrateRoot> | null = null;
    try {
      act(() => {
        root = hydrateRoot(
          container,
          <ApiKeysManager apiKeys={[keyWithDates]} adapter={adapter} />,
          {
            onRecoverableError: (error) => {
              recoverableErrors.push(error);
            },
          },
        );
      });
      expect(recoverableErrors).toEqual([]);
    } finally {
      act(() => {
        root?.unmount();
      });
      container.remove();
    }
  });

  it("generates unique form IDs when multiple ApiKeysManager instances open dialogs simultaneously", () => {
    const adapter: ApiKeysAdapter = {
      createKey: vi.fn(),
      revokeKey: vi.fn(),
    };

    render(
      <>
        <ApiKeysManager apiKeys={[]} adapter={adapter} title="Manager A" />
        <ApiKeysManager apiKeys={[]} adapter={adapter} title="Manager B" />
      </>,
    );

    const triggers = screen.getAllByRole("button", { name: /Create API Key/i });
    fireEvent.click(triggers[0]!);
    fireEvent.click(triggers[1]!);

    const nameInputs = screen.getAllByLabelText("Key name");
    const expirationSelects = screen.getAllByLabelText("Expiration");
    expect(nameInputs).toHaveLength(2);
    expect(nameInputs[0]!.id).not.toBe(nameInputs[1]!.id);
    expect(expirationSelects[0]!.id).not.toBe(expirationSelects[1]!.id);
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

  it("honors an explicit empty endpoints array and joins custom paths cleanly", () => {
    render(
      <McpEndpointCards
        baseUrl="https://demo.example.com"
        endpoints={[]}
        endpointPaths={{ mcpPath: "custom/mcp" }}
      />,
    );

    expect(document.querySelectorAll('[data-slot="mcp-endpoint-card"]')).toHaveLength(0);
    expect(screen.getByText(/https:\/\/demo\.example\.com\/custom\/mcp/)).toBeTruthy();
  });

  it("resets copy confirmation when switching variants, replaces overlapping timers, and reports clipboard failures", async () => {
    vi.useFakeTimers();

    render(
      <McpEndpointCards
        baseUrl="https://demo.example.com"
        serverName="Kitze Demo"
        apiKey="zts_live_token"
      />,
    );

    // Copy Cursor snippet
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy JSON/i }));
    });
    expect(screen.getByRole("button", { name: /Copied/i })).toBeTruthy();

    // Switching to Claude Desktop resets "Copied" because clipboard has the prior snippet
    fireEvent.click(screen.getByRole("tab", { name: "Claude Desktop" }));
    expect(screen.getByRole("button", { name: /Copy JSON/i })).toBeTruthy();

    // Consecutive copies: first timer must not prematurely clear the second confirmation
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copy JSON/i }));
    });
    expect(screen.getByRole("button", { name: /Copied/i })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Copied/i }));
    });

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    // 1000ms after second copy (< 1800ms) -> must still show Copied!
    expect(screen.getByRole("button", { name: /Copied/i })).toBeTruthy();

    act(() => {
      vi.advanceTimersByTime(900);
    });
    expect(screen.getByRole("button", { name: /Copy JSON/i })).toBeTruthy();

    // Complete clipboard failure surfaces an accessible alert
    writeTextMock.mockRejectedValue(new Error("No permission"));
    const originalExecCommand = document.execCommand;
    Object.defineProperty(document, "execCommand", {
      configurable: true,
      value: vi.fn().mockReturnValue(false),
    });
    try {
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Copy JSON/i }));
      });
      expect(screen.getByRole("alert").textContent).toMatch(/Could not copy/i);
    } finally {
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: originalExecCommand,
      });
    }
  });
});

describe("primitives (copyToClipboard & SettingsDialog)", () => {
  it("cleans up fallback textarea when execCommand throws or is missing", async () => {
    writeTextMock.mockRejectedValue(new Error("Clipboard denied"));
    const originalExecCommand = document.execCommand;

    try {
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: vi.fn().mockImplementation(() => {
          throw new Error("execCommand exploded");
        }),
      });
      expect(await copyToClipboard("secret-1")).toBe(false);
      expect(document.querySelectorAll("textarea")).toHaveLength(0);

      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: undefined,
      });
      expect(await copyToClipboard("secret-2")).toBe(false);
      expect(document.querySelectorAll("textarea")).toHaveLength(0);
    } finally {
      Object.defineProperty(document, "execCommand", {
        configurable: true,
        value: originalExecCommand,
      });
    }
  });

  it("enforces modal focus entry, Tab containment, focus restoration, stacked Escape order, and scrollable height", () => {
    const onCloseOuter = vi.fn();
    const onCloseInner = vi.fn();

    const { rerender } = render(
      <div>
        <button type="button">Trigger</button>
        <SettingsDialog open={false} onOpenChange={onCloseOuter} title="Outer">
          <button type="button">Outer First</button>
          <button type="button">Outer Last</button>
        </SettingsDialog>
      </div>,
    );

    const trigger = screen.getByRole("button", { name: "Trigger" });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    rerender(
      <div>
        <button type="button">Trigger</button>
        <SettingsDialog open={true} onOpenChange={onCloseOuter} title="Outer">
          <button type="button">Outer First</button>
          <button type="button">Outer Last</button>
        </SettingsDialog>
      </div>,
    );

    const outerDialog = screen.getByRole("dialog");
    expect(outerDialog.className).toContain("max-h-[calc(100dvh-2rem)]");
    expect(outerDialog.className).toContain("overflow-y-auto");

    const outerFirst = screen.getByRole("button", { name: "Outer First" });
    const outerLast = screen.getByRole("button", { name: "Outer Last" });
    expect(document.activeElement).toBe(outerFirst);

    // Shift+Tab wraps from first to last
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(outerLast);

    // Forward Tab wraps from last to first
    fireEvent.keyDown(document, { key: "Tab" });
    expect(document.activeElement).toBe(outerFirst);

    // Stacked inner dialog: Escape closes ONLY the topmost dialog
    rerender(
      <div>
        <button type="button">Trigger</button>
        <SettingsDialog open={true} onOpenChange={onCloseOuter} title="Outer">
          <button type="button">Outer First</button>
          <button type="button">Outer Last</button>
        </SettingsDialog>
        <SettingsDialog open={true} onOpenChange={onCloseInner} title="Inner">
          <button type="button">Inner Only</button>
        </SettingsDialog>
      </div>,
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onCloseInner).toHaveBeenCalledWith(false);
    expect(onCloseOuter).not.toHaveBeenCalled();

    // Closing dialogs restores focus to Trigger
    rerender(
      <div>
        <button type="button">Trigger</button>
        <SettingsDialog open={false} onOpenChange={onCloseOuter} title="Outer">
          <button type="button">Outer First</button>
          <button type="button">Outer Last</button>
        </SettingsDialog>
      </div>,
    );
    expect(document.activeElement).toBe(trigger);
  });
});

describe("AiProviderVault & ApiMcpSettingsPanel", () => {
  it("saves, rotates, and removes BYOK AI provider keys while updating fallback badges accurately", async () => {
    const saveKey = vi
      .fn()
      .mockResolvedValueOnce({ provider: "anthropic", last4: "77zz" })
      .mockResolvedValueOnce({ provider: "anthropic", last4: "88aa" });
    const removeKey = vi.fn().mockResolvedValue(undefined);
    const adapter: ProviderKeysAdapter = { saveKey, removeKey };

    render(
      <AiProviderVault providers={INITIAL_PROVIDERS} adapter={adapter} />,
    );

    expect(screen.getByText("••••9a1f")).toBeTruthy();
    expect(screen.getByText("Server Fallback Active")).toBeTruthy();
    expect(screen.getByText("reasoning")).toBeTruthy();

    // Add key for Anthropic (had server fallback active)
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
    // Server Fallback Active badge must not contradict personal BYOK state
    expect(screen.queryByText("Server Fallback Active")).toBeNull();

    // Rotate Anthropic key
    fireEvent.click(screen.getByLabelText("Rotate Anthropic key"));
    fireEvent.change(screen.getByLabelText("API Key"), {
      target: { value: "sk-ant-api03-rotated-88aa" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Save Encrypted Key" }),
    );
    expect(await screen.findByText("••••88aa")).toBeTruthy();

    // Remove Anthropic key -> Server Fallback Active reappears
    fireEvent.click(screen.getByLabelText("Remove Anthropic key"));
    fireEvent.click(screen.getByRole("button", { name: "Remove Key" }));
    await waitFor(() => {
      expect(removeKey).toHaveBeenCalledWith("anthropic");
    });
    expect(screen.queryByText("••••88aa")).toBeNull();
    expect(screen.getByText("Server Fallback Active")).toBeTruthy();
  });

  it("blocks dismissing pending provider save/remove dialogs, surfaces dialog errors, and isolates throwing observers", async () => {
    const saveDeferred = createDeferred<SaveProviderKeyResult>();
    const saveKey = vi
      .fn()
      .mockRejectedValueOnce(new Error("Invalid provider key"))
      .mockReturnValueOnce(saveDeferred.promise);
    const removeKey = vi
      .fn()
      .mockRejectedValueOnce(new Error("Cannot delete"))
      .mockResolvedValueOnce(undefined);

    render(
      <AiProviderVault
        providers={INITIAL_PROVIDERS}
        adapter={{ saveKey, removeKey }}
        onProviderSaved={() => {
          throw new Error("saved observer boom");
        }}
        onProviderRemoved={() =>
          Promise.reject(new Error("removed observer boom")) as unknown as void
        }
      />,
    );

    // Rejected save shows error inside dialog
    fireEvent.click(screen.getByLabelText("Add Anthropic key"));
    const saveDialog = screen.getByRole("dialog");
    fireEvent.change(within(saveDialog).getByLabelText("API Key"), {
      target: { value: "sk-ant-bad" },
    });
    fireEvent.click(
      within(saveDialog).getByRole("button", { name: "Save Encrypted Key" }),
    );
    expect(
      (await within(saveDialog).findByRole("alert")).textContent,
    ).toContain("Invalid provider key");

    // Retry with deferred promise: dialog cannot be dismissed while pending
    fireEvent.click(
      within(saveDialog).getByRole("button", { name: "Save Encrypted Key" }),
    );
    const cancelBtn = within(saveDialog).getByRole("button", {
      name: "Cancel",
    }) as HTMLButtonElement;
    expect(cancelBtn.disabled).toBe(true);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeTruthy();

    await act(async () => {
      saveDeferred.resolve({ provider: "anthropic", last4: "99xx" });
    });

    // Even with throwing onProviderSaved, dialog closes and key updates cleanly
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByText("••••99xx")).toBeTruthy();

    // Rejected remove shows error inside remove dialog, then retry succeeds even with rejecting observer
    fireEvent.click(screen.getByLabelText("Remove OpenAI key"));
    const removeDialog = screen.getByRole("dialog");
    fireEvent.click(
      within(removeDialog).getByRole("button", { name: "Remove Key" }),
    );
    expect(
      (await within(removeDialog).findByRole("alert")).textContent,
    ).toContain("Cannot delete");

    fireEvent.click(
      within(removeDialog).getByRole("button", { name: "Remove Key" }),
    );
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(screen.queryByText("••••9a1f")).toBeNull();
  });

  it("generates unique input IDs across multiple AiProviderVault instances", () => {
    const adapter: ProviderKeysAdapter = {
      saveKey: vi.fn(),
      removeKey: vi.fn(),
    };

    render(
      <>
        <AiProviderVault providers={INITIAL_PROVIDERS} adapter={adapter} />
        <AiProviderVault providers={INITIAL_PROVIDERS} adapter={adapter} />
      </>,
    );

    const addButtons = screen.getAllByLabelText("Add Anthropic key");
    fireEvent.click(addButtons[0]!);
    fireEvent.click(addButtons[1]!);

    const keyInputs = screen.getAllByLabelText("API Key");
    expect(keyInputs).toHaveLength(2);
    expect(keyInputs[0]!.id).not.toBe(keyInputs[1]!.id);
  });

  it("persists API key and provider mutations across tab round-trips, updates tab counters, and pipes new key into MCP snippet", async () => {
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
      toggleKey: vi.fn().mockResolvedValue(undefined),
    };
    const providerKeysAdapter: ProviderKeysAdapter = {
      saveKey: vi
        .fn()
        .mockResolvedValue({ provider: "anthropic", last4: "44bb" }),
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

    const apiTab = screen.getByRole("tab", { name: /API & MCP/i });
    const providersTab = screen.getByRole("tab", { name: /AI Providers/i });
    expect(apiTab.textContent).toContain("1");
    expect(providersTab.textContent).toContain("1/2");

    // Create a new API key -> piped into MCP snippet & increments tab badge
    fireEvent.click(screen.getByRole("button", { name: /Create API Key/i }));
    fireEvent.change(screen.getByLabelText("Key name"), {
      target: { value: "Local Cursor" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Generate Key" }));
    await screen.findByLabelText("Generated API key");
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: "Close Anyway" }));

    expect(apiTab.textContent).toContain("2");
    expect(screen.getByText(/"x-api-key": "zts_loc9_live_key_value"/)).toBeTruthy();

    // Switch to AI Providers tab, configure Anthropic, verify counter updates to 2/2
    fireEvent.click(providersTab);
    expect(screen.getByText("BYOK AI Providers")).toBeTruthy();
    fireEvent.click(screen.getByLabelText("Add Anthropic key"));
    fireEvent.change(screen.getByLabelText("API Key"), {
      target: { value: "sk-ant-44bb" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save Encrypted Key" }));
    expect(await screen.findByText("••••44bb")).toBeTruthy();
    expect(providersTab.textContent).toContain("2/2");

    // Switch back to API & MCP tab -> created key and MCP snippet are still intact
    fireEvent.click(apiTab);
    expect(screen.getByText("Local Cursor")).toBeTruthy();
    expect(screen.getByText(/"x-api-key": "zts_loc9_live_key_value"/)).toBeTruthy();

    // Switch back to AI Providers tab -> Anthropic BYOK key is still intact
    fireEvent.click(providersTab);
    expect(screen.getByText("••••44bb")).toBeTruthy();

    // Return to API & MCP and revoke the newly created key -> snippet clears & counter drops to 1
    fireEvent.click(apiTab);
    fireEvent.click(screen.getByLabelText("Revoke Local Cursor"));
    fireEvent.click(screen.getByRole("button", { name: "Revoke Key" }));
    await waitFor(() => {
      expect(screen.queryByText("Local Cursor")).toBeNull();
    });
    expect(apiTab.textContent).toContain("1");
    expect(screen.queryByText(/zts_loc9_live_key_value/)).toBeNull();
  });
});
