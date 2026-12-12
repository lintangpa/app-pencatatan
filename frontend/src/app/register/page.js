"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, User, Lock, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { AuthShell, authInputClass, authButtonClass } from "@/components/AuthShell";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export default function RegisterPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [failed, setFailed] = useState(false);
  const router = useRouter();

  const mismatch = confirmPassword.length > 0 && confirmPassword !== password;
  const tooShort = password.length > 0 && password.length < 6;

  const mood = done
    ? "celebrate"
    : loading
      ? "amazed"
      : failed || mismatch
        ? "worried"
        : passwordFocused && !showPassword
          ? "shy"
          : username
            ? "happy"
            : "neutral";

  const bubble = done
    ? "Yeay, akunmu sudah jadi! 🎉"
    : loading
      ? "Lagi kusiapkan akunmu..."
      : failed
        ? "Username itu sepertinya sudah dipakai. Coba yang lain ya."
        : mismatch
          ? "Konfirmasi password-nya belum sama nih."
          : passwordFocused && !showPassword
            ? "Aku tutup mata dulu ya 🙈"
            : "Halo! Aku Kalin. Yuk bikin akun dulu.";

  const handleRegister = async (e) => {
    e.preventDefault();
    if (tooShort) return toast.error("Password minimal 6 karakter");
    if (password !== confirmPassword) return toast.error("Konfirmasi password tidak sama");

    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`${API_URL}/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok) {
        setDone(true);
        toast.success("Registrasi berhasil!", { description: "Silakan masuk dengan akun baru Anda." });
        setTimeout(() => router.push("/login"), 1500);
      } else {
        setFailed(true);
        toast.error(data.message || "Registrasi gagal");
      }
    } catch (err) {
      setFailed(true);
      toast.error("Terjadi kesalahan koneksi ke server");
    } finally {
      setLoading(false);
    }
  };

  const passwordInput = (id, value, setValue, placeholder, autoComplete) => (
    <div className="relative">
      <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
      <Input
        id={id}
        type={showPassword ? "text" : "password"}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        onChange={(e) => { setValue(e.target.value); setFailed(false); }}
        onFocus={() => setPasswordFocused(true)}
        onBlur={() => setPasswordFocused(false)}
        required
        className={`${authInputClass} pr-11 [&::-ms-reveal]:hidden`}
      />
      <button
        type="button"
        aria-label={showPassword ? "Sembunyikan password" : "Tampilkan password"}
        className="absolute right-2 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShowPassword(!showPassword)}
      >
        {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );

  return (
    <AuthShell
      title="Daftar Akun"
      subtitle="Buat akun baru untuk mulai mencatat keuangan."
      mood={mood}
      bubble={bubble}
      brandTitle="Mulai rapikan keuanganmu."
      brandText="Gratis, ringan, dan ditemani Kalin setiap hari."
      footer={
        <>
          Sudah punya akun?{" "}
          <Link href="/login" className="text-primary-ink hover:underline font-semibold">
            Masuk di sini
          </Link>
        </>
      }
    >
      <form onSubmit={handleRegister} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="username">Username</Label>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              placeholder="Pilih username"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setFailed(false); }}
              required
              className={authInputClass}
            />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="password">Password</Label>
          {passwordInput("password", password, setPassword, "Minimal 6 karakter", "new-password")}
          {tooShort && <p className="text-xs text-amber-700 dark:text-amber-400">Password minimal 6 karakter.</p>}
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirmPassword">Konfirmasi Password</Label>
          {passwordInput("confirmPassword", confirmPassword, setConfirmPassword, "Ulangi password", "new-password")}
          {confirmPassword.length > 0 && (
            <p className={`text-xs flex items-center gap-1 ${mismatch ? "text-destructive" : "text-primary-ink"}`}>
              {mismatch ? <XCircle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
              {mismatch ? "Password belum sama" : "Password cocok"}
            </p>
          )}
        </div>

        <Button type="submit" disabled={loading || done} className={authButtonClass}>
          {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {loading ? "Mendaftar..." : "Daftar"}
        </Button>
      </form>
    </AuthShell>
  );
}
