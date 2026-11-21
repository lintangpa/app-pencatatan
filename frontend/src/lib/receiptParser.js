// Mengubah teks hasil OCR (Tesseract) dari struk/nota belanja menjadi daftar item.
// Heuristik ini disesuaikan untuk struk toserba/minimarket Indonesia
// (Indomaret, Alfamart, supermarket), contoh baris:
//   "SUSU UHT COKLAT     2    6,500    13,000"
//   "ROTI TAWAR                       15.900"
//   "INDOMIE GORENG"            <- nama di baris sendiri
//   "  3 X 3.100        9.300"  <- qty & harga di baris berikutnya
//   "DISC                       -2.000"
// Hasilnya tidak selalu sempurna, karena itu user tetap bisa mengedit sebelum menyimpan.

// Angka harga: 13.000 / 13,000 / 1.250.000 / 13.000,00 / 13000 (minimal 4 digit tanpa pemisah)
// (tidak menempel ke huruf, agar "AQUA 1500ML" tidak dianggap harga)
const PRICE_RE = /\(?-?\s?(?:rp\.?\s?)?(?<![a-z\d])(?:\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{4,7})(?![a-z]{2}|\d)\)?/gi;

// Baris ringkasan pembayaran — menandai daftar item sudah selesai
const TOTAL_RE = /\b(sub\s?-?total|grand\s?total|total|jumlah|tagihan|harga\s?jual)\b/i;
const SUBTOTAL_RE = /\bsub\s?-?total\b/i;
const NOT_REAL_TOTAL_RE = /\b(item|qty|jml\s?item|disc|diskon|hemat|potongan|ppn|pajak|tax)\b/i;

// Baris yang bukan item belanja
const SKIP_RE = /\b(tunai|cash|kembali|kembalian|change|ppn|dpp|pajak|tax|debit|kredit|credit|card|kartu|bayar|payment|qris|ovo|gopay|dana|shopeepay|linkaja|npwp|telp|tlp|phone|kasir|cashier|member|poin|point|saldo|struk|receipt|terima\s?kasih|thank|layanan|konsumen|kritik|saran|sms|wa\b|whatsapp|www|http|\.com|\.co\.id|jl\.?|jalan|no\.\s?trx|trx|ref|invoice)\b/i;

// Potongan harga — dikurangkan dari item sebelumnya
const DISCOUNT_RE = /\b(disc|diskon|discount|potongan|promo|voucher|hemat|cashback)\b/i;

// Perbaiki salah baca OCR yang umum di dalam angka (O→0, l/I→1)
const fixDigits = (line) =>
  line.replace(/[\dOolI.,]{3,}/g, (tok) => (/\d/.test(tok) ? tok.replace(/[Oo]/g, "0").replace(/[lI]/g, "1") : tok));

// "13.000" / "13,000" / "13.000,00" / "Rp13000" -> 13000
export function parseAmount(token) {
  let s = String(token).replace(/rp\.?/i, "").replace(/[^\d.,]/g, "");
  if (!s) return NaN;
  // buang desimal di akhir (",00" / ".00") bila ada pemisah ribuan sebelumnya
  s = s.replace(/^(.*\d[.,]\d{3})[.,]\d{2}$/, "$1");
  return parseInt(s.replace(/[.,]/g, ""), 10);
}

const letterCount = (s) => (s.match(/[a-z]/gi) || []).length;

