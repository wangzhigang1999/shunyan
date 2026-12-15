import { Icon, cx } from "@voltip/ui";
import { useEffect, useRef, useState } from "react";
import { copyText, useShell } from "../app/shell-context";
import {
  DASHSCOPE_ASR_MODELS,
  DASHSCOPE_LLM_MODELS,
  type CustomPriceMap,
  type DashscopeModelOption,
  friendlyModelName,
  unitRateCny,
} from "../features/dashscope/pricing";

/** Tactile pill switch with crisp circular white thumb. */
export function PillSwitch({
  checked,
  onToggle,
  label,
}: {
  checked: boolean;
  onToggle: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onToggle}
      className={cx(
        "relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors",
        checked ? "bg-copper" : "bg-border-strong",
      )}>
      <span
        className={cx(
          "block h-4 w-4 rounded-full bg-switch-thumb shadow-xs transition-transform duration-150",
          checked ? "translate-x-4" : "translate-x-0",
        )}
      />
    </button>
  );
}

/** Shared copy button: verifies actual clipboard write success before showing checkmark;
 *  quiet on success (no noisy toast), alerts via toast only on failure. */
export function CopyButton({
  text,
  compact = false,
  className,
}: {
  text: string;
  compact?: boolean;
  className?: string;
}) {
  const shell = useShell();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleClick = async () => {
    const ok = await copyText(text);
    if (!ok) {
      shell.toast({ message: "无法访问剪贴板，请手动选中复制", tone: "danger", duration: 3500 });
      return;
    }
    setCopied(true);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1200);
  };

  if (compact) {
    return (
      <button
        type="button"
        onClick={() => void handleClick()}
        title={copied ? "已复制" : "复制文本"}
        aria-label={copied ? "已复制" : "复制文本"}
        className={cx(
          "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition-colors",
          copied
            ? "bg-ok-soft text-ok-text"
            : "text-fg-subtle hover:bg-inset2 hover:text-fg",
          className,
        )}>
        <Icon name={copied ? "check" : "copy"} size={13} />
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleClick()}
      aria-label={copied ? "已复制" : "复制文本"}
      className={cx(
        "inline-flex h-7 w-[66px] shrink-0 items-center justify-center gap-1 rounded-lg border text-[12px] font-medium transition-colors",
        copied
          ? "border-ok/40 bg-ok-soft text-ok-text"
          : "border-border bg-surface text-fg-muted hover:border-border-strong hover:text-fg",
        className,
      )}>
      <Icon name={copied ? "check" : "copy"} size={12} />
      <span>{copied ? "已复制" : "复制"}</span>
    </button>
  );
}

