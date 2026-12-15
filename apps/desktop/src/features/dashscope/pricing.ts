import type { ProviderUse, UsageView } from "@voltip/shared";

export type UsageDayEntry = UsageView["days"][number];

/** DashScope (阿里云百炼) curated model catalog. */
export interface DashscopeModelOption {
  id: string;
  label: string;
  /** Short capability note shown inside the model picker menu. */
  capability: string;
  description: string;
  /** Whether the model uses WebSocket realtime streaming (ASR only). */
  streams?: boolean;
  /** Default reference unit price in CNY: per minute for ASR, per call for LLM. */
  defaultPricePerMinOrCall: number;
}

export const DASHSCOPE_ASR_MODELS: readonly DashscopeModelOption[] = [
  {
    id: "qwen3-asr-flash",
    label: "Qwen3 ASR Flash",
    capability: "中英混合 · 整段识别",
    description: "通义千问新一代语音识别，标点与口语识别最准",
    streams: false,
    defaultPricePerMinOrCall: 0.0132,
  },
  {
    id: "fun-asr-realtime",
    label: "Fun-ASR Realtime",
    capability: "边说边出字 · 实时流式",
    description: "WebSocket 实时流式识别，长句响应更快",
    streams: true,
    defaultPricePerMinOrCall: 0.0198,
  },
  {
    id: "qwen-audio-3.1-asr-flash-streaming",
    label: "Qwen-Audio 3.1 流式",
    capability: "实时流式",
    description: "千问实时流式语音识别模型",
    streams: true,
    defaultPricePerMinOrCall: 0.0132,
  },
  {
    id: "paraformer-realtime-v2",
    label: "Paraformer v2",
    capability: "多方言 · 实时流式",
    description: "阿里经典实时语音模型，稳定性高",
    streams: true,
    defaultPricePerMinOrCall: 0.0144,
  },
];

export const DASHSCOPE_LLM_MODELS: readonly DashscopeModelOption[] = [
  {
    id: "qwen-plus",
    label: "Qwen Plus",
    capability: "推荐 · 均衡自然",
    description: "润色自然度与延迟最均衡",
    defaultPricePerMinOrCall: 0.0006,
  },
  {
    id: "qwen-flash",
    label: "Qwen Flash",
    capability: "极速低价",
    description: "响应最快，费用几乎可忽略",
    defaultPricePerMinOrCall: 0.00015,
  },
  {
    id: "qwen-turbo",
    label: "Qwen Turbo",
    capability: "轻量顺句",
    description: "适合日常快速去口语词",
    defaultPricePerMinOrCall: 0.0002,
  },
  {
    id: "qwen-max",
    label: "Qwen Max",
    capability: "旗舰改写",
    description: "复杂专业表达与书面语润色最佳",
    defaultPricePerMinOrCall: 0.003,
  },
];

/** User-customized unit prices stored locally (`modelId -> CNY per minute (ASR) or per call (LLM)`). */
export type CustomPriceMap = Record<string, number>;

const PRICE_STORAGE_KEY = "voltip.dashscope.unit_prices.v1";

export function loadCustomPrices(): CustomPriceMap {
  try {
    const raw = window.localStorage.getItem(PRICE_STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: CustomPriceMap = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) {
        out[k] = v;
      }
    }
    return out;
  } catch {
    return {};
  }
}

