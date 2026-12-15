import { describe, expect, it } from "vitest";
import {
  estimateDayCost,
  formatCny,
  formatSecondsCompact,
  friendlyModelName,
  isStreamingDashscopeModel,
  shortDayLabel,
  summarizeUsage,
  unitRateCny,
} from "./pricing";

describe("dashscope pricing & usage summary", () => {
  it("excludes local models and aggregates cloud ASR seconds and LLM calls accurately", () => {
    const summary = summarizeUsage([
      { provider: "local", service: "asr", model: "qwen3-asr-0.6b", amount: 999 },
      { provider: "aliyun", service: "asr", model: "qwen3-asr-flash", amount: 120 },
      { provider: "aliyun", service: "asr", model: "fun-asr-realtime", amount: 60 },
      { provider: "aliyun", service: "llm", model: "qwen-plus", amount: 10 },
    ]);
    expect(summary.asrSeconds).toBe(180);
    expect(summary.llmCalls).toBe(10);
    expect(summary.rows).toHaveLength(3);
    expect(summary.costCny).toBeCloseTo(120 * (0.0132 / 60) + 60 * (0.0198 / 60) + 10 * 0.0006, 6);
  });

  it("respects custom user unit price overrides", () => {
    const custom = { "qwen3-asr-flash": 0.06 }; // ¥0.06/min => ¥0.001/sec
    const rate = unitRateCny("asr", "qwen3-asr-flash", custom);
    expect(rate.rate).toBeCloseTo(0.001, 6);
    expect(rate.known).toBe(true);
    const summary = summarizeUsage(
      [{ provider: "aliyun", service: "asr", model: "qwen3-asr-flash", amount: 60 }],
      custom,
    );
    expect(summary.costCny).toBeCloseTo(0.06, 6);
  });

  it("identifies streaming models and friendly labels", () => {
    expect(isStreamingDashscopeModel("qwen3-asr-flash")).toBe(false);
    expect(isStreamingDashscopeModel("fun-asr-realtime")).toBe(true);
    expect(isStreamingDashscopeModel("paraformer-realtime-v2")).toBe(true);
    expect(friendlyModelName("asr", "qwen3-asr-flash")).toBe("Qwen3 ASR Flash");
    expect(friendlyModelName("llm", "my-custom-qwen")).toBe("my-custom-qwen");
  });

  it("formats compact durations, CNY prices, and short day labels", () => {
    expect(formatSecondsCompact(0)).toBe("0 秒");
    expect(formatSecondsCompact(45)).toBe("45 秒");
    expect(formatSecondsCompact(125)).toBe("2 分 5 秒");
    expect(formatSecondsCompact(3660)).toBe("1 小时 1 分");
    expect(formatCny(0)).toBe("¥0.00");
    expect(formatCny(0.0024)).toBe("¥0.0024");
    expect(formatCny(1.5)).toBe("¥1.50");
    expect(shortDayLabel("2026-12-15", true)).toBe("今天");
    expect(shortDayLabel("2026-12-14", false)).toBe("12/14");
  });

  it("estimates daily cost from usage day entry", () => {
    const cost = estimateDayCost(
      { day: "2026-12-15", asr_seconds: 100, refine: 5 },
      "qwen3-asr-flash",
      "qwen-flash",
    );
    expect(cost).toBeCloseTo(
      100 * unitRateCny("asr", "qwen3-asr-flash").rate + 5 * unitRateCny("llm", "qwen-flash").rate,
      6,
    );
  });
});
