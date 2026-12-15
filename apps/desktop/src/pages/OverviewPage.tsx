import { presetLabel, recentTimeLabel } from "@voltip/shared";
import { Icon, cx, useBackend, useI18n, useUiState } from "@voltip/ui";
import { useMemo, useState } from "react";
import { useRouter } from "../app/router";
import { resolvePlatform } from "../app/platform";
import { useShell } from "../app/shell-context";
import {
  CopyButton,
  ModelPickerMenu,
  PillSwitch,
  PricingModal,
} from "../components/Controls";
import {
  type CustomPriceMap,
  estimateDayCost,
  formatCny,
  formatSecondsCompact,
  loadCustomPrices,
  saveCustomPrices,
  shortDayLabel,
  summarizeUsage,
} from "../features/dashscope/pricing";
import { triggerDisplayLabel } from "../shell/MinimalShell";

type ChartMetric = "cost" | "duration";

function splitCny(amount: number): { symbol: string; value: string } {
  const formatted = formatCny(amount);
  return { symbol: formatted.slice(0, 1), value: formatted.slice(1) };
}

/** Single-screen Overview tailored to 980×680:
 *  Zero scrolling needed to glance at monthly/daily DashScope cost, 7-day trend (cost or duration),
 *  per-model breakdown with editable unit prices, 3 recent transcripts, and a quiet model footer. */