export function saveCustomPrices(prices: CustomPriceMap): void {
  try {
    if (Object.keys(prices).length === 0) {
      window.localStorage.removeItem(PRICE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(PRICE_STORAGE_KEY, JSON.stringify(prices));
    }
  } catch {
    // Ignore storage quota / private mode errors.
  }
}

/** Whether a DashScope ASR model uses WebSocket realtime streaming. */
export function isStreamingDashscopeModel(model: string | undefined): boolean {
  const m = (model ?? "").trim().toLowerCase();
  return (
    m.includes("realtime") ||
    m.includes("streaming") ||
    m.includes("paraformer")
  );
}

/** Friendly human label for a model ID (falls back to raw ID for custom models). */
export function friendlyModelName(service: "asr" | "llm", modelId: string | undefined): string {
  const id = (modelId ?? "").trim();
  if (!id) return service === "asr" ? "百炼语音识别" : "千问润色";
  const list = service === "asr" ? DASHSCOPE_ASR_MODELS : DASHSCOPE_LLM_MODELS;
  const hit = list.find((m) => m.id === id);
  return hit ? hit.label : id;
}

/** Resolve reference or user-overridden unit rate (CNY per second for ASR, per call for LLM). */
export function unitRateCny(
  service: "asr" | "llm",
  model: string | null | undefined,
  customPrices: CustomPriceMap = {},
): {
  /** Rate per second (ASR) or per call (LLM). */
  rate: number;
  /** Display rate per minute (ASR) or per call (LLM). */
  displayPrice: number;
  label: string;
  known: boolean;
} {
  const raw = (model ?? "").trim();
  const m = raw.toLowerCase();

  // Check exact user override first (stored in CNY/min for ASR, CNY/call for LLM).
  if (raw && typeof customPrices[raw] === "number") {
    const p = customPrices[raw];
    return service === "asr"
      ? { rate: p / 60, displayPrice: p, label: `¥${formatUnitPrice(p)}/分`, known: true }
      : { rate: p, displayPrice: p, label: `≈¥${formatUnitPrice(p)}/次`, known: true };
  }

  if (service === "asr") {
    if (m.includes("fun-asr-realtime")) {
      return { rate: 0.0198 / 60, displayPrice: 0.0198, label: "¥0.020/分", known: true };
    }
    if (m.includes("paraformer")) {
      return { rate: 0.0144 / 60, displayPrice: 0.0144, label: "¥0.014/分", known: true };
    }
    if (m.includes("qwen3-asr") || m.includes("qwen-audio") || m.includes("fun-asr-flash")) {
      return { rate: 0.0132 / 60, displayPrice: 0.0132, label: "¥0.013/分", known: true };
    }
    return { rate: 0.015 / 60, displayPrice: 0.015, label: "参考 ¥0.015/分", known: false };
  }

  if (m.includes("flash")) {
    return { rate: 0.00015, displayPrice: 0.00015, label: "≈¥0.0002/次", known: true };
  }
  if (m.includes("turbo")) {
    return { rate: 0.0002, displayPrice: 0.0002, label: "≈¥0.0002/次", known: true };
  }
  if (m.includes("max")) {
    return { rate: 0.003, displayPrice: 0.003, label: "≈¥0.003/次", known: true };
  }
  if (m.includes("plus")) {
    return { rate: 0.0006, displayPrice: 0.0006, label: "≈¥0.0006/次", known: true };
  }
  return { rate: 0.0005, displayPrice: 0.0005, label: "参考 ¥0.0005/次", known: false };
}

function formatUnitPrice(n: number): string {
  if (n === 0) return "0";
  if (n < 0.001) return n.toFixed(4);
  if (n < 0.1) return n.toFixed(3);
  return n.toFixed(2);
}

export interface ModelCostRow {
  provider: string;
  service: "asr" | "llm";
  model: string;
  displayName: string;
  amount: number;
  amountText: string;
  rateLabel: string;
  knownRate: boolean;
  costCny: number;
}

export interface PeriodSummary {
  asrSeconds: number;
  llmCalls: number;
  costCny: number;
  rows: ModelCostRow[];
}

export function formatSecondsCompact(seconds: number): string {
  if (seconds <= 0) return "0 秒";
  if (seconds < 60) return `${seconds} 秒`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  if (mins < 60) return rem > 0 ? `${mins} 分 ${rem} 秒` : `${mins} 分钟`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours} 小时 ${remMins} 分` : `${hours} 小时`;
}

export function formatCny(amount: number): string {
  if (amount <= 0) return "¥0.00";
  if (amount < 0.01) return `¥${amount.toFixed(4)}`;
  return `¥${amount.toFixed(2)}`;
}

/** Aggregate cloud (non-local) `ProviderUse` entries into totals + per-model cost rows. */
export function summarizeUsage(
  entries: readonly ProviderUse[],
  customPrices: CustomPriceMap = {},
): PeriodSummary {
  let asrSeconds = 0;
  let llmCalls = 0;
  let costCny = 0;
  const cloudEntries = entries.filter((e) => e.provider !== "local");

  const rows: ModelCostRow[] = cloudEntries.map((entry) => {
    const model = entry.model?.trim() || (entry.service === "asr" ? "百炼语音识别" : "千问润色");
    const { rate, label, known } = unitRateCny(entry.service, model, customPrices);
    const cost = entry.amount * rate;
    if (entry.service === "asr") {
      asrSeconds += entry.amount;
    } else {
      llmCalls += entry.amount;
    }
    costCny += cost;
    return {
      provider: entry.provider,
      service: entry.service,
      model,
      displayName: friendlyModelName(entry.service, model),
      amount: entry.amount,
      amountText: entry.service === "asr" ? formatSecondsCompact(entry.amount) : `${entry.amount} 次`,
      rateLabel: label,
      knownRate: known,
      costCny: cost,
    };
  });
  rows.sort((a, b) => b.costCny - a.costCny || b.amount - a.amount);
  return { asrSeconds, llmCalls, costCny, rows };
}

/** Estimate daily CNY cost for a 7-day chart bar using weighted monthly effective rates when
 *  available, falling back to currently configured models so switching models today doesn't
 *  distort historical bars. */
export function estimateDayCost(
  day: UsageDayEntry,
  asrModel: string | undefined,
  llmModel: string | undefined,
  customPrices: CustomPriceMap = {},
  weightedAsrRatePerSec?: number,
  weightedLlmRatePerCall?: number,
): number {
  const asrRate = weightedAsrRatePerSec ?? unitRateCny("asr", asrModel, customPrices).rate;
  const llmRate = weightedLlmRatePerCall ?? unitRateCny("llm", llmModel, customPrices).rate;
  return day.asr_seconds * asrRate + day.refine * llmRate;
}

/** Short display label for `YYYY-MM-DD` -> `M/D` (or `今天`). */
export function shortDayLabel(day: string, isLast: boolean): string {
  if (isLast) return "今天";
  const parts = day.split("-");
  if (parts.length === 3) {
    return `${Number(parts[1])}/${Number(parts[2])}`;
  }
  return day;
}
