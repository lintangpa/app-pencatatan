"use client";

// Statistik periode: rapor, perbandingan dengan bulan lalu, harian, pola hari, kategori, tren 6 bulan.
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ChartColumn, Loader2, TrendingDown, TrendingUp } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { CategoryIcon } from "@/components/CategoryIcon";
import { PeriodPicker } from "@/components/PeriodPicker";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { colorOf } from "@/lib/categories";
import { activePeriodMonth, cn } from "@/lib/utils";
import { formatIDR, formatShort, formatDate, periodLabel, DAY_SHORT, MONTH_SHORT, parseYmd } from "@/lib/format";

export default function StatisticsPage() {
  const { ready, version, categories , spaceId } = useAppData();
  const [period, setPeriod] = useState("");
  const [compare, setCompare] = useState("same");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [trendCat, setTrendCat] = useState("all");

  // periode aktif dihitung ulang saat ruang (Pribadi/Keluarga) berganti
  useEffect(() => { if (ready) setPeriod(activePeriodMonth()); }, [ready, spaceId]);

  const load = useCallback(async () => {
    if (!period) return;
    setLoading(true);
    try {
      setData(await api(`/stats?period=${period}&compare=${compare}`));
    } catch (err) {
      if (err.status !== 401) toast.error(err.message);
    } finally { setLoading(false); }
  }, [period, compare]);

  useEffect(() => { if (ready) load(); }, [ready, version, load]);

  const catById = useMemo(() => Object.fromEntries(categories.map((c) => [String(c.id), c])), [categories]);

  if (!data) {
    return (
      <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-5">
        <Header period={period} setPeriod={setPeriod} />
        <div className="py-20 flex justify-center"><Loader2 className="w-10 h-10 text-primary-ink animate-spin" /></div>
      </div>
    );
  }

  const { totals, period: p, compare: cmp } = data;
  const expenseCats = data.categories.filter((c) => c.type === "expense" && c.spent > 0).sort((a, b) => b.spent - a.spent);
  const incomeCats = data.categories.filter((c) => c.type === "income" && c.income > 0).sort((a, b) => b.income - a.income);
  const change = cmp.change_pct;

  // Seri harian lengkap (hari tanpa pengeluaran = 0)
  const dailyMap = Object.fromEntries(data.daily.map((d) => [d.date, d.expense]));
  const daily = [];
  const start = parseYmd(p.start);
  const lastIdx = p.is_current ? p.days_elapsed : p.is_past ? p.days : 0;
  for (let i = 0; i < p.days; i++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    daily.push({ key, label: String(d.getDate()), value: dailyMap[key] || 0, future: i >= lastIdx, tip: `${formatDate(key, { weekday: "short", day: "numeric", month: "short" })}: ${formatIDR(dailyMap[key] || 0)}` });
  }

  const trend = data.trend.map((t) => ({
    key: t.key,
    label: MONTH_SHORT[t.month - 1],
    value: trendCat === "all" ? t.expense : t.by_category[trendCat] || 0,
    tip: `${periodLabel(t.key)}: ${formatIDR(trendCat === "all" ? t.expense : t.by_category[trendCat] || 0)}`,
    current: t.key === period,
  }));
  const trendCats = [...new Set(data.trend.flatMap((t) => Object.keys(t.by_category)))].map((id) => catById[id]).filter(Boolean);

  return (
    <div className={cn("max-w-5xl mx-auto p-4 md:p-8 pb-24 space-y-5 text-foreground transition-opacity", loading && "opacity-60")}>
      <Header period={period} setPeriod={setPeriod} />

      {/* RAPOR */}
      <Card className="rounded-3xl border-primary/10 bg-card/60 overflow-hidden">
        <CardContent className="p-5 space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Rapor {periodLabel(period)}</p>
              <p className="text-[11px] text-muted-foreground">{formatDate(p.start, { day: "numeric", month: "short" })} – {formatDate(p.end, { day: "numeric", month: "short" })} · {totals.tx_count} transaksi</p>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-muted/60 text-xs">
              {[["same", "Tanggal sama"], ["full", "Bulan penuh"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setCompare(k)} className={cn("h-8 px-3 rounded-lg font-bold", compare === k ? "bg-card shadow text-foreground" : "text-muted-foreground")}>{l}</button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <Stat label="Pengeluaran" value={formatIDR(totals.expense)} big />
            <Stat label="Pemasukan" value={formatIDR(totals.income)} big tone="text-emerald-700 dark:text-emerald-400" />
            <Stat
              label={`vs ${periodLabel(cmp.key).split(" ")[0]}${cmp.mode === "same" ? ` (s/d tgl ${parseYmd(cmp.range.end).getDate()})` : ""}`}
              value={change == null ? "—" : `${change > 0 ? "+" : ""}${Math.round(change)}%`}
              tone={change == null ? "" : change > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400"}
              icon={change == null ? null : change > 0 ? TrendingUp : TrendingDown}
              sub={change == null ? "belum ada data pembanding" : `${formatShort(cmp.expense)} → ${formatShort(totals.expense)} · ${change > 0 ? "lebih boros" : "lebih hemat"}`}
            />
            <Stat label="Rata-rata / hari" value={formatIDR(totals.avg_per_day)} sub={p.is_current ? `${p.days_elapsed} dari ${p.days} hari` : null} />
            <Stat label={p.is_current ? "Estimasi akhir periode" : "Total periode"} value={formatIDR(data.estimate_end)}
              tone={totals.dana > 0 && data.estimate_end > totals.dana ? "text-rose-700 dark:text-rose-400" : ""}
              sub={totals.dana > 0 ? `dana ${formatShort(totals.dana)}` : null} />
            <Stat label="Hari paling boros" value={data.highest_day ? formatShort(data.highest_day.expense) : "—"}
              sub={data.highest_day ? formatDate(data.highest_day.date, { weekday: "long", day: "numeric", month: "short" }) : null} />
          </div>
        </CardContent>
      </Card>

      {totals.tx_count === 0 && (
        <p className="text-center text-sm text-muted-foreground py-6">Belum ada catatan di periode ini. Statistik akan terisi setelah kamu mencatat transaksi.</p>
      )}

      <div className="grid lg:grid-cols-2 gap-5">
        <ChartCard title="Pengeluaran harian" note="Ketuk batang untuk melihat nilainya">
          <BarChart items={daily} height={140} labelEvery={Math.ceil(daily.length / 8)} />
        </ChartCard>
        <ChartCard title="Pola per hari" note="Rata-rata pengeluaran per hari aktif, 3 periode terakhir">
          <BarChart items={data.weekday.map((w) => ({ key: String(w.day), label: DAY_SHORT[w.day], value: w.avg, tip: `${DAY_SHORT[w.day]}: rata-rata ${formatIDR(w.avg)}` }))} height={140} highlightMax />
        </ChartCard>
      </div>

      {/* KATEGORI */}
      <ChartCard title="Rincian pengeluaran" note={cmp.mode === "same" ? "Perubahan dibanding bulan lalu di tanggal yang sama" : "Perubahan dibanding bulan lalu (penuh)"}>
        {expenseCats.length === 0 ? <p className="text-sm text-muted-foreground py-4 text-center">Belum ada pengeluaran.</p> : (
          <div className="space-y-3">
            {expenseCats.map((c) => {
              const pct = totals.expense > 0 ? (c.spent / totals.expense) * 100 : 0;
              const prev = cmp.by_category[c.id] || 0;
              const diff = prev > 0 ? ((c.spent - prev) / prev) * 100 : null;
              return (
                <Link key={c.id} href={`/transactions?category=${c.id}&period=${period}`} className="flex items-center gap-3 group">
                  <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-semibold truncate group-hover:underline">{c.name}</span>
                      <span className="shrink-0 flex items-center gap-2">
                        {diff != null && Math.abs(diff) >= 1 && (
                          <span className={cn("text-[11px] font-bold", diff > 0 ? "text-rose-700 dark:text-rose-400" : "text-emerald-700 dark:text-emerald-400")}>{diff > 0 ? "▲" : "▼"} {Math.abs(Math.round(diff))}%</span>
                        )}
                        <span className="font-bold">{formatIDR(c.spent)}</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-muted/70 overflow-hidden">
                      <div className="h-full rounded-full" style={{ width: `${pct}%`, background: colorOf(c.color).hex }} />
                    </div>
                    <p className="text-[11px] text-muted-foreground">{Math.round(pct)}% dari total{c.budget_amount > 0 ? ` · jatah ${formatShort(c.budget_amount)}` : ""}</p>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </ChartCard>

      {/* TREN */}
      <ChartCard
        title="Tren 6 bulan"
        note="Total pengeluaran per periode"
        action={
          <select value={trendCat} onChange={(e) => setTrendCat(e.target.value)} className="h-8 rounded-lg bg-muted/60 text-xs font-semibold px-2 outline-none max-w-[11rem]" aria-label="Kategori tren">
            <option value="all">Semua kategori</option>
            {trendCats.map((c) => <option key={c.id} value={String(c.id)}>{c.name}</option>)}
          </select>
        }
      >
        <BarChart items={trend} height={150} showValues />
      </ChartCard>

      {incomeCats.length > 0 && (
        <ChartCard title="Sumber pemasukan">
          <div className="space-y-2">
            {incomeCats.map((c) => (
              <div key={c.id} className="flex items-center gap-3">
                <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                <span className="flex-1 text-sm font-semibold">{c.name}</span>
                <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">+{formatIDR(c.income)}</span>
                <span className="text-[11px] text-muted-foreground w-10 text-right">{totals.income > 0 ? Math.round((c.income / totals.income) * 100) : 0}%</span>
              </div>
            ))}
          </div>
        </ChartCard>
      )}
    </div>
  );
}

function Header({ period, setPeriod }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><ChartColumn className="text-primary-ink w-6 h-6" /> Statistik</h1>
        <p className="text-sm text-muted-foreground">Ke mana saja uangmu pergi.</p>
      </div>
      <PeriodPicker value={period} onChange={setPeriod} className="sm:w-auto sm:min-w-56" />
    </div>
  );
}

function Stat({ label, value, sub, tone = "", big = false, icon: Icon }) {
  return (
    <div className="rounded-2xl bg-muted/40 p-3 min-w-0">
      <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider truncate">{label}</p>
      <p className={cn("font-black mt-0.5 flex items-center gap-1 truncate", big ? "text-lg sm:text-xl" : "text-base sm:text-lg", tone)}>
        {Icon && <Icon className="w-4 h-4 shrink-0" />}{value}
      </p>
      {sub && <p className="text-[11px] text-muted-foreground truncate">{sub}</p>}
    </div>
  );
}

function ChartCard({ title, note, action, children }) {
  return (
    <Card className="rounded-3xl border-primary/10 bg-card/60">
      <CardContent className="p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-bold">{title}</h2>
            {note && <p className="text-[11px] text-muted-foreground">{note}</p>}
          </div>
          {action}
        </div>
        {children}
      </CardContent>
    </Card>
  );
}

// Grafik batang satu seri (warna primary). Batang aktif menampilkan nilainya.
function BarChart({ items, height = 140, labelEvery = 1, showValues = false, highlightMax = false }) {
  const [active, setActive] = useState(null);
  const max = Math.max(...items.map((i) => i.value), 1);
  const maxKey = highlightMax ? items.reduce((b, i) => (i.value > (b?.value ?? -1) ? i : b), null)?.key : null;
  const activeItem = items.find((i) => i.key === active);
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold min-h-[1rem] text-muted-foreground">{activeItem ? activeItem.tip : " "}</p>
      <div className="relative" style={{ height }}>
        {/* garis bantu tipis */}
        {[0.5, 1].map((f) => <div key={f} className="absolute inset-x-0 border-t border-dashed border-primary/10" style={{ bottom: `${f * 100}%` }} />)}
        <div className="absolute inset-0 flex items-end gap-[2px]">
          {items.map((i) => {
            const h = (i.value / max) * 100;
            const isActive = active === i.key;
            return (
              <button key={i.key} type="button" aria-label={i.tip} title={i.tip}
                onMouseEnter={() => setActive(i.key)} onMouseLeave={() => setActive(null)} onFocus={() => setActive(i.key)} onClick={() => setActive(isActive ? null : i.key)}
                className="flex-1 h-full flex flex-col justify-end items-center min-w-0 group">
                {showValues && i.value > 0 && <span className="text-[10px] font-bold text-muted-foreground mb-0.5 truncate max-w-full">{formatShort(i.value)}</span>}
                <span className={cn("w-full max-w-[28px] rounded-t-[4px] transition-colors",
                  i.future ? "bg-muted" : i.current || i.key === maxKey ? "bg-accent" : "bg-primary/70 group-hover:bg-primary",
                  isActive && "bg-primary")}
                  style={{ height: `${Math.max(h, i.value > 0 ? 2 : 0.5)}%` }} />
              </button>
            );
          })}
        </div>
      </div>
      <div className="flex gap-[2px]">
        {items.map((i, idx) => (
          <span key={i.key} className="flex-1 min-w-0 flex justify-center overflow-visible whitespace-nowrap text-[10px] text-muted-foreground">{idx % labelEvery === 0 ? i.label : ""}</span>
        ))}
      </div>
    </div>
  );
}