export function OverviewPage() {
  const { backend } = useBackend();
  const { locale } = useI18n();
  const { navigate } = useRouter();
  const shell = useShell();
  const state = useUiState();

  const [quickKey, setQuickKey] = useState("");
  const [savingKey, setSavingKey] = useState(false);
  const [chartMetric, setChartMetric] = useState<ChartMetric>("cost");
  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [showAllModels, setShowAllModels] = useState(false);
  const [pricingOpen, setPricingOpen] = useState(false);
  const [customPrices, setCustomPrices] = useState<CustomPriceMap>(() => loadCustomPrices());

  const aliyunStatus = state.engines.providers.find((p) => p.id === "aliyun");
  const isMac = resolvePlatform(state.identity?.platform) === "macos";
  const hasAliyunKey = aliyunStatus?.asr?.key.set === true;
  const triggerLabel = triggerDisplayLabel(state.settings.solo_key, state.settings.hotkey, isMac);

  const providersMap = state.settings.engines.providers ?? {};
  const currentAsrModel =
    providersMap.aliyun?.asr_model || state.engines.asr_model || "qwen3-asr-flash";
  const currentLlmModel =
    providersMap.aliyun?.llm_model || state.engines.refine_model || "qwen-plus";
  const refineOn = state.settings.engines.refine_enabled;
  const activePreset = state.settings.engines.refine_preset;

  const usage = state.usage;
  const todaySummary = useMemo(
    () => summarizeUsage(usage.others_today, customPrices),
    [usage.others_today, customPrices],
  );
  const monthSummary = useMemo(
    () => summarizeUsage(usage.others, customPrices),
    [usage.others, customPrices],
  );

  // Derive weighted monthly effective rates so switching models today doesn't distort past 7-day bars.
  const weightedRates = useMemo(() => {
    let asrSec = 0;
    let asrCost = 0;
    let llmCalls = 0;
    let llmCost = 0;
    for (const r of monthSummary.rows) {
      if (r.service === "asr") {
        asrSec += r.amount;
        asrCost += r.costCny;
      } else {
        llmCalls += r.amount;
        llmCost += r.costCny;
      }
    }
    return {
      asrRatePerSec: asrSec > 0 ? asrCost / asrSec : undefined,
      llmRatePerCall: llmCalls > 0 ? llmCost / llmCalls : undefined,
    };
  }, [monthSummary.rows]);

  const weekDays = useMemo(() => {
    const days = usage.days;
    const enriched = days.map((d, idx) => ({
      ...d,
      cost: estimateDayCost(
        d,
        currentAsrModel,
        currentLlmModel,
        customPrices,
        weightedRates.asrRatePerSec,
        weightedRates.llmRatePerCall,
      ),
      label: shortDayLabel(d.day, idx === days.length - 1),
    }));
    const maxCost = Math.max(0.01, ...enriched.map((d) => d.cost));
    const maxSec = Math.max(10, ...enriched.map((d) => d.asr_seconds));
    return enriched.map((d) => {
      const value = chartMetric === "cost" ? d.cost : d.asr_seconds;
      const maxVal = chartMetric === "cost" ? maxCost : maxSec;
      const ratio = value > 0 ? Math.max(0.07, value / maxVal) : 0;
      return { ...d, ratio };
    });
  }, [usage.days, currentAsrModel, currentLlmModel, customPrices, weightedRates, chartMetric]);

  const weekTotals = useMemo(() => {
    let asrSec = 0;
    let refine = 0;
    let cost = 0;
    for (const d of weekDays) {
      asrSec += d.asr_seconds;
      refine += d.refine;
      cost += d.cost;
    }
    return { asrSec, refine, cost };
  }, [weekDays]);

  const recentEntries = state.history_recent.slice(0, 3);

  const saveQuickAliyunKey = async () => {
    const trimmed = quickKey.trim();
    if (!trimmed) return;
    setSavingKey(true);
    try {
      await backend.invoke("provider_key_set", {
        provider: "aliyun",
        kind: "asr",
        value: trimmed,
      });
      const existingAliyun = state.settings.engines.providers?.aliyun ?? {};
      await backend.invoke("settings_set_engines", {
        engines: {
          ...state.settings.engines,
          asr_provider: "aliyun",
          llm_provider: "aliyun",
          providers: {
            ...state.settings.engines.providers,
            aliyun: {
              ...existingAliyun,
              asr_model: existingAliyun.asr_model || "qwen3-asr-flash",
              llm_model: existingAliyun.llm_model || "qwen-plus",
            },
          },
        },
      });
      setQuickKey("");
      shell.toast({ message: "阿里云百炼已就绪，按住快捷键即可说话", duration: 3000 });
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

  const updateAliyunModel = (kind: "asr" | "llm", model: string) => {
    const existingAliyun = state.settings.engines.providers?.aliyun ?? {};
    void backend.invoke("settings_set_engines", {
      engines: {
        ...state.settings.engines,
        ...(kind === "asr" ? { asr_provider: "aliyun" } : { llm_provider: "aliyun" }),
        providers: {
          ...state.settings.engines.providers,
          aliyun: {
            ...existingAliyun,
            ...(kind === "asr" ? { asr_model: model } : { llm_model: model }),
          },
        },
      },
    });
  };

  const toggleRefine = () => {
    void backend.invoke("settings_set_engines", {
      engines: {
        ...state.settings.engines,
        refine_enabled: !refineOn,
      },
    });
  };

  const handleSavePrices = (next: CustomPriceMap) => {
    setCustomPrices(next);
    saveCustomPrices(next);
    shell.toast({ message: "参考单价已更新", duration: 2000 });
  };

  const monthPrice = splitCny(monthSummary.costCny);
  const todayPrice = splitCny(todaySummary.costCny);
  const visibleModels = showAllModels ? monthSummary.rows : monthSummary.rows.slice(0, 4);
  const activeDay = hoveredDay !== null ? weekDays[hoveredDay] : undefined;

  return (
    <div className="flex flex-col gap-3.5 pb-3" data-testid="page-overview">
      {/* Compact inline setup banner only when Aliyun API key is missing */}
      {!hasAliyunKey && (
        <section className="voltip-card flex flex-col gap-2.5 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[13.5px] font-semibold text-fg">
                填入阿里云百炼 API Key 即可开始语音输入
              </h2>
              <p className="mt-0.5 text-[12px] text-fg-muted">
                语音识别与千问润色共用同一把 Key，安全保存在{" "}
                {isMac ? "macOS 钥匙串" : "Windows 凭据管理器"}中。
              </p>
            </div>
            <button
              type="button"
              onClick={() => void backend.providerConsoleOpen("aliyun", "key")}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-copper-text hover:underline">
              获取百炼 Key
              <Icon name="external" size={12} />
            </button>
          </div>
          <div className="flex gap-2">
            <input
              type="password"
              value={quickKey}
              onChange={(e) => setQuickKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveQuickAliyunKey();
              }}
              placeholder="粘贴 sk-... 开头的阿里云百炼 API Key"
              className="mono h-9 flex-1 rounded-lg border border-border bg-inset px-3 text-[12.5px] text-fg outline-none focus:border-copper"
            />
            <button
              type="button"
              disabled={!quickKey.trim() || savingKey}
              onClick={() => void saveQuickAliyunKey()}
              className="h-9 rounded-lg bg-ink-btn px-4 text-[13px] font-medium text-ink-btn-fg transition-opacity hover:opacity-90 disabled:opacity-40">
              {savingKey ? "保存中…" : "保存并启用"}
            </button>
          </div>
        </section>
      )}

      {/* Unified KPI Surface: Monthly Cost (primary) | Today Cost | Monthly Volume */}
      <section
        className="voltip-card grid grid-cols-1 divide-y divide-border/70 sm:grid-cols-3 sm:divide-x sm:divide-y-0"
        data-testid="usage-kpis">
        {/* Primary KPI: Month Cost */}
        <div className="px-5 py-4">
          <div className="text-[12px] font-medium text-fg-subtle">本月预估费用</div>
          <div className="mt-1.5 flex items-baseline gap-0.5 text-[32px] leading-none font-semibold tracking-tight text-fg tabular-nums">
            <span className="text-[17px] font-normal text-fg-subtle">{monthPrice.symbol}</span>
            <span>{monthPrice.value}</span>
          </div>
          <div className="mt-2.5 text-[12px] text-fg-muted">
            语音 {formatSecondsCompact(monthSummary.asrSeconds)} · 润色 {monthSummary.llmCalls} 次
          </div>
        </div>

        {/* Secondary KPI: Today Cost */}
        <div className="px-5 py-4">
          <div className="text-[12px] font-medium text-fg-subtle">今日预估费用</div>
          <div className="mt-2 flex items-baseline gap-0.5 text-[26px] leading-none font-semibold tracking-tight text-fg tabular-nums">
            <span className="text-[15px] font-normal text-fg-subtle">{todayPrice.symbol}</span>
            <span>{todayPrice.value}</span>
          </div>
          <div className="mt-2.5 text-[12px] text-fg-muted">
            语音 {formatSecondsCompact(todaySummary.asrSeconds)} · 润色 {todaySummary.llmCalls} 次
          </div>
        </div>

        {/* Tertiary KPI: Monthly Volume */}
        <div className="px-5 py-4">
          <div className="text-[12px] font-medium text-fg-subtle">本月听写用量</div>
          <div className="mt-2 flex items-baseline gap-1 text-[26px] leading-none font-semibold tracking-tight text-fg tabular-nums">
            <span>
              {monthSummary.asrSeconds >= 60
                ? Math.round(monthSummary.asrSeconds / 60)
                : monthSummary.asrSeconds}
            </span>
            <span className="text-[13px] font-normal text-fg-subtle">
              {monthSummary.asrSeconds >= 60 ? "分钟" : "秒"}
            </span>
          </div>
          <div className="mt-2.5 text-[12px] text-fg-muted">
            近 7 天约 {formatCny(weekTotals.cost)} · 历史 {state.history_total} 条
          </div>
        </div>
      </section>

      {/* Side-by-side Analytics: 7-Day Trend + Model Breakdown */}
      <section className="grid grid-cols-1 gap-3.5 md:grid-cols-12">
        {/* 7-day trend chart with Cost / Duration toggle & floating hover tooltip */}
        <div className="voltip-card relative flex flex-col justify-between p-4 md:col-span-7">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-fg">近 7 天</h2>
              <p className="mt-0.5 text-[12px] text-fg-muted tabular-nums">
                识别 {formatSecondsCompact(weekTotals.asrSec)} · 润色 {weekTotals.refine} 次 · 约{" "}
                {formatCny(weekTotals.cost)}
              </p>
            </div>

            <div className="flex items-center gap-0.5 rounded-lg border border-border bg-inset p-0.5">
              {(
                [
                  { id: "cost", label: "费用" },
                  { id: "duration", label: "时长" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChartMetric(opt.id)}
                  className={cx(
                    "rounded-md px-2.5 py-0.5 text-[11.5px] font-medium transition-colors",
                    chartMetric === opt.id
                      ? "bg-surface text-fg shadow-xs"
                      : "text-fg-muted hover:text-fg",
                  )}>
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Floating hover detail pill (never shifts header height) */}
          {activeDay && (
            <div className="pointer-events-none absolute top-[54px] right-4 z-10 rounded-lg border border-border bg-surface/95 px-2.5 py-1.5 text-[11.5px] shadow-md backdrop-blur-sm">
              <div className="font-medium text-fg">{activeDay.day}</div>
              <div className="mt-0.5 text-fg-muted tabular-nums">
                {formatSecondsCompact(activeDay.asr_seconds)} · 润色 {activeDay.refine} 次 ·{" "}
                <span className="font-medium text-fg">{formatCny(activeDay.cost)}</span>
              </div>
            </div>
          )}

          <div className="mt-4 grid h-[126px] grid-cols-7 items-end gap-2">
            {weekDays.map((d, idx) => {
              const isToday = idx === weekDays.length - 1;
              const isHovered = hoveredDay === idx;
              const topText =
                chartMetric === "cost"
                  ? d.cost > 0
                    ? d.cost < 0.01
                      ? "<¥0.01"
                      : `¥${d.cost.toFixed(2)}`
                    : ""
                  : d.asr_seconds >= 60
                    ? `${Math.round(d.asr_seconds / 60)}m`
                    : d.asr_seconds > 0
                      ? `${d.asr_seconds}s`
                      : "";
              const barPx = d.ratio > 0 ? Math.max(6, Math.round(d.ratio * 78)) : 0;

              return (
                <button
                  key={d.day}
                  type="button"
                  onMouseEnter={() => setHoveredDay(idx)}
                  onMouseLeave={() => setHoveredDay(null)}
                  onFocus={() => setHoveredDay(idx)}
                  onBlur={() => setHoveredDay(null)}
                  className="group flex h-full flex-col items-center justify-end gap-1.5 outline-none">
                  <div className="flex w-full flex-1 flex-col items-center justify-end gap-1 border-b border-border/80">
                    {topText && (
                      <span
                        className={cx(
                          "text-[11px] leading-none tabular-nums transition-colors",
                          isToday || isHovered ? "font-medium text-fg" : "text-fg-subtle",
                        )}>
                        {topText}
                      </span>
                    )}
                    {barPx > 0 && (
                      <div
                        className={cx(
                          "w-[24px] rounded-t-[4px] transition-all duration-200 ease-out",
                          isToday
                            ? "bg-copper"
                            : isHovered
                              ? "bg-fg-muted"
                              : "bg-bar-muted",
                        )}
                        style={{ height: `${barPx}px` }}
                      />
                    )}
                  </div>
                  <span
                    className={cx(
                      "text-[11.5px] tabular-nums",
                      isToday ? "font-semibold text-fg" : "text-fg-subtle",
                    )}>
                    {d.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Monthly per-model breakdown + editable unit prices */}
        <div className="voltip-card flex flex-col justify-between p-4 md:col-span-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14px] font-semibold text-fg">本月模型明细</h2>
              <div className="flex items-center gap-3 text-[12px]">
                <button
                  type="button"
                  onClick={() => setPricingOpen(true)}
                  className="font-medium text-fg-muted transition-colors hover:text-fg">
                  单价
                </button>
                <button
                  type="button"
                  onClick={() => void backend.providerConsoleOpen("aliyun", "quota")}
                  className="inline-flex items-center gap-1 font-medium text-fg-muted transition-colors hover:text-copper-text">
                  百炼额度
                  <Icon name="external" size={11} />
                </button>
              </div>
            </div>

            {monthSummary.rows.length === 0 ? (
              <div className="mt-5 flex flex-col items-center justify-center rounded-xl bg-inset/70 py-7 text-center">
                <p className="text-[12.5px] text-fg-muted">本月暂无百炼调用记录</p>
                <p className="mt-1 text-[12px] text-fg-subtle">
                  按住 {triggerLabel} 说句话即可自动统计
                </p>
              </div>
            ) : (
              <>
                <ul className="mt-2.5 flex flex-col divide-y divide-border/70">
                  {visibleModels.map((row) => (
                    <li
                      key={`${row.provider}-${row.service}-${row.model}`}
                      className="flex items-center justify-between gap-2 py-2 first:pt-1 last:pb-0">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-inset px-1.5 py-0.5 text-[10.5px] font-medium text-fg-muted">
                            {row.service === "asr" ? "语音" : "润色"}
                          </span>
                          <span className="truncate text-[12.5px] font-medium text-fg" title={row.model}>
                            {row.displayName}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11.5px] text-fg-subtle tabular-nums">
                          {row.amountText} · {row.rateLabel}
                        </div>
                      </div>
                      <span className="shrink-0 text-[13px] font-semibold text-fg tabular-nums">
                        {formatCny(row.costCny)}
                      </span>
                    </li>
                  ))}
                </ul>
                {monthSummary.rows.length > 4 && (
                  <button
                    type="button"
                    onClick={() => setShowAllModels((v) => !v)}
                    className="mt-2 text-[12px] font-medium text-fg-muted hover:text-fg">
                    {showAllModels ? "收起" : `查看全部 ${monthSummary.rows.length} 个模型`}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </section>

      {/* Recent Dictations (3 crisp rows visible in first viewport) */}
      <section className="voltip-card px-5 py-3.5">
        <div className="mb-1.5 flex items-center justify-between">
          <h2 className="text-[14px] font-semibold text-fg">最近听写</h2>
          <button
            type="button"
            onClick={() => navigate({ name: "history" })}
            className="inline-flex items-center gap-1 text-[12px] font-medium text-fg-muted transition-colors hover:text-fg">
            全部历史
            <Icon name="arrowRight" size={12} />
          </button>
        </div>

        {recentEntries.length === 0 ? (
          <div className="py-5 text-center text-[12.5px] text-fg-subtle">
            在任意窗口按住 <kbd className="mono font-medium text-fg">{triggerLabel}</kbd> 说话，结果会出现在这里
          </div>
        ) : (
          <ul className="divide-y divide-border/70">
            {recentEntries.map((entry) => (
              <li
                key={entry.id}
                className="group flex items-center justify-between gap-3 py-2.5 first:pt-1 last:pb-0">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] text-fg select-text" title={entry.text}>
                    {entry.text}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  {entry.refined && (
                    <span className="text-[11.5px] text-copper-text">已润色</span>
                  )}
                  <span className="text-[12px] text-fg-subtle tabular-nums">
                    {recentTimeLabel(entry.at_ms, Date.now(), locale)}
                  </span>
                  <CopyButton text={entry.text} compact />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Quiet bottom model summary strip (inline switches without crowding the top) */}
      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[12px] text-fg-muted">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-fg-subtle">识别</span>
          <ModelPickerMenu
            service="asr"
            value={currentAsrModel}
            onSelect={(id) => updateAliyunModel("asr", id)}
            customPrices={customPrices}
            direction="up"
          />
          <span className="text-border-strong">·</span>
          <span className="text-fg-subtle">润色</span>
          <PillSwitch checked={refineOn} onToggle={toggleRefine} label="开关千问润色" />
          {refineOn && (
            <>
              <ModelPickerMenu
                service="llm"
                value={currentLlmModel}
                onSelect={(id) => updateAliyunModel("llm", id)}
                customPrices={customPrices}
                direction="up"
              />
              <span className="rounded-md bg-inset px-1.5 py-0.5 text-[11px] text-fg-muted">
                {presetLabel(activePreset, state.presets, locale)}
              </span>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => navigate({ name: "settings", section: "service" })}
          className="text-[12px] font-medium text-fg-subtle transition-colors hover:text-fg">
          模型与单价设置 →
        </button>
      </footer>

      <PricingModal
        open={pricingOpen}
        prices={customPrices}
        onSave={handleSavePrices}
        onClose={() => setPricingOpen(false)}
      />
    </div>
  );
}
