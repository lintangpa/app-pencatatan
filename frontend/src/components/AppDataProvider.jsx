"use client";

// Data bersama aplikasi (kategori, dompet, pengaturan, favorit) + form catat & scan yang bisa dibuka dari mana saja.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import { setPeriodStartDay } from "@/lib/utils";
import { TransactionForm } from "@/components/TransactionForm";
import { ScanReceiptDialog } from "@/components/ScanReceiptDialog";

const Ctx = createContext(null);
const PUBLIC = ["/login", "/register", "/forgot-password", "/admin/reset", "/welcome"];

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
  const [spaces, setSpaces] = useState([]);
  const [spaceId, setSpaceId] = useState(null); // ruang aktif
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

  // Daftar ruang + pilih ruang aktif (yang tersimpan, atau pribadi). Tanggal mulai periode ikut ruang aktif.
  const refreshSpaces = useCallback(async () => {
    const list = await api("/spaces").catch(() => null);
    if (!list?.length) return null;
    setSpaces(list);
    const saved = Number(localStorage.getItem("spaceId")) || null;
    const active = list.find((s) => s.id === saved) || list.find((s) => s.kind === "personal") || list[0];
    if (active.kind === "personal") localStorage.removeItem("spaceId");
    else localStorage.setItem("spaceId", String(active.id));
    setPeriodStartDay(active.period_start_day);
    setSpaceId(active.id);
    return list;
  }, []);

  const loadAll = useCallback(async () => {
    if (loadingRef.current) return;
    loadingRef.current = true;
    try {
      await refreshSpaces(); // dulu, supaya data berikutnya diambil dari ruang yang benar
      await Promise.all([refreshCategories(), refreshWallets(), refreshSettings(), refreshTemplates()]);
      setReady(true);
    } finally {
      loadingRef.current = false;
    }
  }, [refreshSpaces, refreshCategories, refreshWallets, refreshSettings, refreshTemplates]);

  // Pindah ruang: simpan pilihan, set tanggal periode ruang itu, muat ulang data ruang
  const switchSpace = useCallback(async (id) => {
    const target = spaces.find((s) => s.id === id);
    if (!target) return;
    if (target.kind === "personal") localStorage.removeItem("spaceId");
    else localStorage.setItem("spaceId", String(target.id));
    setPeriodStartDay(target.period_start_day);
    setSpaceId(target.id);
    setTxForm({ open: false });
    await Promise.all([refreshCategories(), refreshTemplates()]);
    setVersion((v) => v + 1);
  }, [spaces, refreshCategories, refreshTemplates]);

  // Muat saat sudah login; kosongkan saat logout
  useEffect(() => {
    const isPublic = PUBLIC.includes(pathname.replace(/\/$/, "") || "/");
    const token = localStorage.getItem("token");
    if (token && !isPublic && !ready) loadAll();
    if (!token && ready) {
      setReady(false);
      setCategories([]); setWallets([]); setSettings(null); setTemplates([]); setFrequent([]); setSpaces([]); setSpaceId(null);
    }
  }, [pathname, ready, loadAll]);

  const notifyChanged = useCallback(() => {
    setVersion((v) => v + 1);
    refreshWallets();
    refreshTemplates();
  }, [refreshWallets, refreshTemplates]);

  const openTxForm = useCallback((opts = {}) => setTxForm({ open: true, tx: opts.tx || null, preset: opts.preset || null }), []);
  const openScan = useCallback(() => setScanOpen(true), []);

  const space = spaces.find((s) => s.id === spaceId) || null;
  const value = useMemo(() => ({
    ready, version, categories, wallets, settings, templates, frequent,
    spaces, space, spaceId, isShared: space?.kind === "shared", switchSpace, refreshSpaces,
    activeCategories: categories.filter((c) => !c.archived),
    activeWallets: wallets.filter((w) => !w.archived),
    refreshCategories, refreshWallets, refreshSettings, refreshTemplates, loadAll, notifyChanged,
    openTxForm, openScan, setSettings,
  }), [ready, version, categories, wallets, settings, templates, frequent, spaces, space, spaceId, switchSpace, refreshSpaces, refreshCategories, refreshWallets, refreshSettings, refreshTemplates, loadAll, notifyChanged, openTxForm, openScan]);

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
