// Logika asisten "Kalin" (tanpa AI): sapaan, insight keuangan, dan parser catat cepat.
import { getPeriodStartDay } from "@/lib/utils";

const MONTH_NAMES = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const idr = (n) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);

const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const parseTxDate = (s) => {
  if (!s) return null;
  if (String(s).includes("T")) return new Date(s);
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};

// ---------------- Sapaan ----------------
export function greeting(now = new Date()) {
  const h = now.getHours();
  if (h >= 4 && h < 11) return { text: "Selamat pagi", emoji: "☀️" };
  if (h >= 11 && h < 15) return { text: "Selamat siang", emoji: "🌤️" };
  if (h >= 15 && h < 18) return { text: "Selamat sore", emoji: "🌇" };
  return { text: "Selamat malam", emoji: "🌙" };
}

// ---------------- Periode ----------------
// Rentang tanggal periode untuk budget bulan (year, month) sesuai tanggal mulai periode
export function periodRange(year, month, startDay = getPeriodStartDay()) {
  if (startDay <= 1) {
    return { start: new Date(year, month - 1, 1), end: new Date(year, month, 0) };
  }
  return { start: new Date(year, month - 2, startDay), end: new Date(year, month - 1, startDay - 1) };
}

const dayDiff = (a, b) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

// ---------------- Insight ----------------
const MOOD_PRIORITY = { worried: 5, celebrate: 4, amazed: 3, happy: 2, neutral: 1, sleepy: 0 };

/**
 * @returns {{ mood: string, items: { id: string, mood: string, text: string, action?: { label: string, type: string, payload?: any } }[] }}
 */
