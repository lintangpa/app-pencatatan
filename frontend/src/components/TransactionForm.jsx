"use client";

// Form catat / ubah transaksi (dipakai dari mana saja lewat useAppData().openTxForm)
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, Check, HandCoins, Loader2, Plus, Search, Star, Trash2, Wallet } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryIcon } from "@/components/CategoryIcon";
import { CategoryEditor } from "@/components/CategoryEditor";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { api } from "@/lib/api";
import { formatIDR, formatShort, formatThousands, digitsOnly, periodLabel } from "@/lib/format";
import { todayLocal, cn } from "@/lib/utils";

const TYPES = [
  { key: "expense", label: "Pengeluaran" },
  { key: "income", label: "Pemasukan" },
  { key: "transfer", label: "Transfer" },
];

const NONE = "none";
const lastCatKey = (type) => `lastCategory:${type}`;

const emptyForm = (type = "expense", defaultWallet = null) => ({
  type,
  amount: "",
  note: "",
  category_id: null,
  transaction_date: todayLocal(),
  wallet_id: defaultWallet ? String(defaultWallet) : NONE,
  to_wallet_id: NONE,
  is_talangan: false,
  talangan_person: "",
  talangan_settled: false,
});

/**
 * @param {{ state: {open:boolean, tx?:any, preset?:any}, onClose: ()=>void, data: any }} props
 */
