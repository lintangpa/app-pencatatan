"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Eye, EyeOff, User, Lock, Loader2 } from "lucide-react";
import { AuthShell, authInputClass, authButtonClass } from "@/components/AuthShell";
import { greeting } from "@/lib/assistant";
import { applyServerPeriodStartDay } from "@/lib/utils";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export default function LoginPage() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordFocused, setPasswordFocused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [hello, setHello] = useState("Halo");
  const router = useRouter();

  useEffect(() => {
    setHello(greeting().text);
  }, []);

  // Ekspresi Kalin mengikuti apa yang sedang terjadi di form
  const mood = loading
    ? "amazed"
    : failed
      ? "worried"
      : passwordFocused && !showPassword
        ? "shy" // tutup mata saat password diketik
        : username
          ? "happy"
          : "neutral";

  const bubble = loading
    ? "Sebentar ya, lagi kucek..."
    : failed
      ? "Hmm, username atau password-nya belum cocok."
      : passwordFocused && !showPassword
        ? "Tenang, aku nggak ngintip kok 🙈"
        : `${hello}! Masuk dulu yuk.`;

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setFailed(false);

    try {
      const res = await fetch(`${API_URL}/users/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });

      const data = await res.json();

      if (res.ok) {
        localStorage.setItem("token", data.token);
        applyServerPeriodStartDay(data.period_start_day);
        router.push("/");
      } else {
        setFailed(true);
        toast.error(data.message || "Login gagal");
      }
    } catch (err) {
      setFailed(true);
      toast.error("Terjadi kesalahan koneksi ke server");
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Masuk"
      subtitle="Lanjutkan catatan keuanganmu."
      mood={mood}
      bubble={bubble}
      footer={
        <>
          Belum punya akun?{" "}
          <Link href="/register" className="text-primary-ink hover:underline font-semibold">
            Daftar di sini
          </Link>
        </>
      }
    >
      <form onSubmit={handleLogin} className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="username">Username</Label>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              placeholder="Masukkan username"
              value={username}
              onChange={(e) => { setUsername(e.target.value); setFailed(false); }}
              required
              className={authInputClass}
            />
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link href="/forgot-password" className="text-xs text-primary-ink hover:underline font-medium">
              Lupa password?
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              id="password"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              placeholder="Masukkan password"
              value={password}
              onChange={(e) => { setPassword(e.target.value); setFailed(false); }}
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
        </div>

        <Button type="submit" disabled={loading} className={authButtonClass}>
          {loading && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
          {loading ? "Memproses..." : "Masuk"}
        </Button>
      </form>
    </AuthShell>
  );
}
