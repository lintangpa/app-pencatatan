"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Menu, LayoutDashboard, Settings, History, Target, LogOut, Sun, Moon, LayoutGrid, Plus, ScanLine, PenLine, MoreHorizontal, X } from "lucide-react";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { clearPeriodStartCache } from "@/lib/utils";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

const menuItems = [
  { name: "Dashboard", path: "/", icon: LayoutDashboard },
  { name: "Management", path: "/management", icon: LayoutGrid },
  { name: "Transaksi", path: "/transactions", icon: History },
  { name: "Savings", path: "/savings", icon: Target },
  { name: "Setting", path: "/setting", icon: Settings },
];

const isPathActive = (pathname, path) =>
  path === "/" ? pathname === "/" || pathname === "" : pathname.startsWith(path);

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isQuickOpen, setIsQuickOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Tutup menu cepat saat pindah halaman
  useEffect(() => {
    setIsQuickOpen(false);
  }, [pathname]);

  // Jangan tampilkan navbar di halaman login, register, & forgot-password
  const hiddenOn = ["/login", "/register", "/forgot-password", "/admin/reset"];
  if (hiddenOn.includes(pathname.replace(/\/$/, ""))) return null;

  const handleLogout = async () => {
    const token = localStorage.getItem("token");
    // Hapus sesi di server juga, bukan hanya di browser
    if (token) {
      try {
        await fetch(`${API_URL}/users/logout`, { method: "POST", headers: { Authorization: token } });
      } catch {
        // Tetap logout di sisi browser walaupun server tidak terjangkau
      }
    }
    localStorage.removeItem("token");
    clearPeriodStartCache();
    setIsOpen(false);
    router.push("/login");
  };

  // Tombol "+" : buka form catat / scan nota di halaman Transaksi
  const quickAction = (action) => {
    setIsQuickOpen(false);
    if (pathname.startsWith("/transactions")) {
      window.dispatchEvent(new CustomEvent("quick-action", { detail: action }));
    } else {
      router.push(`/transactions/?action=${action}`);
    }
  };

  const bottomItems = [
    { name: "Dashboard", path: "/", icon: LayoutDashboard },
    { name: "Transaksi", path: "/transactions", icon: History },
    null, // posisi tombol +
    { name: "Savings", path: "/savings", icon: Target },
  ];

  return (
    <>
      <header className="fixed top-0 w-full z-50 bg-background/95 border-b border-primary/20">
        <div className="flex h-16 items-center justify-between px-4 md:px-8">
          <Link href="/" className="flex items-center gap-2 font-bold text-xl">
            <img src="/hk.png" alt="Logo" className="w-8 h-8 rounded-lg object-cover" />
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">HaloKalin</span>
          </Link>

          <div className="flex items-center gap-2">
            {mounted && (
              <Button
                variant="ghost"
                size="icon"
                aria-label="Ganti tema"
                className="rounded-full hover:bg-primary/20 transition-all"
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
              >
                {theme === "dark" ? (
                  <Sun className="w-5 h-5 text-primary" />
                ) : (
                  <Moon className="w-5 h-5 text-primary" />
                )}
              </Button>
            )}

            <Sheet open={isOpen} onOpenChange={setIsOpen}>
              {/* Di HP menu dibuka lewat tombol "Lainnya" di bottom nav */}
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="Menu" className="hover:bg-primary/20 hidden md:inline-flex">
                  <Menu className="w-6 h-6" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="flex flex-col h-full bg-card/95 border-primary/20 w-[280px]">
                <SheetHeader className="border-b border-primary/10 pb-4 mb-4">
                  <SheetTitle className="text-left flex items-center gap-2">
                    <img src="/hk.png" alt="Logo" className="w-6 h-6 rounded-md object-cover" />
                    HaloKalin
                  </SheetTitle>
                </SheetHeader>

                <nav className="flex flex-col gap-2 pl-4">
                  {menuItems.map((item) => {
                    const isActive = isPathActive(pathname, item.path);
                    return (
                      <Link
                        key={item.path}
                        href={item.path}
                        onClick={() => setIsOpen(false)}
                        className={`flex items-center gap-3 px-4 py-3 transition-all duration-300 group
                          ${isActive
                            ? "bg-gradient-to-r from-primary to-accent text-primary-foreground rounded-l-xl rounded-r-none shadow-md shadow-primary/20"
                            : "hover:bg-primary/20 hover:text-primary hover:pl-6 rounded-l-xl rounded-r-none"
                          }`}
                      >
                        <item.icon className={`w-5 h-5 ${isActive ? "" : "text-muted-foreground group-hover:text-primary"}`} />
                        <span className="font-medium">{item.name}</span>
                      </Link>
                    );
                  })}
                </nav>

                <div className="mt-auto pt-4 border-t border-primary/10 px-4 mb-6">
                  <Button
                    variant="destructive"
                    className="w-full justify-center gap-3 px-4 py-6 rounded-xl font-bold shadow-lg shadow-destructive/10 transition-transform active:scale-95"
                    onClick={handleLogout}
                  >
                    <LogOut className="w-5 h-5" />
                    <span>Logout</span>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      {/* ===== BOTTOM NAVIGATION (HP) ===== */}
      {isQuickOpen && (
        <button
          type="button"
          aria-label="Tutup menu cepat"
          className="md:hidden fixed inset-0 z-40 bg-black/30"
          onClick={() => setIsQuickOpen(false)}
        />
      )}
      {isQuickOpen && (
        <div className="md:hidden fixed z-50 left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] w-[min(18rem,calc(100vw-2rem))] bg-card border border-primary/20 rounded-2xl shadow-2xl p-2 space-y-1">
          <button
            type="button"
            onClick={() => quickAction("add")}
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-primary/10 text-left"
          >
            <span className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center"><PenLine className="w-5 h-5" /></span>
            <span>
              <span className="block font-bold text-sm">Catat Transaksi</span>
              <span className="block text-[11px] text-muted-foreground">Isi manual satu per satu</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => quickAction("scan")}
            className="w-full flex items-center gap-3 px-3 py-3 rounded-xl hover:bg-accent/10 text-left"
          >
            <span className="w-10 h-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center"><ScanLine className="w-5 h-5" /></span>
            <span>
              <span className="block font-bold text-sm">Scan Nota</span>
              <span className="block text-[11px] text-muted-foreground">Struk belanja atau bukti transfer</span>
            </span>
          </button>
        </div>
      )}

      <nav
        aria-label="Navigasi utama"
        className="md:hidden fixed bottom-0 inset-x-0 z-50 bg-background/95 border-t border-primary/20 pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {bottomItems.map((item, i) =>
            item === null ? (
              <div key="plus" className="flex justify-center">
                <button
                  type="button"
                  aria-label={isQuickOpen ? "Tutup" : "Catat atau scan"}
                  onClick={() => setIsQuickOpen((v) => !v)}
                  className="-mt-7 w-14 h-14 rounded-full bg-gradient-to-br from-primary to-accent text-primary-foreground shadow-lg shadow-accent/30 flex items-center justify-center active:scale-95 transition-transform"
                >
                  {isQuickOpen ? <X className="w-6 h-6" /> : <Plus className="w-7 h-7" />}
                </button>
              </div>
            ) : (
              <Link
                key={item.path}
                href={item.path}
                className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold transition-colors ${
                  isPathActive(pathname, item.path) ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <item.icon className="w-5 h-5" />
                {item.name}
              </Link>
            )
          )}
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className={`flex flex-col items-center justify-center gap-0.5 h-full text-[11px] font-semibold ${
              ["/management", "/setting"].some((p) => pathname.startsWith(p)) ? "text-primary" : "text-muted-foreground"
            }`}
          >
            <MoreHorizontal className="w-5 h-5" />
            Lainnya
          </button>
        </div>
      </nav>
    </>
  );
}
