// Format angka, tanggal, dan periode (Bahasa Indonesia)
export const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export const DAY_SHORT = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"]; // mulai Senin

const idrFmt = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
export const formatIDR = (n) => idrFmt.format(Math.round(Number(n) || 0));

// 1.250.000 -> "1,25jt", 25.000 -> "25rb"
export function formatShort(n) {
  const v = Number(n) || 0;
  const abs = Math.abs(v);
  const sign = v < 0 ? "-" : "";
  const trim = (x) => String(Math.round(x * 100) / 100).replace(".", ",");
  if (abs >= 1e9) return `${sign}${trim(abs / 1e9)}M`;
  if (abs >= 1e6) return `${sign}${trim(abs / 1e6)}jt`;
  if (abs >= 1e3) return `${sign}${trim(abs / 1e3)}rb`;
  return `${sign}${abs}`;
}

// Input nominal: "25.000" <-> 25000
export const digitsOnly = (s) => String(s ?? "").replace(/\D/g, "");
export const formatThousands = (n) => (n === "" || n == null ? "" : new Intl.NumberFormat("id-ID").format(Number(digitsOnly(n)) || 0));

export const parseYmd = (s) => {
  if (!s) return null;
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

export const ymdOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export const formatDate = (s, opts = { day: "numeric", month: "short", year: "numeric" }) => {
  const d = parseYmd(s);
  return d ? d.toLocaleDateString("id-ID", opts) : "-";
};

// Label grup tanggal di daftar transaksi: "Hari ini", "Kemarin", "Senin, 3 Des"
export function dayLabel(s, today = new Date()) {
  const d = parseYmd(s);
  if (!d) return "-";
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const diff = Math.round((t - d) / 86400000);
  if (diff === 0) return "Hari ini";
  if (diff === 1) return "Kemarin";
  return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "short", ...(d.getFullYear() !== t.getFullYear() ? { year: "numeric" } : {}) });
}

export const periodLabel = (ym) => {
  if (!ym) return "";
  const [y, m] = ym.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
};

export const shiftYm = (ym, delta) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
