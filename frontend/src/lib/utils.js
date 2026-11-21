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

// Bulan budget yang aktif hari ini (YYYY-MM) sesuai tanggal mulai periode
export function activePeriodMonth(date = new Date()) {
  const startDay = getPeriodStartDay();
  const d = new Date(date.getFullYear(), date.getMonth(), 1);
  if (startDay > 1 && date.getDate() >= startDay) d.setMonth(d.getMonth() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}
