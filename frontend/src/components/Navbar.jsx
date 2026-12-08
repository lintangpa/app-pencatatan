"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Menu, LayoutDashboard, Settings, History, PiggyBank, LogOut, ChevronDown, Sun, Moon, PieChart, Plus, ScanLine, PenLine,
  MoreHorizontal, X, ChartColumn, Wallet, HandCoins, CalendarClock, ArrowLeftRight, Star, Users,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { clearPeriodStartCache } from "@/lib/utils";
import { api } from "@/lib/api";
import { formatShort } from "@/lib/format";
import { useAppData } from "@/components/AppDataProvider";
import { CategoryIcon } from "@/components/CategoryIcon";
import { SpaceSwitcher } from "@/components/SpaceSwitcher";

const menuGroups = [
  {
    title: "Utama",
    items: [
      { name: "Beranda", path: "/", icon: LayoutDashboard },
      { name: "Transaksi", path: "/transactions", icon: History },
      { name: "Budget", path: "/management", icon: PieChart },
      { name: "Statistik", path: "/statistics", icon: ChartColumn },
    ],
  },
  {
    title: "Uang",
    items: [
      { name: "Dompet", path: "/wallets", icon: Wallet },
      { name: "Utang & Piutang", path: "/debts", icon: HandCoins },
      { name: "Tagihan", path: "/bills", icon: CalendarClock },
      { name: "Tabungan", path: "/savings", icon: PiggyBank },
    ],
  },
  {
    title: "Lainnya",
    items: [
      { name: "Ruang keluarga", path: "/family", icon: Users },
      { name: "Pengaturan", path: "/setting", icon: Settings },
    ],
  },
];

const isPathActive = (pathname, path) =>
  path === "/" ? pathname === "/" || pathname === "" : pathname.startsWith(path);
