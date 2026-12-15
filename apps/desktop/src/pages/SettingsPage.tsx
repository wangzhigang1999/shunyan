import {
  BUILTIN_PRESETS,
  DEFAULT_HOTKEY,
  type Activation,
  type ClipboardAfter,
  type InjectMode,
  type OverlayPlacement,
  type PresetId,
  type ProxyMode,
  type SoloKey,
  presetLabel,
} from "@voltip/shared";
import { Icon, Pill, cx, useBackend, useI18n, useUiState } from "@voltip/ui";
import { useEffect, useState } from "react";
import { useAppearance } from "../app/appearance";
import { resolvePlatform } from "../app/platform";
import type { SettingsSection } from "../app/router";
import { useShell } from "../app/shell-context";
import { formatChordForPlatform } from "../shell/MinimalShell";
import {
  ModelPickerMenu,
  PillSwitch,
  PricingModal,
  StyledSelect,
} from "../components/Controls";
import { levelFraction, useAudioMeter } from "../features/audio/useAudioMeter";
import { useMicrophoneTest } from "../features/audio/useMicrophoneTest";
import {
  type CustomPriceMap,
  isStreamingDashscopeModel,
  loadCustomPrices,
  saveCustomPrices,
} from "../features/dashscope/pricing";
import { useChordRecorder } from "../features/hotkey/useChordRecorder";

type SettingsTab = "dictation" | "dashscope" | "appearance" | "privacy" | "advanced";

function mapSectionToTab(section: SettingsSection | undefined, hasKey: boolean): SettingsTab {
  switch (section) {
    case "hotkey":
    case "dictation":
    case "microphone":
      return "dictation";
    case "service":
      return "dashscope";
    case "appearance":
      return "appearance";
    case "privacy":
      return "privacy";
    case "network":
    case "about":
      return "advanced";
    default:
      return hasKey ? "dictation" : "dashscope";
  }
}

const SOLO_KEY_OPTIONS_WIN: { value: SoloKey | ""; label: string }[] = [
  { value: "", label: "关闭（仅用组合键）" },
  { value: "right_alt", label: "右 Alt（推荐）" },
  { value: "right_ctrl", label: "右 Ctrl" },
  { value: "right_shift", label: "右 Shift" },
  { value: "right_meta", label: "右 Win" },
  { value: "mouse_middle", label: "鼠标中键" },
  { value: "mouse_back", label: "鼠标后退侧键" },
  { value: "mouse_forward", label: "鼠标前进侧键" },
];

const SOLO_KEY_OPTIONS_MAC: { value: SoloKey | ""; label: string }[] = [
  { value: "", label: "关闭（仅用组合键）" },
  { value: "fn", label: "Fn / 🌐 地球键（推荐）" },
  { value: "right_alt", label: "右 Option ⌥（推荐）" },
  { value: "right_meta", label: "右 Command ⌘" },
  { value: "right_shift", label: "右 Shift ⇧" },
  { value: "right_ctrl", label: "右 Control ⌃（外接键盘）" },
  { value: "mouse_middle", label: "鼠标中键" },
  { value: "mouse_back", label: "鼠标后退侧键" },
  { value: "mouse_forward", label: "鼠标前进侧键" },
];

const ACTIVATION_OPTIONS: { value: Activation; label: string; desc: string }[] = [
  { value: "hold", label: "按住说话", desc: "按住录音，松开立即上屏" },
  { value: "hold_or_toggle", label: "长按或点按", desc: "长按松手结束，轻点锁定" },
  { value: "toggle", label: "点按切换", desc: "按一下开始，再按一下结束" },
];

const OVERLAY_OPTIONS: { value: OverlayPlacement; label: string }[] = [
  { value: "top", label: "屏幕顶部" },
  { value: "bottom", label: "屏幕底部" },
  { value: "off", label: "隐藏" },
];

const LANGUAGE_OPTIONS = [
  { value: "", label: "自动检测（中英混合推荐）" },
  { value: "zh", label: "中文" },
  { value: "en", label: "English" },
  { value: "ja", label: "日本語" },
  { value: "ko", label: "한국어" },
];

const HISTORY_KEEP_OPTIONS = [
  { value: "100", label: "最多保留 100 条" },
  { value: "1000", label: "最多保留 1,000 条" },
  { value: "5000", label: "最多保留 5,000 条" },
  { value: "20000", label: "最多保留 20,000 条" },
];

type PreviewPillMode = "listening" | "transcribing" | "refining" | "inserted" | "failed";

const SAMPLE_WAVE = [
  0.14, 0.22, 0.35, 0.58, 0.72, 0.48, 0.64, 0.85, 0.55, 0.38, 0.66, 0.9, 0.74, 0.44, 0.28, 0.52,
  0.76, 0.61, 0.34, 0.48, 0.68, 0.42, 0.25, 0.18,
];

/** Clean 2-column Settings (148px left nav + focused content pane):
 *  Eliminates form stacking & duplicate model inputs; adds collapsed saved-key view,
 *  copy-last shortcut, streaming capability hint, and live warm-charcoal Pill preview. */
