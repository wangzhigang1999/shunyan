import { type Backend, type UiEvent, coreMessageText, resolveLocale } from "@voltip/shared";
import {
  BackendProvider,
  type FeatureShell,
  FeatureShellProvider,
  I18nProvider,
  useT,
  useUiState,
} from "@voltip/ui";
import {
  type ReactNode,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
} from "react";
import { AppearanceProvider } from "./app/appearance";
import { type Route, RouterProvider, routePath, useRouter } from "./app/router";
import type { SettingsWindowHost } from "./app/settings-window";
import { ShellProvider, useShell } from "./app/shell-context";
import type { TrayRequestSource } from "./app/tray-requests";
import { HistoryPage } from "./pages/HistoryPage";
import { NotFound } from "./pages/NotFound";
import {
  LIVE_STATE,
  BLANK_STATE,
  COPIED_STATE,
  Overlay,
  isOverlayWindowState,
  LEARNED_STATE,
} from "./pages/Overlay";
import { OverviewPage } from "./pages/OverviewPage";
import { SettingsPage } from "./pages/SettingsPage";
import { MinimalShell } from "./shell/MinimalShell";

const OverlaySheet = import.meta.env.DEV ? lazy(() => import("./pages/OverlaySheet")) : undefined;

function OverlayPreview({ state }: { state?: string }) {
  if (OverlaySheet === undefined) {
    return (
      <NotFound
        path={routePath(state === undefined ? { name: "overlay" } : { name: "overlay", state })}
      />
    );
  }
  return (
    <Suspense fallback={null}>
      <OverlaySheet state={state} />
    </Suspense>
  );
}

export interface AppProps {
  backend: Backend;
  initialPath?: string;
  systemLanguage?: string;
  traySource?: TrayRequestSource;
  settingsWindowHost?: SettingsWindowHost | null;
}

function ActivePage({ route }: { route: Route }) {
  switch (route.name) {
    case "history":
      return <HistoryPage />;
    case "settings":
    case "settings_window":
      return <SettingsPage initialSection={route.section} />;
    case "speech":
    case "ai":
      return <SettingsPage initialSection="service" />;
    case "overlay":
      return <OverlayPreview state={route.state} />;
    default:
      return <OverviewPage />;
  }
}

function EventToasts({ onEvent }: { onEvent: (fn: (e: UiEvent) => void) => void }) {
  const shell = useShell();
  const t = useT();
  useEffect(() => {
    onEvent((event) => {
      if (event.type === "error") {
        shell.toast({
          message: t("app.error", { message: coreMessageText(event.message) }),
          duration: 5000,
          tone: "danger",
        });
      }
    });
  }, [onEvent, shell, t]);
  return null;
}

function LocaleProvider({
  systemLanguage,
  children,
}: {
  systemLanguage?: string;
  children: ReactNode;
}) {
  const { settings } = useUiState();
  const locale = resolveLocale(settings.locale, systemLanguage ?? navigator.language);
  return (
    <I18nProvider locale={locale} documentLang>
      {children}
    </I18nProvider>
  );
}

export function App({
  backend,
  initialPath,
  systemLanguage,
  traySource,
}: AppProps) {
  const handler = useRef<((e: UiEvent) => void) | undefined>(undefined);
  const onEvent = useCallback((event: UiEvent) => {
    handler.current?.(event);
  }, []);
  const register = useCallback((fn: (e: UiEvent) => void) => {
    handler.current = fn;
  }, []);
  return (
    <BackendProvider backend={backend} onEvent={onEvent}>
      <LocaleProvider systemLanguage={systemLanguage}>
        <RouterProvider initialPath={initialPath}>
          <ShellProvider>
            <FeatureShellBridge>
              <AppearanceProvider>
                <EventToasts onEvent={register} />
                <Frame traySource={traySource} />
              </AppearanceProvider>
            </FeatureShellBridge>
          </ShellProvider>
        </RouterProvider>
      </LocaleProvider>
    </BackendProvider>
  );
}

function FeatureShellBridge({ children }: { children: ReactNode }) {
  const shell = useShell();
  const feature = useMemo<FeatureShell>(
    () => ({
      notify: (message, tone) => {
        shell.toast(
          tone === "danger"
            ? { message, duration: 5000, tone: "danger" }
            : { message, duration: 3000 },
        );
      },
      confirm: shell.confirm,
    }),
    [shell],
  );
  return <FeatureShellProvider shell={feature}>{children}</FeatureShellProvider>;
}

function Frame({ traySource }: { traySource?: TrayRequestSource }) {
  const { route } = useRouter();
  const overlayWindow =
    route.name === "overlay" && route.state !== undefined && isOverlayWindowState(route.state);

  useEffect(() => {
    if (!overlayWindow) return;
    document.body.dataset.window = "overlay";
    return () => {
      delete document.body.dataset.window;
    };
  }, [overlayWindow]);

  if (overlayWindow) {
    return route.state === LIVE_STATE ||
      route.state === BLANK_STATE ||
      route.state === COPIED_STATE ||
      route.state === LEARNED_STATE ? (
      <Overlay state={route.state} />
    ) : (
      <OverlayPreview state={route.state} />
    );
  }

  return (
    <MinimalShell traySource={traySource}>
      <ActivePage route={route} />
    </MinimalShell>
  );
}
