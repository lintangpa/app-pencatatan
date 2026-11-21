"use client";

import { useState, useEffect, useRef } from "react";
import { Plus, Pencil, Trash2, ChevronRight, LayoutGrid, CalendarDays, Loader2, Calendar, Search, Filter, CopyPlus, ChevronLeft, Star, Download, FileText, FileSpreadsheet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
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
} from "@/components/ui/select"
import { toast } from "sonner";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { activePeriodMonth } from "@/lib/utils";
import { exportPdf } from "@/lib/exportPdf";
import * as XLSX from "xlsx";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export default function ManagementPage() {
  const [months, setMonths] = useState([]);
  const [selectedMonthId, setSelectedMonthId] = useState(null);
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [activeYm, setActiveYm] = useState(""); // bulan periode aktif (YYYY-MM)

  // Form states for Months
  const [monthDate, setMonthDate] = useState(""); // Format: YYYY-MM
  const [maxBudget, setMaxBudget] = useState(""); // Raw value
  const [displayMaxBudget, setDisplayMaxBudget] = useState(""); // Formatted value
  const [editingMonth, setEditingMonth] = useState(null);
  const [isMonthModalOpen, setIsMonthModalOpen] = useState(false);

  // Filter and Search states
  const [filterYear, setFilterYear] = useState(new Date().getFullYear().toString());
  const autoSelectedRef = useRef(false); // pilih otomatis bulan periode aktif sekali saat pertama dibuka
  const [searchCat, setSearchCat] = useState("");

  const MONTH_NAMES_ID = [
    "Januari", "Februari", "Maret", "April", "Mei", "Juni",
    "Juli", "Agustus", "September", "Oktober", "November", "Desember"
  ];

  // Delete Dialog states
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [deleteType, setDeleteType] = useState("month"); // 'month' or 'category'
  const [deleteImpact, setDeleteImpact] = useState(null); // { catCount, txCount, savingsLinked }

  // Form states for Categories
  const [catName, setCatName] = useState("");
  const [catBudget, setCatBudget] = useState(""); // Raw
  const [displayCatBudget, setDisplayCatBudget] = useState(""); // Formatted
  const [isAddToSavings, setIsAddToSavings] = useState(false);
  const [savingsGoals, setSavingsGoals] = useState([]);
  const [selectedSavingsGoalId, setSelectedSavingsGoalId] = useState("");
  const [editingCat, setEditingCat] = useState(null);
  const [isCatModalOpen, setIsCatModalOpen] = useState(false);
  const [monthPage, setMonthPage] = useState(1);
  const [catPage, setCatPage] = useState(1);

  // Download report states
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);
  const [downloadMonth, setDownloadMonth] = useState(null);
  const [downloading, setDownloading] = useState(null); // null | 'pdf' | 'excel'

  const getHeaders = () => ({
    "Authorization": localStorage.getItem("token"),
    "Content-Type": "application/json",
  });

  const formatIDR = (amount) => {
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(amount || 0);
  };

  const toRupiah = (value) => {
    if (!value) return "";
    const number = value.toString().replace(/\D/g, "");
    return new Intl.NumberFormat("id-ID", {
      style: "currency",
      currency: "IDR",
      maximumFractionDigits: 0,
    }).format(number);
  };

  const handleBudgetChange = (e, setRaw, setDisplay) => {
    const val = e.target.value;
    const rawValue = val.replace(/\D/g, "");
    setRaw(rawValue);
    setDisplay(toRupiah(rawValue));
  };

  const fetchMonths = async () => {
    try {
      const res = await fetch(`${API_URL}/months`, { headers: getHeaders() });
      const data = await res.json();
      if (res.ok) {
        setMonths(data);
        // Tidak ada opsi "Semua tahun" — satu tahun harus selalu dipilih.
        // Kalau tahun aktif tidak ada datanya, pakai tahun terbaru yang tersedia.
        const years = [...new Set(data.map((m) => Number(m.year)))].sort((a, b) => b - a);
        if (years.length > 0) {
          setFilterYear((prev) => (years.includes(Number(prev)) ? prev : years[0].toString()));
        }
        // Saat pertama dibuka: langsung pilih kartu bulan periode aktif (kategorinya langsung tampil)
        if (!autoSelectedRef.current) {
          autoSelectedRef.current = true;
          const [ay, am] = activePeriodMonth().split("-").map(Number);
          const active = data.find((x) => Number(x.year) === ay && Number(x.month) === am);
          if (active) {
            const sameYear = data.filter((x) => Number(x.year) === ay);
            const idx = sameYear.findIndex((x) => x.id === active.id);
            setFilterYear(String(ay));
            setMonthPage(Math.floor(idx / 4) + 1);
            setSelectedMonthId(active.id);
          }
        }
      }
    } catch (err) {
      toast.error("Gagal memuat data bulan");
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  const fetchCategories = async (monthId) => {
    try {
      const res = await fetch(`${API_URL}/months/${monthId}/categories`, { headers: getHeaders() });
      const data = await res.json();
      if (res.ok) setCategories(data);
    } catch (err) {
      toast.error("Gagal memuat kategori");
      console.error(err);
    }
  };

  const fetchSavingsGoals = async () => {
    try {
      const res = await fetch(`${API_URL}/savings`, { headers: getHeaders() });
      const data = await res.json();
      if (res.ok) setSavingsGoals(data);
    } catch (err) {
      console.error("Gagal memuat tabungan", err);
    }
  };

  useEffect(() => {
    fetchMonths();
    fetchSavingsGoals();
    setActiveYm(activePeriodMonth());
  }, []);


  useEffect(() => {
    if (selectedMonthId) {
      fetchCategories(selectedMonthId);
      setCatPage(1);
    } else {
      setCategories([]);
    }
  }, [selectedMonthId]);

  // MONTH CRUD
  const handleSaveMonth = async (e) => {
    e.preventDefault();
    if (!monthDate) return toast.error("Silakan pilih bulan");
    
    const [year, month] = monthDate.split("-");
    const body = { month: parseInt(month), year: parseInt(year), max_budget: parseFloat(maxBudget) };
    const url = editingMonth ? `${API_URL}/months/${editingMonth.id}` : `${API_URL}/months`;
    const method = editingMonth ? "PUT" : "POST";

    setActionLoading(true);
    try {
      const res = await fetch(url, { method, headers: getHeaders(), body: JSON.stringify(body) });
      const data = await res.json();
      if (res.ok) {
        toast.success(editingMonth ? "Budget bulanan diperbarui" : "Budget bulanan ditambahkan");
        fetchMonths();
        setIsMonthModalOpen(false);
        resetMonthForm();
      } else {
        toast.error(data.message || "Gagal menyimpan data");
      }
    } catch (err) {
      toast.error("Terjadi kesalahan koneksi");
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const resetMonthForm = () => {
    setEditingMonth(null);
    setMonthDate("");
    setMaxBudget("");
    setDisplayMaxBudget("");
  };

  const confirmDeleteMonth = async (m) => {
    setItemToDelete(m);
    setDeleteType("month");
    setDeleteImpact({ loading: true });
    setIsDeleteDialogOpen(true);
    try {
      const [catRes, txRes] = await Promise.all([
        fetch(`${API_URL}/months/${m.id}/categories`, { headers: getHeaders() }),
        fetch(`${API_URL}/transactions?month_budget_id=${m.id}`, { headers: getHeaders() }),
      ]);
      const cats = catRes.ok ? await catRes.json() : [];
      const txs = txRes.ok ? await txRes.json() : [];
      const savingsLinked = txs.filter(t => t.note && t.note.toLowerCase().includes("alokasi savings")).length;
      setDeleteImpact({ catCount: cats.length, txCount: txs.length, savingsLinked });
    } catch {
      setDeleteImpact(null);
    }
  };

  const handleDeleteItem = async () => {
    if (!itemToDelete) return;
    setActionLoading(true);
    try {
      const url = deleteType === "month" 
        ? `${API_URL}/months/${itemToDelete.id}` 
        : `${API_URL}/categories/${itemToDelete.id}`;
      
      const res = await fetch(url, { method: "DELETE", headers: getHeaders() });
      if (res.ok) {
        toast.success(deleteType === "month" ? "Budget bulanan berhasil dihapus" : "Kategori berhasil dihapus");
        if (deleteType === "month") {
          if (selectedMonthId === itemToDelete.id) setSelectedMonthId(null);
          fetchMonths();
        } else {
          fetchCategories(selectedMonthId);
        }
        setIsDeleteDialogOpen(false);
      } else {
        toast.error("Gagal menghapus data");
      }
    } catch (err) {
      toast.error("Terjadi kesalahan koneksi");
      console.error(err);
    } finally {
      setActionLoading(false);
      setItemToDelete(null);
      setDeleteImpact(null);
    }
  };

  const handleToggleActive = (monthId) => {
    if (selectedMonthId === monthId) {
      setSelectedMonthId(null);
    } else {
      setSelectedMonthId(monthId);
    }
  };

  // DOWNLOAD REPORT (PDF / Excel per bulan)
  const openDownloadModal = (m) => {
    setDownloadMonth(m);
    setIsDownloadModalOpen(true);
  };

  const fetchReportData = async (m) => {
    const [catRes, txRes] = await Promise.all([
      fetch(`${API_URL}/months/${m.id}/categories`, { headers: getHeaders() }),
      fetch(`${API_URL}/transactions?month_budget_id=${m.id}`, { headers: getHeaders() }),
    ]);
    const cats = catRes.ok ? await catRes.json() : [];
    const txs = txRes.ok ? await txRes.json() : [];
    const catMap = Object.fromEntries(cats.map(c => [c.id, c.name]));
    const txsWithNames = txs.map(t => ({ ...t, category_name: catMap[t.category_budget_id] || "Tanpa Kategori" }));
    return { cats, txs: txsWithNames };
  };

  const formatDateID = (d) => {
    try {
      return new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return String(d || "-");
    }
  };

  const handleDownloadPdf = async () => {
    if (!downloadMonth) return;
    setDownloading('pdf');
    try {
      const { txs } = await fetchReportData(downloadMonth);
      if (txs.length === 0) return toast.error("Belum ada transaksi di bulan ini untuk diunduh");
      exportPdf(txs, getMonthName(downloadMonth.month), downloadMonth.year, "User");
      toast.success("File PDF berhasil diunduh");
      setIsDownloadModalOpen(false);
    } catch (err) {
      toast.error("Gagal mengunduh PDF");
      console.error(err);
    } finally {
      setDownloading(null);
    }
  };

  const handleDownloadExcel = async () => {
    if (!downloadMonth) return;
    setDownloading('excel');
    try {
      const { cats, txs } = await fetchReportData(downloadMonth);
      if (txs.length === 0 && cats.length === 0) return toast.error("Belum ada data di bulan ini untuk diunduh");

      const txRows = txs.map(t => ({
        "Tanggal": formatDateID(t.transaction_date),
        "Deskripsi": t.note || "-",
        "Kategori": t.category_name,
        "Tipe": t.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
        "Jumlah (Rp)": Number(t.amount) || 0,
        "Talangan": !t.is_reimbursed ? "Tidak" : (t.reimburse_paid_at ? "Lunas" : "Belum lunas"),
      }));
      const catRows = cats.map(c => {
        const spent = txs
          .filter(t => String(t.category_budget_id) === String(c.id) && t.type === 'expense')
          .reduce((acc, t) => acc + (parseFloat(t.amount) || 0), 0);
        return {
          "Kategori": c.name,
          "Budget (Rp)": Number(c.budget_amount) || 0,
          "Terpakai (Rp)": spent,
          "Sisa (Rp)": (Number(c.budget_amount) || 0) - spent,
        };
      });

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(txRows.length > 0 ? txRows : [{ "Tanggal": "-", "Deskripsi": "Belum ada transaksi", "Kategori": "-", "Tipe": "-", "Jumlah (Rp)": 0, "Talangan": "-" }]), "Transaksi");
      if (catRows.length > 0) XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(catRows), "Ringkasan Kategori");
      XLSX.writeFile(wb, `Laporan ${getMonthName(downloadMonth.month)} ${downloadMonth.year}.xlsx`);
      toast.success("File Excel berhasil diunduh");
      setIsDownloadModalOpen(false);
    } catch (err) {
      toast.error("Gagal mengunduh Excel");
      console.error(err);
    } finally {
      setDownloading(null);
    }
  };

  const handleCopyPreviousMonth = async () => {
    if (!selectedMonthId) return;
    
    // Find previous month
    const currentIndex = months.findIndex(m => m.id === selectedMonthId);
    const prevMonth = months[currentIndex + 1];
    
    if (!prevMonth) return toast.error("Tidak ada data bulan sebelumnya untuk disalin");

    setActionLoading(true);
    try {
      // Fetch prev categories
      const [res, txRes] = await Promise.all([
        fetch(`${API_URL}/months/${prevMonth.id}/categories`, { headers: getHeaders() }),
        fetch(`${API_URL}/transactions?month_budget_id=${prevMonth.id}`, { headers: getHeaders() }),
      ]);
      const prevCats = res.ok ? await res.json() : [];
      const prevTxs = txRes.ok ? await txRes.json() : [];

      if (prevCats.length === 0) {
        toast.error("Bulan sebelumnya tidak memiliki kategori");
        return;
      }

      // budget_amount bulan lalu sudah termasuk tambahan dari transaksi pemasukan,
      // jadi kurangi kembali agar yang disalin adalah budget aslinya.
      const incomeByCat = {};
      prevTxs.filter(t => t.type === "income").forEach(t => {
        incomeByCat[t.category_budget_id] = (incomeByCat[t.category_budget_id] || 0) + (parseFloat(t.amount) || 0);
      });

      // Lewati kategori yang namanya sudah ada di bulan ini (mencegah duplikat bila diklik dua kali)
      const existingNames = new Set(categories.map(c => c.name.trim().toLowerCase()));
      const toCopy = prevCats.filter(cat => !existingNames.has(cat.name.trim().toLowerCase()));
      if (toCopy.length === 0) {
        toast.info("Semua kategori bulan sebelumnya sudah ada di bulan ini");
        return;
      }

      // Create categories in current month
      let successCount = 0;
      for (const cat of toCopy) {
        const baseBudget = Math.max((parseFloat(cat.budget_amount) || 0) - (incomeByCat[cat.id] || 0), 0);
        const createRes = await fetch(`${API_URL}/months/${selectedMonthId}/categories`, {
          method: "POST",
          headers: getHeaders(),
          body: JSON.stringify({ name: cat.name, budget_amount: baseBudget })
        });
        if (createRes.ok) successCount++;
      }

      if (successCount > 0) {
        const skipped = prevCats.length - toCopy.length;
        toast.success(`${successCount} kategori berhasil disalin${skipped > 0 ? ` (${skipped} sudah ada, dilewati)` : ""}`);
        fetchCategories(selectedMonthId);
      }
    } catch (err) {
      toast.error("Gagal menyalin data");
    } finally {
      setActionLoading(false);
    }
  };

  // CATEGORY CRUD
  const handleSaveCategory = async (e) => {
    e.preventDefault();
    
    const activeMonth = months.find(m => m.id === selectedMonthId);
    const totalCatBudget = categories.reduce((acc, cat) => acc + parseFloat(cat.budget_amount), 0);
    const currentCatAmount = editingCat ? parseFloat(editingCat.budget_amount) : 0;
    const newTotal = totalCatBudget - currentCatAmount + parseFloat(catBudget);

    if (activeMonth && newTotal > activeMonth.max_budget) {
      return toast.error("Budget kategori melebihi sisa budget bulanan!");
    }

    if (isAddToSavings && !selectedSavingsGoalId) {
      return toast.error("Pilih target tabungan terlebih dahulu!");
    }

    const body = { 
      name: catName, 
      budget_amount: parseFloat(catBudget),
      isAddToSavings: isAddToSavings,
      savings_goal_id: isAddToSavings ? selectedSavingsGoalId : null
    };
    const url = editingCat ? `${API_URL}/categories/${editingCat.id}` : `${API_URL}/months/${selectedMonthId}/categories`;
    const method = editingCat ? "PUT" : "POST";

    setActionLoading(true);
    try {
      const res = await fetch(url, { method, headers: getHeaders(), body: JSON.stringify(body) });
      if (res.ok) {
        toast.success(editingCat ? "Kategori diperbarui" : "Kategori ditambahkan");
        fetchCategories(selectedMonthId);
        setIsCatModalOpen(false);
        resetCatForm();
      } else {
        toast.error("Gagal menyimpan kategori");
      }
    } catch (err) {
      toast.error("Terjadi kesalahan koneksi");
      console.error(err);
    } finally {
      setActionLoading(false);
    }
  };

  const resetCatForm = () => {
    setEditingCat(null);
    setCatName("");
    setCatBudget("");
    setDisplayCatBudget("");
    setIsAddToSavings(false);
    setSelectedSavingsGoalId("");
  };

  const confirmDeleteCategory = async (c) => {
    setItemToDelete(c);
    setDeleteType("category");
    setDeleteImpact({ loading: true });
    setIsDeleteDialogOpen(true);
    try {
      const res = await fetch(`${API_URL}/transactions?month_budget_id=${selectedMonthId}`, { headers: getHeaders() });
      const txs = res.ok ? await res.json() : [];
      const related = txs.filter(t => String(t.category_budget_id) === String(c.id));
      const savingsLinked = related.filter(t => t.note && t.note.toLowerCase().includes("alokasi savings")).length;
      setDeleteImpact({ catCount: 0, txCount: related.length, savingsLinked });
    } catch {
      setDeleteImpact(null);
    }
  };

  const getMonthName = (monthNumber) => {
    const months = [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ];
    return months[monthNumber - 1];
  };

  const activeMonth = months.find(m => m.id === selectedMonthId);
  const totalCatBudget = categories.reduce((acc, cat) => acc + parseFloat(cat.budget_amount), 0);
  const remainingBudget = activeMonth ? activeMonth.max_budget - totalCatBudget : 0;

  // Daftar tahun untuk filter: tahun-tahun yang ada datanya + tahun berjalan.
  // Tanpa opsi "Semua tahun" — pengguna harus pilih satu tahun.
  const currentYearNum = new Date().getFullYear();
  const availableYears = [...new Set([...months.map((m) => Number(m.year)), currentYearNum])].sort((a, b) => b - a);
  // Pilihan tahun di form tambah/edit budget: 2 tahun ke belakang s/d 2 tahun ke depan (+ tahun yang sedang diedit)
  const formYearOptions = [...new Set([
    ...[-2, -1, 0, 1, 2].map((d) => currentYearNum + d),
    ...(monthDate ? [Number(monthDate.split("-")[0])] : []),
  ])].sort((a, b) => a - b);

  // Filter tahun hanya ditampilkan kalau data budget ada di lebih dari satu tahun
  const yearsWithData = [...new Set(months.map((m) => Number(m.year)))];
  const showYearFilter = yearsWithData.length > 1;
  const filteredMonths = months.filter((m) => !showYearFilter || !filterYear || m.year.toString() === filterYear);
  const totalMonthPages = Math.ceil(filteredMonths.length / 4);
  const paginatedMonths = filteredMonths.slice((monthPage - 1) * 4, monthPage * 4);

  const filteredCats = categories
    .filter((c) => c.name.toLowerCase().includes(searchCat.toLowerCase()))
    .sort((a, b) => a.name.localeCompare(b.name));
  const totalCatPages = Math.ceil(filteredCats.length / 5);
  const paginatedCats = filteredCats.slice((catPage - 1) * 5, catPage * 5);

  return (
    <div className="max-w-4xl mx-auto space-y-8 p-4 pb-20 text-foreground">
      {/* SECTION MONTH BUDGET */}
      <section className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold flex items-center gap-2">
              <CalendarDays className="text-primary w-6 h-6" />
              Management Budget
            </h2>
            <p className="text-sm text-muted-foreground">Kelola anggaran bulanan dan rincian kategori.</p>
          </div>
          
          <div className="flex items-center gap-2 flex-wrap">
            {showYearFilter && (
            <Select
              value={filterYear}
              onValueChange={(v) => { setFilterYear(v); setMonthPage(1); }}
            >
              <SelectTrigger className="bg-muted/20 border-primary/20 h-9 w-36 rounded-2xl" title="Ketuk untuk memilih tahun">
                <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                  <Filter className="w-4 h-4 text-primary/60 shrink-0" />
                  <SelectValue placeholder="Tahun" className="truncate" />
                </div>
              </SelectTrigger>
              <SelectContent className="bg-card border-primary/20">
                {availableYears.map((y) => (
                  <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            )}


            <Dialog open={isMonthModalOpen} onOpenChange={(val) => {
              setIsMonthModalOpen(val);
              if (!val) resetMonthForm();
            }}>
              <DialogTrigger asChild>
                <Button size="sm" className="rounded-full px-5 h-9 font-semibold shadow-lg shadow-primary/20 bg-primary hover:bg-primary/80 text-primary-foreground">
                  <Plus className="w-4 h-4 mr-1.5" /> Tambah
                </Button>
              </DialogTrigger>
                <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[90dvh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle>{editingMonth ? "Edit Budget Bulanan" : "Tambah Budget Bulanan"}</DialogTitle>
                </DialogHeader>
                <form onSubmit={handleSaveMonth} className="space-y-5 py-4">
                  <div className="space-y-2">
                    <Label className="text-muted-foreground">Pilih Bulan & Tahun</Label>
                    {/* Pakai dropdown biasa, bukan <input type="month">: input bulan bawaan
                        tidak didukung di beberapa browser (mis. Firefox/Safari desktop) sehingga pickernya tidak muncul */}
                    <div className="grid grid-cols-2 gap-3">
                      <Select
                        value={monthDate ? String(Number(monthDate.split("-")[1])) : ""}
                        onValueChange={(val) => {
                          const y = monthDate ? monthDate.split("-")[0] : String(currentYearNum);
                          setMonthDate(`${y}-${String(val).padStart(2, "0")}`);
                        }}
                      >
                        <SelectTrigger className="bg-muted/50 border-primary/10 h-11 text-base">
                          <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                            <Calendar className="w-4 h-4 text-primary shrink-0" />
                            <SelectValue placeholder="Bulan" className="truncate" />
                          </div>
                        </SelectTrigger>
                        <SelectContent className="bg-card border-primary/20 z-[100]">
                          {MONTH_NAMES_ID.map((name, idx) => (
                            <SelectItem key={idx + 1} value={(idx + 1).toString()}>{name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Select
                        value={monthDate ? monthDate.split("-")[0] : ""}
                        onValueChange={(val) => {
                          const m = monthDate ? monthDate.split("-")[1] : String(new Date().getMonth() + 1).padStart(2, "0");
                          setMonthDate(`${val}-${m}`);
                        }}
                      >
                        <SelectTrigger className="bg-muted/50 border-primary/10 h-11 text-base">
                          <SelectValue placeholder="Tahun" />
                        </SelectTrigger>
                        <SelectContent className="bg-card border-primary/20 z-[100]">
                          {formYearOptions.map((y) => (
                            <SelectItem key={y} value={y.toString()}>{y}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-muted-foreground">Maksimal Budget (Batas Pengeluaran)</Label>
                    <Input 
                      type="text" 
                      inputMode="numeric"
                      value={displayMaxBudget} 
                      onChange={(e) => handleBudgetChange(e, setMaxBudget, setDisplayMaxBudget)} 
                      required 
                      placeholder="Rp0"
                      className="bg-muted/50 border-primary/10 focus:border-primary/40 transition-colors h-11 text-foreground text-base"
                    />
                  </div>
                  <DialogFooter>
                    <Button type="submit" className="w-full h-11 font-bold text-lg" disabled={actionLoading}>
                      {actionLoading && <Loader2 className="mr-2 h-5 w-5 animate-spin" />}
                      Simpan Data
                    </Button>
                  </DialogFooter>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {paginatedMonths.map((m) => {
            const selected = selectedMonthId === m.id;
            const isActivePeriod = activeYm === `${m.year}-${String(m.month).padStart(2, '0')}`;
            const allocatedPct = selected && m.max_budget > 0 ? Math.min((totalCatBudget / m.max_budget) * 100, 100) : 0;
            const iconBtn = selected
              ? "h-9 w-9 rounded-full bg-white/15 hover:bg-white/25 text-white"
              : "h-9 w-9 rounded-full bg-primary/10 hover:bg-primary/20 text-primary";
            return (
            <Card
              key={m.id}
              className={`relative transition-all duration-300 cursor-pointer overflow-hidden rounded-3xl
                ${selected
                  ? "border-0 bg-gradient-to-br from-primary via-primary/85 to-accent text-white shadow-xl shadow-accent/25"
                  : "border border-primary/10 bg-card/80 hover:border-primary/30 hover:-translate-y-0.5 hover:shadow-md"}`}
              onClick={() => handleToggleActive(m.id)}
            >
              {selected && (
                <>
                  <div aria-hidden className="absolute -right-10 -top-12 w-40 h-40 rounded-full bg-white/10" />
                  <div aria-hidden className="absolute right-16 -bottom-14 w-28 h-28 rounded-full bg-white/10" />
                </>
              )}
              <div className="relative p-5 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`w-12 h-12 rounded-2xl flex flex-col items-center justify-center shrink-0 leading-none ${selected ? "bg-white/20" : "bg-primary/10 text-primary"}`}>
                      <span className="text-[10px] font-bold uppercase tracking-wider opacity-80">{getMonthName(m.month).slice(0, 3)}</span>
                      <span className="text-sm font-black mt-0.5">{String(m.year).slice(2)}</span>
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="text-lg font-black leading-tight">{getMonthName(m.month)} {m.year}</p>
                        {isActivePeriod && (
                          <span className={`text-[10px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider flex items-center gap-0.5 ${selected ? "bg-white/25 text-white" : "bg-accent/15 text-accent border border-accent/30"}`}>
                            <Star className="w-2.5 h-2.5 fill-current" /> Aktif
                          </span>
                        )}
                      </div>
                      <p className={`text-base font-bold ${selected ? "text-white/90" : "text-primary"}`}>{formatIDR(m.max_budget)}</p>
                    </div>
                  </div>
                  <div className="flex gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={iconBtn}
                      onClick={() => openDownloadModal(m)}
                      title="Download laporan bulan ini (PDF / Excel)"
                      aria-label={`Download laporan ${getMonthName(m.month)} ${m.year}`}
                    >
                      <Download className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={iconBtn}
                      aria-label={`Edit budget ${getMonthName(m.month)} ${m.year}`}
                      onClick={() => {
                        setEditingMonth(m);
                        setMonthDate(`${m.year}-${String(m.month).padStart(2, '0')}`);
                        const budget = Math.round(m.max_budget).toString();
                        setMaxBudget(budget);
                        setDisplayMaxBudget(toRupiah(budget));
                        setIsMonthModalOpen(true);
                      }}
                    >
                      <Pencil className="w-4 h-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className={selected ? iconBtn : "h-9 w-9 rounded-full bg-destructive/10 hover:bg-destructive/20 text-destructive"}
                      aria-label={`Hapus budget ${getMonthName(m.month)} ${m.year}`}
                      onClick={() => confirmDeleteMonth(m)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                </div>

                {selected ? (
                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold text-white/85">
                      <span>{categories.length} kategori</span>
                      <span>{Math.round(allocatedPct)}% budget teralokasi</span>
                    </div>
                    <div className="h-1.5 w-full bg-white/20 rounded-full overflow-hidden">
                      <div className="h-full bg-white rounded-full transition-all duration-500" style={{ width: `${allocatedPct}%` }} />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Ketuk untuk lihat kategori</p>
                )}
              </div>
            </Card>
            );
          })}
          {months.length === 0 && !loading && (
            <div className="col-span-full py-16 text-center text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl bg-muted/5 flex flex-col items-center gap-2 px-6">
              <CalendarDays className="w-10 h-10 opacity-20" />
              <p className="font-semibold text-foreground">Belum ada budget bulanan yang dibuat.</p>
              <p className="text-xs max-w-sm">Buat budget bulanan dulu, lalu tambah kategori, baru catat transaksi di halaman Transaksi.</p>
              <Button onClick={() => setIsMonthModalOpen(true)} className="mt-2 rounded-full px-6 h-10 font-bold">
                <Plus className="w-4 h-4 mr-1.5" /> Buat Budget Sekarang
              </Button>
            </div>
          )}
          {months.length > 0 && filteredMonths.length === 0 && !loading && (
            <div className="col-span-full py-12 text-center text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl bg-muted/5 flex flex-col items-center gap-2 px-6">
              <CalendarDays className="w-8 h-8 opacity-20" />
              <p className="font-semibold text-foreground">Belum ada budget di tahun {filterYear}.</p>
              <p className="text-xs max-w-sm">Ganti tahun di atas, atau buat budget baru.</p>
            </div>
          )}
        </div>

        {totalMonthPages > 1 && (
          <div className="flex items-center justify-center gap-4 pt-2">
            <Button
              variant="outline"
              size="icon"
              disabled={monthPage === 1}
              onClick={() => setMonthPage(p => p - 1)}
              className="rounded-xl border-primary/20 h-8 w-8"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-xs font-medium">
              Halaman {monthPage} dari {totalMonthPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              disabled={monthPage === totalMonthPages}
              onClick={() => setMonthPage(p => p + 1)}
              className="rounded-xl border-primary/20 h-8 w-8"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </section>

      {/* SECTION CATEGORY BUDGET */}
      <section className="space-y-6 border-t border-primary/10 pt-10">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold flex items-center gap-2">
              <LayoutGrid className="text-primary w-5 h-5" />
              Rincian Kategori
            </h2>
            {selectedMonthId && (
              <div className="flex flex-col gap-1">
                <p className={`text-xs font-bold ${remainingBudget < 0 ? 'text-red-400' : 'text-primary/80'}`}>
                  Sisa Budget Alokasi: {formatIDR(remainingBudget)}
                </p>
              </div>
            )}
          </div>
          
          {selectedMonthId && (
            <div className="flex items-center gap-2">
              <div className="relative flex-1 sm:w-64">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-primary/60" />
                <Input
                  placeholder="Cari kategori..."
                  value={searchCat}
                  onChange={(e) => { setSearchCat(e.target.value); setCatPage(1); }}
                  className="pl-9 bg-muted/20 border-primary/20 h-9"
                />
              </div>

              {categories.length === 0 && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={handleCopyPreviousMonth}
                  className="rounded-full px-4 h-9 border-primary/20 hover:bg-primary/10 text-primary flex items-center gap-1.5"
                  disabled={actionLoading}
                >
                  <CopyPlus className="w-4 h-4" />
                  <span className="hidden sm:inline">Copy Sebelumnya</span>
                </Button>
              )}

              <Dialog open={isCatModalOpen} onOpenChange={(val) => {
                setIsCatModalOpen(val);
                if (!val) resetCatForm();
              }}>
                <DialogTrigger asChild>
                  <Button size="sm" className="rounded-full px-5 h-9 font-semibold shadow-lg shadow-primary/20 bg-primary hover:bg-primary/80 text-primary-foreground">
                    <Plus className="w-4 h-4 mr-1" /> Kategori
                  </Button>
                </DialogTrigger>
                <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[90dvh] overflow-y-auto">
                  <DialogHeader>
                    <DialogTitle>{editingCat ? "Edit Kategori" : "Tambah Kategori"}</DialogTitle>
                  </DialogHeader>
                  <form onSubmit={handleSaveCategory} className="space-y-4 py-4">
                    <div className="space-y-2">
                      <Label className="text-muted-foreground">Nama Kategori</Label>
                      <Input 
                        value={catName} 
                        onChange={(e) => setCatName(e.target.value)} 
                        required 
                        placeholder="misal: Makan & Jajan"
                        className="bg-muted/50 border-primary/10 h-11 text-base"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-muted-foreground">Budget Maksimal Kategori</Label>
                      <Input 
                        type="text" 
                        inputMode="numeric"
                        value={displayCatBudget} 
                        onChange={(e) => handleBudgetChange(e, setCatBudget, setDisplayCatBudget)} 
                        required 
                        placeholder="Rp0"
                        className="bg-muted/50 border-primary/10 h-11 text-base"
                      />
                    </div>
                    <>
                      <div className="flex items-center space-x-2 pt-2">
                        <input
                          type="checkbox"
                          id="addToSavings"
                          checked={isAddToSavings}
                          onChange={(e) => setIsAddToSavings(e.target.checked)}
                          className="w-4 h-4 rounded border-primary text-primary focus:ring-primary accent-primary"
                        />
                        <Label htmlFor="addToSavings" className="text-sm font-medium leading-none cursor-pointer">
                          Masukkan ke dalam Savings?
                        </Label>
                      </div>
                      {isAddToSavings && (
                        <div className="space-y-2 pt-2 animate-in fade-in slide-in-from-top-1">
                          <Label className="text-muted-foreground">Pilih Tabungan (Savings Goal)</Label>
                          <Select
                            value={selectedSavingsGoalId}
                            onValueChange={setSelectedSavingsGoalId}
                          >
                            <SelectTrigger className="bg-muted/50 border-primary/10 h-11 text-base">
                              <SelectValue placeholder="Pilih target tabungan..." />
                            </SelectTrigger>
                            <SelectContent className="bg-card border-primary/20">
                              {savingsGoals.length > 0 ? (
                                savingsGoals.map(sg => (
                                  <SelectItem key={sg.id} value={sg.id.toString()}>
                                    {sg.name} ({formatIDR(sg.current_amount)})
                                  </SelectItem>
                                ))
                              ) : (
                                <div className="p-2 text-xs text-muted-foreground italic">
                                  Belum ada target tabungan yang dibuat.
                                </div>
                              )}
                            </SelectContent>
                          </Select>
                        </div>
                      )}
                      </>
                    <DialogFooter>
                      <Button type="submit" className="w-full h-11 font-bold" disabled={actionLoading}>
                        {actionLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                        Simpan Kategori
                      </Button>
                    </DialogFooter>
                  </form>
                </DialogContent>
              </Dialog>
            </div>
          )}
        </div>

        {!selectedMonthId ? (
          <div className="py-16 text-center text-muted-foreground bg-muted/10 rounded-3xl border border-primary/5 flex flex-col items-center gap-2 px-6">
             <div className="w-12 h-12 rounded-full bg-primary/5 flex items-center justify-center">
                <ChevronRight className="text-primary/30 w-6 h-6" />
             </div>
             <p className="font-semibold text-foreground">Pilih bulan di atas untuk mengelola kategori</p>
              <p className="text-xs max-w-sm">Ketuk salah satu kartu bulan untuk melihat & menambah kategorinya. Label "Aktif" menandai bulan periode berjalan (atur tanggal mulai periode di Setting).</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3">
            {paginatedCats.map((c) => (
              <div key={c.id} className="flex items-center justify-between p-4 bg-card/40 rounded-2xl border border-primary/10 group hover:shadow-lg hover:border-primary/40 transition-all">
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center group-hover:bg-primary/20 transition-colors">
                    <ChevronRight className="text-primary w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="font-bold text-foreground">{c.name}</p>
                      <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.5 rounded font-bold">
                        {activeMonth ? ((c.budget_amount / activeMonth.max_budget) * 100).toFixed(1) : 0}%
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-primary">{formatIDR(c.budget_amount)}</p>
                  </div>
                </div>
                <div className="flex gap-1 transition-opacity [@media(hover:hover)_and_(pointer:fine)]:opacity-0 [@media(hover:hover)_and_(pointer:fine)]:group-hover:opacity-100 focus-within:opacity-100">
                  <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full hover:bg-primary/10 text-primary" onClick={() => {
                    setEditingCat(c);
                    setCatName(c.name);
                    const budget = Math.round(c.budget_amount).toString();
                    setCatBudget(budget);
                    setDisplayCatBudget(toRupiah(budget));
                    setIsAddToSavings(false);
                    setSelectedSavingsGoalId("");
                    setIsCatModalOpen(true);
                  }}>
                    <Pencil className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full hover:bg-destructive/10 text-destructive" onClick={() => confirmDeleteCategory(c)}>
                    <Trash2 className="w-4 h-4" />
                  </Button>
                </div>
              </div>
            ))}
            {categories.length === 0 && (
              <div className="py-12 text-center text-muted-foreground border-2 border-dashed border-primary/10 rounded-3xl bg-muted/5 flex flex-col items-center gap-2 px-6">
                <p className="font-semibold text-foreground">Belum ada kategori untuk {activeMonth ? `${getMonthName(activeMonth.month)} ${activeMonth.year}` : "bulan ini"}</p>
                <p className="text-xs max-w-sm">Tambah manual atau salin dari bulan sebelumnya agar tidak input ulang. Setelah ada kategori, catat pengeluaran di halaman Transaksi.</p>
                <div className="flex flex-col sm:flex-row gap-2 mt-2">
                  <Button onClick={() => setIsCatModalOpen(true)} className="rounded-full px-5 h-10 font-bold">
                    <Plus className="w-4 h-4 mr-1" /> Tambah Kategori
                  </Button>
                  <Button variant="outline" onClick={handleCopyPreviousMonth} disabled={actionLoading} className="rounded-full px-5 h-10 border-primary/20 font-semibold">
                    <CopyPlus className="w-4 h-4 mr-1" /> Salin dari bulan sebelumnya
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {selectedMonthId && totalCatPages > 1 && (
          <div className="flex items-center justify-center gap-4 pt-2">
            <Button
              variant="outline"
              size="icon"
              disabled={catPage === 1}
              onClick={() => setCatPage(p => p - 1)}
              className="rounded-xl border-primary/20 h-8 w-8"
            >
              <ChevronLeft className="w-4 h-4" />
            </Button>
            <span className="text-xs font-medium">
              Halaman {catPage} dari {totalCatPages}
            </span>
            <Button
              variant="outline"
              size="icon"
              disabled={catPage === totalCatPages}
              onClick={() => setCatPage(p => p + 1)}
              className="rounded-xl border-primary/20 h-8 w-8"
            >
              <ChevronRight className="w-4 h-4" />
            </Button>
          </div>
        )}
      </section>

      {/* DELETE CONFIRMATION DIALOG */}
      <AlertDialog 
        open={isDeleteDialogOpen}
        onOpenChange={(val) => { setIsDeleteDialogOpen(val); if (!val) setDeleteImpact(null); }}
        title={deleteType === "month" ? "Hapus Budget Bulanan?" : "Hapus Kategori?"}
        description={
          deleteImpact?.loading
            ? "Menghitung dampak penghapusan..."
            : deleteType === "month"
              ? (
                <span>
                  {`Bulan ${itemToDelete ? `${getMonthName(itemToDelete.month)} ${itemToDelete.year}` : ''} berisi `}
                  <b>{deleteImpact ? `${deleteImpact.catCount ?? "-"} kategori` : "beberapa kategori"}</b>
                  {` dan `}
                  <b>{deleteImpact ? `${deleteImpact.txCount ?? "-"} transaksi` : "beberapa transaksi"}</b>
                  {` yang akan ikut terhapus permanen.`}
                  {deleteImpact?.savingsLinked > 0 && (
                    <span className="block mt-2 text-amber-600 dark:text-amber-400 font-semibold">
                      {deleteImpact.savingsLinked} transaksi di antaranya terhubung ke tabungan — saldo tabungan terkait akan berkurang otomatis.
                    </span>
                  )}
                </span>
              )
              : (
                <span>
                  {`Kategori "${itemToDelete?.name}"`}
                  {deleteImpact && ` berisi ${deleteImpact.txCount} transaksi`}
                  {` akan dihapus permanen beserta seluruh transaksinya.`}
                  {deleteImpact?.savingsLinked > 0 && (
                    <span className="block mt-2 text-amber-600 dark:text-amber-400 font-semibold">
                      {deleteImpact.savingsLinked} transaksi terhubung ke tabungan — saldo tabungan terkait akan berkurang otomatis.
                    </span>
                  )}
                  {deleteImpact && deleteImpact.txCount === 0 && (
                    <span className="block mt-1">Kategori ini belum memiliki transaksi, aman untuk dihapus.</span>
                  )}
                </span>
              )
        }
        onConfirm={handleDeleteItem}
        loading={actionLoading || deleteImpact?.loading}
      />

      {/* DOWNLOAD REPORT DIALOG */}
      <Dialog open={isDownloadModalOpen} onOpenChange={(val) => { setIsDownloadModalOpen(val); if (!val) setDownloadMonth(null); }}>
        <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5 text-primary" />
              Download Laporan
            </DialogTitle>
            <p className="text-xs text-muted-foreground pt-1">
              {downloadMonth ? `${getMonthName(downloadMonth.month)} ${downloadMonth.year} — ${formatIDR(downloadMonth.max_budget)}` : ""}
            </p>
          </DialogHeader>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 py-4">
            <Button
              variant="outline"
              onClick={handleDownloadPdf}
              disabled={downloading !== null}
              className="h-auto py-4 rounded-2xl border-primary/20 hover:bg-primary/10 flex flex-col items-center gap-1.5"
            >
              {downloading === 'pdf' ? <Loader2 className="w-6 h-6 animate-spin text-primary" /> : <FileText className="w-6 h-6 text-red-500" />}
              <span className="font-bold">Download PDF</span>
              <span className="text-[11px] text-muted-foreground font-normal">E-Statement siap cetak</span>
            </Button>
            <Button
              variant="outline"
              onClick={handleDownloadExcel}
              disabled={downloading !== null}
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
