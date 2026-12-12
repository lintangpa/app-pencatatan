"use client";

// Tagihan rutin: kalender jatuh tempo, pengingat, dan "Sudah bayar" yang mencatat transaksi.
import { useCallback, useEffect, useMemo, useState } from "react";
import { CalendarClock, Check, ChevronLeft, ChevronRight, Loader2, Pencil, Plus, SkipForward, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { CategoryIcon } from "@/components/CategoryIcon";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { cn, todayLocal } from "@/lib/utils";
import { formatIDR, formatShort, formatDate, formatThousands, digitsOnly, MONTH_NAMES, DAY_SHORT, shiftYm, periodLabel } from "@/lib/format";

const STATUS = {
  overdue: { label: (b) => `Terlambat ${-b.days_to_due} hari`, cls: "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20" },
  today: { label: () => "Hari ini", cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20" },
  soon: { label: (b) => `${b.days_to_due} hari lagi`, cls: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20" },
  upcoming: { label: (b) => `${b.days_to_due} hari lagi`, cls: "bg-muted text-muted-foreground border-transparent" },
};

export default function BillsPage() {
  const { ready, version, notifyChanged } = useAppData();
  const [month, setMonth] = useState(todayLocal().slice(0, 7));
  const [data, setData] = useState(null);
  const [selectedDay, setSelectedDay] = useState(null);
  const [editor, setEditor] = useState({ open: false, bill: null });
  const [paying, setPaying] = useState(null);
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setData(await api(`/bills?month=${month}`)); } catch (err) { if (err.status !== 401) toast.error(err.message); }
  }, [month]);
  useEffect(() => { if (ready) load(); }, [ready, version, load]);
  useEffect(() => setSelectedDay(null), [month]);

  const bills = data?.bills || [];
  const active = bills.filter((b) => b.active).sort((a, b) => a.days_to_due - b.days_to_due);
  const inactive = bills.filter((b) => !b.active);

  // Kalender: Senin sebagai awal minggu
  const [y, m] = month.split("-").map(Number);
  const first = new Date(y, m - 1, 1);
  const lead = (first.getDay() + 6) % 7;
  const daysIn = new Date(y, m, 0).getDate();
  const byDate = useMemo(() => {
    const out = {};
    for (const b of bills) if (b.calendar) (out[b.calendar.date] ||= []).push(b);
    return out;
  }, [bills]);
  const today = todayLocal();
  const dayBills = selectedDay ? byDate[selectedDay] || [] : null;

  const skip = async (b) => {
    try { await api(`/bills/${b.id}/skip`, { method: "POST" }); toast.success(`${b.name}: siklus ${b.next_cycle} ditandai selesai`); load(); } catch (err) { toast.error(err.message); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/bills/${toDelete.id}`, { method: "DELETE" }); toast.success("Tagihan dihapus"); setToDelete(null); load(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 pb-24 space-y-5 text-foreground">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="text-primary-ink w-6 h-6" /> Tagihan rutin</h1>
          <p className="text-sm text-muted-foreground">Kalin mengingatkan sebelum jatuh tempo. Tekan &quot;Sudah bayar&quot; untuk mencatatnya.</p>
        </div>
        <Button onClick={() => setEditor({ open: true, bill: null })} className="h-11 rounded-2xl font-bold"><Plus className="w-4 h-4 mr-1" /> Tambah tagihan</Button>
      </div>

      {!data ? <div className="py-20 flex justify-center"><Loader2 className="w-10 h-10 text-primary-ink animate-spin" /></div> : (
        <>
          <div className="grid lg:grid-cols-[1fr_1.1fr] gap-5 items-start">
            {/* KALENDER */}
            <Card className="rounded-3xl border-primary/10 bg-card/60">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <button type="button" aria-label="Bulan sebelumnya" onClick={() => setMonth(shiftYm(month, -1))} className="w-9 h-9 rounded-full hover:bg-primary/10 flex items-center justify-center"><ChevronLeft className="w-5 h-5" /></button>
                  <div className="text-center">
                    <p className="font-bold">{MONTH_NAMES[m - 1]} {y}</p>
                    <p className="text-[11px] text-muted-foreground">Estimasi {formatIDR(data.monthly_estimate)}/bulan</p>
                  </div>
                  <button type="button" aria-label="Bulan berikutnya" onClick={() => setMonth(shiftYm(month, 1))} className="w-9 h-9 rounded-full hover:bg-primary/10 flex items-center justify-center"><ChevronRight className="w-5 h-5" /></button>
                </div>
                <div className="grid grid-cols-7 gap-1 text-center">
                  {DAY_SHORT.map((d) => <span key={d} className="text-[10px] font-bold text-muted-foreground py-1">{d.slice(0, 1)}</span>)}
                  {Array.from({ length: lead }, (_, i) => <span key={`e${i}`} />)}
                  {Array.from({ length: daysIn }, (_, i) => {
                    const key = `${month}-${String(i + 1).padStart(2, "0")}`;
                    const list = byDate[key] || [];
                    const isToday = key === today;
                    const sel = key === selectedDay;
                    return (
                      <button key={key} type="button" onClick={() => setSelectedDay(sel ? null : key)}
                        className={cn("aspect-square rounded-xl flex flex-col items-center justify-center text-sm relative transition-colors",
                          sel ? "bg-primary text-primary-foreground" : isToday ? "bg-primary/10 font-bold text-primary-ink" : "hover:bg-muted/60")}>
                        {i + 1}
                        {list.length > 0 && (
                          <span className="flex gap-0.5 absolute bottom-1">
                            {list.slice(0, 3).map((b) => (
                              <span key={b.id} className={cn("w-1.5 h-1.5 rounded-full", b.calendar.paid ? "bg-emerald-500" : key < today ? "bg-rose-500" : "bg-amber-500", sel && "ring-1 ring-white")} />
                            ))}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-wrap gap-3 text-[11px] text-muted-foreground justify-center">
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500" />Belum dibayar</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" />Terlewat</span>
                  <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" />Sudah dibayar</span>
                </div>
                {dayBills && (
                  <div className="pt-2 border-t border-primary/10 space-y-1">
                    <p className="text-xs font-bold">{formatDate(selectedDay, { weekday: "long", day: "numeric", month: "long" })}</p>
                    {dayBills.length === 0 ? <p className="text-xs text-muted-foreground">Tidak ada tagihan.</p> : dayBills.map((b) => (
                      <div key={b.id} className="flex items-center gap-2 text-sm">
                        <CategoryIcon icon={b.category_icon || "receipt"} color={b.category_color || "purple"} size="xs" />
                        <span className="flex-1 truncate">{b.name}</span>
                        <span className="font-bold">{formatShort(b.amount)}</span>
                        {b.calendar.paid && <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />}
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* JADWAL */}
            <section className="space-y-2">
              <h2 className="font-bold px-1">Jadwal berikutnya</h2>
              {active.length === 0 ? (
                <div className="py-10 text-center text-sm text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl px-6">
                  Belum ada tagihan. Tambahkan listrik, internet, kos, cicilan, atau langganan supaya tidak telat bayar.
                </div>
              ) : active.map((b) => <BillRow key={b.id} b={b} onPay={() => setPaying(b)} onSkip={() => skip(b)} onEdit={() => setEditor({ open: true, bill: b })} onDelete={() => setToDelete(b)} />)}

              {inactive.length > 0 && (
                <>
                  <h2 className="font-bold px-1 pt-3 text-muted-foreground">Nonaktif</h2>
                  {inactive.map((b) => <BillRow key={b.id} b={b} inactive onEdit={() => setEditor({ open: true, bill: b })} onDelete={() => setToDelete(b)} />)}
                </>
              )}
            </section>
          </div>
        </>
      )}

      <BillEditor state={editor} onClose={() => setEditor({ open: false, bill: null })} onSaved={load} />
      <PayDialog bill={paying} onClose={() => setPaying(null)} onDone={() => { notifyChanged(); load(); }} />
      <AlertDialog open={!!toDelete} onOpenChange={(v) => !v && setToDelete(null)} title={`Hapus tagihan ${toDelete?.name}?`}
        description="Pengingatnya dihapus. Transaksi yang sudah tercatat dari tagihan ini tetap ada." onConfirm={remove} loading={busy} />
    </div>
  );
}

function BillRow({ b, inactive = false, onPay, onSkip, onEdit, onDelete }) {
  const st = STATUS[b.status];
  return (
    <Card className={cn("rounded-2xl border-primary/10 bg-card/60", inactive && "opacity-60")}>
      <CardContent className="p-3 flex items-center gap-3">
        <CategoryIcon icon={b.category_icon || "receipt"} color={b.category_color || "purple"} size="md" />
        <div className="flex-1 min-w-0">
          <p className="font-semibold truncate">{b.name}</p>
          <p className="text-[11px] text-muted-foreground truncate">
            {b.frequency === "yearly" ? `Tiap ${b.day_of_month} ${MONTH_NAMES[b.month_of_year - 1]}` : `Tiap tanggal ${b.day_of_month}`}
            {b.category_name ? ` · ${b.category_name}` : " · kategori belum diatur"}{b.wallet_name ? ` · ${b.wallet_name}` : ""}
          </p>
          {!inactive && (
            <span className={cn("inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full border", st.cls)}>
              {formatDate(b.next_due, { day: "numeric", month: "short" })} · {st.label(b)}
            </span>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <span className="font-black">{formatShort(b.amount)}</span>
          <div className="flex items-center gap-0.5">
            {!inactive && (
              <Button size="sm" onClick={onPay} className={cn("h-8 rounded-xl px-2.5 text-xs font-bold", b.status === "upcoming" && "bg-primary/15 text-primary-ink hover:bg-primary/25 shadow-none")}>
                <Check className="w-3.5 h-3.5 mr-0.5" /> Bayar
              </Button>
            )}
            {!inactive && <IconBtn label="Lewati siklus ini (sudah dicatat manual)" onClick={onSkip}><SkipForward className="w-4 h-4" /></IconBtn>}
            <IconBtn label="Ubah" onClick={onEdit}><Pencil className="w-4 h-4" /></IconBtn>
            <IconBtn label="Hapus" onClick={onDelete} danger><Trash2 className="w-4 h-4" /></IconBtn>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function IconBtn({ children, label, onClick, danger }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={cn("size-11 rounded-full flex items-center justify-center", danger ? "text-destructive/60 hover:bg-destructive/10" : "text-muted-foreground hover:bg-primary/10 hover:text-primary-ink")}>
      {children}
    </button>
  );
}

function PayDialog({ bill, onClose, onDone }) {
  const { activeWallets, activeCategories } = useAppData();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [wallet, setWallet] = useState("none");
  const [category, setCategory] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!bill) return;
    setAmount(String(Math.round(bill.amount)));
    setDate(todayLocal());
    setWallet(bill.wallet_id ? String(bill.wallet_id) : "none");
    setCategory(bill.category_id ? String(bill.category_id) : "");
  }, [bill]);

  const submit = async () => {
    if (!category) return toast.error("Pilih kategori");
    setBusy(true);
    try {
      const res = await api(`/bills/${bill.id}/pay`, { method: "POST", body: { amount: Number(amount), date, wallet_id: wallet === "none" ? null : Number(wallet), category_id: Number(category) } });
      toast.success(`${bill.name} tercatat di ${periodLabel(res.period)}`);
      onDone();
      onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open={!!bill} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Bayar {bill?.name}</DialogTitle>
          <DialogDescription>Dicatat sebagai pengeluaran untuk jatuh tempo {bill && formatDate(bill.next_due)}.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5 col-span-2">
            <Label className="text-xs text-muted-foreground">Nominal</Label>
            <Input inputMode="numeric" value={amount ? `Rp ${formatThousands(amount)}` : ""} onChange={(e) => setAmount(digitsOnly(e.target.value))} className="h-11 text-lg font-bold bg-muted/50 border-primary/10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Tanggal bayar</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Dompet</Label>
            <Select value={wallet} onValueChange={setWallet}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">
                <SelectItem value="none">Tidak dicatat</SelectItem>
                {activeWallets.map((w) => <SelectItem key={w.id} value={String(w.id)}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 col-span-2">
            <Label className="text-xs text-muted-foreground">Kategori</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue placeholder="Pilih kategori" /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">
                {activeCategories.filter((c) => c.type === "expense").map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Button onClick={submit} disabled={busy} className="w-full h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Sudah bayar & catat</Button>
      </DialogContent>
    </Dialog>
  );
}

function BillEditor({ state, onClose, onSaved }) {
  const { activeWallets, activeCategories } = useAppData();
  const b = state.bill;
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!state.open) return;
    setF({
      name: b?.name || "", amount: b ? String(Math.round(b.amount)) : "", category_id: b?.category_id ? String(b.category_id) : "",
      wallet_id: b?.wallet_id ? String(b.wallet_id) : "none", frequency: b?.frequency || "monthly", day_of_month: String(b?.day_of_month || new Date().getDate()),
      month_of_year: String(b?.month_of_year || new Date().getMonth() + 1), start_date: b?.start_date || todayLocal(), active: b ? b.active : true, note: b?.note || "",
    });
  }, [state.open, b]);
  const set = (p) => setF((x) => ({ ...x, ...p }));

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, amount: Number(f.amount), category_id: f.category_id ? Number(f.category_id) : null, wallet_id: f.wallet_id === "none" ? null : Number(f.wallet_id), day_of_month: Number(f.day_of_month), month_of_year: Number(f.month_of_year) };
      const res = b ? await api(`/bills/${b.id}`, { method: "PUT", body }) : await api("/bills", { method: "POST", body });
      toast.success(res.message);
      onSaved();
      onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open={state.open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{b ? "Ubah tagihan" : "Tagihan baru"}</DialogTitle>
          <DialogDescription>Pengingat saja: transaksi baru dicatat saat kamu menekan &quot;Sudah bayar&quot;.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="grid grid-cols-2 gap-3">
          <Field label="Nama" className="col-span-2"><Input value={f.name || ""} onChange={(e) => set({ name: e.target.value })} placeholder="misal: Listrik, Kos, Netflix" required className="h-11 text-base bg-muted/50 border-primary/10" /></Field>
          <Field label="Nominal" className="col-span-2"><Input inputMode="numeric" value={f.amount ? `Rp ${formatThousands(f.amount)}` : ""} onChange={(e) => set({ amount: digitsOnly(e.target.value) })} required className="h-11 text-base font-bold bg-muted/50 border-primary/10" /></Field>
          <Field label="Frekuensi">
            <Select value={f.frequency} onValueChange={(v) => set({ frequency: v })}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]"><SelectItem value="monthly">Bulanan</SelectItem><SelectItem value="yearly">Tahunan</SelectItem></SelectContent>
            </Select>
          </Field>
          <Field label="Tanggal jatuh tempo">
            <Select value={f.day_of_month} onValueChange={(v) => set({ day_of_month: v })}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100] max-h-64">{Array.from({ length: 31 }, (_, i) => <SelectItem key={i} value={String(i + 1)}>Tanggal {i + 1}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {f.frequency === "yearly" && (
            <Field label="Bulan" className="col-span-2">
              <Select value={f.month_of_year} onValueChange={(v) => set({ month_of_year: v })}>
                <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-card border-primary/20 z-[100]">{MONTH_NAMES.map((n, i) => <SelectItem key={n} value={String(i + 1)}>{n}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Kategori">
            <Select value={f.category_id} onValueChange={(v) => set({ category_id: v })}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue placeholder="Pilih" /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">{activeCategories.filter((c) => c.type === "expense").map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Dompet">
            <Select value={f.wallet_id} onValueChange={(v) => set({ wallet_id: v })}>
              <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]"><SelectItem value="none">Tidak dicatat</SelectItem>{activeWallets.map((w) => <SelectItem key={w.id} value={String(w.id)}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Mulai berlaku"><Input type="date" value={f.start_date || ""} onChange={(e) => set({ start_date: e.target.value })} className="h-11 text-base bg-muted/50 border-primary/10" /></Field>
          <label className="flex items-center gap-2 text-sm font-medium self-end h-11"><input type="checkbox" checked={!!f.active} onChange={(e) => set({ active: e.target.checked })} className="w-5 h-5 accent-emerald-500" /> Aktif</label>
          <Button type="submit" disabled={busy} className="col-span-2 h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{b ? "Simpan" : "Tambah tagihan"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, className, children }) {
  return <div className={cn("space-y-1.5 min-w-0", className)}><Label className="text-xs text-muted-foreground">{label}</Label>{children}</div>;
}
