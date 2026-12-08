"use client";

// Halaman info: reset password dilakukan oleh admin (form reset ada di /admin/reset).
import { useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Mail, MessageCircle, User, Copy, Check } from "lucide-react";
import { AuthShell, authInputClass, authButtonClass } from "@/components/AuthShell";

// Kontak admin, diatur di frontend/.env.local:
//   NEXT_PUBLIC_ADMIN_EMAIL=alamat@email.com
//   NEXT_PUBLIC_ADMIN_WHATSAPP=6281234567890   (opsional, format internasional tanpa +)
const ADMIN_EMAIL = (process.env.NEXT_PUBLIC_ADMIN_EMAIL || "").trim();
const ADMIN_WHATSAPP = (process.env.NEXT_PUBLIC_ADMIN_WHATSAPP || "").replace(/\D/g, "");

export default function ForgotPasswordPage() {
  const [username, setUsername] = useState("");
  const [copied, setCopied] = useState(false);

  const subject = "Reset password HaloKalin";
  const body = `Halo admin,\n\nSaya lupa password akun HaloKalin.\nUsername saya: ${username.trim() || "(isi username)"}\n\nTerima kasih.`;
  const mailLink = ADMIN_EMAIL
    ? `mailto:${ADMIN_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : null;
  const waLink = ADMIN_WHATSAPP
    ? `https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(`Halo admin, saya lupa password akun HaloKalin. Username saya: ${username.trim()}`)}`
    : null;

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(ADMIN_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard tidak tersedia
    }
  };

  return (
    <AuthShell
      title="Lupa Password"
      subtitle="Password direset oleh admin demi keamanan akunmu."
      mood={username ? "happy" : "worried"}
      bubble={username ? "Oke, tinggal kirim ke admin ya!" : "Waduh, lupa password? Tenang, admin bisa bantu."}
      brandTitle="Akunmu tetap aman."
      brandText="Reset password selalu lewat admin, jadi tidak ada yang bisa mengambil alih akunmu."
      footer={
        <>
          Ingat password?{" "}
          <Link href="/login" className="text-primary-ink hover:underline font-semibold">
            Masuk di sini
          </Link>
        </>
      }
    >
      <div className="space-y-5">
        <ol className="text-sm text-muted-foreground space-y-2 list-decimal pl-5">
          <li>Kirim <b className="text-foreground">username</b> kamu ke admin.</li>
          <li>Admin akan membalas dengan <b className="text-foreground">password sementara</b>.</li>
          <li>Masuk dengan password itu, lalu segera ganti di menu <b className="text-foreground">Setting</b>.</li>
        </ol>

        <div className="space-y-2">
          <Label htmlFor="username">Username kamu</Label>
          <div className="relative">
            <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              id="username"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              placeholder="Supaya langsung terisi di pesan"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className={authInputClass}
            />
          </div>
        </div>

        {mailLink && (
          <div className="space-y-2">
            <a href={mailLink} className="block">
              <Button type="button" className={authButtonClass}>
                <Mail className="w-4 h-4 mr-2" /> Kirim Email ke Admin
              </Button>
            </a>
            <div className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <span>{ADMIN_EMAIL}</span>
              <button
                type="button"
                onClick={copyEmail}
                aria-label="Salin alamat email admin"
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-muted text-primary-ink font-semibold"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? "Tersalin" : "Salin"}
              </button>
            </div>
          </div>
        )}

        {waLink && (
          <a href={waLink} target="_blank" rel="noopener noreferrer" className="block">
            <Button type="button" variant="outline" className="w-full h-12 rounded-xl font-semibold border-primary/30">
              <MessageCircle className="w-4 h-4 mr-2" /> Hubungi via WhatsApp
            </Button>
          </a>
        )}

        {!mailLink && !waLink && (
          <p className="text-sm text-center p-3 rounded-xl bg-muted text-muted-foreground">
            Hubungi admin aplikasi ini untuk mereset password.
          </p>
        )}
      </div>
    </AuthShell>
  );
}