export function buildInsights({ summary, transactions = [], months = [], savings = [], period, now = new Date() }) {
  const items = [];
  if (!period) return { mood: "neutral", items };
  const { year, month } = period;
  const startDay = getPeriodStartDay();
  const { start, end } = periodRange(year, month, startDay);
  const totalDays = dayDiff(start, end) + 1;
  const elapsed = Math.min(Math.max(dayDiff(start, now) + 1, 1), totalDays);
  const daysLeft = Math.max(dayDiff(now, end), 0);
  const label = `${MONTH_NAMES[month - 1]} ${year}`;
  const activeMonth = months.find((m) => m.month === month && m.year === year);

  // 1. Budget bulan belum dibuat
  if (!activeMonth) {
    items.push({
      id: "no-budget",
      mood: "worried",
      text: `Budget ${label} belum dibuat. Mau kubuatkan dari bulan sebelumnya?`,
      action: { label: "Buat budget", type: "copy-month", payload: { year, month } },
    });
    return { mood: "worried", items };
  }

  const expenses = transactions.filter((t) => t.type === "expense" && !t.is_savings);
  const spent = summary?.total_expense || 0;
  const maxBudget = summary?.max_budget || 0;

  // 2. Belum ada catatan
  if (transactions.length === 0) {
    items.push({ id: "empty", mood: "sleepy", text: "Belum ada transaksi di periode ini. Yuk mulai catat, ketik saja di bawah, misalnya \"kopi 25rb\"." });
  }

  // 3. Total budget & proyeksi
  if (maxBudget > 0 && spent > maxBudget) {
    items.push({ id: "over", mood: "worried", text: `Pengeluaran ${label} sudah lewat budget ${idr(spent - maxBudget)}. Coba rem dulu ya.` });
  } else if (maxBudget > 0 && spent > 0 && now >= start) {
    const perDay = spent / elapsed;
    const projected = perDay * totalDays;
    if (projected > maxBudget && daysLeft > 0) {
      const runOutDay = new Date(start);
      runOutDay.setDate(start.getDate() + Math.floor(maxBudget / perDay));
      items.push({
        id: "burn",
        mood: "worried",
        text: `Rata-rata pengeluaranmu ${idr(perDay)}/hari. Kalau begini terus, budget habis sekitar ${runOutDay.getDate()} ${MONTH_NAMES[runOutDay.getMonth()]}.`,
      });
    } else {
      const safePerDay = daysLeft > 0 ? (maxBudget - spent) / daysLeft : 0;
      items.push({
        id: "safe",
        mood: "happy",
        text: daysLeft > 0
          ? `Pengeluaranmu masih aman 👍 Sisa ${idr(maxBudget - spent)} untuk ${daysLeft} hari, kira-kira ${idr(safePerDay)}/hari.`
          : `Periode ${label} hampir selesai dan budget masih aman. Mantap!`,
      });
    }
  }

  // 4. Kategori menipis / lewat budget
  const cats = (summary?.detail_kategori || []).filter((c) => c.budget_amount > 0);
  // "terpakai" kategori = pengeluaran + yang ditabung dari kategori itu
  const used = (c) => c.total_spent + (c.total_saved || 0);
  const overCats = cats.filter((c) => used(c) > c.budget_amount && c.total_spent > 0);
  const lowCats = cats.filter((c) => used(c) <= c.budget_amount && (c.budget_amount - used(c)) / c.budget_amount < 0.2 && c.total_spent > 0);
  if (overCats.length > 0) {
    const c = overCats[0];
    items.push({ id: `over-${c.id}`, mood: "worried", text: `Kategori ${c.name} sudah lewat ${idr(used(c) - c.budget_amount)} dari budgetnya.${overCats.length > 1 ? ` (+${overCats.length - 1} kategori lain)` : ""}` });
  } else if (lowCats.length > 0 && daysLeft > 2) {
    const c = lowCats[0];
    const pct = Math.round(((c.budget_amount - used(c)) / c.budget_amount) * 100);
    items.push({ id: `low-${c.id}`, mood: "worried", text: `Budget ${c.name} tinggal ${pct}% (${idr(c.budget_amount - used(c))}), padahal masih ${daysLeft} hari lagi.` });
  }

  // 5. Talangan yang belum lunas
  const unpaid = transactions.filter((t) => t.is_reimbursed && !t.reimburse_paid_at);
  if (unpaid.length > 0) {
    const total = unpaid.reduce((a, t) => a + (parseFloat(t.amount) || 0), 0);
    const oldest = unpaid.map((t) => parseTxDate(t.transaction_date)).filter(Boolean).sort((a, b) => a - b)[0];
    const ageDays = oldest ? dayDiff(oldest, now) : 0;
    items.push({
      id: "talangan",
      mood: ageDays >= 14 ? "worried" : "neutral",
      text: `Ada ${unpaid.length} talangan (${idr(total)}) yang belum lunas${ageDays >= 7 ? `, yang paling lama sudah ${ageDays} hari` : ""}.`,
      action: { label: "Lihat", type: "go", payload: "/transactions/?filter=unpaid" },
    });
  }

  // 6. Periode berikutnya hampir mulai, budgetnya belum ada
  if (daysLeft <= 3) {
    const next = new Date(year, month, 1);
    const nm = next.getMonth() + 1;
    const ny = next.getFullYear();
    if (!months.some((m) => m.month === nm && m.year === ny)) {
      items.push({
        id: "next-budget",
        mood: "neutral",
        text: `${daysLeft === 0 ? "Besok" : `${daysLeft + 1} hari lagi`} periode ${MONTH_NAMES[nm - 1]} dimulai, budgetnya belum dibuat.`,
        action: { label: "Buat sekarang", type: "copy-month", payload: { year: ny, month: nm, sourceId: activeMonth.id } },
      });
    }
  }

  // 7. Tabungan
  const reached = savings.find((s) => !s.is_completed && s.progress_percentage >= 100);
  const near = savings.filter((s) => !s.is_completed && s.progress_percentage >= 75 && s.progress_percentage < 100)
    .sort((a, b) => b.progress_percentage - a.progress_percentage)[0];
  if (reached) {
    items.push({ id: `goal-${reached.id}`, mood: "celebrate", text: `Target "${reached.name}" sudah tercapai! 🎉 Jangan lupa tandai selesai.`, action: { label: "Buka Savings", type: "go", payload: "/savings" } });
  } else if (near) {
    items.push({ id: `near-${near.id}`, mood: "amazed", text: `Wah, tabungan "${near.name}" sudah ${Math.round(near.progress_percentage)}%! Sisa ${idr(near.target_amount - near.current_amount)} lagi.` });
  }

  // 8. Ringkasan 7 hari terakhir
  const weekAgo = new Date(now);
  weekAgo.setDate(now.getDate() - 6);
  const week = expenses.filter((t) => {
    const d = parseTxDate(t.transaction_date);
    return d && d >= new Date(weekAgo.getFullYear(), weekAgo.getMonth(), weekAgo.getDate()) && d <= now;
  });
  if (week.length > 0) {
    const byCat = {};
    week.forEach((t) => { byCat[t.category_budget_id] = (byCat[t.category_budget_id] || 0) + (parseFloat(t.amount) || 0); });
    const [topId, topAmt] = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    const topName = (summary?.detail_kategori || []).find((c) => String(c.id) === String(topId))?.name || "lainnya";
    const weekTotal = week.reduce((a, t) => a + (parseFloat(t.amount) || 0), 0);
    items.push({ id: "week", mood: "neutral", text: `7 hari terakhir kamu belanja ${idr(weekTotal)}, paling banyak di ${topName} (${idr(topAmt)}).` });
  }

  items.sort((a, b) => MOOD_PRIORITY[b.mood] - MOOD_PRIORITY[a.mood]);
  const mood = items[0]?.mood === "neutral" && items.some((i) => i.mood === "happy") ? "happy" : (items[0]?.mood || "happy");
  return { mood, items };
}

