"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { isPeriodStartSynced, syncPeriodStartDay } from "@/lib/utils";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export function AuthWrapper({ children }) {
  const router = useRouter();
  const pathname = usePathname();
  const [isChecking, setIsChecking] = useState(true);

  // Kalau server membalas 401 (sesi kedaluwarsa / dihapus) untuk request yang membawa token,
  // hapus token lokal dan arahkan ke login. Tanpa ini halaman hanya menampilkan data kosong/error.
  useEffect(() => {
    if (window.__authFetchPatched) return;
    window.__authFetchPatched = true;
    const originalFetch = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const res = await originalFetch(input, init);
      const url = typeof input === "string" ? input : input?.url || "";
      const headers = new Headers(init?.headers || (typeof input === "object" ? input.headers : undefined));
      if (res.status === 401 && url.startsWith(API_URL) && headers.get("Authorization")) {
        localStorage.removeItem("token");
        toast.error("Sesi Anda telah berakhir, silakan login kembali");
        router.replace("/login");
      }
      return res;
    };
  }, [router]);

  useEffect(() => {
    const token = localStorage.getItem("token");
    // Normalize path by removing trailing slash unless it's the root path
    const normalizedPath = pathname.endsWith("/") && pathname !== "/" ? pathname.slice(0, -1) : pathname;
    const isPublicPage = ["/login", "/register", "/forgot-password", "/welcome"].includes(normalizedPath);

    // Halaman admin reset bisa dibuka baik saat login maupun tidak (dilindungi kode reset)
    const isOpenPage = normalizedPath === "/admin/reset";

    if (isOpenPage) {
      setIsChecking(false);
    } else if (!token && !isPublicPage) {
      // Pengunjung baru melihat landing page dulu, bukan langsung form login
      router.replace("/welcome");
    } else if (token && isPublicPage) {
      router.replace("/");
    } else if (token && !isPeriodStartSynced()) {
      // Ambil tanggal mulai periode dari server dulu (sekali per tab) supaya halaman langsung
      // memakai bulan aktif yang benar. Maksimal tunggu 2 detik; selebihnya pakai cache lokal.
      let done = false;
      const finish = () => { if (!done) { done = true; setIsChecking(false); } };
      syncPeriodStartDay(token).catch(() => {}).finally(finish);
      setTimeout(finish, 2000);
    } else {
      setIsChecking(false);
    }
    // Failsafe: jangan kunci layar selamanya kalau redirect macet —
    // paksa lepas overlay loader setelah 5 detik agar scroll/sentuh kembali bisa.
    const failsafe = setTimeout(() => setIsChecking(false), 5000);
    return () => clearTimeout(failsafe);
  }, [pathname, router]);

  // If we are checking the token, return a loading indicator
  // to prevent flashing protected content.
  if (isChecking) {
    return (
      <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-background text-foreground gap-3">
        <Loader2 className="w-10 h-10 text-primary-ink animate-spin" />
        <p className="text-xs text-muted-foreground font-semibold">Memuat halaman...</p>
      </div>
    );
  }

  return children;
}