// Bersihkan nama item: buang kode barang/barcode, qty, simbol sisa OCR
const cleanName = (s) =>
  s
    .replace(/\b\d{6,}\b/g, " ") // barcode / PLU
    .replace(/(^|\s)[x@*#:=|_~]+(?=\s|$)/gi, " ")
    .replace(/[|_~*#=<>{}[\]]+/g, " ")
    .replace(/\s+\d+([.,]\d+)?\s*(x|pcs|pc|buah|bh)?\s*$/i, "") // qty di akhir nama
    .replace(/\s{2,}/g, " ")
    .trim()
    .replace(/^[^a-z0-9]+|[^a-z0-9)%]+$/gi, "");

const MONTHS = {
  jan: 1, feb: 2, peb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7,
  agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

const toIsoDate = (y, m, d) => {
  y = Number(y);
  if (y < 100) y += 2000;
  m = Number(m);
  d = Number(d);
  if (y < 2000 || y > 2099 || m < 1 || m > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
};

export function parseReceiptDate(text) {
  const t = fixDigits(text);
  let m = t.match(/\b(20\d{2})[\/\-.](\d{1,2})[\/\-.](\d{1,2})\b/);
  if (m) {
    const iso = toIsoDate(m[1], m[2], m[3]);
    if (iso) return iso;
  }
  m = t.match(/\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2}|\d{4})\b/);
  if (m) {
    const iso = toIsoDate(m[3], m[2], m[1]);
    if (iso) return iso;
  }
  m = t.match(/\b(\d{1,2})[\s\-.\/]*([a-z]{3})[a-z]*[\s\-.\/]*(\d{2}|\d{4})\b/i);
  if (m && MONTHS[m[2].toLowerCase()]) {
    const iso = toIsoDate(m[3], MONTHS[m[2].toLowerCase()], m[1]);
    if (iso) return iso;
  }
  return null;
}

/**
 * @returns {{ store: string|null, date: string|null, total: number|null,
 *             items: { name: string, amount: number }[] }}
 */
export function parseReceipt(rawText) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => fixDigits(l).replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const items = [];
  let total = null;
  let subtotal = null;
  let pendingName = null;
  let itemsDone = false;

  const store = lines.slice(0, 3).find((l) => letterCount(l) >= 3 && !SKIP_RE.test(l)) || null;

  for (const line of lines) {
    const prices = [...line.matchAll(PRICE_RE)];
    const last = prices[prices.length - 1];
    const amount = last ? parseAmount(last[0]) : NaN;
    const afterPrice = last ? line.slice(last.index + last[0].length) : "";
    // harga harus berada di akhir baris (boleh diikuti penanda pajak "A" / "*" atau minus "1.000-")
    const priceAtEnd = last && /^\s*[a-z*#-]?\s*$/i.test(afterPrice);
    const hasPrice = priceAtEnd && amount >= 100;

    if (TOTAL_RE.test(line) && hasPrice && !NOT_REAL_TOTAL_RE.test(line)) {
      if (SUBTOTAL_RE.test(line)) subtotal = subtotal ?? amount;
      else total = total ?? amount;
      itemsDone = true;
      pendingName = null;
      continue;
    }
    if (itemsDone) continue;

    // Baris tanggal/jam (mis. "Tgl 2 Nov 2026") — tahunnya jangan dianggap harga
    if (parseReceiptDate(line)) {
      pendingName = null;
      continue;
    }

    if (!hasPrice) {
      // Baris nama saja — kemungkinan qty/harganya di baris berikutnya
      const name = cleanName(line);
      pendingName = letterCount(name) >= 2 && !SKIP_RE.test(line) && !TOTAL_RE.test(line) ? name : null;
      continue;
    }

    const isNegative = /^\(|-/.test(last[0].trim()) || /-\s*$/.test(line.slice(0, last.index)) || /-/.test(afterPrice);
    const textBeforeNumbers = line.slice(0, prices[0].index);

    if (DISCOUNT_RE.test(line) || isNegative) {
      if (items.length > 0) {
        const prev = items[items.length - 1];
        prev.amount = Math.max(prev.amount - amount, 0);
      }
      pendingName = null;
      continue;
    }

    if (SKIP_RE.test(line)) {
      pendingName = null;
      continue;
    }

    let name = cleanName(textBeforeNumbers);
    if (letterCount(name) < 2) name = pendingName;
    pendingName = null;
    if (!name) continue;

    items.push({ name, amount });
  }

  return { store, date: parseReceiptDate(rawText), total: total ?? subtotal, items };
}