// ---------------- Catat cepat ----------------
const INCOME_WORDS = /\b(gaji|gajian|pemasukan|masuk|terima|diterima|dapat|bonus|thr|refund|cashback)\b/i;
const KEYWORD_GROUPS = [
  { words: ["kopi", "makan", "jajan", "minum", "sarapan", "lunch", "dinner", "snack", "nasi", "bakso", "mie", "warteg", "gofood", "grabfood", "shopeefood"], cats: ["makan", "jajan", "konsumsi", "food", "kuliner"] },
  { words: ["bensin", "parkir", "ojek", "ojol", "grab", "gojek", "tol", "krl", "busway", "transjakarta", "kereta", "taksi", "pertalite", "pertamax"], cats: ["transport", "bensin", "kendaraan", "perjalanan"] },
  { words: ["indomaret", "alfamart", "belanja", "sabun", "beras", "minyak", "gula", "telur", "sayur", "pasar", "supermarket"], cats: ["belanja", "dapur", "rumah tangga", "kebutuhan"] },
  { words: ["pulsa", "kuota", "listrik", "token", "pln", "air", "pdam", "internet", "wifi", "indihome", "bpjs", "cicilan", "kos", "kost", "sewa"], cats: ["tagihan", "pulsa", "listrik", "internet", "rumah", "kos"] },
  { words: ["obat", "dokter", "apotek", "klinik", "vitamin"], cats: ["kesehatan", "obat"] },
  { words: ["netflix", "spotify", "bioskop", "nonton", "game", "langganan"], cats: ["hiburan", "langganan", "entertainment"] },
];

function parseAmount(text) {
  // 25rb / 25 ribu / 25k / 1,5jt / 1.5 juta / 25.000 / Rp25000
  // Ambil semua angka, utamakan yang bersatuan (rb/jt) lalu yang terbesar (abaikan qty kecil seperti "2")
  const candidates = [...text.matchAll(/(?:rp\.?\s*)?(\d+(?:[.,]\d+)*)\s*(rb|ribu|k|jt|juta)?(?![a-z])/gi)]
    .map((m) => {
      const raw = m[1];
      const suffix = (m[2] || "").toLowerCase();
      let value;
      if (suffix) {
        value = parseFloat(raw.replace(",", ".")); // 1,5jt -> 1.5
        value *= /^(rb|ribu|k)$/.test(suffix) ? 1000 : 1000000;
      } else {
        value = parseInt(raw.replace(/[.,]/g, ""), 10); // 25.000 -> 25000
      }
      return { value: Math.round(value), match: m[0], hasSuffix: !!suffix };
    })
    ;
  let valid = candidates.filter((c) => c.value >= 100);
  // Angka kecil tanpa satuan ("25 kopi", "kopi 15") dibaca sebagai ribuan: 25 -> 25.000
  if (valid.length === 0) {
    valid = candidates
      .filter((c) => !c.hasSuffix && c.value >= 1 && c.value < 100)
      .map((c) => ({ ...c, value: c.value * 1000 }));
  }
  if (valid.length === 0) return null;
  valid.sort((a, b) => (b.hasSuffix - a.hasSuffix) || (b.value - a.value));
  return valid[0];
}

