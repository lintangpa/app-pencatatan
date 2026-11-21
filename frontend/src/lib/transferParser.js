// Membaca teks OCR dari screenshot bukti transfer / pembayaran m-banking & e-wallet
// (BRImo, BCA, Jenius, OCTO, ShopeePay, GoPay, OVO, DANA, dll).
// Hasilnya satu transaksi (ditambah baris biaya admin bila ada), bukan daftar item seperti struk belanja.
import { parseReceiptDate } from "@/lib/receiptParser";

// Penanda bukti transfer/pembayaran
const TRANSFER_MARKERS = [
  /transaksi (anda )?(telah )?berhasil/i, /transfer berhasil/i, /pembayaran berhasil/i, /transaction successful/i,
  /\bsukses\b/i, /\bberhasil\b/i, /rincian pembayaran/i, /detail transaksi/i,
  /\bnominal\b/i, /\bamount\b/i, /biaya admin/i, /\bfee\b/i,
  /nama (tujuan|penerima)/i, /\bpenerima\b/i, /rekening tujuan/i, /bank tujuan/i, /nomor tujuan/i,
  /id transaksi/i, /no\.? ?transaksi/i, /(nomor|no\.?) ?referensi/i, /reference/i,
  /pembayaran (ke|dari)/i, /sumber dana/i, /transfer (keluar|masuk)/i, /bi-?fast/i,
  /\b(brimo|bca|jenius|octo|livin|mandiri|bni|bsi|seabank|blu|shopeepay|gopay|ovo|dana|bangkok bank)\b/i,
];
// Penanda struk belanja (supaya struk tidak salah dikira bukti transfer)
const SHOP_MARKERS = [/\btunai\b/i, /\bkembali(an)?\b/i, /\bkasir\b/i, /\bppn\b/i, /harga jual/i, /sub ?total/i, /total item/i, /\bdisc\b/i, /npwp/i];

export function isTransferReceipt(text) {
  const t = String(text || "");
  const transferScore = TRANSFER_MARKERS.filter((re) => re.test(t)).length;
  const shopScore = SHOP_MARKERS.filter((re) => re.test(t)).length;
  return transferScore >= 3 && transferScore > shopScore * 2;
}

const FOREIGN_CURRENCY = [
  { code: "THB", re: /\bTH[B3]\b|baht/i },
  { code: "USD", re: /\bUSD\b|US\$/i },
  { code: "SGD", re: /\bSGD\b|S\$/i },
  { code: "MYR", re: /\bMYR\b|\bRM\s?\d/i },
  { code: "EUR", re: /\bEUR\b|€\s?\d/i },
];

// "Rp80.000.000" / "IDR 60,000.00" / "-rp 65.490" / "10,00000" (desimal kecil menempel) / "400,000.00"
function parseMoney(str) {
  const s = String(str || "");
  const re = /(rp|idr)?\s*-?\s*(\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{2})?|\d{1,3}[.,]\d{5}|\d{1,9}(?:[.,]\d{2})?)(?![\d@])/gi;
  const out = [];
  for (const m of s.matchAll(re)) {
    let num = m[2];
    const hasCurrency = !!m[1];
    // angka referensi/rekening (terlalu panjang tanpa pemisah) bukan nominal
    if (/^\d{10,}$/.test(num)) continue;
    // "10,00000" = "10,000" + desimal "00" yang menempel
    if (/^\d{1,3}[.,]\d{5}$/.test(num)) num = num.slice(0, -2);
    // buang desimal ",00"/".00" di akhir
    num = num.replace(/^(.*\d)[.,]\d{2}$/, (all, head) => (/[.,]\d{3}$/.test(head) || /^\d+$/.test(head) ? head : all));
    const value = parseInt(num.replace(/[.,]/g, ""), 10);
    const thousandsSep = /[.,]\d{3}/.test(m[2]);
    if (!value) continue;
    // angka tanpa mata uang & tanpa pemisah ribuan (mis. "0430", jam) diabaikan
    if (!hasCurrency && !thousandsSep) continue;
    out.push({ value, hasCurrency, index: m.index });
  }
  return out;
}

const lines = (text) => String(text || "").split(/\r?\n/).map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);

// Ambil nilai untuk sebuah label: di baris yang sama (setelah label) atau baris berikutnya
function valueAfterLabel(ls, labelRe, { maxLookahead = 2, isValue = (v) => !!v } = {}) {
  for (let i = 0; i < ls.length; i++) {
    const m = ls[i].match(labelRe);
    if (!m) continue;
    const rest = ls[i].slice(m.index + m[0].length).replace(/^[\s:|-]+/, "").trim();
    if (isValue(rest)) return rest;
    for (let j = 1; j <= maxLookahead && i + j < ls.length; j++) {
      if (isValue(ls[i + j])) return ls[i + j];
    }
  }
  return null;
}

const moneyIn = (str) => {
  if (!str) return null;
  if (/gratis|free/i.test(str)) return 0;
  const m = parseMoney(str);
  return m.length ? m[0].value : null;
};

