// Logika asisten "Kalin" (tanpa AI): sapaan, insight keuangan, dan parser catat cepat.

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

const dayDiff = (a, b) => Math.round((new Date(b.getFullYear(), b.getMonth(), b.getDate()) - new Date(a.getFullYear(), a.getMonth(), a.getDate())) / 86400000);

const nextYm = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const ymLabel = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
};

// ---------------- Insight ----------------
const MOOD_PRIORITY = { worried: 5, celebrate: 4, amazed: 3, happy: 2, neutral: 1, sleepy: 0 };

/**
 * Insight dari ringkasan periode (GET /periods/:ym) & data pendukung.
 * @returns {{ mood: string, items: { id: string, mood: string, text: string, action?: { label: string, type: string, payload?: any } }[] }}
 */
export function buildInsights({ summary, stats = null, transactions = [], savings = [], bills = [], frequent = [], templates = [], nextHasBudget = true, now = new Date() }) {
  const items = [];
  if (!summary?.period) return { mood: "neutral", items };
  const { period, totals, categories = [], talangan } = summary;
  const label = ymLabel(period.key);
  const expenses = transactions.filter((t) => t.type === "expense" && !t.is_savings);
  const hasBudget = totals.dana > 0 || totals.allocated > 0;

  // 1. Belum ada catatan
  if (totals.tx_count === 0) {
    items.push({ id: "empty", mood: "sleepy", text: "Belum ada transaksi di periode ini. Yuk mulai catat, ketik saja di bawah, misalnya \"kopi 25rb\"." });
  }

  // 2. Budget periode belum diatur
  if (!hasBudget) {
    items.push(summary.copy_source
      ? { id: "no-budget", mood: "neutral", text: `Budget ${label} belum diatur. Mau kusalin dari ${ymLabel(summary.copy_source)}?`, action: { label: "Salin budget", type: "copy-budget", payload: period.key } }
      : { id: "no-budget", mood: "neutral", text: `Budget ${label} belum diatur. Atur dana & jatah per kategori supaya aku bisa bantu mengingatkan.`, action: { label: "Atur budget", type: "go", payload: "/management" } });
  }

  // 3. Aman sampai gajian / proyeksi
  if (totals.dana > 0 && period.is_current) {
    if (totals.sisa < 0) {
      items.push({ id: "over", mood: "worried", text: `Pengeluaran ${label} sudah lewat ${idr(-totals.sisa)} dari dana bulan ini. Coba rem dulu ya.` });
    } else if (totals.expense > 0) {
      const projected = totals.avg_per_day * period.days;
      if (projected > totals.dana && period.days_left > 1) {
        const run = new Date(period.start + "T00:00:00");
        run.setDate(run.getDate() + Math.floor(totals.dana / Math.max(totals.avg_per_day, 1)));
        items.push({ id: "burn", mood: "worried", text: `Rata-rata pengeluaranmu ${idr(totals.avg_per_day)}/hari. Kalau begini terus, dana habis sekitar ${run.getDate()} ${MONTH_NAMES[run.getMonth()]}.` });
      } else {
        items.push({
          id: "safe",
          mood: "happy",
          text: period.days_left > 0
            ? `Aman sampai gajian 👍 Sisa ${idr(totals.sisa)} untuk ${period.days_left} hari, jatah jajanmu sekitar ${idr(totals.per_day_left)}/hari.`
            : `Periode ${label} selesai hari ini dan dana masih aman. Mantap!`,
        });
      }
    }
  }

  // 4. Kategori lewat 100% / sudah 85%
  const budgeted = categories.filter((c) => c.type === "expense" && c.budget_amount > 0);
  const over = budgeted.filter((c) => c.used_pct > 100 && c.spent > 0).sort((a, b) => b.used_pct - a.used_pct);
  const near = budgeted.filter((c) => c.used_pct >= 85 && c.used_pct <= 100 && c.spent > 0).sort((a, b) => b.used_pct - a.used_pct);
  if (over.length > 0) {
    const c = over[0];
    items.push({ id: `over-${c.id}`, mood: "worried", text: `Budget ${c.name} sudah lewat ${idr(-c.remaining)}.${over.length > 1 ? ` (+${over.length - 1} kategori lain)` : ""}`, action: { label: "Lihat budget", type: "go", payload: "/management" } });
  } else if (near.length > 0 && period.days_left > 2) {
    const c = near[0];
    items.push({ id: `near-${c.id}`, mood: "worried", text: `Budget ${c.name} sudah terpakai ${Math.round(c.used_pct)}%, sisa ${idr(c.remaining)} untuk ${period.days_left} hari lagi.` });
  }

  // 5. Kategori naik dibanding bulan lalu (tanggal yang sama)
  if (stats?.compare && stats.compare.mode === "same") {
    const prev = stats.compare.by_category || {};
    const ups = categories
      .filter((c) => c.type === "expense" && c.spent >= 50000 && prev[c.id] > 0)
      .map((c) => ({ c, pct: ((c.spent - prev[c.id]) / prev[c.id]) * 100, diff: c.spent - prev[c.id] }))
      .filter((x) => x.pct >= 30 && x.diff >= 50000)
      .sort((a, b) => b.diff - a.diff);
    if (ups[0]) {
      const { c, pct, diff } = ups[0];
      items.push({ id: `up-${c.id}`, mood: "worried", text: `${c.name} naik ${Math.round(pct)}% dibanding bulan lalu di tanggal yang sama (+${idr(diff)}).`, action: { label: "Lihat statistik", type: "go", payload: "/statistics" } });
    } else if (stats.compare.change_pct != null && stats.compare.change_pct <= -15 && totals.expense > 0) {
      items.push({ id: "down", mood: "amazed", text: `Wah, pengeluaranmu ${Math.round(-stats.compare.change_pct)}% lebih hemat dari bulan lalu di tanggal yang sama! 🎉` });
    }
  }

  // 6. Tagihan
  const dueBills = bills.filter((b) => b.active && ["overdue", "today", "soon"].includes(b.status));
  if (dueBills.length > 0) {
    const b = dueBills.sort((x, y) => x.days_to_due - y.days_to_due)[0];
    const when = b.status === "overdue" ? `sudah lewat ${-b.days_to_due} hari` : b.status === "today" ? "jatuh tempo hari ini" : `jatuh tempo ${b.days_to_due} hari lagi`;
    items.push({ id: `bill-${b.id}`, mood: b.status === "soon" ? "neutral" : "worried", text: `Tagihan ${b.name} (${idr(b.amount)}) ${when}.${dueBills.length > 1 ? ` Ada ${dueBills.length - 1} tagihan lain juga.` : ""}`, action: { label: "Buka Tagihan", type: "go", payload: "/bills" } });
  }

  // 7. Talangan yang belum lunas
  if (talangan?.open_count > 0) {
    items.push({ id: "talangan", mood: "neutral", text: `Ada ${talangan.open_count} talangan (${idr(talangan.open_amount)}) di periode ini yang belum lunas.`, action: { label: "Lihat piutang", type: "go", payload: "/debts" } });
  }

  // 8. Periode berikutnya hampir mulai, budgetnya belum ada
  if (period.is_current && period.days_left <= 3 && !nextHasBudget && hasBudget) {
    const nk = nextYm(period.key);
    items.push({ id: "next-budget", mood: "neutral", text: `${period.days_left <= 1 ? "Besok" : `${period.days_left} hari lagi`} periode ${ymLabel(nk)} dimulai. Mau kusiapkan budgetnya dari bulan ini?`, action: { label: "Siapkan", type: "copy-budget", payload: nk } });
  }

  // 9. Tabungan
  const reached = savings.find((s) => !s.is_completed && s.progress_percentage >= 100);
  const nearGoal = savings.filter((s) => !s.is_completed && s.progress_percentage >= 75 && s.progress_percentage < 100).sort((a, b) => b.progress_percentage - a.progress_percentage)[0];
  if (reached) {
    items.push({ id: `goal-${reached.id}`, mood: "celebrate", text: `Target "${reached.name}" sudah tercapai! 🎉 Jangan lupa tandai selesai.`, action: { label: "Buka Tabungan", type: "go", payload: "/savings" } });
  } else if (nearGoal) {
    items.push({ id: `near-goal-${nearGoal.id}`, mood: "amazed", text: `Wah, tabungan "${nearGoal.name}" sudah ${Math.round(nearGoal.progress_percentage)}%! Sisa ${idr(nearGoal.target_amount - nearGoal.current_amount)} lagi.` });
  }

  // 10. Saran favorit untuk catatan yang sering berulang
  const known = new Set(templates.map((t) => t.name.toLowerCase()));
  const repeat = frequent.find((f) => f.n >= 5 && !known.has(String(f.note).toLowerCase()));
  if (repeat) {
    items.push({ id: `fav-${repeat.note}`, mood: "neutral", text: `Kamu sudah ${repeat.n}× catat "${repeat.note}" ${idr(repeat.amount)}. Jadikan favorit biar sekali ketuk?`, action: { label: "Jadikan favorit", type: "make-favorite", payload: repeat } });
  }

  // 11. Ringkasan 7 hari terakhir
  const weekAgo = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  const week = expenses.filter((t) => {
    const d = parseTxDate(t.transaction_date);
    return d && d >= weekAgo && d <= now;
  });
  if (week.length > 0) {
    const byCat = {};
    week.forEach((t) => { byCat[t.category_name || "Lainnya"] = (byCat[t.category_name || "Lainnya"] || 0) + (Number(t.amount) || 0); });
    const [topName, topAmt] = Object.entries(byCat).sort((a, b) => b[1] - a[1])[0];
    const weekTotal = week.reduce((a, t) => a + (Number(t.amount) || 0), 0);
    items.push({ id: "week", mood: "neutral", text: `7 hari terakhir kamu keluar ${idr(weekTotal)}, paling banyak di ${topName} (${idr(topAmt)}).` });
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
 * "kopi 25rb kemarin" -> { note, amount, date, type, category_id, is_talangan }
 * @param {string} text
 * @param {{ categories: {id:number,name:string,type:string}[], history?: {note:string, category_name:string}[], lastCategoryId?: Record<string, number>, now?: Date }} ctx
 */
export function parseQuickEntry(text, { categories: allCategories = [], history = [], lastCategoryId = {}, now = new Date() } = {}) {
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
  const categories = allCategories.filter((c) => c.type === type && !c.archived);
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

  // 4. kategori terakhir dipakai untuk tipe ini
  if (!category && lastCategoryId[type]) category = categories.find((c) => c.id === lastCategoryId[type]) || null;

  return {
    note: note || (type === "income" ? "Pemasukan" : "Pengeluaran"),
    amount: amount.value,
    date,
    type,
    is_talangan: type === "expense" && isReimburse,
    category_id: category ? category.id : null,
  };
}
