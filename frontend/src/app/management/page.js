"use client";

// Budget per periode: dana bulan + jatah per kategori (kategori permanen).
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { CopyPlus, Eraser, Loader2, PiggyBank, PieChart, Save, Settings2, ArrowDownLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { CategoryIcon } from "@/components/CategoryIcon";
import { CategoryManager } from "@/components/CategoryManager";
import { PeriodPicker, UsageBar } from "@/components/PeriodPicker";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { activePeriodMonth, cn, todayLocal } from "@/lib/utils";
import { formatIDR, formatShort, formatDate, formatThousands, digitsOnly, periodLabel } from "@/lib/format";

export default function BudgetPage() {
  const { ready, version, notifyChanged , spaceId } = useAppData();
  const [period, setPeriod] = useState("");
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dana, setDana] = useState("");
  const [jatah, setJatah] = useState({}); // { [category_id]: "digits" }
  const [saving, setSaving] = useState(false);
  const [copying, setCopying] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [alloc, setAlloc] = useState(null); // kategori untuk disisihkan ke tabungan

  // periode aktif dihitung ulang saat ruang (Pribadi/Keluarga) berganti
  useEffect(() => { if (ready) setPeriod(activePeriodMonth()); }, [ready, spaceId]);

  const load = useCallback(async (ym) => {
    if (!ym) return;
    setLoading(true);
    try {
      const s = await api(`/periods/${ym}`);
      setSummary(s);
      setDana(s.period.max_budget ? String(Math.round(s.period.max_budget)) : "");
      setJatah(Object.fromEntries(s.categories.filter((c) => c.type === "expense").map((c) => [c.id, c.budget_amount ? String(Math.round(c.budget_amount)) : ""])));
    } catch (err) {
      if (err.status !== 401) toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (ready) load(period); }, [ready, period, version, load]);

  const expenseCats = useMemo(() => (summary?.categories || []).filter((c) => c.type === "expense"), [summary]);
  const incomeCats = useMemo(() => (summary?.categories || []).filter((c) => c.type === "income" && c.income > 0), [summary]);

  const original = useMemo(() => ({
    dana: summary?.period.max_budget ? String(Math.round(summary.period.max_budget)) : "",
    jatah: Object.fromEntries(expenseCats.map((c) => [c.id, c.budget_amount ? String(Math.round(c.budget_amount)) : ""])),
  }), [summary, expenseCats]);
  const changedBudgets = expenseCats.filter((c) => (jatah[c.id] || "") !== (original.jatah[c.id] || ""));
  const dirty = dana !== original.dana || changedBudgets.length > 0;

  const allocated = expenseCats.reduce((a, c) => a + (Number(jatah[c.id]) || 0), 0);
  const income = summary?.totals.income || 0;
  const totalDana = (Number(dana) || 0) + income;
  const unallocated = totalDana - allocated;

  const save = async () => {
    setSaving(true);
    try {
      await api(`/periods/${period}`, {
        method: "PUT",
        body: {
          max_budget: Number(dana) || 0,
          budgets: changedBudgets.map((c) => ({ category_id: c.id, amount: Number(jatah[c.id]) || 0 })),
        },
      });
      toast.success(`Budget ${periodLabel(period)} disimpan`);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  };

  const copyPrevious = async (overwrite = false) => {
    setCopying(true);
    try {
      const res = await api(`/periods/${period}/copy-previous`, { method: "POST", body: { overwrite } });
      toast.success(res.message);
      setConfirmOverwrite(false);
      notifyChanged();
    } catch (err) {
      if (err.status === 409) setConfirmOverwrite(true);
      else toast.error(err.message);
    } finally { setCopying(false); }
  };

  const clearBudget = async () => {
    setSaving(true);
    try {
      await api(`/periods/${period}/budgets`, { method: "DELETE" });
      toast.success("Budget periode dikosongkan");
      setConfirmClear(false);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setSaving(false); }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 pb-32 text-foreground space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><PieChart className="text-primary-ink w-6 h-6" /> Budget</h1>
          <p className="text-sm text-muted-foreground">Atur dana bulan ini dan jatah tiap kategori. Semuanya opsional.</p>
        </div>
        <div className="grid grid-cols-2 sm:flex gap-2">
          <PeriodPicker value={period} onChange={setPeriod} includeNext className="col-span-2 sm:w-auto sm:min-w-56" />
          <Button variant="outline" onClick={() => setManagerOpen(true)} className="col-span-2 sm:col-span-1 h-11 rounded-2xl border-primary/20 text-primary-ink font-semibold">
            <Settings2 className="w-4 h-4 mr-1" /> Kelola kategori
          </Button>
        </div>
      </div>

      {loading && !summary ? (
        <div className="py-20 flex justify-center"><Loader2 className="w-10 h-10 text-primary-ink animate-spin" /></div>
      ) : summary && (
        <>
          {/* DANA BULAN */}
          <Card className="relative overflow-hidden rounded-3xl border-0 bg-gradient-to-br from-primary via-primary to-accent text-primary-foreground shadow-xl shadow-primary/20">
            <div className="absolute -top-14 -right-14 w-44 h-44 rounded-full bg-white/5" />
            <CardContent className="relative p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider">Periode {periodLabel(period)}</p>
                  <p className="text-xs">{formatDate(summary.period.start, { day: "numeric", month: "short" })} – {formatDate(summary.period.end, { day: "numeric", month: "short", year: "numeric" })}</p>
                </div>
                <div className="flex gap-2">
                  {summary.copy_source && (
                    <Button size="sm" variant="secondary" disabled={copying} onClick={() => copyPrevious(false)} className="h-9 rounded-xl bg-white/20 hover:bg-white/30 text-white border-0">
                      {copying ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <CopyPlus className="w-4 h-4 mr-1" />} Salin dari {periodLabel(summary.copy_source).split(" ")[0]}
                    </Button>
                  )}
                  {(summary.totals.allocated > 0 || summary.period.max_budget > 0) && (
                    <Button size="icon" variant="secondary" aria-label="Kosongkan budget" onClick={() => setConfirmClear(true)} className="h-9 w-9 rounded-xl bg-white/20 hover:bg-white/30 text-white border-0">
                      <Eraser className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="bg-black/15 rounded-2xl p-3 space-y-1">
                  <Label htmlFor="dana-bulan" className="text-[11px] font-bold uppercase tracking-wider">Dana rencana bulan ini</Label>
                  <div className="flex items-baseline gap-1">
                    <span className="font-bold">Rp</span>
                    <input id="dana-bulan" inputMode="numeric" value={formatThousands(dana)} onChange={(e) => setDana(digitsOnly(e.target.value).slice(0, 13))} placeholder="0"
                      className="w-full bg-transparent text-2xl font-black outline-none placeholder:text-white/50" aria-label="Dana rencana bulan ini" />
                  </div>
                  <p className="text-[11px]">{income > 0 ? `+ pemasukan tercatat ${formatIDR(income)} = ${formatIDR(totalDana)}` : "Pemasukan yang dicatat otomatis menambah dana."}</p>
                </div>
                <div className="bg-black/15 rounded-2xl p-3 space-y-2">
                  <div className="flex justify-between text-sm"><span className="font-medium">Sudah dijatah</span><span className="font-bold">{formatIDR(allocated)}</span></div>
                  <div className="flex justify-between text-sm"><span className="font-medium">{unallocated >= 0 ? "Belum dijatah" : "Kelebihan jatah"}</span><span className={cn("font-bold", unallocated < 0 && "text-rose-100")}>{formatIDR(Math.abs(unallocated))}</span></div>
                  <div className="h-2 rounded-full bg-white/20 overflow-hidden"><div className="h-full bg-white rounded-full" style={{ width: `${totalDana > 0 ? Math.min((allocated / totalDana) * 100, 100) : 0}%` }} /></div>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* JATAH PER KATEGORI */}
          <section className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <h2 className="font-bold">Jatah per kategori</h2>
              <span className="text-xs text-muted-foreground">Kosongkan = tanpa jatah</span>
            </div>
            <Card className="rounded-2xl border-primary/10 bg-card/60">
              <CardContent className="p-2 divide-y divide-primary/5">
                {expenseCats.map((c) => {
                  const budget = Number(jatah[c.id]) || 0;
                  const remaining = budget - c.spent - c.saved;
                  return (
                    <div key={c.id} className="px-2 py-3 space-y-2">
                      <div className="flex items-center gap-3">
                        <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold truncate">{c.name}{c.archived && <span className="ml-1.5 text-[9px] font-bold text-muted-foreground">ARSIP</span>}</p>
                          <p className="text-[11px] text-muted-foreground">
                            Terpakai {formatShort(c.spent)}{c.saved > 0 ? ` · ditabung ${formatShort(c.saved)}` : ""}
                            {budget > 0 && <span className={cn("font-semibold", remaining < 0 ? " text-rose-700 dark:text-rose-400" : "")}> · {remaining < 0 ? `lewat ${formatShort(-remaining)}` : `sisa ${formatShort(remaining)}`}</span>}
                          </p>
                        </div>
                        <div className="relative w-32 sm:w-40">
                          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">Rp</span>
                          <Input inputMode="numeric" aria-label={`Jatah ${c.name}`} value={formatThousands(jatah[c.id] || "")} placeholder="—"
                            onChange={(e) => setJatah((j) => ({ ...j, [c.id]: digitsOnly(e.target.value).slice(0, 13) }))}
                            className={cn("h-10 pl-8 text-right font-bold bg-muted/40 border-primary/10", (jatah[c.id] || "") !== (original.jatah[c.id] || "") && "border-primary ring-1 ring-primary/30")} />
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pl-12">
                        <UsageBar budget={budget} spent={c.spent} saved={c.saved} className="h-1.5 flex-1" />
                        <button type="button" onClick={() => setAlloc(c)} className="min-h-11 px-1 text-xs font-semibold text-accent hover:underline shrink-0 flex items-center gap-1">
                          <PiggyBank className="w-3.5 h-3.5" /> Sisihkan
                        </button>
                        <Link href={`/transactions?category=${c.id}&period=${period}`} className="min-h-11 px-1 inline-flex items-center text-xs font-semibold text-primary-ink hover:underline shrink-0">Transaksi</Link>
                      </div>
                    </div>
                  );
                })}
                {expenseCats.length === 0 && <p className="text-sm text-muted-foreground text-center py-8">Belum ada kategori pengeluaran. Tambahkan lewat &quot;Kelola kategori&quot;.</p>}
              </CardContent>
            </Card>
          </section>

          {/* PEMASUKAN */}
          {incomeCats.length > 0 && (
            <section className="space-y-2">
              <h2 className="font-bold px-1 flex items-center gap-2"><ArrowDownLeft className="w-4 h-4 text-emerald-700 dark:text-emerald-400" /> Pemasukan periode ini</h2>
              <Card className="rounded-2xl border-primary/10 bg-card/60">
                <CardContent className="p-2">
                  {incomeCats.map((c) => (
                    <Link key={c.id} href={`/transactions?category=${c.id}&period=${period}`} className="flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-primary/5">
                      <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                      <span className="flex-1 text-sm font-semibold">{c.name}</span>
                      <span className="text-sm font-bold text-emerald-700 dark:text-emerald-400">+{formatIDR(c.income)}</span>
                      <ChevronRight className="w-4 h-4 text-muted-foreground" />
                    </Link>
                  ))}
                </CardContent>
              </Card>
            </section>
          )}
        </>
      )}

      {/* BAR SIMPAN */}
      {dirty && (
        <div className="fixed z-40 inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] md:bottom-6 px-4">
          <div className="max-w-xl mx-auto flex items-center gap-3 bg-card border border-primary/30 shadow-2xl rounded-2xl p-3">
            <p className="flex-1 text-sm"><span className="font-bold">Ada perubahan</span><span className="block text-xs text-muted-foreground">{changedBudgets.length} jatah{dana !== original.dana ? " + dana bulan" : ""}</span></p>
            <Button variant="ghost" onClick={() => load(period)} disabled={saving}>Batal</Button>
            <Button onClick={save} disabled={saving} className="font-bold">{saving ? <Loader2 className="w-4 h-4 mr-1 animate-spin" /> : <Save className="w-4 h-4 mr-1" />}Simpan</Button>
          </div>
        </div>
      )}

      <CategoryManager open={managerOpen} onOpenChange={setManagerOpen} />

      <Dialog open={confirmOverwrite} onOpenChange={setConfirmOverwrite}>
        <DialogContent className="bg-card border-primary/20 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Timpa budget {periodLabel(period)}?</DialogTitle>
            <DialogDescription>Periode ini sudah punya jatah. Jatah dan dana akan diganti dengan budget {summary?.copy_source ? periodLabel(summary.copy_source) : "bulan lalu"}. Transaksi tidak berubah.</DialogDescription>
          </DialogHeader>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setConfirmOverwrite(false)} disabled={copying}>Batal</Button>
            <Button onClick={() => copyPrevious(true)} disabled={copying} className="font-bold">{copying && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Ya, timpa</Button>
          </div>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmClear} onOpenChange={setConfirmClear} loading={saving} onConfirm={clearBudget}
        title={`Kosongkan budget ${periodLabel(period)}?`} description="Dana bulan dan semua jatah kategori di periode ini dihapus. Transaksi tetap aman." />

      <AllocateDialog category={alloc} period={period} onClose={() => setAlloc(null)} onDone={notifyChanged} />
    </div>
  );
}

// Sisihkan sebagian jatah kategori ke target tabungan
function AllocateDialog({ category, period, onClose, onDone }) {
  const [goals, setGoals] = useState([]);
  const [goalId, setGoalId] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!category) return;
    setAmount(category.remaining > 0 ? String(Math.round(category.remaining)) : "");
    setDate(todayLocal());
    api("/savings").then((g) => {
      const open = g.filter((x) => !x.is_completed);
      setGoals(open);
      setGoalId(open[0] ? String(open[0].id) : "");
    }).catch(() => setGoals([]));
  }, [category]);

  const submit = async () => {
    if (!goalId) return toast.error("Pilih target tabungan");
    if (!(Number(amount) > 0)) return toast.error("Isi nominal");
    setBusy(true);
    try {
      await api(`/periods/${period}/allocate-savings`, { method: "POST", body: { category_id: category.id, amount: Number(amount), savings_goal_id: Number(goalId), date } });
      toast.success("Berhasil disisihkan ke tabungan");
      onDone();
      onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open={!!category} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><PiggyBank className="w-5 h-5 text-accent" /> Sisihkan ke tabungan</DialogTitle>
          <DialogDescription>Dari jatah {category?.name}. Dicatat sebagai &quot;ditabung&quot; dan tidak mengurangi sisa dana bulanan.</DialogDescription>
        </DialogHeader>
        {goals.length === 0 ? (
          <p className="text-sm text-muted-foreground">Belum ada target tabungan aktif. <Link href="/savings" className="text-primary-ink font-semibold">Buat dulu di Tabungan →</Link></p>
        ) : (
          <div className="space-y-3">
            <Select value={goalId} onValueChange={setGoalId}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue placeholder="Target tabungan" /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">
                {goals.map((g) => <SelectItem key={g.id} value={String(g.id)}>{g.name} ({Math.round(g.progress_percentage)}%)</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="grid grid-cols-2 gap-2">
              <Input inputMode="numeric" value={amount ? `Rp ${formatThousands(amount)}` : ""} onChange={(e) => setAmount(digitsOnly(e.target.value))} placeholder="Nominal" className="h-11 text-base font-bold bg-muted/50 border-primary/10" />
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 text-base bg-muted/50 border-primary/10" />
            </div>
            <Button onClick={submit} disabled={busy} className="w-full h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Sisihkan</Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
