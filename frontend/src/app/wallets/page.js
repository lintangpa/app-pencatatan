"use client";

// Dompet / sumber dana & saldo bersih
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Archive, ArchiveRestore, ArrowLeftRight, Loader2, Pencil, Plus, Scale, Trash2, Wallet, HandCoins, PiggyBank } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { CategoryIcon } from "@/components/CategoryIcon";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { COLOR_KEYS, colorOf } from "@/lib/categories";
import { cn } from "@/lib/utils";
import { formatIDR, formatThousands, digitsOnly } from "@/lib/format";

const KINDS = [
  { key: "cash", label: "Tunai", icon: "banknote", color: "green" },
  { key: "bank", label: "Rekening bank", icon: "landmark", color: "blue" },
  { key: "ewallet", label: "E-wallet", icon: "smartphone", color: "teal" },
  { key: "credit", label: "Kartu kredit", icon: "credit-card", color: "red" },
];
const kindLabel = (k) => KINDS.find((x) => x.key === k)?.label || k;

export default function WalletsPage() {
  const { ready, version, notifyChanged, refreshWallets, wallets, openTxForm, isShared } = useAppData();
  const [nw, setNw] = useState(null);
  const [editor, setEditor] = useState({ open: false, wallet: null });
  const [adjust, setAdjust] = useState(null);
  const [toRemove, setToRemove] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setNw(await api("/networth")); } catch (err) { if (err.status !== 401) toast.error(err.message); }
  }, []);
  useEffect(() => { if (ready) load(); }, [ready, version, load]);

  const active = wallets.filter((w) => !w.archived);
  const archived = wallets.filter((w) => w.archived);
  const balanceOf = (id) => nw?.wallets.find((w) => w.id === id)?.balance ?? wallets.find((w) => w.id === id)?.balance ?? 0;

  const afterChange = async () => { await refreshWallets(); notifyChanged(); load(); };

  const remove = async () => {
    setBusy(true);
    try { const r = await api(`/wallets/${toRemove.id}`, { method: "DELETE" }); toast.success(r.message); setToRemove(null); afterChange(); } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const restore = async (w) => {
    try { await api(`/wallets/${w.id}/restore`, { method: "POST" }); toast.success(`${w.name} diaktifkan lagi`); afterChange(); } catch (err) { toast.error(err.message); }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 pb-24 space-y-5 text-foreground">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><Wallet className="text-primary-ink w-6 h-6" /> Dompet</h1>
          <p className="text-sm text-muted-foreground">Saldo dihitung otomatis dari transaksi yang memilih dompet.{isShared && " Dompet selalu pribadi: anggota lain tidak bisa melihat atau memakainya."}</p>
        </div>
        <div className="flex gap-2">
          {active.length >= 2 && (
            <Button variant="outline" onClick={() => openTxForm({ preset: { type: "transfer" } })} className="h-11 rounded-2xl border-primary/20 text-primary-ink font-semibold"><ArrowLeftRight className="w-4 h-4 mr-1" /> Transfer</Button>
          )}
          <Button onClick={() => setEditor({ open: true, wallet: null })} className="h-11 rounded-2xl font-bold"><Plus className="w-4 h-4 mr-1" /> Tambah dompet</Button>
        </div>
      </div>

      {nw && (
        <Card className="relative overflow-hidden rounded-3xl border-0 bg-gradient-to-br from-primary via-primary to-accent text-primary-foreground shadow-xl shadow-primary/20">
          <div className="absolute -top-14 -right-14 w-44 h-44 rounded-full bg-white/5" />
          <CardContent className="relative p-5 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wider">Saldo bersih</p>
            <p className="text-3xl sm:text-4xl font-black">{formatIDR(nw.net)}</p>
            <div className="grid grid-cols-3 gap-2">
              <Mini label="Total dompet" value={nw.wallets_total} />
              <Link href="/debts"><Mini label={`Piutang (${nw.piutang_count})`} value={nw.piutang} icon={HandCoins} /></Link>
              <Link href="/debts"><Mini label={`Utang (${nw.utang_count})`} value={-nw.utang} /></Link>
            </div>
            {nw.savings_total > 0 && (
              <p className="text-[11px] flex items-center gap-1"><PiggyBank className="w-3.5 h-3.5" /> Tabungan target {formatIDR(nw.savings_total)} dicatat terpisah, tidak dihitung di sini.</p>
            )}
          </CardContent>
        </Card>
      )}

      {active.length === 0 ? (
        <div className="py-12 text-center border-2 border-dashed border-primary/15 rounded-3xl px-6 space-y-2">
          <Wallet className="w-12 h-12 mx-auto text-primary/30" />
          <p className="font-bold">Belum ada dompet</p>
          <p className="text-sm text-muted-foreground max-w-md mx-auto">Tambahkan Tunai, rekening bank, atau e-wallet beserta saldonya sekarang. Setelah itu pilih dompet saat mencatat transaksi (opsional), saldo akan berjalan otomatis.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {active.map((w) => {
            const bal = balanceOf(w.id);
            return (
              <Card key={w.id} className="rounded-2xl border-primary/10 bg-card/60">
                <CardContent className="p-4 space-y-3">
                  <div className="flex items-start gap-3">
                    <CategoryIcon icon={w.icon} color={w.color} size="md" />
                    <div className="flex-1 min-w-0">
                      <p className="font-bold truncate">{w.name}</p>
                      <p className="text-[11px] text-muted-foreground">{kindLabel(w.kind)} · {w.tx_count} transaksi</p>
                    </div>
                  </div>
                  <p className={cn("text-2xl font-black", bal < 0 && "text-rose-700 dark:text-rose-400")}>{formatIDR(bal)}</p>
                  <div className="flex items-center gap-1 -mx-1">
                    <Link href={`/transactions?wallet=${w.id}`} className="text-xs font-semibold text-primary-ink hover:underline px-1 mr-auto">Riwayat</Link>
                    <IconBtn label="Sesuaikan saldo" onClick={() => setAdjust(w)}><Scale className="w-4 h-4" /></IconBtn>
                    <IconBtn label="Ubah" onClick={() => setEditor({ open: true, wallet: w })}><Pencil className="w-4 h-4" /></IconBtn>
                    <IconBtn label={w.tx_count > 0 ? "Arsipkan" : "Hapus"} danger onClick={() => setToRemove(w)}>{w.tx_count > 0 ? <Archive className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}</IconBtn>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {archived.length > 0 && (
        <section className="space-y-2">
          <h2 className="font-bold text-muted-foreground px-1">Diarsipkan</h2>
          {archived.map((w) => (
            <div key={w.id} className="flex items-center gap-3 p-3 rounded-2xl border border-dashed border-primary/15 opacity-75">
              <CategoryIcon icon={w.icon} color={w.color} size="sm" />
              <span className="flex-1 font-semibold">{w.name}</span>
              <Button size="sm" variant="ghost" onClick={() => restore(w)} className="text-primary-ink"><ArchiveRestore className="w-4 h-4 mr-1" /> Aktifkan</Button>
            </div>
          ))}
        </section>
      )}

      <WalletEditor state={editor} onClose={() => setEditor({ open: false, wallet: null })} onSaved={afterChange} />
      <AdjustDialog wallet={adjust} balance={adjust ? balanceOf(adjust.id) : 0} onClose={() => setAdjust(null)} onSaved={afterChange} />
      <AlertDialog open={!!toRemove} onOpenChange={(v) => !v && setToRemove(null)} loading={busy} onConfirm={remove}
        title={toRemove?.tx_count > 0 ? `Arsipkan ${toRemove?.name}?` : `Hapus ${toRemove?.name}?`}
        description={toRemove?.tx_count > 0 ? "Dompet ini punya riwayat transaksi, jadi diarsipkan. Riwayatnya tetap aman dan bisa diaktifkan lagi." : "Dompet belum punya transaksi dan akan dihapus permanen."} />
    </div>
  );
}

function Mini({ label, value, icon: Icon }) {
  return (
    <div className="bg-black/15 rounded-2xl p-2.5 h-full">
      <p className="text-[10px] font-semibold flex items-center gap-1 truncate">{Icon && <Icon className="w-3 h-3" />}{label}</p>
      <p className="font-black text-sm sm:text-base truncate">{formatIDR(value)}</p>
    </div>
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

function WalletEditor({ state, onClose, onSaved }) {
  const w = state.wallet;
  const [f, setF] = useState({ name: "", kind: "cash", initial_balance: "", icon: "banknote", color: "green" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!state.open) return;
    setF(w ? { name: w.name, kind: w.kind, initial_balance: String(Math.round(w.initial_balance)), icon: w.icon, color: w.color }
      : { name: "", kind: "cash", initial_balance: "", icon: "banknote", color: "green" });
  }, [state.open, w]);
  const pickKind = (k) => { const d = KINDS.find((x) => x.key === k); setF((x) => ({ ...x, kind: k, icon: d.icon, color: x.color === KINDS.find((y) => y.key === x.kind)?.color ? d.color : x.color })); };

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, initial_balance: Number(f.initial_balance) || 0 };
      const r = w ? await api(`/wallets/${w.id}`, { method: "PUT", body }) : await api("/wallets", { method: "POST", body });
      toast.success(r.message);
      onSaved();
      onClose();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <Dialog open={state.open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{w ? "Ubah dompet" : "Dompet baru"}</DialogTitle>
          <DialogDescription>{w ? "Mengubah saldo awal ikut menggeser saldo sekarang." : "Isi saldo saat ini sebagai saldo awal."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {KINDS.map((k) => (
              <button key={k.key} type="button" onClick={() => pickKind(k.key)}
                className={cn("flex items-center gap-2 p-2 rounded-xl border text-sm font-semibold", f.kind === k.key ? "border-primary bg-primary/10" : "border-primary/10 hover:bg-muted/50")}>
                <CategoryIcon icon={k.icon} color={k.color} size="xs" /> {k.label}
              </button>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Nama</Label>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="misal: BCA, GoPay, Dompet" required maxLength={100} className="h-11 text-base bg-muted/50 border-primary/10" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">{w ? "Saldo awal" : "Saldo sekarang"}</Label>
            <Input inputMode="numeric" value={f.initial_balance ? `Rp ${formatThousands(f.initial_balance)}` : ""} onChange={(e) => setF({ ...f, initial_balance: digitsOnly(e.target.value) })} placeholder="Rp 0" className="h-11 text-base font-bold bg-muted/50 border-primary/10" />
          </div>
          <div className="flex flex-wrap gap-2">
            {COLOR_KEYS.map((c) => (
              <button key={c} type="button" aria-label={`Warna ${c}`} onClick={() => setF({ ...f, color: c })}
                className={cn("w-8 h-8 rounded-full", colorOf(c).solid, f.color === c ? "ring-2 ring-offset-2 ring-offset-card ring-foreground/60" : "opacity-80")} />
            ))}
          </div>
          <Button type="submit" disabled={busy} className="w-full h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}{w ? "Simpan" : "Tambah dompet"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function AdjustDialog({ wallet, balance, onClose, onSaved }) {
  const [actual, setActual] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (wallet) setActual(String(Math.max(Math.round(balance), 0))); }, [wallet, balance]);
  const save = async () => {
    setBusy(true);
    try { await api(`/wallets/${wallet.id}/adjust`, { method: "POST", body: { actual_balance: Number(actual) || 0 } }); toast.success("Saldo disesuaikan"); onSaved(); onClose(); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const diff = (Number(actual) || 0) - balance;
  return (
    <Dialog open={!!wallet} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="bg-card border-primary/20 sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Sesuaikan saldo {wallet?.name}</DialogTitle>
          <DialogDescription>Isi saldo sebenarnya (cek di aplikasi bank/e-wallet). Selisihnya disesuaikan tanpa membuat transaksi.</DialogDescription>
        </DialogHeader>
        <p className="text-sm">Saldo tercatat: <b>{formatIDR(balance)}</b></p>
        <Input inputMode="numeric" value={actual ? `Rp ${formatThousands(actual)}` : ""} onChange={(e) => setActual(digitsOnly(e.target.value))} className="h-11 text-lg font-bold bg-muted/50 border-primary/10" />
        {diff !== 0 && <p className={cn("text-xs font-semibold", diff > 0 ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400")}>Selisih {diff > 0 ? "+" : "−"}{formatIDR(Math.abs(diff))}</p>}
        <Button onClick={save} disabled={busy} className="w-full h-11 font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Simpan saldo</Button>
      </DialogContent>
    </Dialog>
  );
}
