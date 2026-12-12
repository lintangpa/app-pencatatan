"use client";

// Halaman reset password khusus admin (pemilik server).
// Tidak ditautkan dari mana pun; hanya bisa dipakai dengan kode reset (RESET_SECRET di backend/.env).
import { useState, useEffect } from "react";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { ShieldCheck } from "lucide-react";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export default function AdminResetPasswordPage() {
  const [username, setUsername] = useState("");
  const [resetKey, setResetKey] = useState("");
  const [result, setResult] = useState(null); // { username, tempPassword }
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "auto";
    };
  }, []);

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setResult(null);

    try {
      const res = await fetch(`${API_URL}/users/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), reset_key: resetKey }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setResult({ username: username.trim(), tempPassword: data.temp_password });
        toast.success("Password berhasil direset");
      } else {
        toast.error(data.message || "Gagal mereset password");
      }
    } catch (err) {
      toast.error("Terjadi kesalahan koneksi ke server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-screen w-full items-center justify-center p-4 overflow-y-auto fixed inset-0">
      <Card className="w-full max-w-sm border-primary/20 bg-card/50 backdrop-blur-sm">
        <CardHeader className="space-y-1">
          <div className="flex justify-center mb-2">
            <div className="w-12 h-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <ShieldCheck className="w-6 h-6 text-primary-ink" />
            </div>
          </div>
          <CardTitle className="text-2xl font-bold text-center">Reset Password User</CardTitle>
          <CardDescription className="text-center">
            Khusus admin. Masukkan username user yang lupa password dan kode reset.
          </CardDescription>
        </CardHeader>
        <form onSubmit={handleResetPassword}>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="username">Username user</Label>
              <Input
                id="username"
                type="text"
                autoComplete="off"
                autoCapitalize="none"
                placeholder="Username yang akan direset"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                required
                className="bg-background/50"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="resetKey">Kode Reset</Label>
              <Input
                id="resetKey"
                type="password"
                autoComplete="off"
                placeholder="RESET_SECRET di backend/.env"
                value={resetKey}
                onChange={(e) => setResetKey(e.target.value)}
                required
                className="bg-background/50 [&::-ms-reveal]:hidden"
              />
            </div>
            {result && (
              <div className="p-3 rounded-xl border border-primary/20 bg-primary/5 text-sm space-y-1">
                <p className="text-muted-foreground">
                  Password sementara untuk <b className="text-foreground">{result.username}</b>:
                </p>
                <p className="font-mono font-bold text-base select-all break-all">{result.tempPassword}</p>
                <p className="text-xs text-muted-foreground">
                  Kirim ke user, minta login lalu segera ganti password di menu Setting.
                </p>
              </div>
            )}
          </CardContent>
          <CardFooter className="flex flex-col space-y-4">
            <Button type="submit" className="w-full font-bold" disabled={loading}>
              {loading ? "Memproses..." : "Reset Password"}
            </Button>
            <Link href="/" className="text-sm text-primary-ink hover:underline font-medium">
              Kembali
            </Link>
          </CardFooter>
        </form>
      </Card>
    </div>
  );
}
