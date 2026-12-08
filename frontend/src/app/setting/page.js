"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getPeriodStartDay, savePeriodStartDay, activePeriodMonth } from "@/lib/utils";

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

const periodLabel = (ym) => {
  const [y, m] = ym.split("-");
  return `${MONTH_NAMES[parseInt(m, 10) - 1]} ${y}`;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export default function SettingPage() {
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [startDay, setStartDay] = useState("1");
  const [activeYm, setActiveYm] = useState("");
  const router = useRouter();

  useEffect(() => {
    setStartDay(String(getPeriodStartDay()));
    setActiveYm(activePeriodMonth());
  }, []);

  const handleStartDayChange = async (val) => {
    const prev = startDay;
    setStartDay(val);
    try {
      await savePeriodStartDay(val);
      setActiveYm(activePeriodMonth());
      toast.success(val === "1" ? "Periode mengikuti bulan kalender" : `Periode budget dimulai tiap tanggal ${val}`);
    } catch (err) {
      setStartDay(prev);
      toast.error(err.message || "Gagal menyimpan pengaturan periode");
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    
    if (newPassword !== confirmPassword) {
      toast.error("Konfirmasi password baru tidak cocok");
      return;
    }

    setLoading(true);

    try {
      const token = localStorage.getItem("token");
      const res = await fetch(`${API_URL}/users/change-password`, {
        method: "PUT",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": token
        },
        body: JSON.stringify({ oldPassword, newPassword }),
      });

      const data = await res.json();

      if (res.ok) {
        toast.success("Password berhasil diubah");
        setOldPassword("");
        setNewPassword("");
        setConfirmPassword("");
      } else {
        toast.error(data.message || "Gagal mengubah password");
      }
    } catch (err) {
      toast.error("Terjadi kesalahan koneksi ke server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container mx-auto p-4 max-w-2xl">
      <h1 className="text-3xl font-bold mb-6 text-primary">Pengaturan</h1>

      <Card className="border-primary/20 bg-card/50 mb-6">
        <CardHeader>
          <CardTitle>Periode Budget</CardTitle>
          <CardDescription>
            Atur tanggal mulai periode, misalnya tanggal gajian. Mulai tanggal itu, Dashboard & Transaksi
            otomatis memakai budget bulan berikutnya.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <Label>Tanggal mulai periode</Label>
            <Select value={startDay} onValueChange={handleStartDayChange}>
              <SelectTrigger className="bg-background/50 h-11 w-full sm:w-64">
                <SelectValue placeholder="Pilih tanggal" />
              </SelectTrigger>
              <SelectContent className="bg-card border-primary/20 max-h-72">
                <SelectItem value="1">Tanggal 1 (bulan kalender)</SelectItem>
                {Array.from({ length: 27 }, (_, i) => i + 2).map((d) => (
                  <SelectItem key={d} value={String(d)}>Tanggal {d}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {activeYm && (
            <p className="text-xs text-muted-foreground">
              Periode aktif hari ini: <b className="text-accent">{periodLabel(activeYm)}</b>
              {startDay !== "1" && <> (tanggal {startDay} bulan lalu s/d tanggal {Number(startDay) - 1} bulan ini)</>}
            </p>
          )}
        </CardContent>
      </Card>
      
      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle>Ubah Password</CardTitle>
          <CardDescription>
            Pastikan password baru Anda kuat dan mudah diingat.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleChangePassword}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="oldPassword">Password Lama</Label>
              <Input
                id="oldPassword"
                type="password"
                placeholder="Masukkan password lama"
                value={oldPassword}
                onChange={(e) => setOldPassword(e.target.value)}
                required
                className="bg-background/50"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="newPassword">Password Baru</Label>
              <Input
                id="newPassword"
                type="password"
                placeholder="Masukkan password baru"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
                className="bg-background/50"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Konfirmasi Password Baru</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Ulangi password baru"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                className="bg-background/50"
              />
            </div>
          </CardContent>
          <CardFooter>
            <Button type="submit" className="w-full font-bold" disabled={loading}>
              {loading ? "Memproses..." : "Simpan Perubahan"}
            </Button>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