function parseDateWord(text, now) {
  const d = new Date(now);
  if (/\bkemarin\b/i.test(text)) { d.setDate(d.getDate() - 1); return { date: ymd(d), match: /\bkemarin\b/i }; }
  if (/\b(2|dua) hari lalu\b/i.test(text)) { d.setDate(d.getDate() - 2); return { date: ymd(d), match: /\b(2|dua) hari lalu\b/i }; }
  const tgl = text.match(/\b(?:tgl|tanggal)\s*(\d{1,2})\b/i);
  if (tgl) {
    const day = parseInt(tgl[1], 10);
    const target = new Date(now.getFullYear(), now.getMonth(), day);
    if (target > now) target.setMonth(target.getMonth() - 1); // tanggal di masa depan -> bulan lalu
    return { date: ymd(target), match: tgl[0] };
  }
  return { date: ymd(now), match: /\b(hari ini|tadi)\b/i };
}

/**
 * "kopi 25rb kemarin" -> { note, amount, date, type, category_budget_id, is_reimbursed }
 * @param {string} text
 * @param {{ categories: {id:number,name:string}[], history?: {note:string, category_budget_id:number}[], lastCategoryName?: string, now?: Date }} ctx
 */
export function parseQuickEntry(text, { categories = [], history = [], lastCategoryName = null, now = new Date() } = {}) {
  const src = String(text || "").trim();
  if (!src) return null;
  // Tanggal dulu, supaya angka di "tgl 3" / "2 hari lalu" tidak dianggap nominal
  const { date, match: dateMatch } = parseDateWord(src, now);
  const withoutDate = src.replace(dateMatch, " ");
  const amount = parseAmount(withoutDate);
  if (!amount) {
    return { error: "Hmm, nominalnya belum ketemu nih. Coba tulis begini: \"kopi 25rb\", \"25 kopi\", atau \"bensin 50.000\"." };
  }

  const type = INCOME_WORDS.test(src) ? "income" : "expense";
  // "talangan", "ditalangi", "talangin", atau istilah lama "reimburse"
  const TALANGAN_RE = /\b(reimburse|talangan|talangin|ditalangi|nalangin)\b/i;
  const isReimburse = TALANGAN_RE.test(src);

  let note = withoutDate
    .replace(amount.match, " ")
    .replace(TALANGAN_RE, " ")
    .replace(/\b(pemasukan|pengeluaran)\b/i, " ")
    .replace(/\s{2,}/g, " ")
    .trim();
  if (note) note = note.charAt(0).toUpperCase() + note.slice(1);

  const words = note.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
  const byName = (name) => categories.find((c) => c.name.toLowerCase() === String(name).toLowerCase());

  // 0. nama kategori disebut persis (mis. "makan" -> kategori "Makan")
  let category = categories.find((c) => words.includes(c.name.toLowerCase())) || null;

  // 1. riwayat: catatan mirip pernah masuk kategori apa?
  const votes = {};
  history.forEach((h) => {
    const n = String(h.note || "").toLowerCase();
    if (words.some((w) => n.includes(w))) votes[h.category_name] = (votes[h.category_name] || 0) + 1;
  });
  const voted = Object.entries(votes).sort((a, b) => b[1] - a[1])[0];
  if (!category && voted) category = byName(voted[0]);

  // 2. nama kategori disebut langsung / mirip
  if (!category) {
    category = categories.find((c) => {
      const cn = c.name.toLowerCase();
      return words.some((w) => cn.includes(w) || w.includes(cn));
    }) || null;
  }

  // 3. kelompok kata kunci umum
  if (!category) {
    for (const g of KEYWORD_GROUPS) {
      if (words.some((w) => g.words.includes(w))) {
        category = categories.find((c) => g.cats.some((k) => c.name.toLowerCase().includes(k))) || null;
        if (category) break;
      }
    }
  }

  // 4. kategori terakhir dipakai
  if (!category && lastCategoryName) category = byName(lastCategoryName);

  return {
    note: note || (type === "income" ? "Pemasukan" : "Pengeluaran"),
    amount: amount.value,
    date,
    type,
    is_reimbursed: isReimburse,
    category_budget_id: category ? String(category.id) : "",
  };
}