const inMoreDesktop = (pathname) => menuGroups.slice(1).flatMap((g) => g.items).some((i) => isPathActive(pathname, i.path));

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const { openTxForm, openScan, templates, activeWallets, ready } = useAppData();
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isQuickOpen, setIsQuickOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);

  useEffect(() => setMounted(true), []);
  useEffect(() => { setIsQuickOpen(false); setIsOpen(false); setMoreOpen(false); }, [pathname]);
  useEffect(() => {
    if (!moreOpen) return;
    const close = (e) => { if (moreRef.current && !moreRef.current.contains(e.target)) setMoreOpen(false); };
    const esc = (e) => e.key === "Escape" && setMoreOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc); };
  }, [moreOpen]);

  const hiddenOn = ["/login", "/register", "/forgot-password", "/admin/reset", "/welcome"];
  if (hiddenOn.includes(pathname.replace(/\/$/, ""))) return null;

  const handleLogout = async () => {
    // Hapus sesi di server juga, bukan hanya di browser
    try { await api("/users/logout", { method: "POST" }); } catch { /* tetap logout di browser */ }
    localStorage.removeItem("token");
    clearPeriodStartCache();
    setIsOpen(false);
    router.push("/login");
  };

  const quick = (fn) => { setIsQuickOpen(false); fn(); };

  const bottomItems = [
    { name: "Beranda", path: "/", icon: LayoutDashboard },
    { name: "Transaksi", path: "/transactions", icon: History },
    null, // tombol +
    { name: "Budget", path: "/management", icon: PieChart },
  ];
  const inMoreMenu = menuGroups.flatMap((g) => g.items).filter((i) => !bottomItems.some((b) => b?.path === i.path));

  return (
    <>
      <header className="fixed top-0 w-full z-50 bg-background/95 border-b border-primary/20">
        <div className="flex h-16 items-center justify-between px-4 md:px-8 max-w-6xl mx-auto">
          <Link href="/" className="flex items-center gap-2 font-bold text-xl min-h-11 shrink-0">
            <img src="/hk.png" alt="Logo" className="w-8 h-8 rounded-lg object-cover" />
            <span className="hidden sm:inline bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">HaloKalin</span>
          </Link>

          {/* Navigasi desktop: 4 menu utama + "Lainnya" (tanpa hamburger) */}
          <nav aria-label="Navigasi utama" className="hidden lg:flex items-center gap-1">
            {menuGroups[0].items.map((item) => (
              <Link key={item.path} href={item.path}
                className={`whitespace-nowrap px-3 py-2 rounded-xl text-sm font-semibold transition-colors ${isPathActive(pathname, item.path) ? "bg-primary/10 text-primary-ink" : "text-muted-foreground hover:text-foreground hover:bg-muted/60"}`}>
                {item.name}
              </Link>
            ))}
            <div ref={moreRef} className="relative">
              <button type="button" onClick={() => setMoreOpen((v) => !v)} aria-haspopup="menu" aria-expanded={moreOpen}
                className={`whitespace-nowrap flex items-center gap-1 px-3 py-2 rounded-xl text-sm font-semibold transition-colors ${moreOpen || inMoreDesktop(pathname) ? "bg-primary/10 text-primary-ink" : "text-muted-foreground hover:text-foreground hover:bg-muted/60"}`}>
                Lainnya <ChevronDown className={`w-4 h-4 transition-transform ${moreOpen ? "rotate-180" : ""}`} />
              </button>
              {moreOpen && (
                <div role="menu" className="absolute left-0 top-full mt-2 w-60 z-[70] bg-card border border-primary/20 rounded-2xl shadow-xl p-1.5">
                  {menuGroups.slice(1).flatMap((g) => g.items).map((item) => {
                    const active = isPathActive(pathname, item.path);
                    return (
                      <Link key={item.path} href={item.path} role="menuitem"
                        className={`min-h-11 flex items-center gap-3 px-3 rounded-xl text-sm font-semibold ${active ? "bg-primary/10 text-primary-ink" : "hover:bg-muted/60"}`}>
                        <item.icon className={`w-4 h-4 ${active ? "" : "text-muted-foreground"}`} /> {item.name}
                      </Link>
                    );
                  })}
                  <div className="border-t border-primary/10 mt-1 pt-1">
                    <button type="button" role="menuitem" onClick={handleLogout} className="w-full min-h-11 flex items-center gap-3 px-3 rounded-xl text-sm font-semibold text-destructive hover:bg-destructive/10">
                      <LogOut className="w-4 h-4" /> Logout
                    </button>
                  </div>
                </div>
              )}
            </div>
          </nav>

          <div className="flex items-center gap-1.5 min-w-0">
            <SpaceSwitcher />
            {ready && (
              <Button size="sm" onClick={() => openTxForm()} className="hidden md:inline-flex rounded-full h-9 px-4 font-bold bg-gradient-to-r from-primary to-accent shadow-md shadow-primary/20">
                <Plus className="w-4 h-4 mr-1" /> Catat
              </Button>
            )}
            {mounted && (
              <Button variant="ghost" size="icon" aria-label="Ganti tema" className="rounded-full hover:bg-primary/20 size-11 shrink-0"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}>
                {theme === "dark" ? <Sun className="w-5 h-5 text-primary-ink" /> : <Moon className="w-5 h-5 text-primary-ink" />}
              </Button>
            )}
            <Button variant="ghost" size="icon" aria-label="Menu" aria-expanded={isOpen} className="hover:bg-primary/20 hidden md:inline-flex lg:hidden size-11" onClick={() => setIsOpen(true)}>
              <Menu className="w-6 h-6" />
            </Button>
          </div>
        </div>
      </header>

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent side="right" className="flex flex-col h-full bg-card/95 border-primary/20 w-[290px]">
          <SheetHeader className="border-b border-primary/10 pb-4">
            <SheetTitle className="text-left flex items-center gap-2">
              <img src="/hk.png" alt="Logo" className="w-6 h-6 rounded-md object-cover" />
              HaloKalin
            </SheetTitle>
          </SheetHeader>

          <nav className="flex-1 overflow-y-auto px-3 space-y-4">
            {menuGroups.map((g) => (
              <div key={g.title} className="space-y-1">
                <p className="px-3 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{g.title}</p>
                {g.items.map((item) => {
                  const active = isPathActive(pathname, item.path);
                  return (
                    <Link key={item.path} href={item.path} onClick={() => setIsOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl transition-colors ${active ? "bg-gradient-to-r from-primary to-accent text-primary-foreground shadow-md shadow-primary/20" : "hover:bg-primary/10"}`}>
                      <item.icon className={`w-5 h-5 ${active ? "" : "text-muted-foreground"}`} />
                      <span className="font-medium">{item.name}</span>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          <div className="pt-4 border-t border-primary/10 px-4 mb-6">
            <Button variant="destructive" className="w-full justify-center gap-3 py-6 rounded-xl font-bold" onClick={handleLogout}>
              <LogOut className="w-5 h-5" /> Logout
            </Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* ===== MENU CEPAT (+) ===== */}
      {isQuickOpen && (
        <button type="button" aria-label="Tutup menu cepat" className="md:hidden fixed inset-0 z-40 bg-black/30" onClick={() => setIsQuickOpen(false)} />
      )}
      {isQuickOpen && (
        <div className="md:hidden fixed z-50 left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] w-[min(20rem,calc(100vw-2rem))] bg-card border border-primary/20 rounded-2xl shadow-2xl p-2 space-y-1">
          {templates.length > 0 && (
            <div className="px-1 pb-2 mb-1 border-b border-primary/10">
              <p className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1"><Star className="w-3 h-3 text-amber-500 fill-amber-500" /> Favorit</p>
              <div className="flex flex-wrap gap-1.5">
                {templates.slice(0, 6).map((t) => (
                  <button key={t.id} type="button"
                    onClick={() => quick(() => openTxForm({ preset: { type: t.type, amount: t.amount, note: t.name, category_id: t.category_id, wallet_id: t.wallet_id } }))}
                    className="flex items-center gap-1.5 h-8 pl-1 pr-2.5 rounded-full border border-primary/15 hover:bg-primary/10 text-xs font-semibold">
                    <CategoryIcon icon={t.category_icon} color={t.category_color} size="xs" className="w-6 h-6 rounded-full" />
                    {t.name}{t.amount ? <span className="text-muted-foreground">{formatShort(t.amount)}</span> : null}
                  </button>
                ))}
              </div>
            </div>
          )}
          <QuickItem icon={PenLine} tone="primary" title="Catat transaksi" sub="Pengeluaran atau pemasukan" onClick={() => quick(() => openTxForm())} />
          <QuickItem icon={ScanLine} tone="accent" title="Scan nota" sub="Struk belanja atau bukti transfer" onClick={() => quick(openScan)} />
          {activeWallets.length >= 2 && (
            <QuickItem icon={ArrowLeftRight} tone="sky" title="Transfer antar dompet" sub="Top up, tarik tunai, dll." onClick={() => quick(() => openTxForm({ preset: { type: "transfer" } }))} />
          )}
        </div>
      )}

      {/* ===== BOTTOM NAVIGATION (HP) ===== */}
      <nav aria-label="Navigasi utama" className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-background/95 border-t border-primary/20 pb-[env(safe-area-inset-bottom)]">
        <div className="grid grid-cols-5 h-16 items-center">
          {bottomItems.map((item) =>
            item === null ? (
              <div key="plus" className="flex justify-center">
                <button type="button" aria-label={isQuickOpen ? "Tutup" : "Catat atau scan"} onClick={() => setIsQuickOpen((v) => !v)}
                  className="-mt-7 w-14 h-14 rounded-full bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-lg shadow-accent/30 flex items-center justify-center active:scale-95 transition-transform">
                  {isQuickOpen ? <X className="w-6 h-6" /> : <Plus className="w-7 h-7" />}
                </button>
              </div>
            ) : (
              <Link key={item.path} href={item.path}
                className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold transition-colors ${isPathActive(pathname, item.path) ? "text-primary-ink" : "text-muted-foreground"}`}>
                <item.icon className="w-5 h-5" />
                {item.name}
              </Link>
            )
          )}
          <button type="button" onClick={() => setIsOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold ${inMoreMenu.some((i) => isPathActive(pathname, i.path)) ? "text-primary-ink" : "text-muted-foreground"}`}>
            <MoreHorizontal className="w-5 h-5" />
            Lainnya
          </button>
        </div>
      </nav>
    </>
  );
}

function QuickItem({ icon: Icon, tone, title, sub, onClick }) {
  const tones = {
    primary: "bg-primary/15 text-primary-ink",
    accent: "bg-accent/15 text-accent",
    sky: "bg-sky-500/15 text-sky-700 dark:text-sky-400",
  };
  return (
    <button type="button" onClick={onClick} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-primary/10 text-left">
      <span className={`w-10 h-10 rounded-xl flex items-center justify-center ${tones[tone]}`}><Icon className="w-5 h-5" /></span>
      <span>
        <span className="block font-bold text-sm">{title}</span>
        <span className="block text-[11px] text-muted-foreground">{sub}</span>
      </span>
    </button>
  );
}
