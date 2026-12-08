"use client";

// Kelola kategori permanen: tambah, ubah, urutkan, arsipkan, gabungkan.
import { useState } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Loader2, Merge, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { CategoryIcon } from "@/components/CategoryIcon";
import { CategoryEditor } from "@/components/CategoryEditor";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export function CategoryManager({ open, onOpenChange, initialType = "expense" }) {
  const { categories, refreshCategories, notifyChanged } = useAppData();
  const [type, setType] = useState(initialType);
  const [editor, setEditor] = useState({ open: false, category: null });
  const [toRemove, setToRemove] = useState(null);
  const [mergeFrom, setMergeFrom] = useState(null);
  const [mergeTo, setMergeTo] = useState("");
  const [busy, setBusy] = useState(false);

  const list = categories.filter((c) => c.type === type && !c.archived);
  const archived = categories.filter((c) => c.type === type && c.archived);

  const move = async (idx, dir) => {
    const ids = list.map((c) => c.id);
    const j = idx + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[idx], ids[j]] = [ids[j], ids[idx]];
    try {
      await api("/categories/reorder", { method: "PUT", body: { ids } });
      await refreshCategories();
      notifyChanged();
    } catch (err) { toast.error(err.message); }
  };

  const remove = async () => {
    if (!toRemove) return;
    setBusy(true);
    try {
      const res = await api(`/categories/${toRemove.id}`, { method: "DELETE" });
      toast.success(res.message);
      setToRemove(null);
      await refreshCategories();
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const restore = async (c) => {
    try {
      await api(`/categories/${c.id}/restore`, { method: "POST" });
      toast.success(`${c.name} diaktifkan lagi`);
      await refreshCategories();
    } catch (err) { toast.error(err.message); }
  };

  const merge = async () => {
    if (!mergeFrom || !mergeTo) return;
    setBusy(true);
    try {
      const res = await api(`/categories/${mergeFrom.id}/merge`, { method: "POST", body: { target_id: Number(mergeTo) } });
      toast.success(res.message);
      setMergeFrom(null);
      setMergeTo("");
      await refreshCategories();
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full sm:max-w-md bg-card border-primary/20 flex flex-col">
          <SheetHeader className="border-b border-primary/10">
            <SheetTitle>Kelola kategori</SheetTitle>
            <SheetDescription>Kategori berlaku untuk semua bulan. Menghapus kategori yang punya transaksi akan mengarsipkannya.</SheetDescription>
          </SheetHeader>

          <div className="px-4 space-y-3 flex-1 overflow-y-auto pb-6">
            <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-muted/60">
              {[["expense", "Pengeluaran"], ["income", "Pemasukan"]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => setType(k)}
                  className={cn("h-9 rounded-xl text-sm font-bold", type === k ? (k === "income" ? "bg-emerald-500 text-white" : "bg-primary text-primary-foreground") : "text-muted-foreground")}>
                  {l}
                </button>
              ))}
            </div>

            <Button onClick={() => setEditor({ open: true, category: null })} variant="outline" className="w-full h-11 rounded-2xl border-dashed border-primary/30 text-primary-ink font-semibold">
              <Plus className="w-4 h-4 mr-1" /> Tambah kategori {type === "income" ? "pemasukan" : "pengeluaran"}
            </Button>

            <div className="space-y-1">
              {list.map((c, i) => (
                <div key={c.id} className="flex items-center gap-2 p-2 rounded-2xl border border-primary/10 bg-background/40">
                  <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold truncate">{c.name}</p>
                    <p className="text-[11px] text-muted-foreground">{c.tx_count} transaksi</p>
                  </div>
                  <div className="flex items-center">
                    <IconBtn label="Naik" onClick={() => move(i, -1)} disabled={i === 0}><ArrowUp className="w-4 h-4" /></IconBtn>
                    <IconBtn label="Turun" onClick={() => move(i, 1)} disabled={i === list.length - 1}><ArrowDown className="w-4 h-4" /></IconBtn>
                    <IconBtn label="Ubah" onClick={() => setEditor({ open: true, category: c })}><Pencil className="w-4 h-4" /></IconBtn>
                    <IconBtn label="Gabungkan" onClick={() => { setMergeFrom(c); setMergeTo(""); }} disabled={list.length < 2}><Merge className="w-4 h-4" /></IconBtn>
                    <IconBtn label={c.tx_count > 0 ? "Arsipkan" : "Hapus"} onClick={() => setToRemove(c)} danger>
                      {c.tx_count > 0 ? <Archive className="w-4 h-4" /> : <Trash2 className="w-4 h-4" />}
                    </IconBtn>
                  </div>
                </div>
              ))}
              {list.length === 0 && <p className="text-xs text-muted-foreground text-center py-6">Belum ada kategori.</p>}
            </div>

            {archived.length > 0 && (
              <div className="space-y-1 pt-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1">Diarsipkan</p>
                {archived.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 p-2 rounded-2xl border border-dashed border-primary/10 opacity-70">
                    <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{c.name}</p>
                      <p className="text-[11px] text-muted-foreground">{c.tx_count} transaksi</p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => restore(c)} className="h-8 rounded-xl text-primary-ink"><ArchiveRestore className="w-4 h-4 mr-1" /> Aktifkan</Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      <CategoryEditor open={editor.open} onOpenChange={(v) => setEditor((e) => ({ ...e, open: v }))} category={editor.category} type={type}
        onSaved={async () => { await refreshCategories(); notifyChanged(); }} />

      <AlertDialog open={!!toRemove} onOpenChange={(v) => !v && setToRemove(null)} loading={busy} onConfirm={remove}
        title={toRemove?.tx_count > 0 ? `Arsipkan ${toRemove?.name}?` : `Hapus ${toRemove?.name}?`}
        description={toRemove?.tx_count > 0
          ? `Kategori ini punya ${toRemove.tx_count} transaksi, jadi akan diarsipkan: tidak muncul lagi saat mencatat, tapi riwayatnya tetap aman. Bisa diaktifkan lagi kapan saja.`
          : "Kategori ini belum punya transaksi dan akan dihapus permanen."} />

      <Dialog open={!!mergeFrom} onOpenChange={(v) => !v && setMergeFrom(null)}>
        <DialogContent className="bg-card border-primary/20 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Gabungkan &quot;{mergeFrom?.name}&quot;</DialogTitle>
            <DialogDescription>Semua transaksi ({mergeFrom?.tx_count}), jatah budget, favorit, dan tagihan dari kategori ini dipindah ke kategori tujuan. Kategori &quot;{mergeFrom?.name}&quot; lalu dihapus.</DialogDescription>
          </DialogHeader>
          <Select value={mergeTo} onValueChange={setMergeTo}>
            <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue placeholder="Pilih kategori tujuan" /></SelectTrigger>
            <SelectContent className="bg-card border-primary/20 z-[120]">
              {categories.filter((c) => c.type === mergeFrom?.type && c.id !== mergeFrom?.id).map((c) => (
                <SelectItem key={c.id} value={String(c.id)}>{c.name}{c.archived ? " (arsip)" : ""}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setMergeFrom(null)} disabled={busy}>Batal</Button>
            <Button onClick={merge} disabled={busy || !mergeTo} className="font-bold">{busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Gabungkan</Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

function IconBtn({ children, label, onClick, disabled, danger }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} disabled={disabled}
      className={cn("size-11 rounded-full flex items-center justify-center disabled:opacity-25", danger ? "text-destructive/70 hover:bg-destructive/10" : "text-muted-foreground hover:bg-primary/10 hover:text-primary-ink")}>
      {children}
    </button>
  );
}