export function SettingsPage({ initialSection }: { initialSection?: SettingsSection }) {
  const { backend } = useBackend();
  const { locale } = useI18n();
  const shell = useShell();
  const state = useUiState();
  const appearance = useAppearance();
  const isMac = resolvePlatform(state.identity?.platform) === "macos";

  const engines = state.settings.engines;
  const providersMap = engines.providers ?? {};
  const aliyunCfg = providersMap.aliyun ?? {};
  const aliyunStatus = state.engines.providers.find((p) => p.id === "aliyun");
  const hasKey = aliyunStatus?.asr?.key.set === true;

  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    mapSectionToTab(initialSection, hasKey),
  );
  useEffect(() => {
    if (initialSection !== undefined) {
      setActiveTab(mapSectionToTab(initialSection, hasKey));
    }
  }, [initialSection, hasKey]);

  const [editingKey, setEditingKey] = useState(!hasKey);
  useEffect(() => {
    if (!hasKey) setEditingKey(true);
  }, [hasKey]);

  const [apiKeyInput, setApiKeyInput] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [probing, setProbing] = useState(false);
  const [probeMsg, setProbeMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [customUrl, setCustomUrl] = useState(aliyunCfg.asr_url || "");
  const [proxyTab, setProxyTab] = useState<ProxyMode>(state.settings.proxy.mode);
  const [proxyServer, setProxyServer] = useState(state.settings.proxy.server || "");
  const [pricingOpen, setPricingOpen] = useState(false);
  const [customPrices, setCustomPrices] = useState<CustomPriceMap>(() => loadCustomPrices());
  const [pillPreview, setPillPreview] = useState<PreviewPillMode>("listening");

  useEffect(() => {
    setCustomUrl(aliyunCfg.asr_url || "");
  }, [aliyunCfg.asr_url]);

  useEffect(() => {
    setProxyTab(state.settings.proxy.mode);
    setProxyServer(state.settings.proxy.server || "");
  }, [state.settings.proxy.mode, state.settings.proxy.server]);

  useEffect(() => {
    if (!probing) return undefined;
    return backend.on((ev) => {
      if (ev.type === "provider_probe" && ev.provider === "aliyun") {
        setProbing(false);
        if (ev.result === "ok") {
          setProbeMsg({
            ok: true,
            text: `百炼接口连通正常（${ev.latency_ms ?? 0} ms，可用模型 ${ev.models?.length ?? 0} 个）`,
          });
        } else {
          const detail = ev.detail ? `：${ev.detail}` : "";
          setProbeMsg({ ok: false, text: `连接失败（${ev.reason ?? "error"}${detail}）` });
        }
      }
    });
  }, [backend, probing]);

  const micTest = useMicrophoneTest();
  const meter = useAudioMeter(micTest.testing, state.settings.microphone ?? undefined);
  const meterLevel = meter.frame ? levelFraction(meter.frame.rms_dbfs) : 0;
  const devices = meter.devices ?? [];
  const defaultDevice = devices.find((d) => d.is_default) ?? devices[0];

  const chord = useChordRecorder({
    onCommit: (next) => {
      void backend.invoke("settings_set_hotkey", { hotkey: next });
      shell.toast({ message: `组合快捷键已更新为 ${next}`, duration: 2500 });
    },
    onReject: (reason) => {
      shell.toast({ message: reason, tone: "danger", duration: 3000 });
    },
  });

  const copyLastChord = useChordRecorder({
    onCommit: (next) => {
      void backend.invoke("settings_set_copy_last_hotkey", { hotkey: next });
      shell.toast({ message: `「复制上一条」快捷键已设为 ${next}`, duration: 2500 });
    },
    onReject: (reason) => {
      shell.toast({ message: reason, tone: "danger", duration: 3000 });
    },
  });

  const patchEngines = (patch: Partial<typeof engines>) => {
    void backend.invoke("settings_set_engines", {
      engines: {
        ...engines,
        ...patch,
      },
    });
  };

  const patchAliyun = (patch: Partial<typeof aliyunCfg>) => {
    patchEngines({
      asr_provider: "aliyun",
      llm_provider: "aliyun",
      providers: {
        ...engines.providers,
        aliyun: {
          ...aliyunCfg,
          ...patch,
        },
      },
    });
  };

  const currentAsrModel = aliyunCfg.asr_model || state.engines.asr_model || "qwen3-asr-flash";
  const currentLlmModel = aliyunCfg.llm_model || state.engines.refine_model || "qwen-plus";
  const asrCanStream = isStreamingDashscopeModel(currentAsrModel);

  const saveApiKey = async () => {
    const trimmed = apiKeyInput.trim();
    if (!trimmed) return;
    setSavingKey(true);
    try {
      await backend.invoke("provider_key_set", {
        provider: "aliyun",
        kind: "asr",
        value: trimmed,
      });
      patchAliyun({
        asr_model: aliyunCfg.asr_model || "qwen3-asr-flash",
        llm_model: aliyunCfg.llm_model || "qwen-plus",
      });
      setApiKeyInput("");
      setEditingKey(false);
      setProbeMsg(null);
      shell.toast({ message: "百炼 API Key 已安全保存", duration: 2500 });
    } catch (err) {
      shell.toast({
        message: `保存失败：${err instanceof Error ? err.message : String(err)}`,
        tone: "danger",
        duration: 4000,
      });
    } finally {
      setSavingKey(false);
    }
  };

  const clearApiKey = () => {
    shell.confirm({
      title: "清除百炼 API Key？",
      body: "清除后将无法进行语音识别与 AI 润色，直到重新填入新的 Key。",
      confirmLabel: "清除",
      tone: "danger",
      onConfirm: () => {
        void backend.invoke("provider_key_set", {
          provider: "aliyun",
          kind: "asr",
          value: null,
        });
        setProbeMsg(null);
        setEditingKey(true);
        shell.toast({ message: "已清除百炼 API Key", duration: 2500 });
      },
    });
  };

  const runProbe = () => {
    setProbing(true);
    setProbeMsg(null);
    void backend.invoke("provider_probe", {
      provider: "aliyun",
      kind: "llm",
      baseUrl: customUrl.trim() || null,
      key: apiKeyInput.trim() || null,
      model: currentLlmModel,
    });
  };

  const saveCustomEndpoint = () => {
    const url = customUrl.trim() || undefined;
    patchAliyun({ asr_url: url, llm_url: url });
    shell.toast({
      message: url ? "自定义接口地址已保存" : "已恢复阿里云百炼默认地址",
      duration: 2500,
    });
  };

  const setProxyMode = (mode: ProxyMode) => {
    setProxyTab(mode);
    if (mode === "manual") {
      const trimmed = proxyServer.trim();
      if (!trimmed) return;
      void backend.invoke("settings_set_proxy", {
        mode: "manual",
        server: trimmed,
        username: state.settings.proxy.username ?? null,
        noProxy: state.settings.proxy.no_proxy,
        password: null,
      });
      return;
    }
    void backend.invoke("settings_set_proxy", {
      mode,
      server: state.settings.proxy.server ?? null,
      username: state.settings.proxy.username ?? null,
      noProxy: state.settings.proxy.no_proxy,
      password: null,
    });
  };

  const saveProxyServer = async () => {
    const trimmed = proxyServer.trim();
    if (!trimmed) {
      shell.toast({ message: "请先填写代理地址，例如 http://127.0.0.1:7890", tone: "danger", duration: 3000 });
      return;
    }
    try {
      await backend.invoke("settings_set_proxy", {
        mode: "manual",
        server: trimmed,
        username: state.settings.proxy.username ?? null,
        noProxy: state.settings.proxy.no_proxy,
        password: null,
      });
      shell.toast({ message: "手动代理已启用", duration: 2000 });
    } catch (err) {
      shell.toast({
        message: `保存失败：${err instanceof Error ? err.message : String(err)}`,
        tone: "danger",
        duration: 4000,
      });
    }
  };

  const setThemeChoice = (choice: "glass" | "glass_dark" | "system") => {
    if (choice === "system") {
      void backend.invoke("settings_set_theme", {
        theme: state.settings.theme,
        followSystem: true,
      });
    } else {
      void backend.invoke("settings_set_theme", { theme: choice, followSystem: false });
    }
  };

  const currentThemeTab = state.settings.follow_system_theme
    ? "system"
    : appearance.resolvedTheme === "glass_dark" ||
        appearance.resolvedTheme === "dark" ||
        appearance.resolvedTheme === "graphite"
      ? "glass_dark"
      : "glass";

  const availableSoloKeys = state.hotkey.capabilities?.solo_keys ?? [];
  const baseSoloOptions = isMac ? SOLO_KEY_OPTIONS_MAC : SOLO_KEY_OPTIONS_WIN;
  const soloOptions = baseSoloOptions.filter(
    (opt) =>
      opt.value === "" || availableSoloKeys.length === 0 || availableSoloKeys.includes(opt.value),
  );

  const micOptions = [
    {
      value: "",
      label: defaultDevice ? `跟随系统默认（${defaultDevice.name}）` : "跟随系统默认",
    },
    ...devices.map((d) => ({ value: d.id, label: d.name })),
  ];

  const presetOptions = [
    ...BUILTIN_PRESETS.map((id) => ({ value: id, label: presetLabel(id, state.presets, locale) })),
    ...state.presets.map((p) => ({ value: p.id, label: p.name })),
  ];

  const update = state.update;
  const hasPendingUpdate = update.state === "available" || update.state === "ready";
  const updateBusy =
    update.state === "checking" ||
    update.state === "downloading" ||
    update.state === "installing";
  const downloadPct =
    update.state === "downloading" && update.total && update.total > 0
      ? Math.min(100, Math.round((update.received / update.total) * 100))
      : null;

  const triggerUpdateCheck = () => {
    void backend.invoke("update_check").catch((err: unknown) => {
      shell.toast({
        message: err instanceof Error ? err.message : String(err),
        tone: "danger",
        duration: 4000,
      });
    });
  };

  const triggerUpdateInstall = () => {
    void backend.invoke("update_install").catch((err: unknown) => {
      shell.toast({
        message: err instanceof Error ? err.message : String(err),
        tone: "danger",
        duration: 4000,
      });
    });
  };

  const navItems: { id: SettingsTab; label: string; dot?: boolean }[] = [
    { id: "dictation", label: "听写" },
    { id: "dashscope", label: "百炼服务", dot: !hasKey },
    { id: "appearance", label: "外观" },
    { id: "privacy", label: "历史与隐私" },
    { id: "advanced", label: "高级", dot: hasPendingUpdate },
  ];

  const handleSavePrices = (next: CustomPriceMap) => {
    setCustomPrices(next);
    saveCustomPrices(next);
    shell.toast({ message: "参考单价已更新", duration: 2000 });
  };

  return (
    <div className="flex flex-col gap-5 pb-6 md:flex-row" data-testid="page-settings">
      {/* Slim Left Settings Navigation */}
      <aside className="flex shrink-0 gap-1 overflow-x-auto md:w-[144px] md:flex-col md:overflow-visible">
        {navItems.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`settings-tab-${item.id}`}
              onClick={() => setActiveTab(item.id)}
              className={cx(
                "flex items-center justify-between rounded-lg px-3 py-2 text-[13px] font-medium whitespace-nowrap transition-colors",
                active
                  ? "bg-surface text-fg shadow-xs"
                  : "text-fg-muted hover:bg-inset/70 hover:text-fg",
              )}>
              <span>{item.label}</span>
              {item.dot && <span className="h-1.5 w-1.5 rounded-full bg-warning" />}
            </button>
          );
        })}
      </aside>

      {/* Focused Right Content Pane */}
      <div className="min-w-0 flex-1 space-y-4">
        {/* TAB 1: 听写 */}
        {activeTab === "dictation" && (
          <>
            <section className="voltip-card p-5">
              <h2 className="text-[14px] font-semibold text-fg">触发按键</h2>
              <p className="mt-0.5 text-[12px] text-fg-muted">
                {isMac
                  ? "推荐使用单键（Fn / 🌐 或右 Option ⌥）按住说话，松开即识别上屏。"
                  : "推荐使用单键（右 Alt）按住说话，松开即识别上屏。"}
              </p>

              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-medium text-fg">单键触发</label>
                  <StyledSelect
                    ariaLabel="单键触发"
                    value={state.settings.solo_key ?? ""}
                    onChange={(val) =>
                      void backend.invoke("settings_set_solo_key", {
                        key: (val || null) as SoloKey | null,
                      })
                    }
                    options={soloOptions}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <span className="text-[12.5px] font-medium text-fg">备用组合键</span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => (chord.recording ? chord.cancel() : chord.start())}
                      className={cx(
                        "mono flex h-9 flex-1 items-center justify-center rounded-lg border px-3 text-[12.5px] font-medium transition-colors",
                        chord.recording
                          ? "border-copper bg-copper-soft text-copper-text"
                          : "border-border bg-inset text-fg hover:border-border-strong",
                      )}>
                      {chord.recording
                        ? chord.preview
                          ? formatChordForPlatform(chord.preview, isMac)
                          : "按下组合键（Esc 取消）"
                        : formatChordForPlatform(state.settings.hotkey, isMac)}
                    </button>
                    {state.settings.hotkey !== DEFAULT_HOTKEY && (
                      <button
                        type="button"
                        onClick={() =>
                          void backend.invoke("settings_set_hotkey", { hotkey: DEFAULT_HOTKEY })
                        }
                        className="h-9 rounded-lg border border-border bg-surface px-2.5 text-[12px] text-fg-muted hover:text-fg">
                        重置
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <span className="text-[12.5px] font-medium text-fg">触发方式</span>
                <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {ACTIVATION_OPTIONS.map((opt) => {
                    const active = state.settings.activation === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() =>
                          void backend.invoke("settings_set_activation", {
                            activation: opt.value,
                            holdThresholdMs: state.settings.hold_threshold_ms,
                            extraRecordingMs: state.settings.extra_recording_ms,
                          })
                        }
                        className={cx(
                          "flex flex-col items-start rounded-xl border p-3 text-left transition-colors",
                          active
                            ? "border-copper bg-copper-soft"
                            : "border-border bg-inset/50 hover:border-border-strong",
                        )}>
                        <span className="text-[13px] font-medium text-fg">{opt.label}</span>
                        <span className="mt-0.5 text-[11.5px] text-fg-muted">{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Copy-last global shortcut (no need to open window to recover last text) */}
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border/70 pt-4">
                <div>
                  <div className="text-[12.5px] font-medium text-fg">复制上一条结果快捷键</div>
                  <div className="text-[12px] text-fg-muted">
                    不打开主窗口即可直接把刚才说的话放进剪贴板
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      copyLastChord.recording ? copyLastChord.cancel() : copyLastChord.start()
                    }
                    className={cx(
                      "mono flex h-8 min-w-[140px] items-center justify-center rounded-lg border px-3 text-[12px] font-medium transition-colors",
                      copyLastChord.recording
                        ? "border-copper bg-copper-soft text-copper-text"
                        : "border-border bg-inset text-fg hover:border-border-strong",
                    )}>
                    {copyLastChord.recording
                      ? copyLastChord.preview
                        ? formatChordForPlatform(copyLastChord.preview, isMac)
                        : "按下组合键…"
                      : state.settings.copy_last_hotkey
                        ? formatChordForPlatform(state.settings.copy_last_hotkey, isMac)
                        : "未设置"}
                  </button>
                  {state.settings.copy_last_hotkey && (
                    <button
                      type="button"
                      onClick={() =>
                        void backend.invoke("settings_set_copy_last_hotkey", { hotkey: "" })
                      }
                      className="h-8 rounded-lg px-2 text-[12px] text-fg-subtle hover:text-fg">
                      清除
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section className="voltip-card p-5">
              <h2 className="text-[14px] font-semibold text-fg">麦克风与上屏</h2>

              <div className="mt-3.5 flex flex-col gap-2 sm:flex-row sm:items-end">
                <div className="flex flex-1 flex-col gap-1.5">
                  <label className="text-[12.5px] font-medium text-fg">输入设备</label>
                  <StyledSelect
                    ariaLabel="麦克风输入设备"
                    value={state.settings.microphone ?? ""}
                    onChange={(val) =>
                      void backend.invoke("settings_set_microphone", { device: val || null })
                    }
                    options={micOptions}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => (micTest.testing ? micTest.stop() : micTest.start())}
                  className={cx(
                    "inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-3.5 text-[12.5px] font-medium transition-colors",
                    micTest.testing
                      ? "border-copper bg-copper-soft text-copper-text"
                      : "border-border bg-surface text-fg hover:border-border-strong",
                  )}>
                  <Icon name="mic" size={13} />
                  <span>{micTest.testing ? "停止测麦" : "测试麦克风"}</span>
                </button>
              </div>

              {micTest.testing && (
                <div className="mt-2.5 flex items-center gap-2.5">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-inset2">
                    <div
                      className="h-full rounded-full bg-copper transition-all duration-75"
                      style={{ width: `${Math.round(meterLevel * 100)}%` }}
                    />
                  </div>
                  <span className="w-9 text-right text-[12px] text-fg-muted tabular-nums">
                    {Math.round(meterLevel * 100)}%
                  </span>
                </div>
              )}

              <div className="mt-4 grid grid-cols-1 gap-3 border-t border-border/70 pt-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-medium text-fg">上屏方式</label>
                  <StyledSelect
                    ariaLabel="上屏方式"
                    value={engines.inject}
                    onChange={(val) => patchEngines({ inject: val as InjectMode })}
                    options={[
                      { value: "paste", label: "自动粘贴到光标处（推荐）" },
                      { value: "clipboard_only", label: "仅复制到剪贴板" },
                    ]}
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[12.5px] font-medium text-fg">粘贴后剪贴板</label>
                  <StyledSelect
                    ariaLabel="粘贴后剪贴板"
                    value={engines.clipboard_after}
                    onChange={(val) => patchEngines({ clipboard_after: val as ClipboardAfter })}
                    options={[
                      { value: "restore", label: "恢复原剪贴板内容（推荐）" },
                      { value: "keep", label: "保留识别文本" },
                    ]}
                  />
                </div>
              </div>
            </section>
          </>
        )}

        {/* TAB 2: 百炼服务 */}
        {activeTab === "dashscope" && (
          <section className="voltip-card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-[14px] font-semibold text-fg">阿里云百炼配置</h2>
                <p className="mt-0.5 text-[12px] text-fg-muted">
                  一套 API Key 同时驱动百炼语音识别与千问 AI 润色。
                </p>
              </div>
              <button
                type="button"
                onClick={() => void backend.providerConsoleOpen("aliyun", "key")}
                className="inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-fg-muted transition-colors hover:text-copper-text">
                百炼控制台
                <Icon name="external" size={12} />
              </button>
            </div>

            {/* Collapsed / Expanded API Key row */}
            <div className="mt-4 space-y-2">
              <div className="text-[12.5px] font-medium text-fg">API Key</div>

              {hasKey && !editingKey ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-inset/60 px-3.5 py-2.5">
                  <div className="flex items-center gap-2 text-[13px]">
                    <span className="h-2 w-2 rounded-full bg-ok" />
                    <span className="font-medium text-fg">已配置</span>
                    <span className="text-[12px] text-fg-subtle">
                      （安全存于{isMac ? " macOS 钥匙串" : "系统凭据管理器"}）
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={probing}
                      onClick={runProbe}
                      className="inline-flex h-7 items-center gap-1 rounded-lg border border-border bg-surface px-2.5 text-[12px] font-medium text-fg hover:border-border-strong disabled:opacity-45">
                      <Icon name="refresh" size={12} className={probing ? "animate-spin" : undefined} />
                      <span>{probing ? "测试中…" : "测试连接"}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingKey(true)}
                      className="h-7 rounded-lg px-2.5 text-[12px] font-medium text-fg-muted hover:bg-inset2 hover:text-fg">
                      更换
                    </button>
                    <button
                      type="button"
                      onClick={clearApiKey}
                      className="h-7 rounded-lg px-2 text-[12px] text-fg-subtle hover:text-danger">
                      清除
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveApiKey();
                    }}
                    placeholder="输入 sk-... 阿里云百炼 API Key"
                    className="mono h-9 flex-1 rounded-lg border border-border bg-inset px-3 text-[12.5px] text-fg outline-none focus:border-copper"
                  />
                  <button
                    type="button"
                    disabled={!apiKeyInput.trim() || savingKey}
                    onClick={() => void saveApiKey()}
                    className="h-9 shrink-0 rounded-lg bg-ink-btn px-4 text-[13px] font-medium text-ink-btn-fg disabled:opacity-40">
                    {savingKey ? "保存中…" : "保存"}
                  </button>
                  {hasKey && (
                    <button
                      type="button"
                      onClick={() => {
                        setApiKeyInput("");
                        setEditingKey(false);
                      }}
                      className="h-9 rounded-lg px-3 text-[12.5px] text-fg-muted hover:bg-inset hover:text-fg">
                      取消
                    </button>
                  )}
                </div>
              )}

              {probeMsg && (
                <p className={cx("text-[12px]", probeMsg.ok ? "text-ok-text" : "text-danger")}>
                  {probeMsg.text}
                </p>
              )}
            </div>

            {/* Models & Language (zero duplicate textboxes!) */}
            <div className="mt-5 space-y-3.5 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-fg">语音识别模型</div>
                  <div className="mono mt-0.5 text-[11.5px] text-fg-subtle">{currentAsrModel}</div>
                </div>
                <ModelPickerMenu
                  service="asr"
                  value={currentAsrModel}
                  onSelect={(id) => patchAliyun({ asr_model: id })}
                  customPrices={customPrices}
                  align="right"
                  triggerClassName="border border-border bg-inset px-3 py-1.5"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-fg">识别语言</div>
                  <div className="text-[12px] text-fg-muted">中英夹杂时建议保持自动检测</div>
                </div>
                <StyledSelect
                  ariaLabel="识别语言"
                  value={engines.language ?? ""}
                  onChange={(val) => patchEngines({ language: val || undefined })}
                  options={LANGUAGE_OPTIONS}
                  className="w-[210px]"
                />
              </div>

              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[13px] font-medium text-fg">流式实时预览</div>
                  <div className="text-[12px] text-fg-muted">
                    {asrCanStream
                      ? "说话期间在悬浮胶囊实时预览文字"
                      : `当前模型 ${currentAsrModel} 为整段识别，切到 Fun-ASR / Paraformer 实时模型后生效`}
                  </div>
                </div>
                <div className={!asrCanStream ? "opacity-45" : undefined}>
                  <PillSwitch
                    checked={asrCanStream && engines.provider_preview}
                    onToggle={() => {
                      if (!asrCanStream) return;
                      patchEngines({ provider_preview: !engines.provider_preview });
                    }}
                    label="流式实时预览"
                  />
                </div>
              </div>
            </div>

            {/* Qwen Polish */}
            <div className="mt-5 space-y-3.5 border-t border-border/70 pt-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[13px] font-medium text-fg">千问 AI 润色</div>
                  <div className="text-[12px] text-fg-muted">自动去掉口语赘词、补全标点与顺句</div>
                </div>
                <PillSwitch
                  checked={engines.refine_enabled}
                  onToggle={() => patchEngines({ refine_enabled: !engines.refine_enabled })}
                  label="开关千问 AI 润色"
                />
              </div>

              {engines.refine_enabled && (
                <>
                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-fg">润色模型</div>
                      <div className="mono mt-0.5 text-[11.5px] text-fg-subtle">{currentLlmModel}</div>
                    </div>
                    <ModelPickerMenu
                      service="llm"
                      value={currentLlmModel}
                      onSelect={(id) => patchAliyun({ llm_model: id })}
                      customPrices={customPrices}
                      align="right"
                      triggerClassName="border border-border bg-inset px-3 py-1.5"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-4">
                    <div>
                      <div className="text-[13px] font-medium text-fg">默认润色风格</div>
                      <div className="text-[12px] text-fg-muted">控制口语整理与改写力度</div>
                    </div>
                    <StyledSelect
                      ariaLabel="默认润色风格"
                      value={engines.refine_preset}
                      onChange={(val) => patchEngines({ refine_preset: val as PresetId })}
                      options={presetOptions}
                      className="w-[210px]"
                    />
                  </div>
                </>
              )}
            </div>

            {/* Pricing entry */}
            <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-4">
              <div>
                <div className="text-[13px] font-medium text-fg">费用估算单价</div>
                <div className="text-[12px] text-fg-muted">
                  自定义各模型参考单价，用于概览页今日/本月费用估算
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPricingOpen(true)}
                className="h-8 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-medium text-fg hover:border-border-strong">
                编辑单价
              </button>
            </div>
          </section>
        )}

        {/* TAB 3: 外观 + Live Monochrome Pill Preview */}
        {activeTab === "appearance" && (
          <>
            <section className="voltip-card p-5">
              <h2 className="text-[14px] font-semibold text-fg">明暗模式</h2>
              <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-border bg-inset p-1">
                {[
                  { id: "glass" as const, label: "浅色" },
                  { id: "glass_dark" as const, label: "深色" },
                  { id: "system" as const, label: "跟随系统" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeChoice(t.id)}
                    className={cx(
                      "rounded-lg py-1.5 text-[12.5px] font-medium transition-all",
                      currentThemeTab === t.id
                        ? "bg-surface text-fg shadow-xs"
                        : "text-fg-muted hover:text-fg",
                    )}>
                    {t.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="voltip-card p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold text-fg">录音悬浮胶囊</h2>
                  <p className="mt-0.5 text-[12px] text-fg-muted">
                    始终保持高对比深色外观，可直接在屏幕上拖动摆放位置。
                  </p>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-border bg-inset p-0.5">
                  {OVERLAY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() =>
                        void backend.invoke("settings_set_overlay", { placement: opt.value })
                      }
                      className={cx(
                        "rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors",
                        state.settings.overlay === opt.value
                          ? "bg-surface text-fg shadow-xs"
                          : "text-fg-muted hover:text-fg",
                      )}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Embedded real Pill preview stage (warm charcoal + terracotta, zero cobalt blue) */}
              <div
                data-voltip-floating=""
                className="mt-4 flex min-h-[96px] items-center justify-center rounded-xl border border-border bg-inset/70 p-4">
                <div data-theme="glass_dark">
                  {pillPreview === "listening" && (
                    <Pill state="listening" levels={SAMPLE_WAVE} readout="00:04" mode="" />
                  )}
                  {pillPreview === "transcribing" && (
                    <Pill state="processing" label="正在识别…" mode="" />
                  )}
                  {pillPreview === "refining" && (
                    <Pill state="processing" label="正在润色…" mode="校对" />
                  )}
                  {pillPreview === "inserted" && (
                    <Pill state="inserted" label="已输入 28 字" />
                  )}
                  {pillPreview === "failed" && (
                    <Pill state="error" label="没有听到声音" />
                  )}
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "listening", label: "录音中" },
                    { id: "transcribing", label: "识别中" },
                    { id: "refining", label: "润色中" },
                    { id: "inserted", label: "已上屏" },
                    { id: "failed", label: "提示" },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setPillPreview(s.id)}
                    className={cx(
                      "rounded-full px-3 py-1 text-[12px] font-medium transition-colors",
                      pillPreview === s.id
                        ? "bg-copper-soft text-copper-text"
                        : "bg-inset text-fg-muted hover:text-fg",
                    )}>
                    {s.label}
                  </button>
                ))}
              </div>
            </section>
          </>
        )}

        {/* TAB 4: 历史与隐私 */}
        {activeTab === "privacy" && (
          <section className="voltip-card space-y-4 p-5">
            <h2 className="text-[14px] font-semibold text-fg">历史与隐私</h2>

            <div className="flex items-center justify-between gap-4">
              <div>
                <div className="text-[13px] font-medium text-fg">保存听写历史</div>
                <div className="text-[12px] text-fg-muted">
                  关闭后新听写不再写入本地数据库，也不会影响剪贴板上屏
                </div>
              </div>
              <PillSwitch
                checked={state.settings.history.enabled}
                onToggle={() =>
                  void backend.invoke("settings_set_history", {
                    enabled: !state.settings.history.enabled,
                    keep: state.settings.history.keep,
                  })
                }
                label="保存听写历史"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-border/70 pt-4">
              <div>
                <div className="text-[13px] font-medium text-fg">历史保留上限</div>
                <div className="text-[12px] text-fg-muted">超出上限时自动清理最早的记录</div>
              </div>
              <StyledSelect
                ariaLabel="历史保留上限"
                value={String(state.settings.history.keep)}
                onChange={(val) =>
                  void backend.invoke("settings_set_history", {
                    enabled: state.settings.history.enabled,
                    keep: Number(val),
                  })
                }
                options={HISTORY_KEEP_OPTIONS}
                className="w-[180px]"
              />
            </div>

            <div className="flex items-center justify-between gap-4 border-t border-border/70 pt-4">
              <div>
                <div className="text-[13px] font-medium text-fg">清空本地历史</div>
                <div className="text-[12px] text-fg-muted">
                  当前共 {state.history_total} 条本地记录
                </div>
              </div>
              <button
                type="button"
                disabled={state.history_total === 0}
                onClick={() =>
                  shell.confirm({
                    title: "清空全部听写历史？",
                    body: "这会删除本地所有历史记录，且无法撤销。",
                    confirmLabel: "确认清空",
                    tone: "danger",
                    onConfirm: () => {
                      void backend.invoke("history_clear");
                      shell.toast({ message: "历史记录已清空", duration: 2500 });
                    },
                  })
                }
                className="h-8 rounded-lg border border-border bg-surface px-3 text-[12.5px] font-medium text-danger transition-colors hover:bg-danger-soft disabled:opacity-40">
                清空全部
              </button>
            </div>
          </section>
        )}

        {/* TAB 5: 高级 */}
        {activeTab === "advanced" && (
          <div className="space-y-4">
            <section className="voltip-card space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-[14px] font-semibold text-fg">软件更新</h2>
                    {state.app_version && (
                      <span className="mono rounded-md border border-border bg-inset px-1.5 py-0.5 text-[11px] text-fg-muted">
                        v{state.app_version}
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[12px] text-fg-muted">
                    {update.state === "disabled" && "当前为本地开发构建，发布版将自动连接国内 OSS 镜像检查更新。"}
                    {update.state === "idle" && "优先通过国内 OSS 镜像检查并验证签名后安全更新（GitHub 自动兜底）。"}
                    {update.state === "checking" && "正在检查新版本…"}
                    {update.state === "up_to_date" && `已是最新版本（v${update.version}）。`}
                    {update.state === "available" && `发现新版本 v${update.version}，点击右侧即可下载安装。`}
                    {update.state === "downloading" &&
                      `正在下载 v${update.version}${downloadPct !== null ? `（${downloadPct}%）` : "…"}`}
                    {update.state === "ready" && `v${update.version} 已下载并校验通过，重启即可生效。`}
                    {update.state === "installing" && `正在安装 v${update.version} 并重启应用…`}
                    {update.state === "failed" && `更新失败：${update.message}`}
                    {update.state === "store" && `请通过应用商店更新至 v${update.version}。`}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {hasPendingUpdate ? (
                    <button
                      type="button"
                      onClick={triggerUpdateInstall}
                      className="h-8 rounded-lg bg-ink-btn px-3.5 text-[12.5px] font-medium text-ink-btn-fg transition-opacity hover:opacity-90">
                      {update.state === "ready" ? "立即重启更新" : "下载并更新"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={updateBusy || update.state === "disabled"}
                      onClick={triggerUpdateCheck}
                      className="h-8 rounded-lg border border-border bg-surface px-3.5 text-[12.5px] font-medium text-fg transition-colors hover:border-border-strong disabled:opacity-40">
                      {update.state === "checking"
                        ? "检查中…"
                        : update.state === "downloading"
                          ? "下载中…"
                          : update.state === "installing"
                            ? "安装中…"
                            : "检查更新"}
                    </button>
                  )}
                </div>
              </div>

              {update.state === "downloading" && (
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-inset">
                  <div
                    className="h-full rounded-full bg-ink-btn transition-all duration-200"
                    style={{ width: `${downloadPct ?? 25}%` }}
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-4 border-t border-border/70 pt-4">
                <div>
                  <div className="text-[13px] font-medium text-fg">自动检查更新</div>
                  <div className="text-[12px] text-fg-muted">
                    启动后及每 15 分钟后台检查新版本，下载就绪后再由你决定是否重启安装
                  </div>
                </div>
                <PillSwitch
                  checked={state.settings.auto_update}
                  label="自动检查更新"
                  onToggle={() => {
                    if (update.state === "disabled") return;
                    void backend.invoke("settings_set_auto_update", {
                      enabled: !state.settings.auto_update,
                    });
                  }}
                />
              </div>
            </section>

            <section className="voltip-card space-y-5 p-5">
            <div>
              <h2 className="text-[14px] font-semibold text-fg">接口地址</h2>
              <p className="mt-0.5 text-[12px] text-fg-muted">
                留空默认使用阿里云百炼北京站点，也可填入新加坡国际站或兼容网关地址。
              </p>
              <div className="mt-3 flex gap-2">
                <input
                  type="url"
                  value={customUrl}
                  onChange={(e) => setCustomUrl(e.target.value)}
                  placeholder="https://dashscope.aliyuncs.com/compatible-mode/v1"
                  className="mono h-9 flex-1 rounded-lg border border-border bg-inset px-3 text-[12.5px] text-fg outline-none focus:border-copper"
                />
                <button
                  type="button"
                  onClick={saveCustomEndpoint}
                  className="h-9 rounded-lg border border-border bg-surface px-3.5 text-[12.5px] font-medium text-fg hover:border-border-strong">
                  应用
                </button>
              </div>
            </div>

            <div className="border-t border-border/70 pt-4">
              <h2 className="text-[14px] font-semibold text-fg">网络代理</h2>
              <div className="mt-3 grid grid-cols-3 gap-1 rounded-xl border border-border bg-inset p-1">
                {[
                  { id: "system" as const, label: "跟随系统代理" },
                  { id: "off" as const, label: "直连" },
                  { id: "manual" as const, label: "手动代理" },
                ].map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setProxyMode(m.id)}
                    className={cx(
                      "rounded-lg py-1.5 text-[12.5px] font-medium transition-all",
                      proxyTab === m.id
                        ? "bg-surface text-fg shadow-xs"
                        : "text-fg-muted hover:text-fg",
                    )}>
                    {m.label}
                  </button>
                ))}
              </div>

              {proxyTab === "manual" && (
                <div className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={proxyServer}
                    onChange={(e) => setProxyServer(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void saveProxyServer();
                    }}
                    placeholder="http://127.0.0.1:7890 或 socks5://127.0.0.1:1080"
                    className="mono h-9 flex-1 rounded-lg border border-border bg-inset px-3 text-[12.5px] text-fg outline-none focus:border-copper"
                  />
                  <button
                    type="button"
                    onClick={() => void saveProxyServer()}
                    className="h-9 rounded-lg bg-ink-btn px-4 text-[12.5px] font-medium text-ink-btn-fg transition-opacity hover:opacity-90">
                    保存
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-border/70 pt-4 text-[12px] text-fg-subtle">
              <span>瞬言 · ShunYan · 基于 Voltip（AGPL-3.0）精简</span>
              <span className="mono">{state.app_version ? `v${state.app_version}` : ""}</span>
            </div>
          </section>
          </div>
        )}
      </div>

      <PricingModal
        open={pricingOpen}
        prices={customPrices}
        onSave={handleSavePrices}
        onClose={() => setPricingOpen(false)}
      />
    </div>
  );
}
