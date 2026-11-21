"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { 
  Plus, 
  Search, 
  Filter, 
  Pencil, 
  Trash2, 
  History, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Loader2,
  Calendar,
  Wallet,
  TrendingDown,
  TrendingUp,
  Receipt,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Download,
  FileText,
  FileSpreadsheet,
  ScanLine,
  PiggyBank,
  CopyPlus,
  Info,
  X,
  HandCoins
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { exportPdf } from "@/lib/exportPdf";
import { todayLocal, activePeriodMonth } from "@/lib/utils";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { ScanReceiptDialog } from "@/components/ScanReceiptDialog";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

// Nilai awal saat render pertama (server) — bulan aktif sesuai periode diatur ulang setelah mount
const currentMonthInit = () => new Date().toISOString().slice(0, 7);

export default function TransactionsPage() {
  const router = useRouter();
  const [transactions, setTransactions] = useState([]);
  const [categories, setCategories] = useState([]);
  const [months, setMonths] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [monthMissing, setMonthMissing] = useState(false);
  const [isMonthPickerOpen, setIsMonthPickerOpen] = useState(false);
  const monthPickerRef = useRef(null);

  // Label "Januari 2025" dari YYYY-MM. Ini periode aktif:
  // menentukan pengeluaran yang tampil & bulan mana yang diisi saat mencatat.
  const getMonthLabel = (ym) => {
    const [y, m] = (ym || "").split("-");
    const idx = parseInt(m, 10) - 1;
    if (!y || isNaN(idx) || !MONTH_NAMES[idx]) return ym || "-";
    return `${MONTH_NAMES[idx]} ${y}`;
  };


  // Bulan-bulan budget yang tersedia, diurutkan terbaru dulu untuk dropdown pilihan bulan
  const sortedMonths = [...months].sort((a, b) => b.year - a.year || b.month - a.month);

  // Tutup dropdown pilihan bulan saat klik di luar
  useEffect(() => {
    if (!isMonthPickerOpen) return;
    const handleClickOutside = (e) => {
      if (monthPickerRef.current && !monthPickerRef.current.contains(e.target)) {
        setIsMonthPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [isMonthPickerOpen]);

  // Filter & Sort states
  const [selectedMonth, setSelectedMonth] = useState(currentMonthInit); // YYYY-MM
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("date-desc");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterReimburse, setFilterReimburse] = useState("all");
  const [dateFrom, setDateFrom] = useState(""); // filter tanggal (YYYY-MM-DD)
  const [dateTo, setDateTo] = useState("");

  // Objek budget bulan yang sedang dipilih (null kalau belum dibuat)
  const activeMonthObj = months.find(
    (m) => `${m.year}-${String(m.month).padStart(2, "0")}` === selectedMonth
  ) || null;

  // Summary & Dashboard states
  const [summary, setSummary] = useState({
    max_budget: 0,
    total_expense: 0,
    sisa_budget: 0,
    detail_kategori: []
  });

  // Pagination states
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 5;

  // Dialog states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState(null);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [isBulkDialogOpen, setIsBulkDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [isScanOpen, setIsScanOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState(null); // "add" | "scan" dari tombol + di bottom nav
  const [copyingMonth, setCopyingMonth] = useState(false);
  const amountInputRef = useRef(null);
  const fetchSeqRef = useRef(0);
  const [monthsLoaded, setMonthsLoaded] = useState(false);

  // Download report states
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [downloading, setDownloading] = useState(null); // null | 'pdf' | 'excel'

  // Form states
  const [formData, setFormData] = useState({
    transaction_date: todayLocal(),
    category_budget_id: "",
    type: "expense",
    amount: "",
    displayAmount: "",
    note: "",
    is_reimbursed: false,
    reimburse_paid: false
  });

  // Reorder Category state
  const [categoryOrder, setCategoryOrder] = useState([]);

  useEffect(() => {
    const saved = localStorage.getItem('categoryOrder');
    if (saved) {
      try {
        setCategoryOrder(JSON.parse(saved));
      } catch (e) {
        setCategoryOrder([]);
      }
    }
  }, []);

  const parseDateSafe = (dateString) => {
    if (!dateString) return new Date();
    if (dateString.includes('T')) return new Date(dateString);
    return new Date(dateString.replace(/-/g, '/'));
  };

  const getHeaders = () => ({
    "Authorization": localStorage.getItem("token"),
    "Content-Type": "application/json",
  });

  const fetchMonths = async () => {
    try {
      const res = await fetch(`${API_URL}/months`, { headers: getHeaders() });
      if (res.ok) {
        const data = await res.json();
        setMonths(data);
        return data;
      }
    } catch (err) {
      console.error("Error fetching months:", err);
    } finally {
      setMonthsLoaded(true);
    }
    return null;
  };

  const fetchTransactions = async () => {
    // Abaikan hasil request lama kalau sudah ada request yang lebih baru (mis. ganti bulan cepat)
    const seq = ++fetchSeqRef.current;
    const isStale = () => seq !== fetchSeqRef.current;
    setLoading(true);
    try {
      const [year, month] = selectedMonth.split("-");
      const monthObj = months.find(m => m.year === parseInt(year) && m.month === parseInt(month));

      if (!monthObj) {
        setTransactions([]);
        setSummary({ max_budget: 0, total_expense: 0, sisa_budget: 0, detail_kategori: [] });
        // Hanya tandai monthMissing kalau daftar bulan sudah termuat (bukan saat loading awal)
        setMonthMissing(months.length > 0);
        setLoading(false);
        return;
      }
      setMonthMissing(false);

      // Fetch Transactions
      const res = await fetch(`${API_URL}/transactions?month_budget_id=${monthObj.id}`, { headers: getHeaders() });
      const data = await res.json();

      // Fetch Summary/Dashboard
      const dashRes = await fetch(`${API_URL}/dashboard/${monthObj.id}`, { headers: getHeaders() });
      const dashData = await dashRes.json();
      if (isStale()) return;
      if (res.ok) setTransactions(data);
      if (dashRes.ok) setSummary(dashData);

    } catch (err) {
      if (!isStale()) toast.error("Gagal memuat data");
    } finally {
      if (!isStale()) setLoading(false);
    }
  };

  const fetchCategories = async () => {
    const [year, month] = selectedMonth.split("-");
    const monthObj = months.find(m => m.year === parseInt(year) && m.month === parseInt(month));

    if (monthObj) {
      try {
        const res = await fetch(`${API_URL}/months/${monthObj.id}/categories`, { headers: getHeaders() });
        const data = await res.json();
        if (res.ok) setCategories(data);
      } catch (err) {
        console.error(err);
      }
    } else {
      setCategories([]);
    }
  };

  useEffect(() => {
    // Bulan aktif mengikuti "Tanggal mulai periode" di Setting (mis. mulai tgl 25 -> bulan depan)
    setSelectedMonth(activePeriodMonth());
    (async () => {
      const data = await fetchMonths();
      void data;
    })();
  }, []);

  useEffect(() => {
    fetchTransactions();
    fetchCategories();
    setCurrentPage(1); // Reset page on month change
  }, [selectedMonth, months]);

  // Reset ke halaman 1 setiap filter/search/sort berubah agar tidak terjebak di halaman kosong
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, filterCategory, filterReimburse, sortBy, dateFrom, dateTo]);

  // Reset filter tanggal saat ganti bulan
  useEffect(() => {
    setDateFrom("");
    setDateTo("");
  }, [selectedMonth]);

  const toRupiah = (value) => {
    if (!value) return "";
    const number = value.toString().replace(/\D/g, "");
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(number);
  };

  const formatIDR = (amount) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount || 0);
  };

  const handleAmountChange = (e) => {
    const val = e.target.value;
    const rawValue = val.replace(/\D/g, "");
    setFormData({ ...formData, amount: rawValue, displayAmount: toRupiah(rawValue) });
  };

  const handleSaveTransaction = async (e, keepOpen = false) => {
    e?.preventDefault?.();
    const [year, month] = selectedMonth.split("-");
    const monthObj = months.find(m => m.year === parseInt(year) && m.month === parseInt(month));

    if (!monthObj) return toast.error("Bulan budget belum dibuat untuk periode ini. Buat dulu di halaman Management.");
    if (!formData.category_budget_id) return toast.error("Pilih kategori");
    if (!formData.transaction_date) return toast.error("Pilih tanggal transaksi");

    const body = {
      month_budget_id: monthObj.id,
      category_budget_id: formData.category_budget_id,
      type: formData.type,
      amount: parseFloat(formData.amount),
      transaction_date: formData.transaction_date,
      note: formData.note,
      is_reimbursed: formData.is_reimbursed,
      reimburse_paid: formData.is_reimbursed && formData.reimburse_paid
    };

    const url = editingTransaction ? `${API_URL}/transactions/${editingTransaction.id}` : `${API_URL}/transactions`;
    const method = editingTransaction ? "PUT" : "POST";

    setActionLoading(true);
    try {
      const res = await fetch(url, { method, headers: getHeaders(), body: JSON.stringify(body) });
      if (res.ok) {
        toast.success(editingTransaction ? "Transaksi diperbarui" : "Transaksi berhasil dicatat");
        fetchTransactions();
        // Ingat kategori terakhir (berdasarkan nama, karena id kategori berbeda tiap bulan)
        const catName = categories.find(c => c.id.toString() === formData.category_budget_id)?.name;
        if (catName) {
          try { localStorage.setItem("lastCategoryName", catName); } catch {}
        }
        if (keepOpen && !editingTransaction) {
          // Tetap di form: tanggal, tipe, kategori & talangan dipertahankan, nominal & catatan dikosongkan
          setFormData(f => ({ ...f, amount: "", displayAmount: "", note: "" }));
          setTimeout(() => amountInputRef.current?.focus(), 50);
        } else {
          setIsFormOpen(false);
          resetForm();
        }
      } else {
        toast.error("Gagal menyimpan transaksi");
      }
    } catch (err) {
      toast.error("Terjadi kesalahan koneksi");
    } finally {
      setActionLoading(false);
    }
  };

  const resetForm = () => {
    setEditingTransaction(null);
    setFormData({
      transaction_date: todayLocal(),
      category_budget_id: "",
      type: "expense",
      amount: "",
      displayAmount: "",
      note: "",
      is_reimbursed: false,
      reimburse_paid: false
    });
  };

  // Saat form tambah dibuka: isi kategori terakhir yang dipakai & fokus ke kolom nominal
  useEffect(() => {
    if (!isFormOpen || editingTransaction) return;
    let lastName = null;
    try { lastName = localStorage.getItem("lastCategoryName"); } catch {}
    const last = lastName && categories.find(c => c.name === lastName);
    if (last) setFormData(f => (f.category_budget_id ? f : { ...f, category_budget_id: last.id.toString() }));
    const timer = setTimeout(() => amountInputRef.current?.focus(), 150);
    return () => clearTimeout(timer);
  }, [isFormOpen]);

  // Tombol "+" di bottom nav: buka form catat / scan nota
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const action = params.get("action");
    const filterParam = params.get("filter");
    if (["talangan", "unpaid", "paid", "not_reimbursed"].includes(filterParam)) {
      setFilterReimburse(filterParam);
      window.history.replaceState(null, "", window.location.pathname);
    }
    if (action === "add" || action === "scan") {
      setPendingAction(action);
      window.history.replaceState(null, "", window.location.pathname);
    }
    const onQuick = (e) => setPendingAction(e.detail);
    window.addEventListener("quick-action", onQuick);
    return () => window.removeEventListener("quick-action", onQuick);
  }, []);

  useEffect(() => {
    // Tunggu daftar bulan selesai dimuat, supaya tidak keliru dianggap "budget belum dibuat"
    if (!pendingAction || loading || !monthsLoaded) return;
    if (!activeMonthObj) {
      setPendingAction(null);
      return toast.error(`Budget ${getMonthLabel(selectedMonth)} belum dibuat.`);
    }
    if (pendingAction === "scan") {
      if (categories.length === 0) return; // tunggu kategori termuat
      setIsScanOpen(true);
    } else {
      resetForm();
      setIsFormOpen(true);
    }
    setPendingAction(null);
  }, [pendingAction, loading, monthsLoaded, activeMonthObj, categories]);

  // Buat budget bulan terpilih dengan menyalin bulan sebelumnya yang ada
  const sourceMonthForCopy = [...months]
    .filter(m => `${m.year}-${String(m.month).padStart(2, "0")}` < selectedMonth)
    .sort((a, b) => b.year - a.year || b.month - a.month)[0] || null;

  const handleCopyMonth = async () => {
    if (!sourceMonthForCopy) return;
    const [year, month] = selectedMonth.split("-");
    setCopyingMonth(true);
    try {
      const res = await fetch(`${API_URL}/months/copy`, {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({ month: parseInt(month, 10), year: parseInt(year, 10), source_month_id: sourceMonthForCopy.id }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast.success(`Budget ${getMonthLabel(selectedMonth)} dibuat (${data.categories ?? 0} kategori)`);
        await fetchMonths();
      } else {
        toast.error(data.message || "Gagal membuat budget");
      }
    } catch {
      toast.error("Terjadi kesalahan koneksi");
    } finally {
      setCopyingMonth(false);
    }
  };

  const openEdit = (t) => {
    setEditingTransaction(t);
    const dateObj = parseDateSafe(t.transaction_date);
    const localDateStr = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${String(dateObj.getDate()).padStart(2, '0')}`;
    setFormData({
      transaction_date: localDateStr,
      category_budget_id: t.category_budget_id?.toString() || "",
      type: t.type,
      amount: Math.round(t.amount).toString(),
      displayAmount: toRupiah(Math.round(t.amount).toString()),
      note: t.note || "",
      is_reimbursed: !!t.is_reimbursed,
      reimburse_paid: !!t.reimburse_paid_at
    });
    setIsFormOpen(true);
  };

  const confirmDelete = (t) => {
    setItemToDelete(t);
    setIsDeleteDialogOpen(true);
  };

  const handleDelete = async () => {
    if (!itemToDelete) return;
    setActionLoading(true);
    try {
      const res = await fetch(`${API_URL}/transactions/${itemToDelete.id}`, { method: "DELETE", headers: getHeaders() });
      if (res.ok) {
        toast.success("Transaksi dihapus");
        fetchTransactions();
        setIsDeleteDialogOpen(false);
      } else {
        toast.error("Gagal menghapus");
      }
    } catch (err) {
      toast.error("Kesalahan koneksi");
    } finally {
      setActionLoading(false);
      setItemToDelete(null);
    }
  };

  const handleBulkUnreimburse = async () => {
    const [year, month] = selectedMonth.split("-");
    const monthObj = months.find(m => m.year === parseInt(year) && m.month === parseInt(month));
    
    if (!monthObj) return;

    setActionLoading(true);
    try {
      const res = await fetch(`${API_URL}/transactions/clear-reimburse/${monthObj.id}`, { 
        method: "PUT", 
        headers: getHeaders() 
      });
      if (res.ok) {
        toast.success("Semua talangan ditandai lunas");
        fetchTransactions();
        setIsBulkDialogOpen(false);
      } else {
        toast.error("Gagal memperbarui data");
      }
    } catch (err) {
      toast.error("Kesalahan koneksi");
    } finally {
      setActionLoading(false);
    }
  };

  const getCategoryName = (id) => {
    return categories.find(c => c.id === id)?.name || "Tanpa Kategori";
  };

  // DOWNLOAD REPORT (PDF / Excel, mengikuti filter yang tampil)
  const getDownloadRows = () => allFilteredTransactions.map(t => ({
    ...t,
    category_name: getCategoryName(t.category_budget_id)
  }));

  const handleDownloadPdf = () => {
    const rows = getDownloadRows();
    if (rows.length === 0) return toast.error("Tidak ada transaksi untuk diunduh (cek filter)");
    const [year, month] = selectedMonth.split("-");
    exportPdf(rows, MONTH_NAMES[parseInt(month, 10) - 1], year, "User");
    toast.success("File PDF berhasil diunduh");
    setIsDownloadModalOpen(false);
  };

  const handleDownloadExcel = () => {
    const rows = getDownloadRows();
    if (rows.length === 0) return toast.error("Tidak ada transaksi untuk diunduh (cek filter)");
    setDownloading('excel');
    try {
      const txRows = rows.map(t => ({
        "Tanggal": parseDateSafe(t.transaction_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }),
        "Deskripsi": t.note || "-",
        "Kategori": t.category_name,
        "Tipe": t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        "Jumlah (Rp)": Number(t.amount) || 0,
        "Talangan": !t.is_reimbursed ? "Tidak" : (t.reimburse_paid_at ? "Lunas" : "Belum lunas"),
        "Tabungan": t.is_savings ? "Ya" : "",
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows), "Transaksi");
      if (summary.detail_kategori?.length > 0) {
        const catRows = summary.detail_kategori.map(c => ({
          "Kategori": c.name,
          "Budget (Rp)": Number(c.budget_amount) || 0,
          "Terpakai (Rp)": Number(c.total_spent) || 0,
          "Ditabung (Rp)": Number(c.total_saved) || 0,
          "Sisa (Rp)": (Number(c.budget_amount) || 0) - (Number(c.total_spent) || 0) - (Number(c.total_saved) || 0),
        }));
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), "Ringkasan Kategori");
      }
      const [year, month] = selectedMonth.split("-");
      XLSX.writeFile(wb, `Transaksi ${MONTH_NAMES[parseInt(month, 10) - 1]} ${year}.xlsx`);
      toast.success("File Excel berhasil diunduh");
      setIsDownloadModalOpen(false);
    } catch (err) {
      toast.error("Gagal mengunduh Excel");
      console.error(err);
    } finally {
      setDownloading(null);
    }
  };

  // Processing Logic
  const allFilteredTransactions = transactions
    .filter(t => {
      const searchLower = (searchQuery || "").toLowerCase();
      const noteStr = t.note ? String(t.note).toLowerCase() : "";
      const catName = String(getCategoryName(t.category_budget_id)).toLowerCase();

      const matchSearch = noteStr.includes(searchLower) || catName.includes(searchLower);
      const matchCategory = filterCategory === "all" || t.category_budget_id?.toString() === filterCategory;
      const matchReimburse = filterReimburse === "all"
        || (filterReimburse === "talangan" && t.is_reimbursed)
        || (filterReimburse === "unpaid" && t.is_reimbursed && !t.reimburse_paid_at)
        || (filterReimburse === "paid" && t.is_reimbursed && t.reimburse_paid_at)
        || (filterReimburse === "not_reimbursed" && !t.is_reimbursed);
      const d = parseDateSafe(t.transaction_date);
      const dStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const matchDate = (!dateFrom || dStr >= dateFrom) && (!dateTo || dStr <= dateTo);
      return matchSearch && matchCategory && matchReimburse && matchDate;
    })
    .sort((a, b) => {
      if (sortBy === "date-desc") return parseDateSafe(b.transaction_date) - parseDateSafe(a.transaction_date);
      if (sortBy === "date-asc") return parseDateSafe(a.transaction_date) - parseDateSafe(b.transaction_date);
      if (sortBy === "amount-desc") return b.amount - a.amount;
      if (sortBy === "amount-asc") return a.amount - b.amount;
      return 0;
    });

  const totalPages = Math.ceil(allFilteredTransactions.length / itemsPerPage);
  const processedTransactions = allFilteredTransactions.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  // Talangan yang belum lunas
  const isUnpaidReimburse = (t) => t.is_reimbursed && !t.reimburse_paid_at;
  const totalReimburse = transactions
    .filter(isUnpaidReimburse)
    .reduce((acc, t) => acc + (t.type === 'expense' ? parseFloat(t.amount) : -parseFloat(t.amount)), 0);
  const reimburseCount = transactions.filter(isUnpaidReimburse).length;

  const sortedCategories = [...(summary.detail_kategori || [])].sort((a, b) => {
    const indexA = categoryOrder.indexOf(a.id);
    const indexB = categoryOrder.indexOf(b.id);
    if (indexA === -1 && indexB === -1) return 0;
    if (indexA === -1) return 1; // Put unknown at the end
    if (indexB === -1) return -1;
    return indexA - indexB;
  });

  const moveCategory = (catId, direction) => {
    let currentIds = sortedCategories.map(c => c.id);
    const index = currentIds.indexOf(catId);
    if (index === -1) return;
    
    if (direction === -1 && index > 0) {
      const temp = currentIds[index - 1];
      currentIds[index - 1] = currentIds[index];
      currentIds[index] = temp;
    } else if (direction === 1 && index < currentIds.length - 1) {
      const temp = currentIds[index + 1];
      currentIds[index + 1] = currentIds[index];
      currentIds[index] = temp;
    } else {
      return;
    }

    setCategoryOrder(currentIds);
    localStorage.setItem('categoryOrder', JSON.stringify(currentIds));
    toast.success("Urutan kategori disimpan (lokal)");
  };

  return (
    <div className="max-w-4xl mx-auto p-4 pb-20 text-foreground space-y-6">
      {/* HEADER SECTION */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <History className="text-primary w-6 h-6" />
            Transaksi
          </h1>
          <p className="text-sm text-muted-foreground">Monitoring arus kas dan budget.</p>
        </div>

        <div className="grid grid-cols-2 gap-2 w-full sm:flex sm:flex-row sm:items-center sm:w-auto">
          <div
            ref={monthPickerRef}
            className="col-span-2 sm:flex-none sm:min-w-[210px] relative flex items-center bg-card border border-primary/20 h-11 rounded-2xl px-1"
            title="Bulan periode — menentukan pengeluaran masuk ke bulan mana"
          >
            <button
              type="button"
              onClick={() => setIsMonthPickerOpen((v) => !v)}
              aria-expanded={isMonthPickerOpen}
              aria-haspopup="listbox"
              className="flex-1 flex items-center justify-center gap-1.5 min-w-0 h-9 px-2 rounded-xl hover:bg-primary/10 transition-colors"
              title="Ketuk untuk memilih bulan"
            >
              <Calendar className="w-4 h-4 text-primary shrink-0" />
              <span className="text-base font-bold truncate">{getMonthLabel(selectedMonth)}</span>
              <ChevronRight className={`w-4 h-4 text-primary/60 shrink-0 transition-transform ${isMonthPickerOpen ? "-rotate-90" : "rotate-90"}`} />
            </button>
            {isMonthPickerOpen && (
              <div
                role="listbox"
                aria-label="Pilihan bulan"
                className="absolute top-full mt-2 left-0 right-0 sm:left-auto sm:right-0 sm:w-64 z-[100] bg-card border border-primary/20 rounded-2xl shadow-xl overflow-hidden"
              >
                <p className="px-4 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  Pilih bulan
                </p>
                <div className="max-h-64 overflow-y-auto p-1.5">
                  {sortedMonths.length > 0 ? (
                    sortedMonths.map((m) => {
                      const ym = `${m.year}-${String(m.month).padStart(2, "0")}`;
                      const active = ym === selectedMonth;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          role="option"
                          aria-selected={active}
                          onClick={() => { setSelectedMonth(ym); setIsMonthPickerOpen(false); }}
                          className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm transition-colors ${
                            active ? "bg-primary/10 font-bold text-primary" : "hover:bg-primary/5 font-medium"
                          }`}
                        >
                          <span className="truncate">{MONTH_NAMES[m.month - 1]} {m.year}</span>
                          {active && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                        </button>
                      );
                    })
                  ) : (
                    <p className="px-3 py-4 text-xs text-muted-foreground text-center">
                      Belum ada bulan budget. Buat dulu di halaman Management.
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>

          <Button size="sm" variant="outline" className="col-span-1 sm:w-auto rounded-2xl px-4 h-11 font-semibold border-primary/20 hover:bg-primary/10 text-primary" onClick={() => setIsDownloadModalOpen(true)}>
            <Download className="w-4 h-4 mr-1" /> Unduh
          </Button>

          <Button size="sm" variant="outline" className="col-span-1 sm:w-auto rounded-2xl px-4 h-11 font-semibold border-primary/20 hover:bg-primary/10 text-primary" onClick={() => setIsBulkDialogOpen(true)}>
            <CheckCircle2 className="w-4 h-4 mr-1" /> Tandai Lunas
          </Button>

          <div className="col-span-2 sm:flex-none grid grid-cols-2 gap-2 sm:flex">
            <Button
              size="sm"
              variant="outline"
              className="w-full sm:w-auto rounded-2xl px-4 h-11 font-semibold border-primary/20 hover:bg-primary/10 text-primary"
              onClick={() => {
                if (!activeMonthObj) return toast.error("Bulan budget belum dibuat untuk periode ini. Buat dulu di halaman Management.");
                if (categories.length === 0) return toast.error("Belum ada kategori di bulan ini. Buat dulu di halaman Management.");
                setIsScanOpen(true);
              }}
            >
              <ScanLine className="w-4 h-4 mr-1" /> Scan Nota
            </Button>
            <Dialog open={isFormOpen} onOpenChange={(val) => { setIsFormOpen(val); if(!val) resetForm(); }}>
              <DialogTrigger asChild>
                <Button size="sm" className="w-full sm:w-auto rounded-2xl px-5 h-11 font-semibold shadow-lg shadow-primary/20">
                  <Plus className="w-4 h-4 mr-1" /> Catat
                </Button>
              </DialogTrigger>
              <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingTransaction ? "Edit Transaksi" : "Tambah Transaksi"}</DialogTitle>
                  <DialogDescription className="text-xs text-muted-foreground">
                    Masuk ke periode {getMonthLabel(selectedMonth)}.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleSaveTransaction} className="space-y-4 py-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label className="text-muted-foreground">Tanggal</Label>
                      <Input 
                        type="date" 
                        value={formData.transaction_date}
                        onChange={(e) => setFormData({...formData, transaction_date: e.target.value})}
                        required
                        className="bg-muted/50 border-primary/10 h-11 text-base"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-muted-foreground">Tipe</Label>
                      <Select 
                        value={formData.type} 
                        onValueChange={(val) => setFormData({...formData, type: val})}
                      >
                        <SelectTrigger className="bg-muted/50 border-primary/10 h-11">
                          <SelectValue placeholder="Tipe" />
                        </SelectTrigger>
                        <SelectContent className="bg-card border-primary/20">
                          <SelectItem value="expense">Pengeluaran</SelectItem>
                          <SelectItem value="income">Pemasukan</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  {formData.type === "income" && (
                    <p className="flex items-start gap-2 text-xs p-3 rounded-xl bg-accent/10 text-accent border border-accent/20">
                      <Info className="w-4 h-4 shrink-0 mt-px" />
                      Pemasukan akan menambah budget kategori yang dipilih dan total budget bulan ini.
                    </p>
                  )}

                  <div className="space-y-2">
                    <Label className="text-muted-foreground">Jumlah</Label>
                    <Input
                      ref={amountInputRef}
                      type="text"
                      inputMode="numeric"
                      value={formData.displayAmount}
                      onChange={handleAmountChange}
                      required
                      placeholder="Rp0"
                      className="bg-muted/50 border-primary/10 h-11 text-lg font-bold text-primary text-base"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label className="text-muted-foreground">Kategori</Label>
                    <Select 
                      value={formData.category_budget_id} 
                      onValueChange={(val) => setFormData({...formData, category_budget_id: val})}
                    >
                      <SelectTrigger className="bg-muted/50 border-primary/10 h-11">
                        <SelectValue placeholder="Pilih Kategori" />
                      </SelectTrigger>
                      <SelectContent className="bg-card border-primary/20">
                        {categories.map(c => (
                          <SelectItem key={c.id} value={c.id.toString()}>{c.name}</SelectItem>
                        ))}
                        {categories.length === 0 && (
                          <div className="p-2 text-xs text-muted-foreground italic">Belum ada kategori di bulan ini</div>
                        )}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label className="text-muted-foreground">Catatan / Deskripsi</Label>
                    <Input 
                      value={formData.note}
                      onChange={(e) => setFormData({...formData, note: e.target.value})}
                      placeholder="misal: Beli makan siang"
                      className="bg-muted/50 border-primary/10 h-11 text-base"
                    />
                  </div>

                  <div className="flex items-center space-x-3 p-3 bg-primary/5 rounded-xl border border-primary/10">
                    <input 
                      type="checkbox"
                      id="is_reimbursed"
                      checked={formData.is_reimbursed}
                      onChange={(e) => setFormData({...formData, is_reimbursed: e.target.checked})}
                      className="w-5 h-5 rounded border-primary/20 text-primary focus:ring-primary/50 bg-transparent"
                    />
                    <Label htmlFor="is_reimbursed" className="cursor-pointer font-medium leading-tight">
                      Talangan
                      <span className="block text-[11px] font-normal text-muted-foreground">Uang yang kamu talangi dulu</span>
                    </Label>
                    {formData.is_reimbursed && (
                      <label className="ml-auto flex items-center gap-2 text-sm font-medium cursor-pointer">
                        <input
                          type="checkbox"
                          checked={formData.reimburse_paid}
                          onChange={(e) => setFormData({...formData, reimburse_paid: e.target.checked})}
                          className="w-4 h-4 rounded"
                        />
                        Sudah lunas
                      </label>
                    )}
                  </div>

                  <DialogFooter className="flex-col sm:flex-row gap-2">
                    {!editingTransaction && (
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full sm:flex-1 h-11 font-semibold border-primary/20"
                        disabled={actionLoading}
                        onClick={(e) => handleSaveTransaction(e, true)}
                      >
                        Simpan & catat lagi
                      </Button>
                    )}
                    <Button type="submit" className="w-full sm:flex-1 h-11 font-bold" disabled={actionLoading}>
                      {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Simpan Transaksi
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
           </Dialog>
          </div>
        </div>
      </div>

      {/* SUMMARY SECTION */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
         <Card className="bg-card/40 border-primary/10 overflow-hidden relative group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <Wallet className="w-12 h-12 text-primary" />
            </div>
            <CardContent className="p-5">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Total Budget</p>
              <h3 className="text-xl font-black mt-1">{formatIDR(summary.max_budget)}</h3>
            </CardContent>
         </Card>
         <Card className="bg-card/40 border-primary/10 overflow-hidden relative group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <TrendingDown className="w-12 h-12 text-red-500" />
            </div>
            <CardContent className="p-5">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Pengeluaran</p>
              <h3 className="text-xl font-black mt-1 text-red-400">{formatIDR(summary.total_expense)}</h3>
              {summary.total_savings > 0 && (
                <p className="text-[11px] mt-1 text-accent font-semibold">+ Ditabung {formatIDR(summary.total_savings)} (di luar budget)</p>
              )}
            </CardContent>
         </Card>
         <Card className="bg-card/40 border-primary/10 overflow-hidden relative group">
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <TrendingUp className="w-12 h-12 text-green-500" />
            </div>
            <CardContent className="p-5">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Sisa Budget</p>
              <h3 className={`text-xl font-black mt-1 ${summary.sisa_budget < 0 ? 'text-red-500' : 'text-green-400'}`}>
                {formatIDR(summary.sisa_budget)}
              </h3>
            </CardContent>
         </Card>
         <Card
            role="button"
            tabIndex={0}
            title="Lihat talangan yang belum lunas"
            onClick={() => { setFilterReimburse("unpaid"); document.getElementById("daftar-transaksi")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
            onKeyDown={(e) => { if (e.key === "Enter") setFilterReimburse("unpaid"); }}
            className={`bg-card/40 overflow-hidden relative group cursor-pointer transition-colors ${filterReimburse === "unpaid" ? "border-blue-500/50 ring-2 ring-blue-500/20" : "border-primary/10 hover:border-blue-500/40"}`}
          >
            <div className="absolute top-0 right-0 p-3 opacity-10 group-hover:opacity-20 transition-opacity">
              <HandCoins className="w-12 h-12 text-blue-500" />
            </div>
            <CardContent className="p-5">
              <p className="text-xs font-bold text-muted-foreground uppercase tracking-wider">Talangan Belum Lunas</p>
              <h3 className="text-xl font-black mt-1 text-blue-500">{formatIDR(totalReimburse)}</h3>
              <p className="text-[11px] mt-1 text-muted-foreground">{reimburseCount > 0 ? `${reimburseCount} transaksi · ketuk untuk lihat` : "Tidak ada"}</p>
            </CardContent>
         </Card>
      </div>

      {/* CATEGORY SCROLL */}
      <div className="flex gap-3 overflow-x-auto pb-4 scrollbar-hide snap-x items-stretch" style={{ WebkitOverflowScrolling: 'touch' }}>
         {sortedCategories.map((cat, idx) => (
           <div key={cat.id} className="min-w-[220px] snap-start relative group/cat flex-shrink-0 flex">
             <Card className="bg-primary/5 border-primary/10 w-full flex flex-col">
               <CardContent className="p-3 flex-1 flex flex-col">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-primary/80 truncate uppercase">{cat.name}</p>
                    <div className="flex gap-1">
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-5 w-5 bg-primary/10 hover:bg-primary/20 text-primary rounded-full p-0 flex items-center justify-center"
                        onClick={() => moveCategory(cat.id, -1)}
                        disabled={idx === 0}
                      >
                        <ChevronLeft className="w-3 h-3" />
                      </Button>
                      <Button 
                        variant="ghost" 
                        size="icon" 
                        className="h-5 w-5 bg-primary/10 hover:bg-primary/20 text-primary rounded-full p-0 flex items-center justify-center"
                        onClick={() => moveCategory(cat.id, 1)}
                        disabled={idx === sortedCategories.length - 1}
                      >
                        <ChevronRight className="w-3 h-3" />
                      </Button>
                    </div>
                  </div>
                  <div className="mt-2 space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Budget:</span>
                      <span className="font-semibold">{formatIDR(cat.budget_amount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Terpakai:</span>
                      <span className="font-semibold text-red-400">{formatIDR(cat.total_spent)}</span>
                    </div>
                    {cat.total_saved > 0 && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Ditabung:</span>
                        <span className="font-semibold text-accent">{formatIDR(cat.total_saved)}</span>
                      </div>
                    )}
                    <div className="flex justify-between border-t border-primary/10 pt-1 mt-1">
                      <span className="text-muted-foreground">Sisa:</span>
                      {(() => {
                        // Sisa kategori = budget - terpakai - ditabung
                        const sisa = cat.budget_amount - cat.total_spent - (cat.total_saved || 0);
                        return <span className={`font-bold ${sisa < 0 ? "text-red-500" : "text-green-400"}`}>{formatIDR(sisa)}</span>;
                      })()}
                    </div>
                  </div>
                  <div className="mt-auto pt-2">
                    <div className="h-1 w-full bg-primary/10 rounded-full overflow-hidden flex">
                      {(() => {
                        const base = cat.budget_amount > 0 ? cat.budget_amount : Math.max(cat.total_spent + (cat.total_saved || 0), 1);
                        const spentPct = Math.min((cat.total_spent / base) * 100, 100);
                        const savedPct = Math.min(((cat.total_saved || 0) / base) * 100, 100 - spentPct);
                        return (
                          <>
                            <div className="h-full bg-primary" style={{ width: `${spentPct}%` }} />
                            <div className="h-full bg-accent" style={{ width: `${savedPct}%` }} />
                          </>
                        );
                      })()}
                    </div>
                  </div>
               </CardContent>
             </Card>
           </div>
         ))}
      </div>

      {/* FILTER & SEARCH BAR */}
      <div className="flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input 
            placeholder="Cari transaksi..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 bg-card border-primary/20 h-11 rounded-2xl text-base"
          />
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
          <div className="col-span-1 w-full sm:w-auto">
            <Select value={filterCategory} onValueChange={setFilterCategory}>
              <SelectTrigger className="bg-card border-primary/20 h-11 rounded-2xl w-full sm:w-[160px]">
                 <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                   <LayoutGrid className="w-4 h-4 text-primary shrink-0" />
                   <SelectValue placeholder="Kategori" className="truncate" />
                 </div>
              </SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">
                <SelectItem value="all">Semua Kategori</SelectItem>
                {categories.map(c => (
                  <SelectItem key={c.id} value={c.id.toString()}>{c.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-1 w-full sm:w-auto">
            <Select value={filterReimburse} onValueChange={setFilterReimburse}>
              <SelectTrigger className={`bg-card h-11 rounded-2xl w-full sm:w-[210px] ${filterReimburse !== "all" ? "border-blue-500/50" : "border-primary/20"}`}>
                 <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                   <HandCoins className={`w-4 h-4 shrink-0 ${filterReimburse !== "all" ? "text-blue-500" : "text-primary"}`} />
                   <SelectValue placeholder="Talangan" className="truncate" />
                 </div>
              </SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">
                <SelectItem value="all">Semua transaksi</SelectItem>
                <SelectItem value="talangan">Semua talangan</SelectItem>
                <SelectItem value="unpaid">Talangan belum lunas</SelectItem>
                <SelectItem value="paid">Talangan lunas</SelectItem>
                <SelectItem value="not_reimbursed">Bukan talangan</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="col-span-2 sm:col-span-none w-full sm:w-auto">
            <Select value={sortBy} onValueChange={setSortBy}>
              <SelectTrigger className="bg-card border-primary/20 h-11 rounded-2xl w-full sm:w-[150px]">
                 <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                   <Filter className="w-4 h-4 text-primary shrink-0" />
                   <SelectValue placeholder="Urutkan" className="truncate" />
                 </div>
              </SelectTrigger>
              <SelectContent className="bg-card border-primary/20 z-[100]">
                <SelectItem value="date-desc">Terbaru</SelectItem>
                <SelectItem value="date-asc">Terlama</SelectItem>
                <SelectItem value="amount-desc">Nominal Tertinggi</SelectItem>
                <SelectItem value="amount-asc">Nominal Terendah</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      {/* FILTER TANGGAL */}
      <div className="flex flex-wrap items-center gap-2 -mt-3">
        <span className="text-xs font-bold text-muted-foreground flex items-center gap-1">
          <Calendar className="w-3.5 h-3.5 text-primary" /> Tanggal:
        </span>
        {[
          { label: "Hari ini", from: 0, to: 0 },
          { label: "Kemarin", from: 1, to: 1 },
          { label: "7 hari", from: 6, to: 0 },
        ].map((p) => {
          const back = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
          const from = back(p.from);
          const to = back(p.to);
          const active = dateFrom === from && dateTo === to;
          return (
            <button
              key={p.label}
              type="button"
              onClick={() => { if (active) { setDateFrom(""); setDateTo(""); } else { setDateFrom(from); setDateTo(to); } }}
              className={`h-8 px-3 rounded-full text-xs font-semibold border transition-colors ${active ? "bg-primary text-primary-foreground border-primary" : "border-primary/20 hover:bg-primary/10"}`}
            >
              {p.label}
            </button>
          );
        })}
        <div className="flex items-center gap-1.5 w-full sm:w-auto">
          <Input
            type="date"
            aria-label="Dari tanggal"
            value={dateFrom}
            max={dateTo || undefined}
            onChange={(e) => setDateFrom(e.target.value)}
            className="h-8 flex-1 sm:w-[150px] text-sm bg-card border-primary/20 rounded-xl"
          />
          <span className="text-xs text-muted-foreground">s/d</span>
          <Input
            type="date"
            aria-label="Sampai tanggal"
            value={dateTo}
            min={dateFrom || undefined}
            onChange={(e) => setDateTo(e.target.value)}
            className="h-8 flex-1 sm:w-[150px] text-sm bg-card border-primary/20 rounded-xl"
          />
          {(dateFrom || dateTo) && (
            <button type="button" onClick={() => { setDateFrom(""); setDateTo(""); }} aria-label="Hapus filter tanggal" className="h-8 w-8 shrink-0 rounded-full hover:bg-destructive/10 text-destructive flex items-center justify-center">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* TRANSACTION LIST */}
      <div id="daftar-transaksi" className="space-y-3 scroll-mt-24">
        {loading ? (
          <div className="py-20 flex flex-col items-center gap-3">
            <Loader2 className="w-10 h-10 text-primary animate-spin" />
            <p className="text-muted-foreground">Memuat data...</p>
          </div>
        ) : processedTransactions.length > 0 ? (
          processedTransactions.map((t) => (
            <Card 
              key={t.id} 
              className={`group transition-all overflow-hidden rounded-2xl border ${
                isUnpaidReimburse(t)
                  ? 'bg-blue-500/5 border-blue-500/30 hover:border-blue-500/50 shadow-sm shadow-blue-500/10'
                  : t.is_savings
                    ? 'bg-accent/5 border-accent/25 hover:border-accent/40'
                    : 'bg-card/40 border-primary/10 hover:border-primary/30'
              }`}
            >
              <CardContent className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4 min-w-0 flex-1">
                  <div className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 
                    ${t.is_savings ? 'bg-accent/10 text-accent' : t.type === 'income' ? 'bg-green-500/10 text-green-500' : 'bg-red-500/10 text-red-500'}`}>
                    {t.is_savings ? <PiggyBank className="w-6 h-6" /> : t.type === 'income' ? <ArrowDownLeft className="w-6 h-6" /> : <ArrowUpRight className="w-6 h-6" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-foreground text-base leading-tight break-words">{t.note || "Tanpa Catatan"}</p>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground mt-1">
                      <span className="bg-primary/10 text-primary px-2 py-0.5 rounded-full font-medium shrink-0">
                        {getCategoryName(t.category_budget_id)}
                      </span>
                      <span>&bull;</span>
                      <span className="shrink-0">{parseDateSafe(t.transaction_date).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between w-full sm:w-auto sm:justify-end gap-4">
                  <div className="flex flex-col items-center gap-1">
                    <p className={`font-black text-lg whitespace-nowrap ${t.type === 'income' ? 'text-green-500' : 'text-foreground'}`}>
                      {t.type === 'income' ? '+' : '-'} {formatIDR(t.amount)}
                    </p>
                    {/* badge selebar isinya, teks & ikon rata tengah */}
                    {t.is_savings ? (
                      <span className="inline-flex items-center justify-center gap-1 min-w-[96px] text-[10px] leading-none text-accent font-bold bg-accent/10 px-2.5 py-1 rounded-full border border-accent/20">
                        <PiggyBank className="w-3 h-3 shrink-0" /> TABUNGAN
                      </span>
                    ) : null}
                    {t.is_reimbursed ? (
                      t.reimburse_paid_at ? (
                        <span className="inline-flex items-center justify-center gap-1 min-w-[96px] text-[10px] leading-none text-green-600 dark:text-green-400 font-bold bg-green-500/10 px-2.5 py-1 rounded-full border border-green-500/20">
                          <CheckCircle2 className="w-3 h-3 shrink-0" /> LUNAS
                        </span>
                      ) : (
                        <span className="inline-flex items-center justify-center gap-1 min-w-[96px] text-[10px] leading-none text-blue-600 dark:text-blue-400 font-bold bg-blue-500/10 px-2.5 py-1 rounded-full border border-blue-500/20">
                          <HandCoins className="w-3 h-3 shrink-0" /> BELUM LUNAS
                        </span>
                      )
                    ) : null}
                  </div>
                  
                  <div className="flex gap-1 transition-all">
                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-primary/10 text-primary" onClick={() => openEdit(t)}>
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-8 w-8 rounded-full hover:bg-destructive/10 text-destructive" onClick={() => confirmDelete(t)}>
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))
        ) : null}

        {processedTransactions.length === 0 && !loading && monthMissing && (
          <div className="py-16 text-center border-2 border-dashed border-primary/20 rounded-3xl bg-primary/5 flex flex-col items-center gap-3 px-6">
            <div className="w-14 h-14 rounded-2xl bg-primary/10 flex items-center justify-center">
              <Calendar className="w-7 h-7 text-primary" />
            </div>
            <div className="space-y-1">
              <p className="font-bold text-foreground">Budget bulan {getMonthLabel(selectedMonth)} belum dibuat</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                {sourceMonthForCopy
                  ? `Salin budget & kategori dari ${getMonthLabel(`${sourceMonthForCopy.year}-${String(sourceMonthForCopy.month).padStart(2, "0")}`)} dengan sekali klik, atau buat manual di Management.`
                  : "Transaksi tidak bisa dicatat sebelum ada budget bulanan dan kategorinya. Buat dulu di halaman Management."}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 mt-2 w-full sm:w-auto">
              {sourceMonthForCopy && (
                <Button onClick={handleCopyMonth} disabled={copyingMonth} className="rounded-2xl px-6 h-11 font-bold">
                  {copyingMonth ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <CopyPlus className="w-4 h-4 mr-2" />}
                  Buat dari {getMonthLabel(`${sourceMonthForCopy.year}-${String(sourceMonthForCopy.month).padStart(2, "0")}`)}
                </Button>
              )}
              <Button
                variant={sourceMonthForCopy ? "outline" : "default"}
                onClick={() => router.push('/management')}
                className={`rounded-2xl px-6 h-11 ${sourceMonthForCopy ? "font-semibold border-primary/20" : "font-bold"}`}
              >
                Buat di Management
              </Button>
              <Button variant="outline" onClick={() => setSelectedMonth(activePeriodMonth())} className="rounded-2xl px-6 h-11 font-semibold border-primary/20">
                Kembali ke periode aktif
              </Button>
            </div>
          </div>
        )}

        {processedTransactions.length === 0 && !loading && !monthMissing && (
          <div className="py-16 text-center text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl bg-card/10 flex flex-col items-center gap-3 px-6">
            <History className="w-12 h-12 opacity-10" />
            <div className="space-y-1">
              <p className="font-bold text-muted-foreground/80">
                {(searchQuery || filterCategory !== "all" || filterReimburse !== "all" || dateFrom || dateTo)
                  ? "Tidak cocok dengan filter"
                  : categories.length === 0
                    ? "Belum ada kategori di bulan ini"
                    : "Belum ada transaksi di bulan ini"}
              </p>
              <p className="text-xs max-w-sm mx-auto">
                {(searchQuery || filterCategory !== "all" || filterReimburse !== "all" || dateFrom || dateTo)
                  ? `Menampilkan 0 dari ${transactions.length} transaksi. Coba longgarkan filter.`
                  : categories.length === 0
                    ? "Buat kategori dulu di Management agar transaksi bisa dicatat."
                    : `Menampilkan 0 dari ${transactions.length} transaksi. Klik "Catat" untuk menambah yang pertama.`}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 mt-1">
              {(searchQuery || filterCategory !== "all" || filterReimburse !== "all" || dateFrom || dateTo) && (
                <Button variant="outline" onClick={() => { setSearchQuery(""); setFilterCategory("all"); setFilterReimburse("all"); setDateFrom(""); setDateTo(""); setSortBy("date-desc"); setCurrentPage(1); }} className="rounded-2xl px-5 h-10 font-semibold border-primary/20">
                  Reset filter
                </Button>
              )}
              {categories.length === 0 ? (
                <Button onClick={() => router.push('/management')} className="rounded-2xl px-5 h-10 font-bold">
                  Ke Management
                </Button>
              ) : (
                <Button onClick={() => setIsFormOpen(true)} className="rounded-2xl px-5 h-10 font-bold">
                  <Plus className="w-4 h-4 mr-1" /> Catat transaksi
                </Button>
              )}
            </div>
          </div>
        )}

        {/* PAGINATION CONTROLS */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-4 pt-4">
            <Button
              variant="outline"
              size="icon"
              disabled={currentPage === 1}
              onClick={() => setCurrentPage(p => p - 1)}
              className="rounded-xl border-primary/20"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-sm font-bold">
              Halaman {currentPage} dari {totalPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              disabled={currentPage === totalPages}
              onClick={() => setCurrentPage(p => p + 1)}
              className="rounded-xl border-primary/20"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </div>

      {/* DELETE CONFIRMATION */}
      <AlertDialog 
        open={isDeleteDialogOpen}
        onOpenChange={setIsDeleteDialogOpen}
        title="Hapus Transaksi?"
        description={
          itemToDelete
            ? `"${itemToDelete.note || "Tanpa Catatan"}" sebesar ${formatIDR(itemToDelete.amount)} akan dihapus permanen. Jika transaksi ini terhubung ke tabungan, saldo tabungan terkait akan disesuaikan otomatis.`
            : "Transaksi akan dihapus secara permanen dari riwayat Anda."
        }
        onConfirm={handleDelete}
        loading={actionLoading}
      />

      {/* KONFIRMASI TANDAI SEMUA TALANGAN KEMBALI */}
      <AlertDialog 
        open={isBulkDialogOpen}
        onOpenChange={setIsBulkDialogOpen}
        title="Tandai Semua Talangan Lunas?"
        description={
          reimburseCount > 0
            ? `${reimburseCount} talangan (${formatIDR(totalReimburse)}) akan ditandai "Lunas". Riwayatnya tetap tersimpan. Pastikan uangnya memang sudah kamu terima.`
            : "Tidak ada talangan yang belum lunas di bulan ini."
        }
        onConfirm={handleBulkUnreimburse}
        loading={actionLoading}
      />

      {/* SCAN NOTA DIALOG */}
      <ScanReceiptDialog
        open={isScanOpen}
        onOpenChange={setIsScanOpen}
        categories={categories}
        monthBudgetId={activeMonthObj?.id}
        monthLabel={getMonthLabel(selectedMonth)}
        onSaved={fetchTransactions}
      />

      {/* DOWNLOAD REPORT DIALOG */}
      <Dialog open={isDownloadModalOpen} onOpenChange={setIsDownloadModalOpen}>
        <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5 text-primary" />
              Download Laporan
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              {getMonthLabel(selectedMonth)} — {allFilteredTransactions.length} dari {transactions.length} transaksi (mengikuti filter yang tampil).
            </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
            <Button
              variant="outline"
              onClick={handleDownloadPdf}
              disabled={downloading !== null || allFilteredTransactions.length === 0}
              className="h-auto py-4 rounded-2xl border-primary/20 hover:bg-primary/10 flex flex-col items-center gap-1.5"
            >
              <FileText className="w-6 h-6 text-red-500" />
              <span className="font-bold">Download PDF</span>
              <span className="text-[11px] text-muted-foreground font-normal">E-Statement siap cetak</span>
            </Button>
            <Button
              variant="outline"
              onClick={handleDownloadExcel}
              disabled={downloading !== null || allFilteredTransactions.length === 0}
              className="h-auto py-4 rounded-2xl border-primary/20 hover:bg-primary/10 flex flex-col items-center gap-1.5"
            >
              {downloading === 'excel' ? <Loader2 className="w-6 h-6 animate-spin text-primary" /> : <FileSpreadsheet className="w-6 h-6 text-green-600" />}
              <span className="font-bold">Download Excel</span>
              <span className="text-[11px] text-muted-foreground font-normal">Transaksi + ringkasan kategori</span>
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