export function TransactionForm({ state, onClose, data }) {
  const { categories, wallets, settings, templates, frequent, notifyChanged, refreshCategories, refreshTemplates } = data;
  const editing = state.tx || null;
  const [form, setForm] = useState(emptyForm());
  const [busy, setBusy] = useState(false);
  const [catQuery, setCatQuery] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggest, setShowSuggest] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  // Transaksi milik anggota lain (ruang bersama): dompetnya milik dia, jadi tidak bisa diganti
  const foreign = !!(editing && settings?.username && editing.recorded_by && editing.recorded_by !== settings.username);
  const amountRef = useRef(null);
  const suggestTimer = useRef(null);

  // Isi form saat dibuka
  useEffect(() => {
    if (!state.open) return;
    setCatQuery("");
    setSuggestions([]);
    if (editing) {
      setForm({
        type: editing.type,
        amount: String(Math.round(editing.amount)),
        note: editing.note || "",
        category_id: editing.category_id,
        transaction_date: editing.transaction_date,
        wallet_id: editing.wallet_id ? String(editing.wallet_id) : NONE,
        to_wallet_id: editing.to_wallet_id ? String(editing.to_wallet_id) : NONE,
        is_talangan: !!editing.is_talangan,
        talangan_person: editing.talangan_person || "",
        talangan_settled: !!editing.talangan_settled,
      });
    } else {
      const p = state.preset || {};
      const type = p.type || "expense";
      const base = emptyForm(type, settings?.default_wallet_id);
      let lastCat = null;
      try { lastCat = Number(localStorage.getItem(lastCatKey(type))) || null; } catch {}
      setForm({
        ...base,
        ...(p.amount ? { amount: String(Math.round(p.amount)) } : {}),
        ...(p.note ? { note: p.note } : {}),
        ...(p.transaction_date ? { transaction_date: p.transaction_date } : {}),
        ...(p.wallet_id ? { wallet_id: String(p.wallet_id) } : {}),
        ...(p.is_talangan ? { is_talangan: true } : {}),
        category_id: p.category_id || (categories.some((c) => c.id === lastCat && c.type === type && !c.archived) ? lastCat : null),
      });
      setTimeout(() => amountRef.current?.focus(), 120);
    }
  }, [state.open]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const typeCategories = useMemo(
    () => categories.filter((c) => c.type === form.type && (!c.archived || c.id === form.category_id)),
    [categories, form.type, form.category_id]
  );
  const shownCategories = catQuery
    ? typeCategories.filter((c) => c.name.toLowerCase().includes(catQuery.toLowerCase()))
    : typeCategories;
  const activeWallets = wallets.filter((w) => !w.archived || String(w.id) === form.wallet_id || String(w.id) === form.to_wallet_id);

  // Favorit + "sering dicatat" (tanpa duplikat), hanya saat catat baru
  const quickPicks = useMemo(() => {
    if (editing) return [];
    const seen = new Set();
    const out = [];
    for (const t of templates) {
      seen.add(`${t.name.toLowerCase()}|${t.amount ?? ""}`);
      out.push({ key: `t${t.id}`, starred: true, name: t.name, type: t.type, amount: t.amount, category_id: t.category_id, wallet_id: t.wallet_id, icon: t.category_icon, color: t.category_color });
    }
    for (const f of frequent) {
      const k = `${String(f.note).toLowerCase()}|${f.amount}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ key: `f${f.note}${f.amount}`, starred: false, name: f.note, type: f.type, amount: f.amount, category_id: f.category_id, wallet_id: f.wallet_id, icon: f.category_icon, color: f.category_color });
    }
    return out.slice(0, 12);
  }, [templates, frequent, editing]);

  const applyPick = (p) => {
    set({
      type: p.type,
      note: p.name,
      amount: p.amount ? String(Math.round(p.amount)) : "",
      category_id: p.category_id || null,
      ...(p.wallet_id ? { wallet_id: String(p.wallet_id) } : {}),
    });
    if (!p.amount) setTimeout(() => amountRef.current?.focus(), 50);
  };

  // Saran catatan dari riwayat saat mengetik
  const onNote = (v) => {
    set({ note: v });
    clearTimeout(suggestTimer.current);
    if (v.trim().length < 2 || form.type === "transfer") { setSuggestions([]); return; }
    suggestTimer.current = setTimeout(async () => {
      try {
        const rows = await api(`/transactions/suggestions?q=${encodeURIComponent(v.trim())}&type=${form.type}`);
        setSuggestions(rows.filter((r) => r.note.toLowerCase() !== v.trim().toLowerCase() || !form.amount));
        setShowSuggest(true);
      } catch { /* abaikan */ }
    }, 250);
  };

  const applySuggestion = (s) => {
    set({
      note: s.note,
      ...(form.amount ? {} : { amount: String(Math.round(s.amount)) }),
      ...(s.category_id ? { category_id: s.category_id } : {}),
      ...(s.wallet_id && form.wallet_id === NONE ? { wallet_id: String(s.wallet_id) } : {}),
    });
    setShowSuggest(false);
  };

  const switchType = (type) => {
    if (type === form.type) return;
    let lastCat = null;
    try { lastCat = Number(localStorage.getItem(lastCatKey(type))) || null; } catch {}
    set({
      type,
      category_id: categories.some((c) => c.id === lastCat && c.type === type && !c.archived) ? lastCat : null,
      is_talangan: type === "expense" ? form.is_talangan : false,
    });
    setSuggestions([]);
  };

  const buildBody = () => ({
    type: form.type,
    amount: Number(form.amount),
    note: form.note.trim() || null,
    transaction_date: form.transaction_date,
    category_id: form.type === "transfer" ? null : form.category_id,
    wallet_id: form.wallet_id === NONE ? null : Number(form.wallet_id),
    to_wallet_id: form.type === "transfer" && form.to_wallet_id !== NONE ? Number(form.to_wallet_id) : null,
    is_talangan: form.type === "expense" && form.is_talangan,
    talangan_person: form.is_talangan ? form.talangan_person.trim() || null : null,
    ...(editing && editing.is_talangan && form.is_talangan ? { talangan_settled: form.talangan_settled } : {}),
  });

  const validate = () => {
    if (!(Number(form.amount) > 0)) { amountRef.current?.focus(); return "Isi nominalnya dulu"; }
    if (!form.transaction_date) return "Pilih tanggal";
    if (form.type === "transfer") {
      if (form.wallet_id === NONE || form.to_wallet_id === NONE) return "Pilih dompet asal dan tujuan";
      if (form.wallet_id === form.to_wallet_id) return "Dompet asal dan tujuan harus berbeda";
    } else if (!form.category_id) return "Pilih kategorinya";
    return null;
  };

  const save = async (keepOpen = false) => {
    const err = validate();
    if (err) return toast.error(err);
    setBusy(true);
    try {
      const body = buildBody();
      const res = editing
        ? await api(`/transactions/${editing.id}`, { method: "PUT", body })
        : await api("/transactions", { method: "POST", body });
      if (form.category_id) {
        try { localStorage.setItem(lastCatKey(form.type), String(form.category_id)); } catch {}
      }
      toast.success(editing ? "Transaksi diperbarui" : `Tercatat${res.period ? ` di periode ${periodLabel(res.period)}` : ""}`);
      notifyChanged();
      if (keepOpen && !editing) {
        set({ amount: "", note: "" });
        setSuggestions([]);
        setTimeout(() => amountRef.current?.focus(), 50);
      } else {
        onClose();
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const removeTx = async () => {
    setBusy(true);
    try {
      await api(`/transactions/${editing.id}`, { method: "DELETE" });
      toast.success("Transaksi dihapus");
      setConfirmDelete(false);
      notifyChanged();
      onClose();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const saveAsFavorite = async () => {
    if (form.type === "transfer") return toast.error("Transfer tidak bisa dijadikan favorit");
    const name = form.note.trim();
    if (!name) return toast.error("Isi catatannya dulu, itu yang jadi nama favorit");
    try {
      const res = await api("/templates", {
        method: "POST",
        body: {
          name, type: form.type, amount: Number(form.amount) > 0 ? Number(form.amount) : null,
          category_id: form.category_id, wallet_id: form.wallet_id === NONE ? null : Number(form.wallet_id),
        },
      });
      toast.success(res.message);
      refreshTemplates();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const chips = settings?.quick_chips?.length ? settings.quick_chips : [10000, 25000, 50000, 100000];
  const amountNum = Number(form.amount) || 0;

  return (
    <>
      <Dialog open={state.open} onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[92dvh] overflow-y-auto sm:max-w-lg p-0 gap-0">
          <DialogHeader className="px-4 pt-4 pb-3 border-b border-primary/10">
            <DialogTitle>{editing ? "Ubah transaksi" : "Catat transaksi"}</DialogTitle>
            <DialogDescription className="text-xs">
              {editing?.is_savings ? "Transaksi ini terhubung ke tabungan." : "Periode dihitung otomatis dari tanggal."}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => { e.preventDefault(); save(false); }} className="px-4 py-4 space-y-4">
            {/* Tipe */}
            <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-muted/60">
              {TYPES.map((t) => {
                const disabled = editing?.is_savings && t.key !== "expense";
                return (
                  <button
                    key={t.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => switchType(t.key)}
                    className={cn(
                      "h-9 rounded-xl text-sm font-bold transition-colors disabled:opacity-40",
                      form.type === t.key
                        ? t.key === "income" ? "bg-emerald-500 text-white shadow" : t.key === "transfer" ? "bg-sky-500 text-white shadow" : "bg-primary text-primary-foreground shadow"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>

            {/* Favorit & sering dicatat */}
            {quickPicks.length > 0 && (
              <div className="-mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {quickPicks.map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => applyPick(p)}
                    className="shrink-0 flex items-center gap-1.5 h-9 pl-1.5 pr-3 rounded-full border border-primary/15 bg-background/60 hover:bg-primary/10 text-xs font-semibold"
                  >
                    {p.icon ? <CategoryIcon icon={p.icon} color={p.color} size="xs" className="rounded-full w-6 h-6" /> : null}
                    {p.starred && <Star className="w-3 h-3 text-amber-500 fill-amber-500" />}
                    <span className="max-w-[9rem] truncate">{p.name}</span>
                    {p.amount ? <span className="text-muted-foreground">{formatShort(p.amount)}</span> : null}
                  </button>
                ))}
              </div>
            )}

            {/* Nominal */}
            <div className="text-center space-y-2">
              <div className="flex items-baseline justify-center gap-1">
                <span className="text-lg font-bold text-muted-foreground">Rp</span>
                <input
                  ref={amountRef}
                  inputMode="numeric"
                  aria-label="Nominal"
                  value={formatThousands(form.amount)}
                  onChange={(e) => set({ amount: digitsOnly(e.target.value).slice(0, 13) })}
                  placeholder="0"
                  className={cn(
                    "w-full max-w-[16rem] bg-transparent text-center text-4xl font-black outline-none placeholder:text-muted-foreground/40",
                    form.type === "income" ? "text-emerald-700 dark:text-emerald-400" : form.type === "transfer" ? "text-sky-700 dark:text-sky-400" : "text-primary-ink"
                  )}
                />
              </div>
              <div className="flex flex-wrap justify-center gap-1.5">
                {chips.map((c) => (
                  <button key={c} type="button" onClick={() => set({ amount: String(c) })}
                    className={cn("h-8 px-3 rounded-full text-xs font-bold border transition-colors", amountNum === c ? "bg-primary text-primary-foreground border-primary" : "border-primary/20 hover:bg-primary/10")}>
                    {formatShort(c)}
                  </button>
                ))}
                <button type="button" onClick={() => set({ amount: form.amount ? `${form.amount}000`.slice(0, 13) : "" })}
                  className="h-8 px-3 rounded-full text-xs font-bold border border-dashed border-primary/30 hover:bg-primary/10" aria-label="Tambah tiga nol">
                  000
                </button>
              </div>
            </div>

            {/* Catatan + saran */}
            <div className="space-y-1.5 relative">
              <Label className="text-xs text-muted-foreground">Catatan</Label>
              <Input
                value={form.note}
                onChange={(e) => onNote(e.target.value)}
                onFocus={() => suggestions.length && setShowSuggest(true)}
                onBlur={() => setTimeout(() => setShowSuggest(false), 150)}
                placeholder={form.type === "income" ? "misal: Gaji Desember" : form.type === "transfer" ? "misal: Top up GoPay" : "misal: Mie ayam pak Slamet"}
                className="h-11 text-base bg-muted/50 border-primary/10"
                maxLength={1000}
              />
              {showSuggest && suggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 top-full mt-1 bg-popover border border-primary/20 rounded-xl shadow-xl overflow-hidden">
                  {suggestions.map((s) => (
                    <button key={`${s.note}${s.type}`} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => applySuggestion(s)}
                      className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-primary/10">
                      <CategoryIcon icon={s.category_icon} color={s.category_color} size="xs" />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm font-semibold truncate">{s.note}</span>
                        <span className="block text-[11px] text-muted-foreground">{s.category_name} · {s.n}× dicatat</span>
                      </span>
                      <span className="text-xs font-bold">{formatIDR(s.amount)}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Kategori / dompet transfer */}
            {form.type === "transfer" ? (
              <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-2">
                <WalletSelect label="Dari" value={form.wallet_id} onChange={(v) => set({ wallet_id: v })} wallets={activeWallets} required />
                <ArrowLeftRight className="w-5 h-5 text-sky-700 dark:text-sky-400 mb-3" />
                <WalletSelect label="Ke" value={form.to_wallet_id} onChange={(v) => set({ to_wallet_id: v })} wallets={activeWallets} required />
                {wallets.length < 2 && (
                  <p className="col-span-3 text-xs text-muted-foreground">Transfer butuh minimal 2 dompet. Tambahkan di halaman Dompet.</p>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs text-muted-foreground">Kategori</Label>
                  {typeCategories.length > 8 && (
                    <div className="relative">
                      <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground" />
                      <input value={catQuery} onChange={(e) => setCatQuery(e.target.value)} placeholder="Cari"
                        className="h-8 w-28 pl-7 pr-2 rounded-full bg-muted/60 text-xs outline-none focus:ring-2 ring-primary/30" />
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-1.5">
                  {shownCategories.map((c) => {
                    const active = form.category_id === c.id;
                    return (
                      <button key={c.id} type="button" onClick={() => set({ category_id: c.id })}
                        className={cn("flex flex-col items-center gap-1 p-1.5 rounded-2xl transition-colors", active ? "bg-primary/10 ring-2 ring-primary/50" : "hover:bg-muted/60")}>
                        <span className="relative">
                          <CategoryIcon icon={c.icon} color={c.color} size="md" />
                          {active && <Check className="absolute -top-1 -right-1 w-4 h-4 p-0.5 rounded-full bg-primary text-primary-foreground" />}
                        </span>
                        <span className={cn("text-[11px] leading-tight text-center line-clamp-2", active ? "font-bold" : "text-muted-foreground")}>{c.name}</span>
                      </button>
                    );
                  })}
                  <button type="button" onClick={() => setEditorOpen(true)} className="flex flex-col items-center gap-1 p-1.5 rounded-2xl hover:bg-muted/60">
                    <span className="w-11 h-11 rounded-2xl border-2 border-dashed border-primary/30 flex items-center justify-center text-primary-ink"><Plus className="w-5 h-5" /></span>
                    <span className="text-[11px] text-muted-foreground">Tambah</span>
                  </button>
                </div>
              </div>
            )}

            {/* Tanggal & dompet */}
            <div className={cn("grid gap-3", form.type === "transfer" ? "grid-cols-1" : "grid-cols-2")}>
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground">Tanggal</Label>
                <Input type="date" value={form.transaction_date} onChange={(e) => set({ transaction_date: e.target.value })} className="h-11 text-base bg-muted/50 border-primary/10" />
              </div>
              {form.type !== "transfer" && (
                foreign ? (
                  <div className="space-y-1.5 min-w-0">
                    <Label className="text-xs text-muted-foreground">Dompet</Label>
                    <p className="h-11 flex items-center px-3 rounded-lg bg-muted/40 text-sm text-muted-foreground truncate">{editing.wallet_name ? `${editing.wallet_name} (milik ${editing.recorded_by})` : "Tidak dicatat"}</p>
                  </div>
                ) : (
                  <WalletSelect label="Dompet" value={form.wallet_id} onChange={(v) => set({ wallet_id: v })} wallets={activeWallets} />
                )
              )}
            </div>

            {/* Talangan */}
            {form.type === "expense" && !editing?.is_savings && (
              <div className={cn("rounded-2xl border p-3 space-y-2 transition-colors", form.is_talangan ? "border-sky-500/40 bg-sky-500/5" : "border-primary/10 bg-primary/5")}>
                <label className="flex items-center gap-3 cursor-pointer">
                  <input type="checkbox" checked={form.is_talangan} onChange={(e) => set({ is_talangan: e.target.checked })} className="w-5 h-5 rounded accent-sky-500" />
                  <span className="flex-1">
                    <span className="flex items-center gap-1.5 font-semibold text-sm"><HandCoins className="w-4 h-4 text-sky-700 dark:text-sky-400" /> Talangan</span>
                    <span className="block text-[11px] text-muted-foreground">Uang yang kamu talangi dulu, otomatis masuk Piutang</span>
                  </span>
                </label>
                {form.is_talangan && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <Input value={form.talangan_person} onChange={(e) => set({ talangan_person: e.target.value })} placeholder="Ditalangi untuk siapa? (opsional)" className="h-10 text-base bg-background/60" maxLength={191} />
                    {editing?.is_talangan && (
                      <label className="flex items-center gap-2 text-sm font-medium shrink-0 px-1">
                        <input type="checkbox" checked={form.talangan_settled} onChange={(e) => set({ talangan_settled: e.target.checked })} className="w-4 h-4 accent-emerald-500" />
                        Sudah lunas
                      </label>
                    )}
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {editing && (
                <Button type="button" variant="ghost" onClick={() => setConfirmDelete(true)} disabled={busy} className="h-11 text-destructive hover:bg-destructive/10">
                  <Trash2 className="w-4 h-4 mr-1" /> Hapus
                </Button>
              )}
              {!editing && form.type !== "transfer" && (
                <Button type="button" variant="ghost" onClick={saveAsFavorite} className="h-11 text-amber-700 dark:text-amber-400 hover:bg-amber-500/10">
                  <Star className="w-4 h-4 mr-1" /> Favorit
                </Button>
              )}
              {!editing && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => save(true)} className="h-11 sm:flex-1 font-semibold border-primary/20">
                  Simpan & catat lagi
                </Button>
              )}
              <Button type="submit" disabled={busy} className="h-11 sm:flex-1 font-bold">
                {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {editing ? "Simpan perubahan" : "Simpan"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete} loading={busy} onConfirm={removeTx} title="Hapus transaksi?"
        description={editing ? `"${editing.note || editing.category_name || "Transfer"}" sebesar ${formatIDR(editing.amount)} dihapus permanen.${editing.savings_goal_id ? " Saldo tabungan terkait ikut disesuaikan." : ""}${editing.is_talangan ? " Piutang talangannya ikut terhapus." : ""}` : ""} />

      <CategoryEditor
        open={editorOpen}
        onOpenChange={setEditorOpen}
        type={form.type === "income" ? "income" : "expense"}
        onSaved={async (cat) => {
          await refreshCategories();
          if (cat?.id) set({ category_id: cat.id });
        }}
      />
    </>
  );
}

function WalletSelect({ label, value, onChange, wallets, required = false }) {
  return (
    <div className="space-y-1.5 min-w-0">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className="h-11 w-full bg-muted/50 border-primary/10">
          <div className="flex items-center gap-2 min-w-0">
            <Wallet className="w-4 h-4 text-muted-foreground shrink-0" />
            <SelectValue placeholder="Pilih dompet" />
          </div>
        </SelectTrigger>
        <SelectContent className="bg-card border-primary/20 z-[100]">
          {!required && <SelectItem value={NONE}>Tidak dicatat</SelectItem>}
          {required && <SelectItem value={NONE} disabled>Pilih dompet</SelectItem>}
          {wallets.map((w) => (
            <SelectItem key={w.id} value={String(w.id)}>{w.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