/** Pure custom dropdown button + Popover menu (zero native `<select>` browser arrows). */
export function StyledSelect({
  value,
  onChange,
  options,
  ariaLabel,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  options: readonly { value: string; label: string }[];
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((opt) => opt.value === value) ?? options[0];

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className={cx("relative inline-block shrink-0", className ?? "w-full")}>
      <button
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-lg border border-border bg-inset px-3 text-left text-[13px] text-fg outline-none transition-colors hover:border-border-strong focus:border-copper">
        <span className="truncate">{current?.label ?? value}</span>
        <Icon
          name="chevronDown"
          size={13}
          className={cx("shrink-0 text-fg-subtle transition-transform", open && "rotate-180")}
        />
      </button>

      {open && (
        <div
          role="listbox"
          className="absolute right-0 z-50 mt-1 max-h-60 min-w-full overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-pop">
          {options.map((opt) => {
            const active = opt.value === value;
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={active}
                onClick={() => {
                  onChange(opt.value);
                  setOpen(false);
                }}
                className={cx(
                  "flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[12.5px] transition-colors",
                  active ? "bg-copper-soft font-medium text-fg" : "text-fg-muted hover:bg-inset hover:text-fg",
                )}>
                <span className="truncate">{opt.label}</span>
                {active && <Icon name="check" size={12} className="shrink-0 text-copper" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Rich custom Popover selector for DashScope ASR / LLM models:
 *  friendly label when closed; capability, price, checkmark & explicit custom-model flow when open. */
export function ModelPickerMenu({
  service,
  value,
  onSelect,
  customPrices,
  align = "left",
  direction = "down",
  triggerClassName,
}: {
  service: "asr" | "llm";
  value: string;
  onSelect: (modelId: string) => void;
  customPrices: CustomPriceMap;
  align?: "left" | "right";
  direction?: "up" | "down";
  triggerClassName?: string;
}) {
  const [open, setOpen] = useState(false);
  const [customMode, setCustomMode] = useState(false);
  const [draft, setDraft] = useState(value);
  const rootRef = useRef<HTMLDivElement>(null);

  const models: readonly DashscopeModelOption[] =
    service === "asr" ? DASHSCOPE_ASR_MODELS : DASHSCOPE_LLM_MODELS;
  const isKnown = models.some((m) => m.id === value);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setCustomMode(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setCustomMode(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const commitCustom = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onSelect(trimmed);
    setCustomMode(false);
    setOpen(false);
  };

  return (
    <div ref={rootRef} className="relative inline-block">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setCustomMode(false);
          setDraft(value);
        }}
        className={cx(
          "inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12.5px] font-medium text-fg transition-colors hover:bg-inset",
          triggerClassName,
        )}>
        <span className="truncate">{friendlyModelName(service, value)}</span>
        <Icon name="chevronDown" size={12} className="shrink-0 text-fg-subtle" />
      </button>

      {open && (
        <div
          role="menu"
          className={cx(
            "absolute z-50 w-[300px] rounded-xl border border-border bg-surface p-1.5 shadow-pop",
            align === "right" ? "right-0" : "left-0",
            direction === "up" ? "bottom-full mb-1.5" : "top-full mt-1.5",
          )}>
          <div className="px-2.5 py-1.5 text-[11px] font-medium text-fg-subtle">
            {service === "asr" ? "百炼语音识别模型" : "千问润色模型"}
          </div>

          <div className="flex flex-col gap-0.5">
            {models.map((m) => {
              const active = value === m.id;
              const rate = unitRateCny(service, m.id, customPrices);
              return (
                <button
                  key={m.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={active}
                  onClick={() => {
                    onSelect(m.id);
                    setOpen(false);
                  }}
                  className={cx(
                    "flex w-full items-start justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors",
                    active ? "bg-copper-soft" : "hover:bg-inset",
                  )}>
                  <div className="flex min-w-0 items-start gap-2">
                    <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center text-copper">
                      {active && <Icon name="check" size={13} />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-fg">{m.label}</div>
                      <div className="mt-0.5 text-[11px] text-fg-muted">{m.capability}</div>
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] text-fg-subtle tabular-nums">
                    {rate.label}
                  </span>
                </button>
              );
            })}

            {!isKnown && value && (
              <div className="flex items-center justify-between gap-2 rounded-lg bg-copper-soft px-2.5 py-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Icon name="check" size={13} className="shrink-0 text-copper" />
                  <span className="mono truncate text-[12px] font-medium text-fg">{value}</span>
                </div>
                <span className="text-[11px] text-fg-subtle">自定义</span>
              </div>
            )}
          </div>

          <div className="mt-1 border-t border-border/70 pt-1">
            {!customMode ? (
              <button
                type="button"
                onClick={() => {
                  setDraft(value);
                  setCustomMode(true);
                }}
                className="flex w-full items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-fg-muted transition-colors hover:bg-inset hover:text-fg">
                <Icon name="plus" size={12} />
                <span>自定义模型 ID…</span>
              </button>
            ) : (
              <div className="space-y-2 p-1.5">
                <input
                  type="text"
                  autoFocus
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") commitCustom();
                    if (e.key === "Escape") setCustomMode(false);
                  }}
                  placeholder={service === "asr" ? "输入 ASR 模型 ID" : "输入千问模型 ID"}
                  className="mono h-8 w-full rounded-lg border border-border bg-inset px-2.5 text-[12px] text-fg outline-none focus:border-copper"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCustomMode(false)}
                    className="h-7 rounded-lg px-2.5 text-[12px] text-fg-muted hover:bg-inset hover:text-fg">
                    取消
                  </button>
                  <button
                    type="button"
                    disabled={!draft.trim()}
                    onClick={commitCustom}
                    className="h-7 rounded-lg bg-ink-btn px-3 text-[12px] font-medium text-ink-btn-fg disabled:opacity-40">
                    确定
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** Compact modal to view and customize DashScope unit prices (CNY/min for ASR, CNY/call for LLM). */
export function PricingModal({
  open,
  prices,
  onSave,
  onClose,
}: {
  open: boolean;
  prices: CustomPriceMap;
  onSave: (next: CustomPriceMap) => void;
  onClose: () => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    const init: Record<string, string> = {};
    for (const m of [...DASHSCOPE_ASR_MODELS, ...DASHSCOPE_LLM_MODELS]) {
      const val = typeof prices[m.id] === "number" ? prices[m.id] : m.defaultPricePerMinOrCall;
      init[m.id] = String(val);
    }
    setDrafts(init);
  }, [open, prices]);

  if (!open) return null;

  const handleSave = () => {
    const next: CustomPriceMap = {};
    for (const m of [...DASHSCOPE_ASR_MODELS, ...DASHSCOPE_LLM_MODELS]) {
      const parsed = Number.parseFloat(drafts[m.id] ?? "");
      if (Number.isFinite(parsed) && parsed >= 0 && Math.abs(parsed - m.defaultPricePerMinOrCall) > 1e-7) {
        next[m.id] = parsed;
      }
    }
    onSave(next);
    onClose();
  };

  const handleReset = () => {
    onSave({});
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}>
      <div className="voltip-card w-full max-w-[440px] p-5 shadow-pop">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-[14.5px] font-semibold text-fg">费用估算单价</h3>
            <p className="mt-0.5 text-[12px] text-fg-muted">
              按你的实际百炼套餐或折扣修改参考单价（仅本地估算用）
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-muted hover:bg-inset hover:text-fg">
            <Icon name="close" size={14} />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <div className="mb-2 text-[12px] font-medium text-fg-subtle">语音识别（元 / 分钟）</div>
            <div className="space-y-2">
              {DASHSCOPE_ASR_MODELS.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-fg">{m.label}</div>
                    <div className="mono text-[11px] text-fg-subtle">{m.id}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.001"
                      min="0"
                      value={drafts[m.id] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                      className="h-8 w-24 rounded-lg border border-border bg-inset px-2.5 text-right text-[12.5px] text-fg tabular-nums outline-none focus:border-copper"
                    />
                    <span className="w-10 text-[11.5px] text-fg-subtle">元/分</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="border-t border-border/70 pt-3">
            <div className="mb-2 text-[12px] font-medium text-fg-subtle">千问润色（元 / 次估算）</div>
            <div className="space-y-2">
              {DASHSCOPE_LLM_MODELS.map((m) => (
                <div key={m.id} className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12.5px] font-medium text-fg">{m.label}</div>
                    <div className="mono text-[11px] text-fg-subtle">{m.id}</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="number"
                      step="0.0001"
                      min="0"
                      value={drafts[m.id] ?? ""}
                      onChange={(e) => setDrafts((d) => ({ ...d, [m.id]: e.target.value }))}
                      className="h-8 w-24 rounded-lg border border-border bg-inset px-2.5 text-right text-[12.5px] text-fg tabular-nums outline-none focus:border-copper"
                    />
                    <span className="w-10 text-[11.5px] text-fg-subtle">元/次</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between border-t border-border/70 pt-3.5">
          <button
            type="button"
            onClick={handleReset}
            className="text-[12px] font-medium text-fg-muted hover:text-fg">
            恢复参考单价
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 rounded-lg px-3 text-[12.5px] font-medium text-fg-muted hover:bg-inset hover:text-fg">
              取消
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="h-8 rounded-lg bg-ink-btn px-4 text-[12.5px] font-medium text-ink-btn-fg hover:opacity-90">
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
