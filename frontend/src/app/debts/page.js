"use client";

// Utang & piutang. Talangan (transaksi yang ditalangi) otomatis muncul sebagai piutang.
import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ChevronDown, HandCoins, Loader2, Pencil, Plus, RotateCcw, Trash2, Wallet } from "lucide-react";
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
import { formatIDR, formatShort, formatDate, formatThousands, digitsOnly, periodLabel } from "@/lib/format";

export default function DebtsPage() {
  const { ready, version, notifyChanged, isShared } = useAppData();
  const [direction, setDirection] = useState("piutang");
  const [status, setStatus] = useState("open");
  const [debts, setDebts] = useState(null);
  const [summary, setSummary] = useState(null);
  const [editor, setEditor] = useState({ open: false, debt: null });
  const [paying, setPaying] = useState(null);
  const [expanded, setExpanded] = useState(null);
  const [payments, setPayments] = useState({});
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ direction, ...(status !== "all" ? { status } : {}) });
      const [list, sum] = await Promise.all([api(`/debts?${qs}`), api("/debts/summary")]);
      setDebts(list);
      setSummary(sum);
    } catch (err) { if (err.status !== 401) toast.error(err.message); }
  }, [direction, status]);
  useEffect(() => { if (ready) load(); }, [ready, version, load]);

  const afterChange = () => { notifyChanged(); load(); };

  const toggle = async (d) => {
    if (expanded === d.id) return setExpanded(null);
    setExpanded(d.id);
    try { const p = await api(`/debts/${d.id}/payments`); setPayments((x) => ({ ...x, [d.id]: p })); } catch { /* abaikan */ }
  };
  const settle = async (d) => {
    try { await api(`/debts/${d.id}/settle`, { method: "POST", body: {} }); toast.success(`${title(d)} ditandai lunas 🎉`); afterChange(); } catch (err) { toast.error(err.message); }
  };
  const reopen = async (d) => {
    try { await api(`/debts/${d.id}/reopen`, { method: "POST" }); toast.success("Ditandai belum lunas"); afterChange(); } catch (err) { toast.error(err.message); }
  };
  const deletePayment = async (d, p) => {
    try {
      await api(`/debts/payments/${p.id}`, { method: "DELETE" });
      toast.success("Pelunasan dihapus");
      setPayments((x) => ({ ...x, [d.id]: (x[d.id] || []).filter((y) => y.id !== p.id) }));
      afterChange();
    } catch (err) { toast.error(err.message); }
  };
  const remove = async () => {
    setBusy(true);
    try { const r = await api(`/debts/${toDelete.id}`, { method: "DELETE" }); toast.success(r.message); setToDelete(null); afterChange(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-8 pb-24 space-y-5 text-foreground">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><HandCoins className="text-primary-ink w-6 h-6" /> Utang & Piutang</h1>
          <p className="text-sm text-muted-foreground">Talangan dari transaksi otomatis masuk ke Piutang.{isShared && " Utang-piutang selalu pribadi, termasuk talangan yang kamu catat di ruang bersama."}</p>
        </div>
        <Button onClick={() => setEditor({ open: true, debt: null })} className="h-11 rounded-2xl font-bold"><Plus className="w-4 h-4 mr-1" /> Catat utang/piutang</Button>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3">
          <button type="button" onClick={() => setDirection("piutang")} className={cn("text-left rounded-2xl border p-4 transition-colors", direction === "piutang" ? "border-sky-500/50 bg-sky-500/5 ring-2 ring-sky-500/15" : "border-primary/10 bg-card/40")}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Piutang (uangmu di orang lain)</p>
            <p className="text-xl font-black text-sky-700 dark:text-sky-400 mt-1">{formatIDR(summary.piutang)}</p>
            <p className="text-[11px] text-muted-foreground">{summary.piutang_count} belum lunas{summary.talangan_count ? ` · ${summary.talangan_count} talangan` : ""}</p>
          </button>
          <button type="button" onClick={() => setDirection("utang")} className={cn("text-left rounded-2xl border p-4 transition-colors", direction === "utang" ? "border-rose-500/50 bg-rose-500/5 ring-2 ring-rose-500/15" : "border-primary/10 bg-card/40")}>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Utang (harus kamu bayar)</p>
            <p className="text-xl font-black text-rose-700 dark:text-rose-400 mt-1">{formatIDR(summary.utang)}</p>
            <p className="text-[11px] text-muted-foreground">{summary.utang_count} belum lunas</p>
          </button>
        </div>
      )}

      <div className="flex gap-1 p-1 rounded-2xl bg-muted/60 w-fit">
        {[["open", "Belum lunas"], ["settled", "Lunas"], ["all", "Semua"]].map(([k, l]) => (
          <button key={k} type="button" onClick={() => setStatus(k)} className={cn("h-9 px-4 rounded-xl text-sm font-bold", status === k ? "bg-card shadow" : "text-muted-foreground")}>{l}</button>
        ))}
      </div>

      {!debts ? <div className="py-16 flex justify-center"><Loader2 className="w-10 h-10 text-primary-ink animate-spin" /></div>
        : debts.length === 0 ? (
          <div className="py-12 text-center text-sm text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl px-6">
            {status === "open" ? `Tidak ada ${direction} yang belum lunas. 🎉` : `Belum ada ${direction}.`}
          </div>
        ) : (
          <div className="space-y-2">
            {debts.map((d) => {
              const pct = d.amount > 0 ? Math.min((d.paid / d.amount) * 100, 100) : 0;
              const open = expanded === d.id;
              return (
                <Card key={d.id} className={cn("rounded-2xl border-primary/10 bg-card/60", d.settled && "opacity-75")}>
                  <CardContent className="p-3 space-y-2">
                    <div className="flex items-start gap-3">
                      {d.is_talangan
                        ? <CategoryIcon icon={d.category_icon} color={d.category_color} size="md" />
                        : <span className={cn("w-11 h-11 rounded-2xl flex items-center justify-center font-black text-lg shrink-0", direction === "utang" ? "bg-rose-500/15 text-rose-700 dark:text-rose-400" : "bg-sky-500/15 text-sky-700 dark:text-sky-400")}>{(d.person || "?").slice(0, 1).toUpperCase()}</span>}
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold leading-tight">{title(d)}</p>
                        <p className="text-[11px] text-muted-foreground mt-0.5">
                          {d.is_talangan ? `Talangan · ${d.category_name} · ${periodLabel(d.period)}` : formatDate(d.debt_date)}
                          {d.wallet_name ? ` · ${d.wallet_name}` : ""}
                        </p>
                        <div className="flex flex-wrap gap-1 mt-1">
                          {d.settled && <Chip className="bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"><CheckCircle2 className="w-3 h-3" /> LUNAS</Chip>}
                          {!d.settled && d.due_date && <Chip className={d.overdue ? "bg-rose-500/10 text-rose-700 dark:text-rose-400" : "bg-muted text-muted-foreground"}>{d.overdue ? "Lewat jatuh tempo" : "Jatuh tempo"} {formatDate(d.due_date, { day: "numeric", month: "short" })}</Chip>}
                          {d.is_talangan && <Chip className="bg-sky-500/10 text-sky-700 dark:text-sky-400"><HandCoins className="w-3 h-3" /> TALANGAN</Chip>}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="font-black">{formatIDR(d.settled ? d.amount : d.remaining)}</p>
                        <p className="text-[11px] text-muted-foreground">{d.settled ? "sudah lunas" : d.paid > 0 ? `sisa dari ${formatShort(d.amount)}` : "belum dibayar"}</p>
                      </div>
                    </div>
                    {d.paid > 0 && !d.settled && (
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden"><div className={cn("h-full rounded-full", direction === "utang" ? "bg-rose-500" : "bg-sky-500")} style={{ width: `${pct}%` }} /></div>
                    )}
                    <div className="flex items-center gap-1 flex-wrap">
                      {!d.settled ? (
                        <>
                          <Button size="sm" variant="outline" onClick={() => setPaying(d)} className="h-8 rounded-xl border-primary/20 text-xs font-semibold"><Wallet className="w-3.5 h-3.5 mr-1" /> Catat {direction === "utang" ? "bayar" : "pelunasan"}</Button>
                          <Button size="sm" onClick={() => settle(d)} className="h-8 rounded-xl text-xs font-bold"><CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Lunas</Button>
                        </>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => reopen(d)} className="h-8 rounded-xl text-xs"><RotateCcw className="w-3.5 h-3.5 mr-1" /> Belum lunas</Button>
                      )}
                      <button type="button" onClick={() => toggle(d)} className="ml-auto h-8 px-2 rounded-xl text-xs font-semibold text-muted-foreground hover:bg-muted/60 flex items-center gap-1">
                        Riwayat ({d.payment_count}) <ChevronDown className={cn("w-3.5 h-3.5 transition-transform", open && "rotate-180")} />
                      </button>
                      <IconBtn label="Ubah" onClick={() => setEditor({ open: true, debt: d })}><Pencil className="w-4 h-4" /></IconBtn>
                      <IconBtn label="Hapus" danger onClick={() => setToDelete(d)}><Trash2 className="w-4 h-4" /></IconBtn>
                    </div>
                    {open && (
                      <div className="border-t border-primary/10 pt-2 space-y-1">
                        {d.note && <p className="text-xs text-muted-foreground italic">&quot;{d.note}&quot;</p>}
                        {(payments[d.id] || []).length === 0 ? <p className="text-xs text-muted-foreground">Belum ada pelunasan.</p> : (payments[d.id] || []).map((p) => (
                          <div key={p.id} className="flex items-center gap-2 text-xs">
                            <span className="text-muted-foreground w-20">{formatDate(p.pay_date, { day: "numeric", month: "short" })}</span>
                            <span className="flex-1 truncate">{p.note || "Pelunasan"}{p.wallet_name ? ` · ${p.wallet_name}` : ""}</span>
                            <span className="font-bold">{formatIDR(p.amount)}</span>
                            <button type="button" aria-label="Hapus pelunasan" onClick={() => deletePayment(d, p)} className="size-11 rounded-full text-destructive/60 hover:bg-destructive/10 flex items-center justify-center"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

      <DebtEditor state={editor} defaultDirection={direction} onClose={() => setEditor({ open: false, debt: null })} onSaved={afterChange} />
      <PaymentDialog debt={paying} onClose={() => setPaying(null)} onSaved={afterChange} />
      <AlertDialog open={!!toDelete} onOpenChange={(v) => !v && setToDelete(null)} loading={busy} onConfirm={remove}
        title={toDelete?.is_talangan ? "Lepas status talangan?" : "Hapus data ini?"}
        description={toDelete?.is_talangan ? "Transaksinya tetap ada sebagai pengeluaran biasa, hanya tidak lagi dihitung sebagai piutang." : "Data utang/piutang beserta riwayat pelunasannya dihapus permanen."} />
    </div>
  );
}

const title = (d) => (d.is_talangan ? (d.person ? `${d.person}: ${d.note || d.category_name}` : d.note || d.category_name) : d.person);

function Chip({ children, className }) {
  return <span className={cn("inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full", className)}>{children}</span>;
}

function IconBtn({ children, label, onClick, danger }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick}
      className={cn("size-11 rounded-full flex items-center justify-center", danger ? "text-destructive/60 hover:bg-destructive/10" : "text-muted-foreground hover:bg-primary/10 hover:text-primary-ink")}>
      {children}
    </button>
  );
}

function WalletPicker({ value, onChange, label }) {
  const { activeWallets } = useAppData();
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
        <SelectContent className="bg-card border-primary/20 z-[100]">
          <SelectItem value="none">Tidak dicatat</SelectItem>
          {activeWallets.map((w) => <SelectItem key={w.id} value={String(w.id)}>{w.name}</SelectItem>)}
        </SelectContent>
      </Select>
    </div>
  );
}

function DebtEditor({ state, defaultDirection, onClose, onSaved }) {
  const d = state.debt;
  const [f, setF] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!state.open) return;
    setF({
      direction: d?.direction || defaultDirection, person: d?.person || "", amount: d ? String(Math.round(d.amount)) : "",
      debt_date: d?.debt_date || todayLocal(), due_date: d?.due_date || "", wallet_id: d?.wallet_id ? String(d.wallet_id) : "none", note: d?.note || "",
    });
  }, [state.open, d, defaultDirection]);
  const set = (p) => setF((x) => ({ ...x, ...p }));
  const talangan = d?.is_talangan;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, amount: Number(f.amount), wallet_id: f.wallet_id === "none" ? null : Number(f.wallet_id), due_date: f.due_date || null };
      const r = d ? await api(`/debts/${d.id}`, { method: "PUT", body }) : await api("/debts", { method: "POST", body });
      toast.success(r.message);
      onSaved();
      onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open={state.open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{d ? "Ubah" : "Catat"} {f.direction === "utang" ? "utang" : "piutang"}</DialogTitle>
          <DialogDescription>
            {talangan ? "Nominal & tanggal mengikuti transaksi talangannya." : f.direction === "utang" ? "Uang yang kamu pinjam dari orang lain." : "Uang yang kamu pinjamkan ke orang lain. Untuk membayari sesuatu, pakai centang Talangan di form catat."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-3">
          {!d && (
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-muted/60">
              {[["piutang", "Aku meminjamkan"], ["utang", "Aku meminjam"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => set({ direction: k })} className={cn("h-9 rounded-xl text-sm font-bold", f.direction === k ? (k === "utang" ? "bg-rose-500 text-white" : "bg-sky-500 text-white") : "text-muted-foreground")}>{l}</button>
              ))}
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{f.direction === "utang" ? "Pinjam dari" : "Dipinjam oleh"}</Label>
            <Input value={f.person || ""} onChange={(e) => set({ person: e.target.value })} placeholder="Nama" required={!talangan} maxLength={191} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
          {!talangan && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5 col-span-2">
                <Label className="text-xs text-muted-foreground">Nominal</Label>
                <Input inputMode="numeric" value={f.amount ? `Rp ${formatThousands(f.amount)}` : ""} onChange={(e) => set({ amount: digitsOnly(e.target.value) })} required className="h-11 text-lg font-bold bg-muted/50 border-primary/10" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Tanggal</Label>
                <Input type="date" value={f.debt_date || ""} onChange={(e) => set({ debt_date: e.target.value })} className="h-11 text-base bg-muted/50 border-primary/10" />
              </div>
              <WalletPicker label={f.direction === "utang" ? "Uang masuk ke" : "Uang keluar dari"} value={f.wallet_id || "none"} onChange={(v) => set({ wallet_id: v })} />
            </div>
          )}
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Jatuh tempo (opsional)</Label>
            <Input type="date" value={f.due_date || ""} onChange={(e) => set({ due_date: e.target.value })} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Catatan</Label>
            <Input value={f.note || ""} onChange={(e) => set({ note: e.target.value })} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
          <Button type="submit" disabled={busy} className="w-full h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Simpan</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PaymentDialog({ debt, onClose, onSaved }) {
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayLocal());
  const [wallet, setWallet] = useState("none");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!debt) return;
    setAmount(String(Math.round(debt.remaining)));
    setDate(todayLocal());
    setWallet(debt.wallet_id ? String(debt.wallet_id) : "none");
    setNote("");
  }, [debt]);
  const save = async () => {
    setBusy(true);
    try {
      const r = await api(`/debts/${debt.id}/payments`, { method: "POST", body: { amount: Number(amount), pay_date: date, wallet_id: wallet === "none" ? null : Number(wallet), note } });
      toast.success(r.message);
      onSaved();
      onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const utang = debt?.direction === "utang";
  return (
    <Dialog open={!!debt} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{utang ? "Bayar utang" : "Terima pelunasan"}</DialogTitle>
          <DialogDescription>Sisa {debt && formatIDR(debt.remaining)}. Boleh dicicil sebagian.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5 col-span-2">
            <Label className="text-xs text-muted-foreground">Nominal</Label>
            <Input inputMode="numeric" value={amount ? `Rp ${formatThousands(amount)}` : ""} onChange={(e) => setAmount(digitsOnly(e.target.value))} className="h-11 text-lg font-bold bg-muted/50 border-primary/10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Tanggal</Label>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
          <WalletPicker label={utang ? "Dibayar dari" : "Masuk ke"} value={wallet} onChange={setWallet} />
          <div className="space-y-1.5 col-span-2">
            <Label className="text-xs text-muted-foreground">Catatan (opsional)</Label>
            <Input value={note} onChange={(e) => setNote(e.target.value)} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
        </div>
        <Button onClick={save} disabled={busy || !(Number(amount) > 0)} className="w-full h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Simpan</Button>
      </DialogContent>
    </Dialog>
  );
}
