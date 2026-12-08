"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ImageUp, Loader2, Plus, Trash2, RotateCcw, ScanLine, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { parseScan } from "@/lib/scanParser";
import { todayLocal } from "@/lib/utils";
import { api } from "@/lib/api";

const formatIDR = (amount) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(amount || 0);

let rowSeq = 0;
const newRow = (name = "", amount = 0, category_id = "") => ({
  id: ++rowSeq,
  name,
  amount: amount ? String(amount) : "",
  category_id,
});

// Perkecil/perbesar foto, ubah ke abu-abu & naikkan kontras agar OCR lebih akurat
async function preprocessImage(file) {
  const bitmap = await createImageBitmap(file);
  const targetWidth = Math.min(Math.max(bitmap.width, 1000), 1800);
  const scale = targetWidth / bitmap.width;
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  let min = 255;
  let max = 0;
  for (let i = 0; i < d.length; i += 4) {
    const g = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    d[i] = g;
    if (g < min) min = g;
    if (g > max) max = g;
  }
  const range = Math.max(max - min, 1);
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += d[i];
  const isDark = sum / (d.length / 4) < 110; // rata-rata kecerahan rendah = screenshot mode gelap
  for (let i = 0; i < d.length; i += 4) {
    let v = ((d[i] - min) / range) * 255; // contrast stretch
    if (isDark) v = 255 - v;
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  return canvas;
}

export function ScanReceiptDialog({ open, onOpenChange, categories: allCategories = [], wallets = [], defaultWalletId = null, onSaved }) {
  const cameraInputRef = useRef(null);
  const galleryInputRef = useRef(null);

  const [step, setStep] = useState("pick"); // pick | scanning | review
  const [progress, setProgress] = useState(0);
  const [progressLabel, setProgressLabel] = useState("");
  const [previewUrl, setPreviewUrl] = useState(null);
  const [rows, setRows] = useState([]);
  const [date, setDate] = useState(todayLocal());
  const [allCategory, setAllCategory] = useState("");
  const [isReimbursed, setIsReimbursed] = useState(false);
  const [receiptTotal, setReceiptTotal] = useState(null);
  const [store, setStore] = useState(null);
  const [scanKind, setScanKind] = useState("shopping"); // "shopping" | "transfer"
  const [txType, setTxType] = useState("expense");
  const [walletId, setWalletId] = useState("none");
  // Kategori permanen sesuai tipe (pengeluaran / pemasukan)
  const categories = allCategories.filter((c) => c.type === txType && !c.archived);
  const [currency, setCurrency] = useState("IDR");
  const [saving, setSaving] = useState(false);

  const reset = () => {
    setStep("pick");
    setProgress(0);
    setRows([]);
    setDate(todayLocal());
    setAllCategory("");
    setIsReimbursed(false);
    setWalletId(defaultWalletId ? String(defaultWalletId) : "none");
    setReceiptTotal(null);
    setStore(null);
    setScanKind("shopping");
    setTxType("expense");
    setCurrency("IDR");
    setPreviewUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return null;
    });
  };

  useEffect(() => {
    if (!open) reset();
  }, [open]);

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // supaya file yang sama bisa dipilih ulang
    if (!file) return;

    setPreviewUrl((url) => {
      if (url) URL.revokeObjectURL(url);
      return URL.createObjectURL(file);
    });
    setStep("scanning");
    setProgress(0);
    setProgressLabel("Menyiapkan gambar...");

    let worker;
    try {
      const canvas = await preprocessImage(file);
      setProgressLabel("Memuat pembaca teks (pertama kali agak lama)...");
      // Diimpor saat dibutuhkan saja agar tidak membebani halaman
      const { createWorker } = await import("tesseract.js");
      worker = await createWorker("ind", 1, {
        logger: (m) => {
          if (m.status === "recognizing text") {
            setProgressLabel("Membaca nota...");
            setProgress(m.progress);
          }
        },
      });
      await worker.setParameters({
        tessedit_pageseg_mode: "4", // satu kolom teks dengan ukuran beragam (cocok untuk struk)
        preserve_interword_spaces: "1",
      });
      const { data } = await worker.recognize(canvas);
      const result = parseScan(data.text);

      setStore(result.store);
      setReceiptTotal(result.total);
      setScanKind(result.kind);
      setTxType(result.type || "expense");
      setCurrency(result.currency || "IDR");
      if (result.date) setDate(result.date);
      setRows(
        result.items.length > 0
          ? result.items.map((it) => newRow(it.name, it.amount, allCategory))
          : [newRow("", 0, allCategory)]
      );
      if (result.items.length === 0) {
        toast.error("Tidak ada nominal yang terbaca. Coba gambar yang lebih jelas, atau isi manual.");
      } else if (result.kind === "transfer") {
        toast.success("Bukti transfer terbaca, silakan dicek");
      } else {
        toast.success(`${result.items.length} item terbaca, silakan dicek`);
      }
      setStep("review");
    } catch (err) {
      console.error(err);
      toast.error("Gagal membaca nota. Periksa koneksi internet (saat pertama kali) lalu coba lagi.");
      setStep("pick");
    } finally {
      await worker?.terminate();
    }
  };

  const updateRow = (id, patch) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const removeRow = (id) => setRows((rs) => rs.filter((r) => r.id !== id));
  const addRow = () => setRows((rs) => [...rs, newRow("", 0, allCategory)]);

  const applyCategoryToAll = (val) => {
    setAllCategory(val);
    setRows((rs) => rs.map((r) => ({ ...r, category_id: val })));
  };

  const itemsTotal = rows.reduce((acc, r) => acc + (parseInt(r.amount, 10) || 0), 0);
  const totalMismatch = receiptTotal != null && itemsTotal !== receiptTotal;

  const handleSubmit = async () => {
    if (!date) return toast.error("Pilih tanggal transaksi");
    if (rows.length === 0) return toast.error("Belum ada item");
    const invalid = rows.find((r) => !(parseInt(r.amount, 10) > 0) || !r.category_id);
    if (invalid) return toast.error("Setiap item wajib punya nominal dan kategori");

    setSaving(true);
    try {
      const data = await api("/transactions/bulk", {
        method: "POST",
        body: {
          transaction_date: date,
          is_talangan: txType === "expense" && isReimbursed,
          type: txType,
          wallet_id: walletId === "none" ? null : Number(walletId),
          items: rows.map((r) => ({
            note: r.name.trim() || "Tanpa Catatan",
            amount: parseInt(r.amount, 10),
            category_id: Number(r.category_id),
          })),
        },
      });
      toast.success(data.message || "Transaksi berhasil dicatat");
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      toast.error(err.message || "Gagal menyimpan transaksi");
    } finally {
      setSaving(false);
    }
  };

  const categorySelect = (value, onChange, placeholder, className = "") => (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className={`bg-muted/50 border-primary/10 h-10 ${className}`}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent className="bg-card border-primary/20 z-[100]">
        {categories.map((c) => (
          <SelectItem key={c.id} value={c.id.toString()}>{c.name}</SelectItem>
        ))}
        {categories.length === 0 && (
          <div className="p-2 text-xs text-muted-foreground italic">Belum ada kategori {txType === "income" ? "pemasukan" : "pengeluaran"}</div>
        )}
      </SelectContent>
    </Select>
  );

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && step !== "scanning" && onOpenChange(v)}>
      <DialogContent className="bg-card border-primary/20 text-card-foreground max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="w-5 h-5 text-primary-ink" /> Scan Nota / Bukti Transfer
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Foto struk belanja atau screenshot bukti transfer m-banking / e-wallet, cek hasilnya, lalu simpan. Periodenya mengikuti tanggal transaksi.
          </DialogDescription>
        </DialogHeader>

        <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleFile} />
        <input ref={galleryInputRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />

        {step === "pick" && (
          <div className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Button
                variant="outline"
                onClick={() => cameraInputRef.current?.click()}
                className="h-auto py-6 rounded-2xl border-primary/20 hover:bg-primary/10 flex flex-col items-center gap-2"
              >
                <Camera className="w-7 h-7 text-primary-ink" />
                <span className="font-bold">Ambil Foto</span>
              </Button>
              <Button
                variant="outline"
                onClick={() => galleryInputRef.current?.click()}
                className="h-auto py-6 rounded-2xl border-primary/20 hover:bg-primary/10 flex flex-col items-center gap-2"
              >
                <ImageUp className="w-7 h-7 text-primary-ink" />
                <span className="font-bold">Pilih dari Galeri</span>
              </Button>
            </div>
            <ul className="text-xs text-muted-foreground space-y-1 list-disc pl-5">
              <li><b>Struk belanja:</b> letakkan di permukaan datar, lurus, dan terang; pastikan sampai baris TOTAL masuk foto.</li>
              <li><b>Bukti transfer / pembayaran</b> (BRImo, BCA, Jenius, OCTO, ShopeePay, dll): pilih screenshot-nya dari galeri.</li>
              <li>Hasil baca otomatis bisa saja keliru — cek lagi sebelum disimpan.</li>
            </ul>
          </div>
        )}

        {step === "scanning" && (
          <div className="py-10 flex flex-col items-center gap-4">
            {previewUrl && <img src={previewUrl} alt="Nota" className="max-h-40 rounded-xl border border-primary/10 object-contain" />}
            <Loader2 className="w-8 h-8 text-primary-ink animate-spin" />
            <p className="text-sm font-medium">{progressLabel}</p>
            <div className="w-full max-w-xs h-2 bg-primary/10 rounded-full overflow-hidden">
              <div className="h-full bg-primary transition-all" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>
        )}

        {step === "review" && (
          <div className="space-y-4 py-2">
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <span className={`px-2 py-1 rounded-full font-bold ${scanKind === "transfer" ? "bg-accent/15 text-accent" : "bg-primary/10 text-primary-ink"}`}>
                {scanKind === "transfer" ? "Bukti transfer / pembayaran" : "Struk belanja"}
              </span>
              {store && <span className="text-muted-foreground">{scanKind === "transfer" ? "dari" : "Toko:"} <b className="text-foreground">{store}</b></span>}
            </div>

            {currency !== "IDR" && (
              <p className="flex items-start gap-1.5 text-xs p-2.5 rounded-xl bg-amber-500/10 text-amber-700 dark:text-amber-400">
                <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                Nominal di gambar memakai {currency}, bukan Rupiah. Ubah nominalnya ke Rupiah dulu sebelum disimpan.
              </p>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-muted-foreground text-xs">Tanggal</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="bg-muted/50 border-primary/10 h-10 text-base" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-muted-foreground text-xs">Tipe</Label>
                <Select
                  value={txType}
                  onValueChange={(v) => {
                    // kategori pemasukan & pengeluaran berbeda -> kosongkan pilihan kategori
                    setTxType(v);
                    setAllCategory("");
                    setRows((rs) => rs.map((r) => ({ ...r, category_id: "" })));
                  }}
                >
                  <SelectTrigger className="bg-muted/50 border-primary/10 h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-primary/20 z-[100]">
                    <SelectItem value="expense">Pengeluaran</SelectItem>
                    <SelectItem value="income">Pemasukan</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-muted-foreground text-xs">Kategori semua item</Label>
                {categorySelect(allCategory, applyCategoryToAll, "Pilih kategori")}
              </div>
              <div className="space-y-1.5">
                <Label className="text-muted-foreground text-xs">Dompet</Label>
                <Select value={walletId} onValueChange={setWalletId}>
                  <SelectTrigger className="bg-muted/50 border-primary/10 h-10">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-card border-primary/20 z-[100]">
                    <SelectItem value="none">Tidak dicatat</SelectItem>
                    {wallets.filter((w) => !w.archived).map((w) => (
                      <SelectItem key={w.id} value={String(w.id)}>{w.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              {rows.map((r, idx) => (
                <div key={r.id} className="p-3 rounded-xl border border-primary/10 bg-primary/5 space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] font-bold text-muted-foreground w-5 shrink-0">{idx + 1}.</span>
                    <Input
                      value={r.name}
                      onChange={(e) => updateRow(r.id, { name: e.target.value })}
                      placeholder="Nama item"
                      className="bg-background/60 border-primary/10 h-10 text-base"
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Hapus item"
                      onClick={() => removeRow(r.id)}
                      className="h-9 w-9 shrink-0 rounded-full hover:bg-destructive/10 text-destructive"
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 pl-7 pr-11">
                    <Input
                      type="text"
                      inputMode="numeric"
                      value={r.amount ? formatIDR(parseInt(r.amount, 10)) : ""}
                      onChange={(e) => updateRow(r.id, { amount: e.target.value.replace(/\D/g, "") })}
                      placeholder="Rp0"
                      className="bg-background/60 border-primary/10 h-10 font-bold text-primary-ink text-base"
                    />
                    {categorySelect(r.category_id, (val) => updateRow(r.id, { category_id: val }), "Kategori", "bg-background/60")}
                  </div>
                </div>
              ))}
              <Button variant="outline" onClick={addRow} className="w-full h-10 rounded-xl border-dashed border-primary/30 text-primary-ink hover:bg-primary/10">
                <Plus className="w-4 h-4 mr-1" /> Tambah item
              </Button>
            </div>

            {txType === "expense" && <div className="flex items-center space-x-3 p-3 bg-primary/5 rounded-xl border border-primary/10">
              <input
                type="checkbox"
                id="scan_is_reimbursed"
                checked={isReimbursed}
                onChange={(e) => setIsReimbursed(e.target.checked)}
                className="w-5 h-5 rounded border-primary/20"
              />
              <Label htmlFor="scan_is_reimbursed" className="cursor-pointer font-medium">Tandai semua sebagai talangan (masuk Piutang)</Label>
            </div>}

            <div className="p-3 rounded-xl border border-primary/10 space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Jumlah {rows.length} item</span>
                <span className="font-black">{formatIDR(itemsTotal)}</span>
              </div>
              {receiptTotal != null && (
                <div className="flex justify-between text-xs">
                  <span className="text-muted-foreground">Total tertulis di nota</span>
                  <span className="font-semibold">{formatIDR(receiptTotal)}</span>
                </div>
              )}
              {totalMismatch && (
                <p className="flex items-start gap-1.5 text-xs text-amber-700 dark:text-amber-400 pt-1">
                  <TriangleAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  Jumlah item berbeda {formatIDR(Math.abs(receiptTotal - itemsTotal))} dari total nota. Mungkin ada item yang terlewat atau salah baca.
                </p>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2">
              <Button variant="outline" onClick={reset} disabled={saving} className="h-11 rounded-xl border-primary/20">
                <RotateCcw className="w-4 h-4 mr-1" /> Scan ulang
              </Button>
              <Button onClick={handleSubmit} disabled={saving || rows.length === 0} className="flex-1 h-11 font-bold rounded-xl">
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Simpan {rows.length} transaksi
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
