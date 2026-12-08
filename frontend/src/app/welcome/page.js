"use client";

// Landing page HaloKalin (pengunjung yang belum login).
// Gambar produk = tampilan aplikasi asli yang ditulis ulang sebagai HTML (bukan screenshot), dengan data contoh.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useTheme } from "next-themes";
import {
  ArrowRight, CalendarClock, Check, ChevronDown, Moon, PiggyBank, ScanLine, Send, Sun, User, Users, Wallet,
} from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { CategoryIcon } from "@/components/CategoryIcon";
import { cn } from "@/lib/utils";

export default function WelcomePage() {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  return (
    <div className="-mt-16 text-foreground">
      {/* HEADER */}
      <header className="fixed top-0 inset-x-0 z-50 bg-background/90 backdrop-blur-sm border-b border-primary/10">
        <div className="max-w-6xl mx-auto h-16 px-5 md:px-8 flex items-center justify-between gap-3">
          <Link href="/welcome" className="flex items-center gap-2 font-bold text-xl min-h-11">
            <img src="/hk.png" alt="" className="w-8 h-8 rounded-lg" />
            <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">HaloKalin</span>
          </Link>
          <nav aria-label="Bagian halaman" className="hidden md:flex items-center gap-1 text-sm font-semibold">
            <a href="#catat" className="px-3 py-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60">Catat</a>
            <a href="#budget" className="px-3 py-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60">Budget</a>
            <a href="#keluarga" className="px-3 py-2 rounded-xl text-muted-foreground hover:text-foreground hover:bg-muted/60">Keluarga</a>
          </nav>
          <div className="flex items-center gap-1.5">
            {mounted && (
              <button type="button" aria-label={resolvedTheme === "dark" ? "Ganti ke mode terang" : "Ganti ke mode gelap"}
                onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
                className="size-11 rounded-full flex items-center justify-center text-primary-ink hover:bg-primary/10">
                {resolvedTheme === "dark" ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
              </button>
            )}
            <Link href="/login" className="hidden sm:inline-flex min-h-11 items-center px-4 rounded-full text-sm font-bold hover:bg-muted/60">Masuk</Link>
            <Link href="/register" className="min-h-11 inline-flex items-center px-5 rounded-full text-sm font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] transition">
              Daftar gratis
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* HERO */}
        <section className="min-h-[100svh] pt-24 pb-12 flex items-center">
          <div className="max-w-6xl mx-auto px-5 md:px-8 w-full grid lg:grid-cols-[1.05fr_1fr] gap-12 items-center">
            <div className="space-y-6 animate-in fade-in slide-in-from-bottom-3 duration-700 motion-reduce:animate-none">
              <p className="inline-flex items-center gap-2 text-sm font-semibold text-primary-ink bg-primary/10 rounded-full px-3 py-1.5">
                <Check className="w-4 h-4" /> Gratis · tanpa iklan
              </p>
              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.05]">
                Aplikasi catat keuangan harian, untuk kamu dan keluarga.
              </h1>
              <p className="text-lg text-muted-foreground max-w-xl">
                Ketik &quot;kopi 25rb&quot;, Kalin yang mengisi kategori dan tanggalnya. HaloKalin menghitung sisa uangmu sampai gajian, mengingatkan tagihan, dan menyimpan target tabungan.
              </p>
              <div className="flex flex-col sm:flex-row gap-3">
                <Link href="/register" className="min-h-12 inline-flex items-center justify-center gap-2 px-6 rounded-full font-bold bg-primary text-primary-foreground hover:bg-primary/90 active:scale-[0.98] transition shadow-lg shadow-primary/20">
                  Buat akun gratis <ArrowRight className="w-4 h-4" />
                </Link>
                <Link href="/login" className="min-h-12 inline-flex items-center justify-center px-6 rounded-full font-bold border border-primary/20 hover:bg-primary/5 active:scale-[0.98] transition">
                  Masuk ke akunku
                </Link>
              </div>
            </div>

            {/* Produk: Beranda HaloKalin */}
            <div className="relative animate-in fade-in slide-in-from-bottom-6 duration-1000 motion-reduce:animate-none">
              <div aria-hidden="true" className="absolute -inset-6 rounded-[2.5rem] bg-gradient-to-br from-primary/15 via-transparent to-accent/20 blur-2xl" />
              <AppFrame className="relative mx-auto max-w-md">
                <div className="flex items-start gap-3">
                  <Mascot mood="happy" size={56} />
                  <div className="flex-1 min-w-0">
                    <p className="font-black leading-tight">Selamat pagi! ☀️</p>
                    <p className="mt-1.5 text-sm bg-card border border-accent/20 rounded-2xl rounded-tl-sm px-3 py-2">
                      Aman sampai gajian 👍 Sisa Rp 2.400.000 untuk 12 hari, sekitar Rp 200.000/hari.
                    </p>
                  </div>
                </div>
                <div className="rounded-2xl bg-gradient-to-br from-primary to-accent text-white p-4 space-y-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider">Sisa dana Desember</p>
                  <p className="text-3xl font-black">Rp 2.400.000</p>
                  <div className="h-2 rounded-full bg-black/20 overflow-hidden"><div className="h-full w-[62%] bg-white rounded-full" /></div>
                  <div className="grid grid-cols-3 gap-2 text-xs">
                    {[["Masuk", "7,5jt"], ["Keluar", "4,6jt"], ["Ditabung", "500rb"]].map(([l, v]) => (
                      <div key={l} className="bg-black/15 rounded-xl px-2 py-1.5"><p className="font-medium">{l}</p><p className="font-black text-sm">{v}</p></div>
                    ))}
                  </div>
                </div>
                <ul className="divide-y divide-primary/5 rounded-2xl border border-primary/10 bg-card">
                  {[["coffee", "amber", "Kopi susu", "Kopi & Jajan · GoPay", "18rb"], ["fuel", "red", "Bensin", "Transportasi · Tunai", "50rb"], ["shopping-basket", "green", "Belanja mingguan", "Belanja · BCA", "245rb"]].map(([i, c, n, m, a]) => (
                    <li key={n} className="flex items-center gap-3 px-3 py-2.5">
                      <CategoryIcon icon={i} color={c} size="sm" />
                      <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{n}</span><span className="block text-xs text-muted-foreground">{m}</span></span>
                      <span className="text-sm font-bold">−{a}</span>
                    </li>
                  ))}
                </ul>
              </AppFrame>
            </div>
          </div>
        </section>

        {/* CATAT */}
        <Feature
          id="catat"
          eyebrow="Mencatat"
          title="Catat pengeluaran secepat mengetik pesan."
          text="Tulis seperti chat: “bensin 50rb kemarin”. Kalin membaca nominal, tanggal, dan kategorinya. Belanja di minimarket? Foto struknya, semua item masuk sekaligus. Screenshot bukti transfer m-banking juga bisa."
          points={["Favorit untuk yang rutin, sekali ketuk", "Saran catatan dari riwayatmu", "Scan struk & bukti transfer"]}
        >
          <AppFrame>
            <div className="flex gap-2">
              <span className="flex-1 h-11 flex items-center px-4 rounded-2xl bg-card border border-accent/20 text-sm">bensin 50rb kemarin</span>
              <span className="size-11 rounded-2xl bg-gradient-to-br from-primary to-accent text-white flex items-center justify-center"><Send className="w-4 h-4" /></span>
            </div>
            <div className="rounded-2xl border border-primary/15 bg-card p-3 space-y-2">
              <p className="text-xs font-semibold text-muted-foreground">Kalin menangkap:</p>
              <div className="grid grid-cols-2 gap-2 text-sm">
                <Field label="Catatan" value="Bensin" />
                <Field label="Nominal" value="Rp 50.000" strong />
                <Field label="Tanggal" value="Kemarin" />
                <Field label="Kategori" value="Transportasi" />
              </div>
            </div>
            <div className="rounded-2xl border border-primary/10 bg-card p-3 space-y-2">
              <p className="text-sm font-bold flex items-center gap-2"><ScanLine className="w-4 h-4 text-accent" /> Struk terbaca · 4 item</p>
              {[["Susu UHT 1L", "18.900"], ["Roti tawar", "15.500"], ["Telur 1 kg", "28.000"], ["Sabun cuci", "12.400"]].map(([n, a]) => (
                <div key={n} className="flex justify-between text-sm"><span>{n}</span><span className="font-semibold tabular-nums">Rp {a}</span></div>
              ))}
            </div>
          </AppFrame>
        </Feature>

        {/* BUDGET */}
        <Feature
          id="budget"
          flip
          eyebrow="Budget"
          title="Tahu sisa uangmu sampai tanggal gajian."
          text="Atur jatah per kategori kalau mau, atau langsung catat tanpa atur apa-apa. Periode bisa mulai dari tanggal gajianmu, misalnya tanggal 25. Kalin mengingatkan saat jatah hampir habis dan membandingkan dengan bulan lalu."
          points={["Jatah per hari sampai gajian", "Statistik & perbandingan bulan lalu", "Kategori dengan ikon & warna sendiri"]}
        >
          <AppFrame>
            <p className="text-sm font-bold">Budget kategori</p>
            {[["utensils", "orange", "Makan", 72, "sisa 420rb"], ["bike", "blue", "Transportasi", 45, "sisa 330rb"], ["clapperboard", "pink", "Hiburan", 96, "sisa 16rb"], ["receipt", "purple", "Tagihan", 100, "lunas"]].map(([i, c, n, p, t]) => (
              <div key={n} className="flex items-center gap-3">
                <CategoryIcon icon={i} color={c} size="sm" />
                <div className="flex-1 space-y-1">
                  <div className="flex justify-between text-sm"><span className="font-semibold">{n}</span><span className="text-xs text-muted-foreground">{t}</span></div>
                  <div className="h-2 rounded-full bg-primary/10 overflow-hidden"><div className={cn("h-full rounded-full", p >= 95 && p < 100 ? "bg-amber-500" : "bg-primary")} style={{ width: `${p}%` }} /></div>
                </div>
              </div>
            ))}
            <p className="text-sm bg-accent/10 rounded-2xl px-3 py-2"><b>Kalin:</b> Hiburan sudah terpakai 96%. Rem dulu ya sampai tanggal 25.</p>
          </AppFrame>
        </Feature>

        {/* KELUARGA */}
        <Feature
          id="keluarga"
          eyebrow="Keluarga"
          title="Satu buku keuangan untuk serumah."
          text="Buat ruang bersama, bagikan kode undangan, dan semua anggota bisa mencatat belanja, tagihan, dan tabungan keluarga. Setiap catatan menampilkan siapa yang mencatat. Dompet dan utang-piutangmu tetap pribadi."
          points={["Pindah Pribadi ↔ Keluarga sekali ketuk", "Budget & tabungan keluarga terpisah", "Kode undangan, tanpa email"]}
        >
          <AppFrame>
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold">Transaksi hari ini</span>
              <span className="h-10 inline-flex items-center gap-1.5 px-3 rounded-full border border-accent/40 bg-accent/10 text-accent text-sm font-bold"><Users className="w-4 h-4" /> Keluarga <ChevronDown className="w-4 h-4" /></span>
            </div>
            <ul className="divide-y divide-primary/5 rounded-2xl border border-primary/10 bg-card">
              {[["shopping-basket", "green", "Belanja bulanan", "Belanja · oleh Ani", "245rb"], ["utensils", "orange", "Martabak", "Makan · oleh Budi", "85rb"], ["receipt", "purple", "Listrik rumah", "Tagihan · oleh kamu", "400rb"]].map(([i, c, n, m, a]) => (
                <li key={n} className="flex items-center gap-3 px-3 py-2.5">
                  <CategoryIcon icon={i} color={c} size="sm" />
                  <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{n}</span><span className="block text-xs text-muted-foreground">{m}</span></span>
                  <span className="text-sm font-bold">−{a}</span>
                </li>
              ))}
            </ul>
            <div className="flex items-center gap-2 text-sm rounded-2xl bg-muted/60 px-3 py-2.5">
              <User className="w-4 h-4 text-primary-ink" /> Pribadi
              <span className="text-muted-foreground">· dompet & utang tetap milikmu</span>
            </div>
          </AppFrame>
        </Feature>

        {/* LAINNYA */}
        <section className="py-20 md:py-28">
          <div className="max-w-6xl mx-auto px-5 md:px-8 space-y-10">
            <h2 className="text-3xl md:text-4xl font-black tracking-tight max-w-2xl">Tagihan, tabungan, dan dompet di tempat yang sama.</h2>
            <div className="grid md:grid-cols-3 gap-4">
              {[
                [CalendarClock, "Tagihan rutin", "Listrik, internet, kos, langganan. Kalin mengingatkan 3 hari sebelum jatuh tempo; tekan \"Sudah bayar\" dan langsung tercatat."],
                [PiggyBank, "Target tabungan", "Sisihkan dari jatah bulanan ke Dana Darurat atau liburan, lengkap dengan progres sampai target tercapai."],
                [Wallet, "Dompet & utang", "Saldo Tunai, rekening, dan e-wallet berjalan sendiri. Talangan dan pinjaman tercatat sampai lunas, bisa dicicil."],
              ].map(([Icon, t, d]) => (
                <div key={t} className="rounded-3xl border border-primary/10 bg-card/70 p-6 space-y-3 transition-transform hover:-translate-y-0.5">
                  <span className="size-12 rounded-2xl bg-primary/10 text-primary-ink flex items-center justify-center"><Icon className="w-6 h-6" /></span>
                  <h3 className="text-lg font-bold">{t}</h3>
                  <p className="text-muted-foreground">{d}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* PENUTUP */}
        <section className="py-20 md:py-28">
          <div className="max-w-6xl mx-auto px-5 md:px-8">
            <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-primary to-accent text-white px-6 py-14 md:px-14 flex flex-col md:flex-row items-center gap-8">
              <div className="flex-1 space-y-4 text-center md:text-left">
                <h2 className="text-3xl md:text-4xl font-black tracking-tight">Mulai catat hari ini, Kalin yang ingatkan sisanya.</h2>
                <p className="text-lg">Daftar cukup dengan username dan password.</p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center md:justify-start">
                  <Link href="/register" className="min-h-12 inline-flex items-center justify-center gap-2 px-6 rounded-full font-bold bg-white text-primary-ink hover:bg-white/90 active:scale-[0.98] transition">
                    Buat akun gratis <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link href="/login" className="min-h-12 inline-flex items-center justify-center px-6 rounded-full font-bold border border-white/60 hover:bg-white/10 active:scale-[0.98] transition">
                    Masuk
                  </Link>
                </div>
              </div>
              <Mascot mood="celebrate" size={140} />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-primary/10 pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-6xl mx-auto px-5 md:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
          <span className="flex items-center gap-2"><img src="/hk.png" alt="" className="w-6 h-6 rounded-md" /> © {new Date().getFullYear()} HaloKalin</span>
          <nav aria-label="Akun" className="flex gap-1">
            <Link href="/login" className="min-h-11 inline-flex items-center px-3 rounded-full hover:text-foreground">Masuk</Link>
            <Link href="/register" className="min-h-11 inline-flex items-center px-3 rounded-full hover:text-foreground">Daftar</Link>
            <Link href="/forgot-password" className="min-h-11 inline-flex items-center px-3 rounded-full hover:text-foreground">Lupa password</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

// Bingkai tampilan aplikasi
function AppFrame({ children, className }) {
  return (
    <div className={cn("rounded-[2rem] border border-primary/15 bg-background/80 shadow-2xl shadow-primary/10 p-4 sm:p-5 space-y-4", className)}>
      {children}
    </div>
  );
}

function Field({ label, value, strong }) {
  return (
    <div className="rounded-xl bg-muted/60 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className={cn("font-semibold", strong && "text-primary-ink font-black")}>{value}</p>
    </div>
  );
}

function Feature({ id, eyebrow, title, text, points, flip = false, children }) {
  return (
    <section id={id} className="py-20 md:py-28 scroll-mt-16">
      <div className="max-w-6xl mx-auto px-5 md:px-8 grid lg:grid-cols-2 gap-10 lg:gap-16 items-center">
        <div className={cn("space-y-5", flip && "lg:order-2")}>
          <p className="text-sm font-bold uppercase tracking-wider text-accent">{eyebrow}</p>
          <h2 className="text-3xl md:text-4xl font-black tracking-tight">{title}</h2>
          <p className="text-lg text-muted-foreground">{text}</p>
          <ul className="space-y-2">
            {points.map((p) => (
              <li key={p} className="flex items-center gap-2 font-semibold"><span className="size-6 rounded-full bg-primary/10 text-primary-ink flex items-center justify-center"><Check className="w-3.5 h-3.5" /></span>{p}</li>
            ))}
          </ul>
        </div>
        <div className={cn(flip && "lg:order-1")}>{children}</div>
      </div>
    </section>
  );
}
