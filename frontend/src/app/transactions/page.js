"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Plus, Search, Filter, Trash2, History, Loader2, Calendar, Download, FileText, FileSpreadsheet, ScanLine, PiggyBank,
  X, HandCoins, CheckCircle2, ArrowLeftRight, Wallet,
} from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { CategoryIcon } from "@/components/CategoryIcon";
import { PeriodPicker, UsageBar } from "@/components/PeriodPicker";
import { useAppData } from "@/components/AppDataProvider";
import { exportPdf } from "@/lib/exportPdf";
import { api } from "@/lib/api";
import { activePeriodMonth, cn } from "@/lib/utils";
import { formatIDR, formatShort, formatDate, dayLabel, periodLabel, ymdOf } from "@/lib/format";

const PAGE = 60;

export default function TransactionsPage() {
  const { ready, version, notifyChanged, openTxForm, openScan, activeCategories, activeWallets } = useAppData();
  const [period, setPeriod] = useState("");
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [walletFilter, setWalletFilter] = useState("all");
  const [talanganFilter, setTalanganFilter] = useState("all");
  const [sortBy, setSortBy] = useState("date-desc");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [limit, setLimit] = useState(PAGE);

  const [toDelete, setToDelete] = useState(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Periode awal & filter dari URL (?filter=unpaid, ?category=ID)
  useEffect(() => {
    setPeriod(activePeriodMonth());
    const params = new URLSearchParams(window.location.search);
    const f = params.get("filter");
    if (["talangan", "unpaid", "paid", "none"].includes(f)) setTalanganFilter(f);
    if (params.get("category")) setCategoryFilter(params.get("category"));
    if (params.get("wallet")) setWalletFilter(params.get("wallet"));
    if (params.get("period")) setPeriod(params.get("period"));
    if (params.toString()) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  const fetchData = useCallback(async (ym) => {
    if (!ym) return;
    setLoading(true);
    try {
      const [s, tx] = await Promise.all([api(`/periods/${ym}`), api(`/transactions?period=${ym}`)]);
      setSummary(s);
      setTransactions(tx);
    } catch (err) {
      if (err.status !== 401) toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (ready) fetchData(period); }, [ready, period, version, fetchData]);
  useEffect(() => { setLimit(PAGE); }, [period, search, typeFilter, categoryFilter, walletFilter, talanganFilter, sortBy, dateFrom, dateTo]);
  useEffect(() => { setDateFrom(""); setDateTo(""); }, [period]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (q && !`${t.note || ""} ${t.category_name || ""} ${t.wallet_name || ""} ${t.talangan_person || ""}`.toLowerCase().includes(q)) return false;
        if (typeFilter !== "all" && t.type !== typeFilter) return false;
        if (categoryFilter !== "all" && String(t.category_id) !== categoryFilter) return false;
        if (walletFilter !== "all" && String(t.wallet_id) !== walletFilter && String(t.to_wallet_id) !== walletFilter) return false;
        if (talanganFilter === "talangan" && !t.is_talangan) return false;
        if (talanganFilter === "unpaid" && !(t.is_talangan && !t.talangan_settled)) return false;
        if (talanganFilter === "paid" && !(t.is_talangan && t.talangan_settled)) return false;
        if (talanganFilter === "none" && t.is_talangan) return false;
        if (dateFrom && t.transaction_date < dateFrom) return false;
        if (dateTo && t.transaction_date > dateTo) return false;
        return true;
      })
      .sort((a, b) => {
        if (sortBy === "amount-desc") return b.amount - a.amount;
        if (sortBy === "amount-asc") return a.amount - b.amount;
        const c = a.transaction_date.localeCompare(b.transaction_date) || String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id;
        return sortBy === "date-asc" ? c : -c;
      });
  }, [transactions, search, typeFilter, categoryFilter, walletFilter, talanganFilter, sortBy, dateFrom, dateTo]);

  const shown = filtered.slice(0, limit);
  const byDate = sortBy.startsWith("date");
  const groups = useMemo(() => {
    if (!byDate) return [{ key: "all", items: shown }];
    const out = [];
    for (const t of shown) {
      const last = out[out.length - 1];
      if (last && last.key === t.transaction_date) last.items.push(t);
      else out.push({ key: t.transaction_date, items: [t] });
    }
    return out;
  }, [shown, byDate]);

  const filtersActive = search || typeFilter !== "all" || categoryFilter !== "all" || walletFilter !== "all" || talanganFilter !== "all" || dateFrom || dateTo;
  const resetFilters = () => { setSearch(""); setTypeFilter("all"); setCategoryFilter("all"); setWalletFilter("all"); setTalanganFilter("all"); setDateFrom(""); setDateTo(""); setSortBy("date-desc"); };

  const handleDelete = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api(`/transactions/${toDelete.id}`, { method: "DELETE" });
      toast.success("Transaksi dihapus");
      setToDelete(null);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const handleSettleAll = async () => {
    setBusy(true);
    try {
      const res = await api("/debts/settle-talangan", { method: "POST", body: { period } });
      toast.success(res.message);
      setSettleOpen(false);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const [y, m] = (period || "0-0").split("-");

  const handleDownloadPdf = () => {
    if (filtered.length === 0) return toast.error("Tidak ada transaksi untuk diunduh (cek filter)");
    exportPdf(filtered, periodLabel(period).split(" ")[0], y, "User");
    toast.success("File PDF berhasil diunduh");
    setDownloadOpen(false);
  };

  const handleDownloadExcel = () => {
    if (filtered.length === 0) return toast.error("Tidak ada transaksi untuk diunduh (cek filter)");
    const rows = filtered.map((t) => ({
      Tanggal: formatDate(t.transaction_date),
      Deskripsi: t.note || "-",
      Kategori: t.type === "transfer" ? "Transfer" : t.category_name,
      Tipe: t.type === "income" ? "Pemasukan" : t.type === "transfer" ? "Transfer" : "Pengeluaran",
      Dompet: t.type === "transfer" ? `${t.wallet_name} → ${t.to_wallet_name}` : t.wallet_name || "",
      "Jumlah (Rp)": t.amount,
      Talangan: !t.is_talangan ? "" : t.talangan_settled ? "Lunas" : "Belum lunas",
      Tabungan: t.is_savings ? "Ya" : "",
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Transaksi");
    const cats = (summary?.categories || []).filter((c) => c.type === "expense" && (c.budget_amount > 0 || c.spent > 0 || c.saved > 0));
    if (cats.length) {
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(cats.map((c) => ({
        Kategori: c.name, "Jatah (Rp)": c.budget_amount, "Terpakai (Rp)": c.spent, "Ditabung (Rp)": c.saved, "Sisa (Rp)": c.remaining,
      }))), "Ringkasan Kategori");
    }
    XLSX.writeFile(wb, `Transaksi ${periodLabel(period)}.xlsx`);
    toast.success("File Excel berhasil diunduh");
    setDownloadOpen(false);
  };

  const totals = summary?.totals;
  const expenseCats = (summary?.categories || []).filter((c) => c.type === "expense" && (c.budget_amount > 0 || c.tx_count > 0));
  const back = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymdOf(d); };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 pb-24 text-foreground space-y-5">
      {/* HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><History className="text-primary w-6 h-6" /> Transaksi</h1>
          <p className="text-sm text-muted-foreground">Semua arus uang di periode ini.</p>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2">
          <PeriodPicker value={period} onChange={setPeriod} className="col-span-2 sm:w-auto sm:min-w-56" />
          <Button variant="outline" onClick={() => setDownloadOpen(true)} className="h-11 rounded-2xl border-primary/20 text-primary font-semibold"><Download className="w-4 h-4 mr-1" /> Unduh</Button>
          <Button variant="outline" onClick={openScan} className="h-11 rounded-2xl border-primary/20 text-primary font-semibold"><ScanLine className="w-4 h-4 mr-1" /> Scan</Button>
          <Button onClick={() => openTxForm()} className="col-span-2 sm:col-span-1 h-11 rounded-2xl font-bold shadow-lg shadow-primary/20"><Plus className="w-4 h-4 mr-1" /> Catat</Button>
        </div>
      </div>

      {/* RINGKASAN */}
      {totals && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <SummaryCard label="Dana periode" value={totals.dana} sub={totals.income > 0 ? `termasuk pemasukan ${formatShort(totals.income)}` : summary.period.max_budget > 0 ? "dari budget" : "budget belum diatur"} />
          <SummaryCard label="Pengeluaran" value={totals.expense} tone="text-rose-500" sub={totals.savings > 0 ? `+ ditabung ${formatShort(totals.savings)} (di luar budget)` : `${totals.tx_count} transaksi`} />
          <SummaryCard label="Sisa" value={totals.sisa} tone={totals.sisa < 0 ? "text-rose-500" : "text-emerald-500"} sub={totals.per_day_left != null ? `≈ ${formatShort(totals.per_day_left)}/hari` : null} />
          <button type="button" onClick={() => { setTalanganFilter(talanganFilter === "unpaid" ? "all" : "unpaid"); document.getElementById("daftar")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
            className={cn("text-left rounded-2xl border p-4 transition-colors", talanganFilter === "unpaid" ? "border-sky-500/50 ring-2 ring-sky-500/20 bg-sky-500/5" : "border-primary/10 bg-card/40 hover:border-sky-500/40")}>
            <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider flex items-center gap-1"><HandCoins className="w-3.5 h-3.5 text-sky-500" /> Talangan belum lunas</p>
            <p className="text-lg sm:text-xl font-black mt-1 text-sky-600 dark:text-sky-400">{formatIDR(summary.talangan.open_amount)}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5">{summary.talangan.open_count > 0 ? `${summary.talangan.open_count} transaksi · ketuk untuk lihat` : "Tidak ada"}</p>
          </button>
        </div>
      )}

      {/* KATEGORI */}
      {expenseCats.length > 0 && (
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 md:mx-0 md:px-0">
          {expenseCats.map((c) => {
            const active = categoryFilter === String(c.id);
            return (
              <button key={c.id} type="button" onClick={() => setCategoryFilter(active ? "all" : String(c.id))}
                className={cn("shrink-0 w-[200px] text-left rounded-2xl border p-3 space-y-2 transition-colors", active ? "border-primary ring-2 ring-primary/20 bg-primary/5" : "border-primary/10 bg-card/50 hover:border-primary/30")}>
                <div className="flex items-center gap-2">
                  <CategoryIcon icon={c.icon} color={c.color} size="xs" />
                  <p className="text-sm font-bold truncate flex-1">{c.name}</p>
                  {c.archived && <span className="text-[9px] font-bold text-muted-foreground">ARSIP</span>}
                </div>
                <div className="flex items-baseline justify-between text-xs">
                  <span className="font-bold">{formatShort(c.spent)}</span>
                  <span className={cn("font-semibold", c.budget_amount > 0 && c.remaining < 0 ? "text-rose-500" : "text-muted-foreground")}>
                    {c.budget_amount > 0 ? (c.remaining < 0 ? `lewat ${formatShort(-c.remaining)}` : `sisa ${formatShort(c.remaining)}`) : "tanpa jatah"}
                  </span>
                </div>
                <UsageBar budget={c.budget_amount} spent={c.spent} saved={c.saved} className="h-1.5" />
              </button>
            );
          })}
        </div>
      )}

      {/* FILTER */}
      <div className="space-y-2">
        <div className="flex flex-col gap-2">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Cari catatan, kategori, dompet..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10 bg-card border-primary/20 h-11 rounded-2xl text-base" />
          </div>
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2">
            <FilterSelect value={typeFilter} onChange={setTypeFilter} icon={ArrowLeftRight} width="sm:w-[150px]" options={[["all", "Semua tipe"], ["expense", "Pengeluaran"], ["income", "Pemasukan"], ["transfer", "Transfer"]]} />
            <FilterSelect value={categoryFilter} onChange={setCategoryFilter} icon={Filter} width="sm:w-[170px]"
              options={[["all", "Semua kategori"], ...(summary?.categories || []).filter((c) => c.tx_count > 0 || !c.archived).map((c) => [String(c.id), `${c.name}${c.type === "income" ? " (masuk)" : ""}`])]} />
            {activeWallets.length > 0 && (
              <FilterSelect value={walletFilter} onChange={setWalletFilter} icon={Wallet} width="sm:w-[150px]" options={[["all", "Semua dompet"], ...activeWallets.map((w) => [String(w.id), w.name])]} />
            )}
            <FilterSelect value={talanganFilter} onChange={setTalanganFilter} icon={HandCoins} width="sm:w-[190px]" highlight={talanganFilter !== "all"}
              options={[["all", "Semua transaksi"], ["talangan", "Semua talangan"], ["unpaid", "Talangan belum lunas"], ["paid", "Talangan lunas"], ["none", "Bukan talangan"]]} />
            <FilterSelect value={sortBy} onChange={setSortBy} icon={Filter} width="sm:w-[150px]" options={[["date-desc", "Terbaru"], ["date-asc", "Terlama"], ["amount-desc", "Nominal tertinggi"], ["amount-asc", "Nominal terendah"]]} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-bold text-muted-foreground flex items-center gap-1"><Calendar className="w-3.5 h-3.5 text-primary" /> Tanggal:</span>
          {[{ label: "Hari ini", from: 0, to: 0 }, { label: "Kemarin", from: 1, to: 1 }, { label: "7 hari", from: 6, to: 0 }].map((p) => {
            const from = back(p.from), to = back(p.to);
            const active = dateFrom === from && dateTo === to;
            return (
              <button key={p.label} type="button" onClick={() => { if (active) { setDateFrom(""); setDateTo(""); } else { setDateFrom(from); setDateTo(to); } }}
                className={cn("h-8 px-3 rounded-full text-xs font-semibold border transition-colors", active ? "bg-primary text-primary-foreground border-primary" : "border-primary/20 hover:bg-primary/10")}>
                {p.label}
              </button>
            );
          })}
          <div className="flex items-center gap-1.5 w-full sm:w-auto">
            <Input type="date" aria-label="Dari tanggal" value={dateFrom} max={dateTo || undefined} onChange={(e) => setDateFrom(e.target.value)} className="h-8 flex-1 sm:w-[150px] text-sm bg-card border-primary/20 rounded-xl" />
            <span className="text-xs text-muted-foreground">s/d</span>
            <Input type="date" aria-label="Sampai tanggal" value={dateTo} min={dateFrom || undefined} onChange={(e) => setDateTo(e.target.value)} className="h-8 flex-1 sm:w-[150px] text-sm bg-card border-primary/20 rounded-xl" />
          </div>
          {filtersActive && (
            <button type="button" onClick={resetFilters} className="h-8 px-3 rounded-full text-xs font-semibold text-destructive hover:bg-destructive/10 flex items-center gap-1"><X className="w-3.5 h-3.5" /> Reset filter</button>
          )}
          {summary?.talangan.open_count > 0 && (
            <button type="button" onClick={() => setSettleOpen(true)} className="ml-auto h-8 px-3 rounded-full text-xs font-bold border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/10 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> Tandai lunas talangan
            </button>
          )}
        </div>
      </div>

      {/* DAFTAR */}
      <div id="daftar" className="space-y-4 scroll-mt-24">
        {loading && transactions.length === 0 ? (
          <div className="py-20 flex flex-col items-center gap-3"><Loader2 className="w-10 h-10 text-primary animate-spin" /><p className="text-muted-foreground">Memuat data...</p></div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl flex flex-col items-center gap-3 px-6">
            <History className="w-12 h-12 opacity-10" />
            <p className="font-bold text-muted-foreground/80">{filtersActive ? "Tidak ada yang cocok dengan filter" : `Belum ada transaksi di ${periodLabel(period)}`}</p>
            <p className="text-xs max-w-sm">{filtersActive ? `Menampilkan 0 dari ${transactions.length} transaksi.` : "Catat yang pertama, langsung saja tanpa perlu atur budget dulu."}</p>
            <div className="flex gap-2">
              {filtersActive && <Button variant="outline" onClick={resetFilters} className="rounded-2xl h-10 border-primary/20">Reset filter</Button>}
              <Button onClick={() => openTxForm()} className="rounded-2xl h-10 font-bold"><Plus className="w-4 h-4 mr-1" /> Catat transaksi</Button>
            </div>
          </div>
        ) : (
          groups.map((g) => {
            const dayExpense = g.items.filter((t) => t.type === "expense" && !t.is_savings).reduce((a, t) => a + t.amount, 0);
            const dayIncome = g.items.filter((t) => t.type === "income").reduce((a, t) => a + t.amount, 0);
            return (
              <section key={g.key} className="space-y-1.5">
                {byDate && (
                  <div className="flex items-center justify-between px-1 text-xs font-bold text-muted-foreground">
                    <span>{dayLabel(g.key)}</span>
                    <span className="flex gap-2">
                      {dayIncome > 0 && <span className="text-emerald-500">+{formatShort(dayIncome)}</span>}
                      {dayExpense > 0 && <span>−{formatShort(dayExpense)}</span>}
                    </span>
                  </div>
                )}
                <Card className="rounded-2xl border-primary/10 bg-card/60 overflow-hidden">
                  <CardContent className="p-1.5 divide-y divide-primary/5">
                    {g.items.map((t) => <TxRow key={t.id} t={t} showDate={!byDate} onEdit={() => openTxForm({ tx: t })} onDelete={() => setToDelete(t)} />)}
                  </CardContent>
                </Card>
              </section>
            );
          })
        )}
        {filtered.length > limit && (
          <div className="flex justify-center">
            <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)} className="rounded-2xl border-primary/20">Tampilkan lebih banyak ({filtered.length - limit} lagi)</Button>
          </div>
        )}
      </div>

      <AlertDialog open={!!toDelete} onOpenChange={(v) => !v && setToDelete(null)} title="Hapus transaksi?" loading={busy} onConfirm={handleDelete}
        description={toDelete ? `"${toDelete.note || toDelete.category_name || "Transfer"}" sebesar ${formatIDR(toDelete.amount)} akan dihapus permanen.${toDelete.savings_goal_id ? " Saldo tabungan terkait ikut disesuaikan." : ""}${toDelete.is_talangan ? " Piutang talangannya ikut terhapus." : ""}` : ""} />

      <Dialog open={settleOpen} onOpenChange={setSettleOpen}>
        <DialogContent className="bg-card border-primary/20 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tandai semua talangan lunas?</DialogTitle>
            <DialogDescription>{summary?.talangan.open_count} talangan ({formatIDR(summary?.talangan.open_amount)}) di {periodLabel(period)} akan ditandai lunas. Pastikan uangnya memang sudah kamu terima. Untuk melunasi satu per satu atau mencatat ke dompet, pakai halaman Utang & Piutang.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setSettleOpen(false)} disabled={busy}>Batal</Button>
            <Button onClick={handleSettleAll} disabled={busy} className="font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Ya, tandai lunas</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={downloadOpen} onOpenChange={setDownloadOpen}>
        <DialogContent className="bg-card border-primary/20">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Download className="w-5 h-5 text-primary" /> Unduh laporan</DialogTitle>
            <DialogDescription className="text-xs">{periodLabel(period)}: {filtered.length} dari {transactions.length} transaksi (mengikuti filter).</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button variant="outline" onClick={handleDownloadPdf} disabled={filtered.length === 0} className="h-auto py-4 rounded-2xl border-primary/20 flex flex-col items-center gap-1.5">
              <FileText className="w-6 h-6 text-red-500" /><span className="font-bold">PDF</span><span className="text-[11px] text-muted-foreground font-normal">E-statement siap cetak</span>
            </Button>
            <Button variant="outline" onClick={handleDownloadExcel} disabled={filtered.length === 0} className="h-auto py-4 rounded-2xl border-primary/20 flex flex-col items-center gap-1.5">
              <FileSpreadsheet className="w-6 h-6 text-green-600" /><span className="font-bold">Excel</span><span className="text-[11px] text-muted-foreground font-normal">Transaksi + ringkasan kategori</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SummaryCard({ label, value, tone = "", sub }) {
  return (
    <div className="rounded-2xl border border-primary/10 bg-card/40 p-4">
      <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">{label}</p>
      <p className={cn("text-lg sm:text-xl font-black mt-1", tone)}>{formatIDR(value)}</p>
      {sub && <p className="text-[11px] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

function FilterSelect({ value, onChange, options, icon: Icon, width = "", highlight = false }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={cn("bg-card h-11 rounded-2xl w-full", width, highlight ? "border-sky-500/50" : "border-primary/20")}>
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
          <Icon className={cn("w-4 h-4 shrink-0", highlight ? "text-sky-500" : "text-primary")} />
          <SelectValue className="truncate" />
        </div>
      </SelectTrigger>
      <SelectContent className="bg-card border-primary/20 z-[100]">
        {options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
      </SelectContent>
    </Select>
  );
}

function TxRow({ t, showDate, onEdit, onDelete }) {
  const isTransfer = t.type === "transfer";
  const sub = isTransfer
    ? `${t.wallet_name} → ${t.to_wallet_name}`
    : [t.category_name, t.wallet_name, t.is_talangan && t.talangan_person ? `untuk ${t.talangan_person}` : null, showDate ? formatDate(t.transaction_date, { day: "numeric", month: "short" }) : null].filter(Boolean).join(" · ");
  return (
    <div className={cn("flex items-center gap-3 px-2 py-2.5 rounded-xl group", t.is_talangan && !t.talangan_settled && "bg-sky-500/5")}>
      <button type="button" onClick={onEdit} className="flex items-center gap-3 flex-1 min-w-0 text-left">
        {isTransfer ? <CategoryIcon icon="wallet" color="blue" size="md" /> : t.is_savings ? <CategoryIcon icon="piggy-bank" color="purple" size="md" /> : <CategoryIcon icon={t.category_icon} color={t.category_color} size="md" />}
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm sm:text-base leading-tight break-words">{t.note || (isTransfer ? "Transfer" : t.category_name)}</p>
          <p className="text-[11px] sm:text-xs text-muted-foreground mt-0.5 truncate">{sub}</p>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <p className={cn("font-black whitespace-nowrap", t.type === "income" ? "text-emerald-500" : isTransfer ? "text-sky-500" : "")}>
            {t.type === "income" ? "+" : isTransfer ? "" : "−"}{formatIDR(t.amount)}
          </p>
          {t.is_savings && <Badge className="text-accent bg-accent/10 border-accent/20"><PiggyBank className="w-3 h-3" /> {t.savings_goal_name ? t.savings_goal_name.toUpperCase() : "TABUNGAN"}</Badge>}
          {t.is_talangan && (t.talangan_settled
            ? <Badge className="text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20"><CheckCircle2 className="w-3 h-3" /> LUNAS</Badge>
            : <Badge className="text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20"><HandCoins className="w-3 h-3" /> {t.talangan_paid > 0 ? `SISA ${formatShort(t.amount - t.talangan_paid)}` : "BELUM LUNAS"}</Badge>)}
        </div>
      </button>
      <Button variant="ghost" size="icon" aria-label="Hapus" onClick={onDelete} className="h-8 w-8 rounded-full text-destructive/50 hover:text-destructive hover:bg-destructive/10 shrink-0">
        <Trash2 className="w-4 h-4" />
      </Button>
    </div>
  );
}

function Badge({ children, className }) {
  return <span className={cn("inline-flex items-center justify-center gap-1 text-[10px] leading-none font-bold px-2 py-1 rounded-full border max-w-[10rem] truncate", className)}>{children}</span>;
}
