"use client";

// Tata letak bersama halaman Masuk, Daftar, dan Lupa Password:
// panel brand hijau-ungu (desktop) + kartu form dengan Kalin & balon sapaan.
import { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { PiggyBank, ScanLine, Sparkles, Sun, Moon } from "lucide-react";
import { Mascot } from "@/components/Mascot";

const FEATURES = [
  { icon: Sparkles, text: "Kalin bantu pantau budget tiap hari" },
  { icon: ScanLine, text: "Scan nota, semua item tercatat sekaligus" },
  { icon: PiggyBank, text: "Tabungan & target impian tetap terjaga" },
];

/**
 * @param {{ title: string, subtitle?: string, mood?: string, bubble?: React.ReactNode,
 *           brandTitle?: string, brandText?: string, children: React.ReactNode, footer?: React.ReactNode }} props
 */
export function AuthShell({
  title,
  subtitle,
  mood = "neutral",
  bubble,
  brandTitle = "Catat keuangan jadi ringan.",
  brandText = "Budget bulanan, transaksi, dan tabungan dalam satu tempat.",
  children,
  footer,
}) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "auto";
    };
  }, []);

  const isDark = resolvedTheme === "dark";

  return (
    <div className="fixed inset-0 overflow-y-auto">
      {/* tombol mode terang / gelap */}
      {mounted && (
        <button
          type="button"
          onClick={() => setTheme(isDark ? "light" : "dark")}
          aria-label={isDark ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
          title={isDark ? "Mode terang" : "Mode gelap"}
          style={{ top: "max(1rem, env(safe-area-inset-top))", right: "1rem" }}
          className="fixed z-20 h-11 w-11 rounded-full flex items-center justify-center bg-card/80 border border-primary/20 shadow-md text-primary-ink hover:bg-primary/10 transition-colors"
        >
          {isDark ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
        </button>
      )}

      {/* dekorasi latar */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-24 w-[28rem] h-[28rem] rounded-full bg-primary/25 blur-3xl" />
        <div className="absolute -bottom-40 -right-24 w-[30rem] h-[30rem] rounded-full bg-accent/25 blur-3xl" />
      </div>

      <div className="relative min-h-full flex items-center justify-center p-4 py-10">
        <div className="w-full max-w-4xl grid md:grid-cols-2 md:min-h-[580px] rounded-[2rem] overflow-hidden border border-primary/15 bg-card/70 backdrop-blur-xl shadow-2xl shadow-accent/10">
          {/* Panel brand (desktop) */}
          <div className="hidden md:flex flex-col justify-between p-10 bg-gradient-to-br from-primary via-primary to-accent text-white relative overflow-hidden">
            <div aria-hidden className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-white/10" />
            <div aria-hidden className="absolute -left-10 bottom-10 w-40 h-40 rounded-full bg-white/10" />
            <div className="relative flex items-center gap-2 font-black text-xl">
              <img src="/hk.png" alt="" className="w-9 h-9 rounded-xl object-cover ring-2 ring-white/40" />
              HaloKalin
            </div>
            <div className="relative space-y-6">
              <Mascot mood="happy" size={120} />
              <div className="space-y-2">
                <h2 className="text-3xl font-black leading-tight">{brandTitle}</h2>
                <p className="text-white/80 text-sm">{brandText}</p>
              </div>
              <ul className="space-y-3">
                {FEATURES.map((f) => (
                  <li key={f.text} className="flex items-center gap-3 text-sm">
                    <span className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                      <f.icon className="w-4 h-4" />
                    </span>
                    {f.text}
                  </li>
                ))}
              </ul>
            </div>
            <p className="relative text-xs text-white/60">© {new Date().getFullYear()} HaloKalin</p>
          </div>

          {/* Konten */}
          <div className="p-6 sm:p-10 flex flex-col justify-center">
            <div className="flex items-end gap-3 mb-6">
              <Mascot mood={mood} size={84} />
              {bubble && (
                <div className="mb-3 relative bg-background/80 border border-accent/20 rounded-2xl rounded-bl-sm px-3 py-2 text-sm shadow-sm">
                  {bubble}
                </div>
              )}
            </div>

            <h1 className="text-3xl font-black">{title}</h1>
            {subtitle && <p className="text-sm text-muted-foreground mb-6">{subtitle}</p>}

            {children}

            {footer && <div className="text-sm text-center text-muted-foreground mt-6">{footer}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// Kolom input dengan ikon di kiri (dipakai halaman auth)
export const authInputClass = "h-12 pl-10 rounded-xl bg-background/60 text-base";
export const authButtonClass =
  "w-full h-12 rounded-xl font-bold text-base bg-gradient-to-r from-primary to-accent hover:opacity-90 shadow-lg shadow-accent/20";
