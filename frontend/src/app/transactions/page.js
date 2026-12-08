"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Plus, Search, Trash2, History, Loader2, Download, FileText, FileSpreadsheet, ScanLine, PiggyBank, X, HandCoins,
  CheckCircle2, SlidersHorizontal,
} from "lucide-react";
import * as XLSX from "xlsx";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryIcon } from "@/components/CategoryIcon";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { PeriodPicker } from "@/components/PeriodPicker";
import { useAppData } from "@/components/AppDataProvider";
import { exportPdf } from "@/lib/exportPdf";
import { api } from "@/lib/api";
import { activePeriodMonth, cn } from "@/lib/utils";
import { formatIDR, formatShort, formatDate, dayLabel, periodLabel } from "@/lib/format";

const PAGE = 20;
const TYPE_LABEL = { all: "Semua", expense: "Pengeluaran", income: "Pemasukan", transfer: "Transfer" };
const TALANGAN_LABEL = { all: "Semua", talangan: "Semua talangan", unpaid: "Talangan belum lunas", paid: "Talangan lunas", none: "Bukan talangan" };
const SORT_LABEL = { "date-desc": "Terbaru", "date-asc": "Terlama", "amount-desc": "Nominal terbesar", "amount-asc": "Nominal terkecil" };
const EMPTY = { type: "all", category: "all", wallet: "all", talangan: "all", sort: "date-desc", from: "", to: "" };

