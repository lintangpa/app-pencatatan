import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// Tanggal hari ini dalam zona waktu perangkat (YYYY-MM-DD).
// Jangan pakai toISOString() — itu UTC, sehingga jam 00:00-07:00 WIB jadi tanggal kemarin.
export function todayLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Bulan ini dalam zona waktu perangkat (YYYY-MM)
export function currentMonthLocal() {
  return todayLocal().slice(0, 7);
}

// ---- Periode budget ----
// User bisa memulai periode budget di tanggal tertentu (mis. tanggal gajian 25).
// Mulai tanggal itu, budget yang aktif adalah budget BULAN BERIKUTNYA
// (contoh: start 25 -> 25 Nov s/d 24 Des memakai budget Desember).
const PERIOD_START_KEY = "periodStartDay";

export function getPeriodStartDay() {
  try {
    const v = parseInt(localStorage.getItem(PERIOD_START_KEY), 10);
    return v >= 2 && v <= 28 ? v : 1;
  } catch {
    return 1;
  }
}

export function setPeriodStartDay(day) {
  try {
    const v = parseInt(day, 10);
    if (v >= 2 && v <= 28) localStorage.setItem(PERIOD_START_KEY, String(v));
    else localStorage.removeItem(PERIOD_START_KEY);
    localStorage.removeItem("defaultActiveMonth"); // pengaturan lama (bintang) tidak dipakai lagi
  } catch {
    // abaikan bila storage tidak tersedia
  }
}

// ---- Sinkron dengan server ----
// Nilainya disimpan di DB (users.period_start_day) supaya sama di semua perangkat;
// localStorage hanya cache agar getPeriodStartDay() tetap sinkron & cepat.
const PERIOD_SYNCED_KEY = "periodStartSynced";
const apiUrl = () => process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

// Dipakai setelah login: nilai dari server menimpa cache lokal (null = belum diatur = tanggal 1)
export function applyServerPeriodStartDay(day) {
  setPeriodStartDay(day ?? 1);
  try { sessionStorage.setItem(PERIOD_SYNCED_KEY, "1"); } catch {}
}

export function clearPeriodStartCache() {
  try {
    localStorage.removeItem(PERIOD_START_KEY);
    localStorage.removeItem("spaceId"); // ruang aktif ikut direset saat logout
    sessionStorage.removeItem(PERIOD_SYNCED_KEY);
  } catch {}
}

export const isPeriodStartSynced = () => {
  try { return sessionStorage.getItem(PERIOD_SYNCED_KEY) === "1"; } catch { return true; }
};

// Ambil pengaturan dari server (sekali per tab). Bila server belum punya nilai tapi perangkat ini
// punya pengaturan lama di localStorage, nilai lokal itu diunggah supaya tidak hilang.
export async function syncPeriodStartDay(token) {
  const res = await fetch(`${apiUrl()}/users/settings`, { headers: { Authorization: token } });
  if (!res.ok) return;
  const data = await res.json();
  if (data.period_start_day == null) {
    const local = getPeriodStartDay();
    if (local !== 1) await savePeriodStartDay(local, token);
  } else {
    setPeriodStartDay(data.period_start_day);
  }
  try { sessionStorage.setItem(PERIOD_SYNCED_KEY, "1"); } catch {}
}

// Simpan ke server lalu perbarui cache lokal. Melempar error bila gagal.
export async function savePeriodStartDay(day, token = localStorage.getItem("token")) {
  const res = await fetch(`${apiUrl()}/users/settings`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({ period_start_day: parseInt(day, 10) || 1 }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || "Gagal menyimpan pengaturan");
  setPeriodStartDay(data.period_start_day);
  return data.period_start_day;
}

// Bulan budget yang aktif hari ini (YYYY-MM) sesuai tanggal mulai periode
export function activePeriodMonth(date = new Date()) {
  const startDay = getPeriodStartDay();
  const d = new Date(date.getFullYear(), date.getMonth(), 1);
  if (startDay > 1 && date.getDate() >= startDay) d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
