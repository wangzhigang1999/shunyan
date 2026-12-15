import {
  type HistoryEntry,
  type HomeStats,
  emptyHomeStats,
  formatCount,
  formatDateTime,
  formatDuration,
  groupByDay,
  homeStats,
  startOfDay,
  statsBoundaries,
} from "@voltip/shared";
import { Icon, cx, useBackend, useI18n, useUiState } from "@voltip/ui";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { resolvePlatform } from "../app/platform";
import { useShell } from "../app/shell-context";
import { CopyButton } from "../components/Controls";

function useHomeStats(now: number): HomeStats {
  const { backend } = useBackend();
  const { history_total: total, history_recent: recent } = useUiState();
  const newest = recent[0]?.id;
  const day = startOfDay(now);
  const [stats, setStats] = useState<HomeStats>(emptyHomeStats);
  useEffect(() => {
    let live = true;
    const boundaries = statsBoundaries(day);
    backend.historyStats(boundaries).then(
      (answer) => {
        if (live) setStats(homeStats(answer, boundaries, day));
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [backend, total, newest, day]);
  return stats;
}

const PAGE_SIZE = 30;

/** Calm, low-noise History page grouped by day (今天 / 昨天 / 日期):
 *  - Default view shows transcript + time + refined badge + copy/star (no noisy repeated model IDs).
 *  - Click a row (ignored while selecting text) to inspect raw transcript & model latency.
 *  - Ctrl+F focuses search, Esc clears search; "清空全部" tucked in a quiet menu to avoid misclicks. */
export function HistoryPage() {
  const { backend } = useBackend();
  const { locale } = useI18n();
  const shell = useShell();
  const state = useUiState();
  const isMac = resolvePlatform(state.identity?.platform) === "macos";
  const [now] = useState(() => Date.now());
  const stats = useHomeStats(now);

  const [query, setQuery] = useState("");
  const [starredOnly, setStarredOnly] = useState(false);
  const [entries, setEntries] = useState<HistoryEntry[]>(state.history_recent);
  const [total, setTotal] = useState(state.history_total);
  const [loading, setLoading] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);
  const moreRef = useRef<HTMLDivElement>(null);

  const loadPage = useCallback(
    async (offset: number, append: boolean) => {
      setLoading(true);
      try {
        const res = await backend.historyQuery({
          query: query.trim() || undefined,
          starred: starredOnly ? true : undefined,
          limit: PAGE_SIZE,
          offset,
        });
        setEntries((prev) => (append ? [...prev, ...res.entries] : res.entries));
        setTotal(res.total);
      } catch {
        // Keep current entries on transient error.
      } finally {
        setLoading(false);
      }
    },
    [backend, query, starredOnly],
  );

  useEffect(() => {
    const timer = window.setTimeout(
      () => {
        void loadPage(0, false);
      },
      query.trim() ? 180 : 0,
    );
    return () => window.clearTimeout(timer);
  }, [loadPage, state.history_total, state.history_recent]);

  // Ctrl+F focuses search; Esc clears search when focused.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        searchRef.current?.focus();
      } else if (e.key === "Escape" && document.activeElement === searchRef.current && query) {
        setQuery("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [query]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onDown = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [moreOpen]);

  const handleStar = async (entry: HistoryEntry) => {
    const next = !entry.starred;
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, starred: next } : e)));
    await backend.invoke("history_star", { id: entry.id, starred: next });
  };

  const handleDelete = async (id: string) => {
    setEntries((prev) => prev.filter((e) => e.id !== id));
    await backend.invoke("history_delete", { id });
  };

  const handleClearAll = () => {
    setMoreOpen(false);
    shell.confirm({
      title: "清空全部听写历史？",
      body: "这会删除本地所有历史记录，且无法撤销。",
      confirmLabel: "确认清空",
      tone: "danger",
      onConfirm: () => {
        void backend.invoke("history_clear").then(() => {
          setEntries([]);
          setTotal(0);
          shell.toast({ message: "历史记录已清空", duration: 2500 });
        });
      },
    });
  };

  const groups = useMemo(() => groupByDay(entries, now, locale), [entries, now, locale]);
  const hasMore = entries.length < total;

  const toggleExpand = (id: string) => {
    // Do not toggle when the user dragged to select text.
    const sel = window.getSelection()?.toString();
    if (sel && sel.length > 0) return;
    setExpandedId((prev) => (prev === id ? null : id));
  };

  return (
    <div className="flex flex-col gap-3.5 pb-6" data-testid="page-history">
      {/* Search + Star Filter + Quiet Overflow Menu */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Icon
            name="search"
            size={14}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fg-subtle"
          />
          <input
            ref={searchRef}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isMac ? "搜索历史听写…（⌘F）" : "搜索历史听写…（Ctrl+F）"}
            className="h-9 w-full rounded-lg border border-border bg-surface pl-9 pr-3 text-[13px] text-fg shadow-xs outline-none transition-colors focus:border-copper"
          />
        </div>

        <button
          type="button"
          onClick={() => setStarredOnly((v) => !v)}
          className={cx(
            "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[12.5px] font-medium transition-colors",
            starredOnly
              ? "border-copper/40 bg-copper-soft text-copper-text"
              : "border-border bg-surface text-fg-muted hover:text-fg",
          )}>
          <Icon name="star" size={13} />
          <span>收藏</span>
        </button>

        {total > 0 && (
          <div ref={moreRef} className="relative">
            <button
              type="button"
              aria-label="更多操作"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-surface text-fg-muted transition-colors hover:border-border-strong hover:text-fg">
              <span className="text-[14px] leading-none font-semibold tracking-widest">···</span>
            </button>
            {moreOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-36 rounded-xl border border-border bg-surface p-1 shadow-pop">
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-[12.5px] font-medium text-danger transition-colors hover:bg-danger-soft">
                  <Icon name="trash" size={13} />
                  <span>清空全部历史</span>
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Quiet Lifetime Summary Line */}
      <div className="flex items-center justify-between px-1 text-[12px] text-fg-subtle tabular-nums">
        <span>{loading && entries.length === 0 ? "正在加载…" : `共 ${total} 条记录`}</span>
        {stats.total.count > 0 && (
          <span>
            累计 {formatCount(stats.total.rawChars)} 字 · 约省{" "}
            {formatDuration(stats.total.savedMs, locale)}
          </span>
        )}
      </div>

      {/* Grouped Unified Card */}
      {entries.length === 0 && !loading ? (
        <section className="voltip-card flex flex-col items-center justify-center py-16 text-center">
          <Icon name="history" size={22} className="text-fg-subtle" />
          <p className="mt-2.5 text-[13px] font-medium text-fg-muted">
            {query.trim() || starredOnly ? "没有匹配的历史记录" : "暂无听写历史"}
          </p>
        </section>
      ) : (
        <section className="voltip-card overflow-hidden">
          {groups.map((group, gIdx) => (
            <div key={group.day} className={gIdx > 0 ? "border-t border-border" : undefined}>
              <div className="bg-inset/50 px-5 py-2 text-[11.5px] font-medium text-fg-subtle">
                {group.day}
              </div>

              <ul className="divide-y divide-border/70">
                {group.items.map((entry) => {
                  const expanded = expandedId === entry.id;
                  const hasDiff = entry.refined && entry.raw_text.trim() !== entry.text.trim();
                  const clock = formatDateTime(locale, entry.at_ms, {
                    hour: "2-digit",
                    minute: "2-digit",
                  });

                  return (
                    <li
                      key={entry.id}
                      className="group px-5 py-3 transition-colors hover:bg-inset/40">
                      <div className="flex items-start justify-between gap-4">
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleExpand(entry.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              toggleExpand(entry.id);
                            }
                          }}
                          className="min-w-0 flex-1 cursor-pointer">
                          <p
                            className={cx(
                              "text-[14px] leading-relaxed text-fg select-text",
                              !expanded && "line-clamp-2",
                            )}>
                            {entry.text}
                          </p>
                          <div className="mt-1 flex items-center gap-2 text-[12px] text-fg-subtle">
                            <span className="tabular-nums">{clock}</span>
                            {entry.refined && (
                              <>
                                <span>·</span>
                                <span className="text-copper-text">已润色</span>
                              </>
                            )}
                            {entry.app?.name && (
                              <>
                                <span>·</span>
                                <span>{entry.app.name}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1 pt-0.5">
                          <CopyButton text={entry.text} compact />
                          <button
                            type="button"
                            onClick={() => void handleStar(entry)}
                            title={entry.starred ? "取消收藏" : "收藏"}
                            aria-label={entry.starred ? "取消收藏" : "收藏"}
                            className={cx(
                              "flex h-7 w-7 items-center justify-center rounded-lg transition-all hover:bg-inset2",
                              entry.starred
                                ? "text-copper opacity-100"
                                : "text-fg-subtle opacity-65 hover:text-fg group-hover:opacity-100",
                            )}>
                            <Icon
                              name="star"
                              size={13}
                              fill={entry.starred ? "currentColor" : "none"}
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDelete(entry.id)}
                            title="删除"
                            aria-label="删除"
                            className="flex h-7 w-7 items-center justify-center rounded-lg text-fg-subtle opacity-0 transition-all hover:bg-danger-soft hover:text-danger group-hover:opacity-100 focus:opacity-100">
                            <Icon name="trash" size={13} />
                          </button>
                        </div>
                      </div>

                      {/* Expanded Details: raw transcript + technical metadata */}
                      {expanded && (
                        <div className="mt-2.5 space-y-2 rounded-xl bg-inset px-3.5 py-2.5">
                          {hasDiff && (
                            <div>
                              <div className="flex items-center justify-between">
                                <span className="text-[11.5px] font-medium text-fg-muted">
                                  识别原文（润色前）
                                </span>
                                <CopyButton text={entry.raw_text} compact />
                              </div>
                              <p className="mt-1 text-[13px] leading-relaxed text-fg-muted select-text">
                                {entry.raw_text}
                              </p>
                            </div>
                          )}
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-fg-subtle">
                            {entry.asr_model && (
                              <span>
                                语音：<code className="mono text-fg-muted">{entry.asr_model}</code>
                              </span>
                            )}
                            {entry.refine_model && (
                              <span>
                                润色：<code className="mono text-fg-muted">{entry.refine_model}</code>
                              </span>
                            )}
                            {entry.asr_ms > 0 && (
                              <span className="tabular-nums">
                                耗时 {(entry.asr_ms / 1000).toFixed(1)}s
                                {entry.refine_ms
                                  ? ` + 润色 ${(entry.refine_ms / 1000).toFixed(1)}s`
                                  : ""}
                              </span>
                            )}
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </section>
      )}

      {hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadPage(entries.length, true)}
            className="h-9 rounded-lg border border-border bg-surface px-5 text-[12.5px] font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg disabled:opacity-50">
            {loading ? "加载中…" : `加载更多（还有 ${total - entries.length} 条）`}
          </button>
        </div>
      )}
    </div>
  );
}
