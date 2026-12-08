"use client";

// Dialog tambah / ubah kategori: nama, ikon, warna.
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CategoryIcon } from "@/components/CategoryIcon";
import { ICONS, ICON_KEYS, COLOR_KEYS, colorOf } from "@/lib/categories";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

// Tebakan ikon dari nama (sama seperti backend/lib/categoryDefaults.js, versi ringkas)
const GUESS = [
  [/makan|resto|warteg|nasi|kuliner/i, "utensils", "orange"], [/kopi|jajan|snack/i, "coffee", "amber"],
  [/bensin|bbm/i, "fuel", "red"], [/transport|ojol|ojek|parkir|tol|motor|mobil/i, "bike", "blue"],
  [/belanja|indomaret|alfamart|pasar|dapur/i, "shopping-basket", "green"], [/tagihan|listrik|air/i, "receipt", "purple"],
  [/pulsa|internet|wifi|kuota/i, "wifi", "teal"], [/sehat|obat|dokter/i, "heart-pulse", "red"],
  [/hiburan|nonton|film|game|streaming/i, "clapperboard", "pink"], [/didik|sekolah|kuliah|kursus|buku/i, "graduation-cap", "indigo"],
  [/rumah|kos|kontrakan|sewa/i, "house", "slate"], [/tabung|invest|emas/i, "piggy-bank", "purple"],
  [/sedekah|zakat|infak|donasi/i, "hand-heart", "green"], [/baju|fashion|sepatu/i, "shirt", "pink"],
  [/hadiah|kado/i, "gift", "purple"], [/anak|bayi|keluarga/i, "baby", "amber"], [/kucing|anjing|anabul|pet/i, "paw-print", "amber"],
  [/olahraga|gym|futsal/i, "dumbbell", "teal"], [/cicil|kredit/i, "credit-card", "red"], [/liburan|travel|tiket/i, "plane", "blue"],
  [/gaji|salary/i, "wallet", "green"], [/bonus|thr/i, "gift", "purple"], [/freelance|proyek|usaha|bisnis/i, "briefcase", "indigo"],
];
export const guessStyle = (name, type = "expense") => {
  for (const [re, icon, color] of GUESS) if (re.test(name)) return { icon, color };
  return type === "income" ? { icon: "circle-plus", color: "teal" } : { icon: "tag", color: "slate" };
};

/**
 * @param {{ open: boolean, onOpenChange: (v:boolean)=>void, category?: any, type?: "expense"|"income", onSaved?: (cat:any)=>void }} props
 */
export function CategoryEditor({ open, onOpenChange, category, type = "expense", onSaved }) {
  const [name, setName] = useState("");
  const [icon, setIcon] = useState("tag");
  const [color, setColor] = useState("slate");
  const [touchedStyle, setTouchedStyle] = useState(false);
  const [busy, setBusy] = useState(false);
  const kind = category?.type || type;

  useEffect(() => {
    if (!open) return;
    setName(category?.name || "");
    setIcon(category?.icon || (kind === "income" ? "circle-plus" : "tag"));
    setColor(category?.color || (kind === "income" ? "teal" : "slate"));
    setTouchedStyle(!!category);
  }, [open, category, kind]);

  // Ikon & warna mengikuti nama sampai user memilih sendiri
  const onName = (v) => {
    setName(v);
    if (!touchedStyle) {
      const g = guessStyle(v, kind);
      setIcon(g.icon);
      setColor(g.color);
    }
  };

  const save = async (e) => {
    e?.preventDefault();
    if (!name.trim()) return toast.error("Nama kategori wajib diisi");
    setBusy(true);
    try {
      const data = category
        ? await api(`/categories/${category.id}`, { method: "PUT", body: { name, icon, color } })
        : await api("/categories", { method: "POST", body: { type: kind, name, icon, color } });
      toast.success(data.message);
      onSaved?.(data.category);
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-card border-primary/20 max-h-[90dvh] overflow-y-auto sm:max-w-md z-[110]">
        <DialogHeader>
          <DialogTitle>{category ? "Ubah kategori" : `Kategori ${kind === "income" ? "pemasukan" : "pengeluaran"} baru`}</DialogTitle>
          <DialogDescription className="text-xs">Kategori berlaku untuk semua bulan.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-4">
          <div className="flex items-center gap-3">
            <CategoryIcon icon={icon} color={color} size="lg" />
            <div className="flex-1 space-y-1.5">
              <Label className="text-xs text-muted-foreground">Nama</Label>
              <Input autoFocus value={name} onChange={(e) => onName(e.target.value)} maxLength={100} placeholder={kind === "income" ? "misal: Freelance" : "misal: Kopi & Jajan"} className="h-11 text-base bg-muted/50 border-primary/10" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Warna</Label>
            <div className="flex flex-wrap gap-2">
              {COLOR_KEYS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={`Warna ${c}`}
                  onClick={() => { setColor(c); setTouchedStyle(true); }}
                  className={cn("w-8 h-8 rounded-full transition-transform", colorOf(c).solid, color === c ? "ring-2 ring-offset-2 ring-offset-card ring-foreground/60 scale-110" : "opacity-80 hover:opacity-100")}
                />
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs text-muted-foreground">Ikon</Label>
            <div className="grid grid-cols-7 gap-1.5 max-h-48 overflow-y-auto p-1">
              {ICON_KEYS.map((k) => {
                const Icon = ICONS[k];
                const active = icon === k;
                return (
                  <button
                    key={k}
                    type="button"
                    aria-label={k}
                    onClick={() => { setIcon(k); setTouchedStyle(true); }}
                    className={cn("aspect-square rounded-xl flex items-center justify-center transition-colors", active ? cn(colorOf(color).soft, colorOf(color).text, "ring-2 ring-primary/40") : "hover:bg-muted text-muted-foreground")}
                  >
                    <Icon className="w-5 h-5" />
                  </button>
                );
              })}
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={busy} className="w-full h-11 font-bold">
              {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              {category ? "Simpan perubahan" : "Tambah kategori"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