const LABEL_LINE = /^(tanggal|waktu|nomor|no\.?|id|sumber|jenis|bank|nama|alias|catatan|berita|nominal|biaya|total|rekening|dari|ke|penerima|metode|status|fee|amount|from|to|reference|transaction)\b/i;

const titleCase = (s) =>
  s.toLowerCase().replace(/\b([a-z])/g, (c) => c.toUpperCase()).replace(/\s+/g, " ").trim();

const cleanName = (s) =>
  String(s || "")
    .replace(/[^a-zA-Z0-9 .&'-]/g, " ")
    .replace(/\b\d{6,}\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/**
 * @returns {{ kind: "transfer", store: string|null, date: string|null, total: number|null,
 *             type: "income"|"expense", currency: string, items: {name:string, amount:number}[] }}
 */
export function parseTransferReceipt(text) {
  const ls = lines(text);
  const all = ls.join("\n");

  const currency = FOREIGN_CURRENCY.find((c) => c.re.test(all))?.code || "IDR";
  const app = all.match(/\b(brimo|bca|jenius|octo ?mobile|octo|livin|mandiri|bni|bsi|seabank|blu|shopeepay|gopay|ovo|dana|bangkok bank)\b/i)?.[1] || null;

  // ---- nominal ----
  const hasMoney = (v) => moneyIn(v) !== null;
  const totalVal = moneyIn(valueAfterLabel(ls, /^total( pembayaran| bayar| transfer)?\b/i, { isValue: hasMoney }));
  const nominalVal = moneyIn(valueAfterLabel(ls, /^(nominal|amount|jumlah( transfer)?)\b/i, { isValue: hasMoney }));
  const adminRaw = valueAfterLabel(ls, /^(biaya admin|biaya transaksi|biaya|fee|admin)\b/i, { isValue: (v) => /gratis|free/i.test(v) || hasMoney(v) });
  const adminVal = moneyIn(adminRaw) || 0;
  // nominal "utama" di bagian atas (mis. Jenius "Rp 50.000", ShopeePay "-Rp 65.490")
  const headline = parseMoney(all).filter((m) => m.hasCurrency)[0]?.value ?? null;
  const largest = Math.max(0, ...parseMoney(all).map((m) => m.value));

  let nominal = nominalVal ?? (totalVal != null ? totalVal - adminVal : null) ?? headline ?? (largest || null);
  if (nominal != null && totalVal != null && nominalVal == null && adminVal === 0) nominal = totalVal;
  const total = totalVal ?? (nominal != null ? nominal + adminVal : null);

  // ---- arah transaksi ----
  const income = /transfer masuk|dana masuk|uang masuk|\bditerima\b|received|incoming|top ?up berhasil/i.test(all)
    && !/transfer keluar/i.test(all);
  const isPayment = /pembayaran ke|\bbayar\b|rincian pembayaran|merchant|pembelian|qris/i.test(all) && !/transfer (berhasil|keluar)|bi-?fast|rekening tujuan|nama tujuan/i.test(all);

  // ---- deskripsi ----
  const notLabel = (v) => !!v && v !== "-" && !LABEL_LINE.test(v) && /[a-z]/i.test(v);
  const berita = valueAfterLabel(ls, /^(berita|catatan|keterangan|pesan|deskripsi)\b/i, { maxLookahead: 1, isValue: notLabel });
  const recipientRaw = valueAfterLabel(ls, /^(nama tujuan|nama penerima|penerima|pembayaran ke|ke|to|tujuan|merchant)\b/i, { maxLookahead: 1, isValue: notLabel });
  const senderRaw = valueAfterLabel(ls, /^(dibayar oleh|dari|sumber dana|from|pengirim)\b/i, { maxLookahead: 1, isValue: notLabel });
  const recipient = recipientRaw ? titleCase(cleanName(recipientRaw)) : null;
  const sender = senderRaw ? titleCase(cleanName(senderRaw)) : null;

  let note;
  if (berita) note = berita.charAt(0).toUpperCase() + berita.slice(1);
  else if (income) note = sender ? `Transfer dari ${sender}` : "Transfer masuk";
  else if (recipient) note = `${isPayment ? "Bayar" : "Transfer ke"} ${recipient}`;
  else note = isPayment ? "Pembayaran" : "Transfer";

  // ---- tanggal: utamakan baris berlabel tanggal/waktu ----
  let date = null;
  ls.forEach((l, i) => {
    if (date || !/(tanggal|waktu|date|time)/i.test(l)) return;
    date = parseReceiptDate([l, ls[i + 1] || ""].join(" "));
  });
  if (!date) date = parseReceiptDate(all);

  const items = [];
  if (nominal) items.push({ name: note, amount: nominal });
  if (adminVal > 0) items.push({ name: "Biaya admin", amount: adminVal });

  return {
    kind: "transfer",
    store: app ? app.replace(/\b\w/g, (c) => c.toUpperCase()) : null,
    date,
    total,
    type: income ? "income" : "expense",
    currency,
    items,
  };
}