export default function TransactionsPage() {
  const { ready, version, notifyChanged, openTxForm, openScan, activeWallets, isShared, settings, spaceId } = useAppData();
  const [period, setPeriod] = useState("");
  const [summary, setSummary] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [f, setF] = useState(EMPTY);
  const [limit, setLimit] = useState(PAGE);
  const [filterOpen, setFilterOpen] = useState(false);
  const [settleOpen, setSettleOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const urlPeriod = useRef(null);

  // Filter dari URL (?filter=unpaid, ?category=ID, ?wallet=ID, ?period=YYYY-MM)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const next = { ...EMPTY };
    if (["talangan", "unpaid", "paid", "none"].includes(params.get("filter"))) next.talangan = params.get("filter");
    if (params.get("category")) next.category = params.get("category");
    if (params.get("wallet")) next.wallet = params.get("wallet");
    urlPeriod.current = params.get("period");
    setF(next);
    if (params.toString()) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  // Periode aktif mengikuti ruang (Pribadi/Keluarga)
  useEffect(() => {
    if (!ready) return;
    setPeriod(urlPeriod.current || activePeriodMonth());
    urlPeriod.current = null;
  }, [ready, spaceId]);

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
  useEffect(() => { setLimit(PAGE); }, [period, search, f]);
  useEffect(() => { setF((x) => ({ ...x, from: "", to: "" })); }, [period]);

  const categories = summary?.categories || [];
  const catName = (id) => categories.find((c) => String(c.id) === String(id))?.name;
  const walletName = (id) => activeWallets.find((w) => String(w.id) === String(id))?.name;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions
      .filter((t) => {
        if (q && !`${t.note || ""} ${t.category_name || ""} ${t.wallet_name || ""} ${t.talangan_person || ""} ${t.recorded_by || ""}`.toLowerCase().includes(q)) return false;
        if (f.type !== "all" && t.type !== f.type) return false;
        if (f.category !== "all" && String(t.category_id) !== f.category) return false;
        if (f.wallet !== "all" && String(t.wallet_id) !== f.wallet && String(t.to_wallet_id) !== f.wallet) return false;
        if (f.talangan === "talangan" && !t.is_talangan) return false;
        if (f.talangan === "unpaid" && !(t.is_talangan && !t.talangan_settled)) return false;
        if (f.talangan === "paid" && !(t.is_talangan && t.talangan_settled)) return false;
        if (f.talangan === "none" && t.is_talangan) return false;
        if (f.from && t.transaction_date < f.from) return false;
        if (f.to && t.transaction_date > f.to) return false;
        return true;
      })
      .sort((a, b) => {
        if (f.sort === "amount-desc") return b.amount - a.amount;
        if (f.sort === "amount-asc") return a.amount - b.amount;
        const c = a.transaction_date.localeCompare(b.transaction_date) || String(a.created_at).localeCompare(String(b.created_at)) || a.id - b.id;
        return f.sort === "date-asc" ? c : -c;
      });
  }, [transactions, search, f]);

  const shown = filtered.slice(0, limit);
  const byDate = f.sort.startsWith("date");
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

  // Chip filter aktif (bisa dilepas satu per satu)
  const chips = [
    f.type !== "all" && { key: "type", label: TYPE_LABEL[f.type] },
    f.category !== "all" && { key: "category", label: catName(f.category) || "Kategori" },
    f.wallet !== "all" && { key: "wallet", label: walletName(f.wallet) || "Dompet" },
    f.talangan !== "all" && { key: "talangan", label: TALANGAN_LABEL[f.talangan] },
    (f.from || f.to) && { key: "date", label: `${f.from ? formatDate(f.from, { day: "numeric", month: "short" }) : "…"} – ${f.to ? formatDate(f.to, { day: "numeric", month: "short" }) : "…"}` },
    f.sort !== "date-desc" && { key: "sort", label: SORT_LABEL[f.sort] },
  ].filter(Boolean);
  const clearChip = (key) => setF((x) => (key === "date" ? { ...x, from: "", to: "" } : { ...x, [key]: EMPTY[key] }));
  const filtersActive = !!search || chips.length > 0;
  const resetAll = () => { setSearch(""); setF(EMPTY); };

  const handleSettleAll = async () => {
    setBusy(true);
    try {
      const res = await api("/debts/settle-talangan", { method: "POST", body: { period } });
      toast.success(res.message);
      setSettleOpen(false);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const deleteTx = async () => {
    if (!toDelete) return;
    setBusy(true);
    try {
      await api(`/transactions/${toDelete.id}`, { method: "DELETE" });
      toast.success("Transaksi dihapus");
      setToDelete(null);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const handleDownloadPdf = () => {
    if (filtered.length === 0) return toast.error("Tidak ada transaksi untuk diunduh (cek filter)");
    const [y] = period.split("-");
    exportPdf(filtered, periodLabel(period).split(" ")[0], y, settings?.username || "User");
    toast.success("File PDF berhasil diunduh");
    setDownloadOpen(false);
  };
  const handleDownloadExcel = () => {
    if (filtered.length === 0) return toast.error("Tidak ada transaksi untuk diunduh (cek filter)");
    const rows = filtered.map((t) => ({
      Tanggal: formatDate(t.transaction_date),
      Deskripsi: t.note || "-",
      Kategori: t.type === "transfer" ? "Transfer" : t.category_name,
      Tipe: TYPE_LABEL[t.type],
      Dompet: t.type === "transfer" ? `${t.wallet_name} → ${t.to_wallet_name}` : t.wallet_name || "",
      "Jumlah (Rp)": t.amount,
      Talangan: !t.is_talangan ? "" : t.talangan_settled ? "Lunas" : "Belum lunas",
      Tabungan: t.is_savings ? "Ya" : "",
      ...(isShared ? { "Dicatat oleh": t.recorded_by || "" } : {}),
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), "Transaksi");
    const cats = categories.filter((c) => c.type === "expense" && (c.budget_amount > 0 || c.spent > 0 || c.saved > 0));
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
  const talangan = summary?.talangan;
  const me = settings?.username;

  return (
    <div className="max-w-3xl mx-auto px-4 py-6 md:py-8 pb-24 text-foreground space-y-5">
      {/* JUDUL & AKSI */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold flex items-center gap-2"><History className="text-primary-ink w-6 h-6" /> Transaksi</h1>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" aria-label="Scan nota" title="Scan nota" onClick={openScan} className="size-11 rounded-full text-muted-foreground hover:text-foreground"><ScanLine className="w-5 h-5" /></Button>
          <Button variant="ghost" size="icon" aria-label="Unduh laporan" title="Unduh laporan" onClick={() => setDownloadOpen(true)} className="size-11 rounded-full text-muted-foreground hover:text-foreground"><Download className="w-5 h-5" /></Button>
          <Button onClick={() => openTxForm()} className="h-11 rounded-full px-5 font-bold"><Plus className="w-4 h-4 mr-1" /> Catat</Button>
        </div>
      </div>

      <PeriodPicker value={period} onChange={setPeriod} />

      {/* RINGKASAN */}
      {totals && (
        <div className="rounded-3xl border border-primary/10 bg-card/70 p-4 sm:p-5">
          <div className="grid grid-cols-3 divide-x divide-primary/10 text-center">
            <Stat label="Keluar" value={totals.expense} />
            <Stat label="Masuk" value={totals.income} tone="text-emerald-700 dark:text-emerald-400" />
            <Stat label="Sisa" value={totals.sisa} tone={totals.sisa < 0 ? "text-rose-700 dark:text-rose-400" : ""}
              sub={totals.per_day_left != null && totals.dana > 0 ? `≈ ${formatShort(totals.per_day_left)}/hari` : totals.dana > 0 ? null : "budget belum diatur"} />
          </div>
          {talangan?.open_count > 0 && (
            <div className="mt-4 pt-3 border-t border-primary/10 flex flex-wrap items-center gap-2 text-sm">
              <HandCoins className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
              <span className="flex-1 min-w-[13rem]">
                <b>{talangan.open_count} talangan</b> belum lunas · {formatIDR(talangan.open_amount)}
              </span>
              <button type="button" onClick={() => setF((x) => ({ ...x, talangan: x.talangan === "unpaid" ? "all" : "unpaid" }))}
                className="min-h-11 px-3 rounded-full text-sm font-semibold text-sky-700 dark:text-sky-400 hover:bg-sky-500/10">
                {f.talangan === "unpaid" ? "Tampilkan semua" : "Lihat"}
              </button>
              <button type="button" onClick={() => setSettleOpen(true)} className="min-h-11 px-3 rounded-full text-sm font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/10">
                Tandai lunas
              </button>
            </div>
          )}
        </div>
      )}

      {/* CARI & FILTER */}
      <div className="space-y-2">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Label htmlFor="cari-transaksi" className="sr-only">Cari transaksi</Label>
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input id="cari-transaksi" type="search" placeholder="Cari catatan, kategori, dompet" value={search} onChange={(e) => setSearch(e.target.value)}
              className="pl-10 h-11 rounded-full bg-card border-primary/15 text-base" />
          </div>
          <Button variant="outline" onClick={() => setFilterOpen(true)} aria-label={`Filter${chips.length ? `, ${chips.length} aktif` : ""}`}
            className={cn("h-11 rounded-full px-4 border-primary/15 font-semibold", chips.length > 0 && "border-primary/40 text-primary-ink")}>
            <SlidersHorizontal className="w-4 h-4 sm:mr-1.5" />
            <span className="hidden sm:inline">Filter</span>
            {chips.length > 0 && <span className="ml-1.5 min-w-5 h-5 px-1 rounded-full bg-primary text-primary-foreground text-[11px] font-bold flex items-center justify-center">{chips.length}</span>}
          </Button>
        </div>
        {chips.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {chips.map((c) => (
              <button key={c.key} type="button" onClick={() => clearChip(c.key)} aria-label={`Hapus filter ${c.label}`}
                className="min-h-9 flex items-center gap-1 pl-3 pr-2 rounded-full bg-primary/10 text-primary-ink text-sm font-semibold hover:bg-primary/15">
                {c.label} <X className="w-3.5 h-3.5" />
              </button>
            ))}
            <button type="button" onClick={resetAll} className="min-h-9 px-3 rounded-full text-sm font-semibold text-muted-foreground hover:text-foreground">Reset</button>
          </div>
        )}
      </div>

      {/* DAFTAR */}
      <div className="space-y-5">
        {loading && transactions.length === 0 ? (
          <div className="py-20 flex justify-center"><Loader2 className="w-10 h-10 text-primary-ink animate-spin" /></div>
        ) : filtered.length === 0 ? (
          <div className="py-14 text-center text-muted-foreground flex flex-col items-center gap-3 px-6">
            <History className="w-12 h-12 opacity-15" />
            <p className="font-bold text-foreground">{filtersActive ? "Tidak ada yang cocok" : `Belum ada transaksi di ${periodLabel(period)}`}</p>
            <p className="text-sm max-w-sm">{filtersActive ? `0 dari ${transactions.length} transaksi cocok dengan pencarian atau filter.` : "Catat yang pertama, tanpa perlu atur budget dulu."}</p>
            {filtersActive
              ? <Button variant="outline" onClick={resetAll} className="h-11 rounded-full border-primary/20">Reset filter</Button>
              : <Button onClick={() => openTxForm()} className="h-11 rounded-full font-bold"><Plus className="w-4 h-4 mr-1" /> Catat transaksi</Button>}
          </div>
        ) : (
          groups.map((g) => {
            const dayExpense = g.items.filter((t) => t.type === "expense" && !t.is_savings).reduce((a, t) => a + t.amount, 0);
            return (
              <section key={g.key} aria-label={byDate ? dayLabel(g.key) : "Transaksi"}>
                {byDate && (
                  <div className="flex items-baseline justify-between px-1 pb-1.5">
                    <h2 className="text-sm font-bold">{dayLabel(g.key)}</h2>
                    {dayExpense > 0 && <span className="text-xs text-muted-foreground tabular-nums">−{formatShort(dayExpense)}</span>}
                  </div>
                )}
                <ul className="rounded-2xl border border-primary/10 bg-card/70 divide-y divide-primary/5 overflow-hidden">
                  {g.items.map((t) => (
                    <TxRow key={t.id} t={t} showDate={!byDate} showBy={isShared && t.recorded_by && t.recorded_by !== me}
                      onEdit={() => openTxForm({ tx: t })} onDelete={() => setToDelete(t)} />
                  ))}
                </ul>
              </section>
            );
          })
        )}
        {filtered.length > limit && (
          <div className="flex justify-center">
            <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)} className="h-11 rounded-full border-primary/20">Tampilkan lebih banyak ({filtered.length - limit} lagi)</Button>
          </div>
        )}
      </div>

      {/* PANEL FILTER */}
      <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
        <SheetContent side="right" className="w-full sm:max-w-sm bg-card border-primary/20 flex flex-col">
          <SheetHeader className="border-b border-primary/10">
            <SheetTitle>Filter transaksi</SheetTitle>
            <SheetDescription>Berlaku langsung pada daftar {periodLabel(period)}.</SheetDescription>
          </SheetHeader>
          <div className="flex-1 overflow-y-auto px-4 space-y-5 pb-4">
            <div className="space-y-2">
              <p className="text-sm font-semibold">Tipe</p>
              <div className="grid grid-cols-2 gap-2">
                {Object.entries(TYPE_LABEL).map(([k, l]) => (
                  <button key={k} type="button" onClick={() => setF((x) => ({ ...x, type: k }))} aria-pressed={f.type === k}
                    className={cn("min-h-11 rounded-xl border text-sm font-semibold", f.type === k ? "border-primary bg-primary/10 text-primary-ink" : "border-primary/15 hover:bg-muted/60")}>
                    {l}
                  </button>
                ))}
              </div>
            </div>
            <FilterSelect id="f-category" label="Kategori" value={f.category} onChange={(v) => setF((x) => ({ ...x, category: v }))}
              options={[["all", "Semua kategori"], ...categories.filter((c) => c.tx_count > 0 || !c.archived).map((c) => [String(c.id), `${c.name}${c.type === "income" ? " (pemasukan)" : ""}`])]} />
            {activeWallets.length > 0 && (
              <FilterSelect id="f-wallet" label="Dompet" value={f.wallet} onChange={(v) => setF((x) => ({ ...x, wallet: v }))}
                options={[["all", "Semua dompet"], ...activeWallets.map((w) => [String(w.id), w.name])]} />
            )}
            <FilterSelect id="f-talangan" label="Talangan" value={f.talangan} onChange={(v) => setF((x) => ({ ...x, talangan: v }))}
              options={Object.entries(TALANGAN_LABEL).map(([k, l]) => [k, k === "all" ? "Semua transaksi" : l])} />
            <div className="space-y-2">
              <p className="text-sm font-semibold">Rentang tanggal</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="f-from" className="text-xs text-muted-foreground">Dari</Label>
                  <Input id="f-from" type="date" value={f.from} max={f.to || summary?.period.end} min={summary?.period.start} onChange={(e) => setF((x) => ({ ...x, from: e.target.value }))} className="h-11 text-base" />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="f-to" className="text-xs text-muted-foreground">Sampai</Label>
                  <Input id="f-to" type="date" value={f.to} min={f.from || summary?.period.start} max={summary?.period.end} onChange={(e) => setF((x) => ({ ...x, to: e.target.value }))} className="h-11 text-base" />
                </div>
              </div>
            </div>
            <FilterSelect id="f-sort" label="Urutkan" value={f.sort} onChange={(v) => setF((x) => ({ ...x, sort: v }))} options={Object.entries(SORT_LABEL)} />
          </div>
          <div className="p-4 border-t border-primary/10 flex gap-2">
            <Button variant="outline" onClick={() => setF(EMPTY)} className="h-11 flex-1 border-primary/20">Reset</Button>
            <Button onClick={() => setFilterOpen(false)} className="h-11 flex-1 font-bold">Lihat {filtered.length} transaksi</Button>
          </div>
        </SheetContent>
      </Sheet>

      <AlertDialog open={!!toDelete} onOpenChange={(v) => !v && setToDelete(null)} title="Hapus transaksi?" loading={busy} onConfirm={deleteTx}
        description={toDelete ? `"${toDelete.note || toDelete.category_name || "Transfer"}" sebesar ${formatIDR(toDelete.amount)} dihapus permanen.${toDelete.savings_goal_id ? " Saldo tabungan terkait ikut disesuaikan." : ""}${toDelete.is_talangan ? " Piutang talangannya ikut terhapus." : ""}` : ""} />

      <Dialog open={settleOpen} onOpenChange={setSettleOpen}>
        <DialogContent className="bg-card border-primary/20 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tandai semua talangan lunas?</DialogTitle>
            <DialogDescription>{talangan?.open_count} talangan ({formatIDR(talangan?.open_amount)}) di {periodLabel(period)} ditandai lunas. Pastikan uangnya memang sudah diterima. Untuk melunasi satu per satu atau mencatat ke dompet, pakai halaman Utang & Piutang.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setSettleOpen(false)} disabled={busy} className="h-11">Batal</Button>
            <Button onClick={handleSettleAll} disabled={busy} className="h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Ya, tandai lunas</Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={downloadOpen} onOpenChange={setDownloadOpen}>
        <DialogContent className="bg-card border-primary/20">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Download className="w-5 h-5 text-primary-ink" /> Unduh laporan</DialogTitle>
            <DialogDescription className="text-xs">{periodLabel(period)}: {filtered.length} dari {transactions.length} transaksi (mengikuti pencarian dan filter).</DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Button variant="outline" onClick={handleDownloadPdf} disabled={filtered.length === 0} className="h-auto py-4 rounded-2xl border-primary/20 flex flex-col items-center gap-1.5">
              <FileText className="w-6 h-6 text-rose-600" /><span className="font-bold">PDF</span><span className="text-[11px] text-muted-foreground font-normal">E-statement siap cetak</span>
            </Button>
            <Button variant="outline" onClick={handleDownloadExcel} disabled={filtered.length === 0} className="h-auto py-4 rounded-2xl border-primary/20 flex flex-col items-center gap-1.5">
              <FileSpreadsheet className="w-6 h-6 text-emerald-700" /><span className="font-bold">Excel</span><span className="text-[11px] text-muted-foreground font-normal">Transaksi + ringkasan kategori</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stat({ label, value, tone = "", sub }) {
  return (
    <div className="px-2 min-w-0">
      <p className="text-xs font-semibold text-muted-foreground">{label}</p>
      <p className={cn("text-base sm:text-xl font-black tabular-nums truncate", tone)}>{formatShort(value)}</p>
      {sub && <p className="text-[11px] text-muted-foreground truncate">{sub}</p>}
    </div>
  );
}

function FilterSelect({ id, label, value, onChange, options }) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id} className="text-sm font-semibold">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11 w-full bg-muted/40 border-primary/15"><SelectValue /></SelectTrigger>
        <SelectContent className="bg-card border-primary/20 z-[100]">
          {options.map(([v, l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function TxRow({ t, showDate, showBy, onEdit, onDelete }) {
  const isTransfer = t.type === "transfer";
  const meta = isTransfer
    ? [`${t.wallet_name} → ${t.to_wallet_name}`]
    : [t.category_name, t.wallet_name, showDate ? formatDate(t.transaction_date, { day: "numeric", month: "short" }) : null];
  if (showBy) meta.push(`oleh ${t.recorded_by}`);
  return (
    <li className={cn("group relative flex items-center", t.is_talangan && !t.talangan_settled && "bg-sky-500/5")}>
      <button type="button" onClick={onEdit} aria-label={`Ubah ${t.note || t.category_name || "transfer"} ${formatIDR(t.amount)}`}
        className="flex-1 min-w-0 flex items-center gap-3 px-3 py-3 text-left hover:bg-primary/5 transition-colors">
        {isTransfer ? <CategoryIcon icon="wallet" color="blue" size="sm" /> : t.is_savings ? <CategoryIcon icon="piggy-bank" color="purple" size="sm" /> : <CategoryIcon icon={t.category_icon} color={t.category_color} size="sm" />}
        <span className="min-w-0 flex-1">
          <span className="block font-semibold leading-snug line-clamp-2">{t.note || (isTransfer ? "Transfer" : t.category_name)}</span>
          <span className="block text-xs text-muted-foreground truncate mt-0.5">{meta.filter(Boolean).join(" · ")}</span>
          {(t.is_savings || t.is_talangan) && (
            <span className="mt-1 flex flex-wrap gap-1">
              {t.is_savings && <Badge className="text-accent bg-accent/10"><PiggyBank className="w-3 h-3" /> {t.savings_goal_name || "Tabungan"}</Badge>}
              {t.is_talangan && (t.talangan_settled
                ? <Badge className="text-emerald-700 dark:text-emerald-400 bg-emerald-500/10"><CheckCircle2 className="w-3 h-3" /> Lunas</Badge>
                : <Badge className="text-sky-700 dark:text-sky-400 bg-sky-500/10"><HandCoins className="w-3 h-3" /> {t.talangan_paid > 0 ? `Sisa ${formatShort(t.amount - t.talangan_paid)}` : "Belum lunas"}</Badge>)}
            </span>
          )}
        </span>
        <span className={cn("shrink-0 font-bold tabular-nums text-right", t.type === "income" ? "text-emerald-700 dark:text-emerald-400" : isTransfer ? "text-sky-700 dark:text-sky-400" : "")}>
          {t.type === "income" ? "+" : isTransfer ? "" : "−"}{formatShort(t.amount)}
        </span>
      </button>
      {/* Di HP hapus lewat form ubah; di desktop tombol muncul di baris */}
      <button type="button" aria-label="Hapus transaksi" onClick={onDelete}
        className="hidden md:flex mr-2 size-9 shrink-0 rounded-full items-center justify-center text-destructive/50 hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity">
        <Trash2 className="w-4 h-4" />
      </button>
    </li>
  );
}

function Badge({ children, className }) {
  return <span className={cn("inline-flex items-center gap-1 text-[11px] leading-none font-semibold px-2 py-1 rounded-full max-w-[12rem] truncate", className)}>{children}</span>;
}
