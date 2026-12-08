"use client";

// Pemilih ruang aktif: Pribadi atau ruang bersama (Keluarga, Kos, ...)
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check, ChevronDown, Settings2, User, Users } from "lucide-react";
import { useAppData } from "@/components/AppDataProvider";
import { cn } from "@/lib/utils";

export function SpaceSwitcher() {
  const { spaces, space, switchSpace, ready } = useAppData();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); document.removeEventListener("keydown", esc); };
  }, [open]);

  if (!ready || !space) return null;
  const shared = space.kind === "shared";
  const Icon = shared ? Users : User;

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open}
        aria-label={`Ruang aktif: ${space.name}. Ganti ruang`}
        className={cn("h-11 flex items-center gap-1.5 pl-2.5 pr-2 rounded-full border text-sm font-bold transition-colors max-w-[11rem]",
          shared ? "border-accent/40 bg-accent/10 text-accent" : "border-primary/20 hover:bg-primary/10 text-foreground")}>
        <Icon className="w-4 h-4 shrink-0" />
        <span className="truncate">{space.name}</span>
        <ChevronDown className={cn("w-4 h-4 shrink-0 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="listbox" aria-label="Pilih ruang" className="absolute right-0 top-full mt-2 w-64 z-[70] bg-card border border-primary/20 rounded-2xl shadow-xl p-1.5">
          <p className="px-3 pt-1.5 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Ruang</p>
          {spaces.map((s) => {
            const active = s.id === space.id;
            const SIcon = s.kind === "shared" ? Users : User;
            return (
              <button key={s.id} type="button" role="option" aria-selected={active}
                onClick={() => { setOpen(false); if (!active) switchSpace(s.id); }}
                className={cn("w-full min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-xl text-left text-sm", active ? "bg-primary/10 font-bold" : "hover:bg-muted/60")}>
                <SIcon className={cn("w-4 h-4 shrink-0", s.kind === "shared" ? "text-accent" : "text-primary-ink")} />
                <span className="flex-1 min-w-0">
                  <span className="block truncate">{s.name}</span>
                  <span className="block text-[11px] font-normal text-muted-foreground">{s.kind === "shared" ? `${s.member_count} anggota${s.role === "owner" ? " · pemilik" : ""}` : "Hanya kamu"}</span>
                </span>
                {active && <Check className="w-4 h-4 text-primary-ink shrink-0" />}
              </button>
            );
          })}
          <div className="border-t border-primary/10 mt-1 pt-1">
            <Link href="/family" onClick={() => setOpen(false)} className="min-h-11 flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-semibold text-primary-ink hover:bg-primary/10">
              <Settings2 className="w-4 h-4" /> Kelola ruang bersama
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
