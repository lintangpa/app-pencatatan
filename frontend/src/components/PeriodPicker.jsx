"use client";

// Pilihan periode (bulan budget). Menampilkan periode yang punya data + periode aktif (+ bulan depan bila diminta).
import { useEffect, useRef, useState } from "react";
import { Calendar, CheckCircle2, ChevronDown } from "lucide-react";
import { api } from "@/lib/api";
import { periodLabel, shiftYm } from "@/lib/format";
import { useAppData } from "@/components/AppDataProvider";
import { cn } from "@/lib/utils";

/**
 * @param {{ value: string, onChange: (ym:string)=>void, includeNext?: boolean, onLoaded?: (info:{current:string, start_day:number})=>void, className?: string }} props
 */
export function PeriodPicker({ value, onChange, includeNext = false, onLoaded, className }) {
  const { version } = useAppData();
  const [open, setOpen] = useState(false);
  const [info, setInfo] = useState({ current: null, periods: [] });
  const ref = useRef(null);

  useEffect(() => {
    api("/periods").then((d) => {
      setInfo(d);
      onLoaded?.(d);
    }).catch(() => {});
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!open) return;
    const close = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    document.addEventListener("touchstart", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("touchstart", close); };
  }, [open]);

  const keys = new Set(info.periods.map((p) => p.key));
  if (info.current) keys.add(info.current);
  if (includeNext && info.current) keys.add(shiftYm(info.current, 1));
  if (value) keys.add(value);
  const options = [...keys].sort().reverse();
  const txCount = Object.fromEntries(info.periods.map((p) => [p.key, p.tx_count]));

  return (
    <div ref={ref} className={cn("relative", className)}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="w-full h-11 flex items-center justify-center gap-2 px-4 rounded-2xl bg-card border border-primary/20 hover:bg-primary/5 transition-colors">
        <Calendar className="w-4 h-4 text-primary-ink shrink-0" />
        <span className="font-bold whitespace-nowrap">{value ? periodLabel(value) : "Pilih periode"}</span>
        {value && value === info.current && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary-ink">AKTIF</span>}
        <ChevronDown className={cn("w-4 h-4 text-primary/60 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <div role="listbox" className="absolute top-full mt-2 left-0 right-0 sm:left-auto sm:w-64 z-[60] bg-card border border-primary/20 rounded-2xl shadow-xl overflow-hidden">
          <div className="max-h-72 overflow-y-auto p-1.5">
            {options.map((k) => {
              const active = k === value;
              return (
                <button key={k} type="button" role="option" aria-selected={active} onClick={() => { onChange(k); setOpen(false); }}
                  className={cn("w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm", active ? "bg-primary/10 font-bold text-primary-ink" : "hover:bg-primary/5 font-medium")}>
                  <span className="truncate">{periodLabel(k)}</span>
                  <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {k === info.current ? "aktif" : k > (info.current || "") ? "akan datang" : txCount[k] ? `${txCount[k]} transaksi` : ""}
                    {active && <CheckCircle2 className="w-4 h-4 text-primary-ink" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

// Bar progres dua warna: terpakai (primary) + ditabung (accent)
export function UsageBar({ budget, spent, saved = 0, className }) {
  const base = budget > 0 ? budget : Math.max(spent + saved, 1);
  const spentPct = Math.min((spent / base) * 100, 100);
  const savedPct = Math.min((saved / base) * 100, 100 - spentPct);
  const over = budget > 0 && spent + saved > budget;
  const warn = budget > 0 && !over && (spent + saved) / budget >= 0.85;
  return (
    <div className={cn("h-2 w-full rounded-full bg-primary/10 overflow-hidden flex", className)}>
      <div className={cn("h-full transition-all", over ? "bg-rose-500" : warn ? "bg-amber-500" : "bg-primary")} style={{ width: `${spentPct}%` }} />
      <div className="h-full bg-accent" style={{ width: `${savedPct}%` }} />
    </div>
  );
}
