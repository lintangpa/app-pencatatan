// Pintu masuk parser Scan Nota: deteksi jenis gambar lalu pakai parser yang sesuai.
//   - struk belanja (Indomaret, Alfamart, supermarket)  -> banyak item
//   - bukti transfer / pembayaran m-banking & e-wallet  -> satu transaksi (+ biaya admin)
import { parseReceipt } from "@/lib/receiptParser";
import { isTransferReceipt, parseTransferReceipt } from "@/lib/transferParser";

export function parseScan(text) {
  if (isTransferReceipt(text)) return parseTransferReceipt(text);
  return { kind: "shopping", type: "expense", currency: "IDR", ...parseReceipt(text) };
}
