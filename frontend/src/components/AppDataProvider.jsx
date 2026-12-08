"use client";

// Data bersama aplikasi (kategori, dompet, pengaturan, favorit) + form catat & scan yang bisa dibuka dari mana saja.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { TransactionForm } from "@/components/TransactionForm";
import { ScanReceiptDialog } from "@/components/ScanReceiptDialog";

const Ctx = createContext(null);
const PUBLIC = ["/login", "/register", "/forgot-password", "/admin/reset"];

export function AppDataProvider({ children }) {
  const pathname = usePathname();
  const [categories, setCategories] = useState([]);
  const [wallets, setWallets] = useState([]);
  const [settings, setSettings] = useState(null);
  const [templates, setTemplates] = useState([]);
  const [frequent, setFrequent] = useState([]);
  const [version, setVersion] = useState(0); // naik setiap ada data transaksi yang berubah
  const [ready, setReady] = useState(false);
  const [txForm, setTxForm] = useState({ open: false });
  const [scanOpen, setScanOpen] = useState(false);
  const loadingRef = useRef(false);

  const refreshCategories = useCallback(async () => {
    const rows = await api("/categories?include_archived=1").catch(() => null);
    if (rows) setCategories(rows);
    return rows;
  }, []);
  const refreshWallets = useCallback(async () => {
    const d = await api("/wallets?include_archived=1").catch(() => null);
    if (d) setWallets(d.wallets);
    return d;
  }, []);
  const refreshSettings = useCallback(async () => {
    const s = await api("/users/settings").catch(() => null);
    if (s) setSettings(s);
    return s;
  }, []);
  const refreshTemplates = useCallback(async () => {
    const [t, f] = await Promise.all([api("/templates").catch(() => null), api("/transactions/frequent").catch(() => null)]);
    if (t) setTemplates(t);
    if (f) setFrequent(f);
  }, []);

  const loadAll = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      await Promise.all([refreshCategories(), refreshWallets(), refreshSettings(), refreshTemplates()]);
      setReady(true);
    } finally {
      loadingRef.current = false;
    }
  }, [refreshCategories, refreshWallets, refreshSettings, refreshTemplates]);

  // Muat saat sudah login; kosongkan saat logout
  useEffect(() => {
    const isPublic = PUBLIC.includes(pathname.replace(/\/$/, "") || "/");
    const token = localStorage.getItem("token");
    if (token && !isPublic && !ready) loadAll();
    if (!token && ready) {
      setReady(false);
      setCategories([]); setWallets([]); setSettings(null); setTemplates([]); setFrequent([]);
    }
  }, [pathname, ready, loadAll]);

  const notifyChanged = useCallback(() => {
    setVersion((v) => v + 1);
    refreshWallets();
    refreshTemplates();
  }, [refreshWallets, refreshTemplates]);

  const openTxForm = useCallback((opts = {}) => setTxForm({ open: true, tx: opts.tx || null, preset: opts.preset || null }), []);
  const openScan = useCallback(() => setScanOpen(true), []);

  const value = useMemo(() => ({
    ready, version, categories, wallets, settings, templates, frequent,
    activeCategories: categories.filter((c) => !c.archived),
    activeWallets: wallets.filter((w) => !w.archived),
    refreshCategories, refreshWallets, refreshSettings, refreshTemplates, loadAll, notifyChanged,
    openTxForm, openScan, setSettings,
  }), [ready, version, categories, wallets, settings, templates, frequent, refreshCategories, refreshWallets, refreshSettings, refreshTemplates, loadAll, notifyChanged, openTxForm, openScan]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {ready && (
        <>
          <TransactionForm state={txForm} onClose={() => setTxForm({ open: false })} data={value} />
          <ScanReceiptDialog
            open={scanOpen}
            onOpenChange={setScanOpen}
            categories={categories}
            wallets={wallets}
            defaultWalletId={settings?.default_wallet_id}
            onSaved={notifyChanged}
          />
        </>
      )}
    </Ctx.Provider>
  );
}

export const useAppData = () => {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAppData harus dipakai di dalam AppDataProvider");
  return ctx;
};
