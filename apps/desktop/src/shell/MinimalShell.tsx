import { type ReactNode, useCallback, useEffect, useRef } from "react";
import { Icon, cx, useBackend, useUiState } from "@voltip/ui";
import { useAppearance } from "../app/appearance";
import { useRouter } from "../app/router";
import { type TrayRequest, type TrayRequestSource, useTrayRequests } from "../app/tray-requests";
import { useWindowChrome } from "../app/window";
import { useDictation } from "../features/dictation/useDictation";
import { ShellOverlays } from "./ShellOverlays";

export type NavTab = "home" | "history" | "settings";

const SOLO_KEY_LABELS_WIN: Record<string, string> = {
  right_alt: "右 Alt",
  right_ctrl: "右 Ctrl",
  right_shift: "右 Shift",
  right_meta: "右 Win",
  fn: "Fn",
  mouse_middle: "鼠标中键",
  mouse_back: "鼠标后退键",
  mouse_forward: "鼠标前进键",
};

const SOLO_KEY_LABELS_MAC: Record<string, string> = {
  right_alt: "右 Option ⌥",
  right_ctrl: "右 Control ⌃",
  right_shift: "右 Shift ⇧",
  right_meta: "右 Command ⌘",
  fn: "Fn / 🌐",
  mouse_middle: "鼠标中键",
  mouse_back: "鼠标后退键",
  mouse_forward: "鼠标前进键",
};

export function formatChordForPlatform(hotkey: string, isMac: boolean): string {
  const raw = hotkey || "Ctrl+Alt+Space";
  if (!isMac) return raw;
  return raw
    .split("+")
    .map((part) => {
      switch (part) {
        case "Ctrl":
          return "⌃";
        case "Alt":
          return "⌥";
        case "Shift":
          return "⇧";
        case "Meta":
          return "⌘";
        default:
          return part;
      }
    })
    .join(" ");
}

export function triggerDisplayLabel(
  soloKey: string | null | undefined,
  hotkey: string,
  isMac = false,
): string {
  const map = isMac ? SOLO_KEY_LABELS_MAC : SOLO_KEY_LABELS_WIN;
  if (soloKey && map[soloKey]) {
    return map[soloKey];
  }
  return formatChordForPlatform(hotkey, isMac);
}

export function activeTabOf(routeName: string): NavTab {
  if (routeName === "history") return "history";
  if (routeName === "settings" || routeName === "speech" || routeName === "ai") return "settings";
  return "home";
}

export interface MinimalShellProps {
  children: ReactNode;
  traySource?: TrayRequestSource;
}

/** Calm desktop frame: mathematically centered 3-tab pill (`grid-cols-[1fr_auto_1fr]`),
 *  truthful readiness indicator (checks real DashScope key + OS hotkey registration),
 *  and stable-gutter scroll region. */
