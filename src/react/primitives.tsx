import * as React from "react";

import type { AiProviderSummary, ApiKeyRecord } from "../core/types";

export function cx(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(" ");
}

function areStringArraysEqual(
  a: readonly string[] | undefined,
  b: readonly string[] | undefined,
): boolean {
  if (a === b) {
    return true;
  }
  if (!a || !b || a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) {
      return false;
    }
  }
  return true;
}

export function areApiKeysEqual(
  a: readonly ApiKeyRecord[],
  b: readonly ApiKeyRecord[],
): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i]!;
    const right = b[i]!;
    if (
      left.id !== right.id ||
      left.name !== right.name ||
      left.prefix !== right.prefix ||
      left.start !== right.start ||
      left.last4 !== right.last4 ||
      left.enabled !== right.enabled ||
      left.requestCount !== right.requestCount ||
      left.lastUsedAt !== right.lastUsedAt ||
      left.expiresAt !== right.expiresAt ||
      left.createdAt !== right.createdAt ||
      !areStringArraysEqual(left.scopes, right.scopes)
    ) {
      return false;
    }
  }
  return true;
}

export function areProvidersEqual(
  a: readonly AiProviderSummary[],
  b: readonly AiProviderSummary[],
): boolean {
  if (a === b) {
    return true;
  }
  if (a.length !== b.length) {
    return false;
  }
  for (let i = 0; i < a.length; i += 1) {
    const left = a[i]!;
    const right = b[i]!;
    if (
      left.provider !== right.provider ||
      left.label !== right.label ||
      left.configuredByUser !== right.configuredByUser ||
      left.configuredByServer !== right.configuredByServer ||
      left.last4 !== right.last4 ||
      left.updatedAt !== right.updatedAt ||
      left.docsUrl !== right.docsUrl ||
      left.placeholder !== right.placeholder ||
      left.description !== right.description ||
      !areStringArraysEqual(left.capabilities, right.capabilities)
    ) {
      return false;
    }
  }
  return true;
}

export function invokeObserver(fn: (() => unknown) | undefined): void {
  if (!fn) {
    return;
  }
  try {
    const result = fn();
    if (
      result !== null &&
      (typeof result === "object" || typeof result === "function") &&
      "then" in result &&
      typeof (result as PromiseLike<unknown>).then === "function"
    ) {
      void Promise.resolve(result).catch(() => {
        // Ignore observer promise rejections so they never become unhandled rejections
        // or retroactively fail an already-committed mutation.
      });
    }
  } catch {
    // Ignore synchronous observer errors so committed UI state and dialog cleanup succeed.
  }
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to execCommand fallback.
    }
  }

  if (typeof document !== "undefined" && document.body) {
    const textarea = document.createElement("textarea");
    try {
      textarea.value = text;
      textarea.readOnly = true;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      return typeof document.execCommand === "function"
        ? document.execCommand("copy")
        : false;
    } catch {
      return false;
    } finally {
      textarea.remove();
    }
  }

  return false;
}

const openDialogStack: string[] = [];

const FOCUSABLE_SELECTOR = [
  "a[href]",
  "area[href]",
  "button:not([disabled])",
  'input:not([disabled]):not([type="hidden"])',
  "select:not([disabled])",
  "textarea:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR),
  ).filter((element) => element.getAttribute("aria-hidden") !== "true");
}

export interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  closeOnOverlayClick?: boolean;
  closeOnEscape?: boolean;
  className?: string;
}

export function SettingsDialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  closeOnOverlayClick = true,
  closeOnEscape = true,
  className,
}: SettingsDialogProps): React.ReactElement | null {
  const titleId = React.useId();
  const dialogId = React.useId();
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const onOpenChangeRef = React.useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  const closeOnEscapeRef = React.useRef(closeOnEscape);
  closeOnEscapeRef.current = closeOnEscape;

  React.useEffect(() => {
    if (!open) {
      return;
    }

    const previousActiveElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;

    openDialogStack.push(dialogId);

    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const focusables = getFocusableElements(panel);
      (focusables[0] ?? panel).focus();
    }

    const isTopmost = () =>
      openDialogStack[openDialogStack.length - 1] === dialogId;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!isTopmost()) {
        return;
      }

      if (event.key === "Escape") {
        if (closeOnEscapeRef.current) {
          event.preventDefault();
          event.stopPropagation();
          onOpenChangeRef.current(false);
        }
        return;
      }

      if (event.key === "Tab") {
        const currentPanel = panelRef.current;
        if (!currentPanel) {
          return;
        }
        const focusables = getFocusableElements(currentPanel);
        if (focusables.length === 0) {
          event.preventDefault();
          currentPanel.focus();
          return;
        }

        const first = focusables[0]!;
        const last = focusables[focusables.length - 1]!;
        const active = document.activeElement;

        if (event.shiftKey) {
          if (active === first || !currentPanel.contains(active)) {
            event.preventDefault();
            last.focus();
          }
        } else if (active === last || !currentPanel.contains(active)) {
          event.preventDefault();
          first.focus();
        }
      }
    };

    const onFocusIn = (event: FocusEvent) => {
      if (!isTopmost()) {
        return;
      }
      const currentPanel = panelRef.current;
      if (!currentPanel) {
        return;
      }
      const target = event.target as Node | null;
      if (target && !currentPanel.contains(target)) {
        const focusables = getFocusableElements(currentPanel);
        (focusables[0] ?? currentPanel).focus();
      }
    };

    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("focusin", onFocusIn);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("focusin", onFocusIn);
      const stackIndex = openDialogStack.lastIndexOf(dialogId);
      if (stackIndex !== -1) {
        openDialogStack.splice(stackIndex, 1);
      }
      if (previousActiveElement && previousActiveElement.isConnected) {
        previousActiveElement.focus();
      }
    };
  }, [open, dialogId]);

  if (!open) {
    return null;
  }

  return (
    <div
      data-slot="settings-dialog-overlay"
      onClick={(event) => {
        if (closeOnOverlayClick && event.target === event.currentTarget) {
          onOpenChange(false);
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-slot="settings-dialog-panel"
        className={cx(
          "relative max-h-[calc(100dvh-2rem)] w-full max-w-md overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl outline-none dark:border-neutral-800 dark:bg-neutral-950",
          className,
        )}
      >
        <div className="mb-4 space-y-1">
          <h3
            id={titleId}
            className="text-lg font-semibold tracking-tight text-neutral-950 dark:text-neutral-50"
          >
            {title}
          </h3>
          {description && (
            <p className="text-sm text-neutral-600 dark:text-neutral-400">
              {description}
            </p>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