export function MinimalShell({ children, traySource }: MinimalShellProps) {
  const { route, navigate } = useRouter();
  const { backend } = useBackend();
  const state = useUiState();
  const appearance = useAppearance();
  const chrome = useWindowChrome(state.identity?.platform);
  const dictation = useDictation();

  const tab = activeTabOf(route.name);
  const mainRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0;
  }, [tab]);

  const dark =
    appearance.resolvedTheme === "glass_dark" ||
    appearance.resolvedTheme === "dark" ||
    appearance.resolvedTheme === "graphite";

  const handleTray = useCallback(
    (req: TrayRequest) => {
      if (req === "history") {
        navigate({ name: "history" });
      } else if (req === "privacy") {
        navigate({ name: "settings", section: "privacy" });
      } else if (req === "settings") {
        navigate({ name: "settings", section: "hotkey" });
      } else if (req === "update") {
        navigate({ name: "settings", section: "about" });
        void backend.invoke("update_check");
      } else if (typeof req === "object" && "navigate" in req) {
        if (req.navigate.startsWith("/history")) navigate({ name: "history" });
        else if (req.navigate.startsWith("/settings")) navigate({ name: "settings", section: "hotkey" });
        else navigate({ name: "home" });
      }
    },
    [backend, navigate],
  );
  useTrayRequests(handleTray, traySource);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (e.key === "1") {
        e.preventDefault();
        navigate({ name: "home" });
      } else if (e.key === "2") {
        e.preventDefault();
        navigate({ name: "history" });
      } else if (e.key === "3" || e.key === ",") {
        e.preventDefault();
        navigate({ name: "settings", section: "hotkey" });
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigate]);

  // Truthful readiness check: inspect real DashScope key + OS hotkey registration
  const isMac = chrome.platform === "macos";
  const aliyunStatus = state.engines.providers.find((p) => p.id === "aliyun");
  const hasAliyunKey = aliyunStatus?.asr?.key.set === true;
  const triggerLabel = triggerDisplayLabel(state.settings.solo_key, state.settings.hotkey, isMac);
  const usingSolo = state.settings.solo_key != null;
  const soloBroken = usingSolo && (state.hotkey.solo_error != null || state.hotkey.solo_loss != null);
  const chordBroken = !usingSolo && state.hotkey.error != null;
  const phase = dictation.phase.phase;

  type StatusInfo = {
    tone: "busy" | "ok" | "warn" | "danger";
    text: string;
    targetSection: "hotkey" | "service";
  };

  const statusInfo: StatusInfo = (() => {
    if (phase === "listening") {
      return { tone: "busy", text: "正在听写…", targetSection: "hotkey" };
    }
    if (phase === "processing") {
      const stage = dictation.phase.phase === "processing" ? dictation.phase.stage : undefined;
      return {
        tone: "busy",
        text: stage === "refining" ? "正在润色…" : "正在识别…",
        targetSection: "hotkey",
      };
    }
    if (!hasAliyunKey) {
      return { tone: "warn", text: "配置百炼 API Key", targetSection: "service" };
    }
    if (soloBroken) {
      return { tone: "danger", text: `${triggerLabel} 不可用`, targetSection: "hotkey" };
    }
    if (chordBroken) {
      return { tone: "danger", text: "快捷键冲突", targetSection: "hotkey" };
    }
    const modeVerb = state.settings.activation === "toggle" ? "点按说话" : "按住说话";
    return { tone: "ok", text: `${triggerLabel} ${modeVerb}`, targetSection: "hotkey" };
  })();

  const toggleDark = () => {
    const next = dark ? "glass" : "glass_dark";
    void backend.invoke("settings_set_theme", { theme: next, followSystem: false });
  };

  const tabs: {
    id: NavTab;
    label: string;
    route: { name: "home" } | { name: "history" } | { name: "settings"; section: "hotkey" | "service" };
  }[] = [
    { id: "home", label: "概览", route: { name: "home" } },
    { id: "history", label: "历史", route: { name: "history" } },
    {
      id: "settings",
      label: "设置",
      route: { name: "settings", section: hasAliyunKey ? "hotkey" : "service" },
    },
  ];

  return (
    <div className="voltip-canvas flex h-full w-full flex-col overflow-hidden text-fg select-none">
      {/* Truly centered 3-column titlebar */}
      <header
        data-tauri-drag-region
        onMouseDown={(e) => {
          if (e.button === 0 && (e.target as HTMLElement).closest("button, a, input") === null) {
            chrome.controls?.startDragging?.();
          }
        }}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement).closest("button, a, input") === null) {
            chrome.controls?.toggleMaximize();
          }
        }}
        className="grid h-[52px] shrink-0 grid-cols-[1fr_auto_1fr] items-center border-b border-border/80 bg-canvas px-5">
        {/* Left: Brand + truthful readiness status (offset past native macOS traffic lights while keeping center tabs dead-center) */}
        <div className={cx("flex min-w-0 items-center gap-3", isMac && "pl-[68px]")}>
          <div className="flex shrink-0 items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-ink-btn text-ink-btn-fg">
              <Icon name="mic" size={14} />
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-fg">瞬言</span>
          </div>

          <button
            type="button"
            data-testid="shell-status"
            onClick={() => navigate({ name: "settings", section: statusInfo.targetSection })}
            title="点击前往对应设置"
            className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-[12px] text-fg-muted transition-colors hover:border-border-strong hover:text-fg">
            <span
              className={cx(
                "h-1.5 w-1.5 shrink-0 rounded-full",
                statusInfo.tone === "busy" && "animate-pulse bg-copper",
                statusInfo.tone === "ok" && "bg-ok",
                statusInfo.tone === "warn" && "bg-warning",
                statusInfo.tone === "danger" && "bg-danger",
              )}
            />
            <span className="truncate">{statusInfo.text}</span>
          </button>
        </div>

        {/* Center: Dead-center 3-tab segmented pill */}
        <nav
          aria-label="主导航"
          className="flex items-center gap-0.5 rounded-full border border-border bg-inset p-1">
          {tabs.map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`nav-${item.id}`}
                onClick={() => navigate(item.route)}
                className={cx(
                  "rounded-full px-4 py-1 text-[13px] font-medium transition-all",
                  active ? "bg-surface text-fg shadow-xs" : "text-fg-muted hover:text-fg",
                )}>
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Right: Quiet update pill (only when update available/ready) + theme toggle + Windows controls */}
        <div className="flex items-center justify-end gap-1.5">
          {(state.update.state === "available" || state.update.state === "ready") && (
            <button
              type="button"
              onClick={() => {
                if (state.update.state === "ready") {
                  void backend.invoke("update_install");
                } else {
                  navigate({ name: "settings", section: "about" });
                }
              }}
              title={
                state.update.state === "ready"
                  ? `点击重启并安装 v${state.update.version}`
                  : `发现新版本 v${state.update.version}`
              }
              className="inline-flex h-7 items-center gap-1.5 rounded-full bg-ink-btn px-2.5 text-[11.5px] font-medium text-ink-btn-fg transition-opacity hover:opacity-90">
              <span>
                {state.update.state === "ready"
                  ? `重启更新 v${state.update.version}`
                  : `新版本 v${state.update.version}`}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={toggleDark}
            aria-label={dark ? "切换到浅色模式" : "切换到深色模式"}
            title={dark ? "切换到浅色模式" : "切换到深色模式"}
            className="flex h-8 w-8 items-center justify-center rounded-full text-fg-muted transition-colors hover:bg-inset hover:text-fg">
            <Icon name={dark ? "sun" : "moon"} size={15} />
          </button>

          {chrome.controls !== null && !isMac && (
            <div className="ml-1 flex items-center gap-0.5 border-l border-border pl-2">
              <button
                type="button"
                aria-label="最小化"
                onClick={chrome.controls.minimize}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-inset hover:text-fg">
                <Icon name="minus" size={13} />
              </button>
              <button
                type="button"
                aria-label={chrome.maximized ? "还原" : "最大化"}
                onClick={chrome.controls.toggleMaximize}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-inset hover:text-fg">
                <Icon name={chrome.maximized ? "restore" : "maximize"} size={12} />
              </button>
              <button
                type="button"
                aria-label="隐藏到托盘"
                title="隐藏到托盘"
                onClick={chrome.controls.close}
                className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-muted transition-colors hover:bg-danger hover:text-white">
                <Icon name="close" size={13} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Main Content with stable scrollbar gutter */}
      <main ref={mainRef} className="voltip-scroll min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[920px] px-6 py-4">{children}</div>
      </main>

      <ShellOverlays />
    </div>
  );
}
