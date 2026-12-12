# Perencanaan Implementasi (Issue / Task)

Dokumen ini berisi rincian perencanaan (*implementation plan*) untuk 4 fitur/perbaikan pada aplikasi pencatatan keuangan. Silakan ikuti tahapan-tahapan di bawah ini untuk mengimplementasikan solusi.

## 1. Sinkronisasi Penghapusan Kategori dengan Riwayat Savings
**Masalah**: Ketika sebuah kategori yang dialokasikan untuk *savings* dihapus, transaksi terkait otomatis terhapus (karena `ON DELETE CASCADE` di database), namun riwayat tabungan (`savings_histories`) tidak ikut terhapus dan saldo tabungan (`current_amount` pada `savings_goals`) tidak berkurang.

**Tahapan Implementasi (Backend):**
1. Buka file `backend/index.js` dan cari endpoint penghapusan kategori: `DELETE /api/categories/:id`.
2. Sebelum mengeksekusi *query* `DELETE FROM category_budgets`, buat *query* untuk mencari semua `transactions` yang terkait dengan `category_budget_id` tersebut.
3. Lakukan *loop* (iterasi) pada hasil transaksi yang ditemukan. Untuk setiap transaksi, cek apakah ada data di tabel `savings_histories` dengan `transaction_id` yang cocok.
4. Jika riwayat tabungan ditemukan, kurangi nominal `current_amount` di tabel `savings_goals` sesuai dengan `amount_added` dari riwayat tersebut.
5. Hapus baris riwayat tersebut dari `savings_histories`.
6. Setelah semua transaksi dan *savings* terkait disinkronkan, jalankan eksekusi akhir untuk menghapus kategori: `DELETE FROM category_budgets WHERE id = ?`.


## 2. Fitur Seting Default Bulan Aktif
**Masalah**: Saat ini bulan aktif selalu mengacu pada bulan/tanggal saat ini (berdasarkan fungsi `new Date()`). Pengguna ingin bisa mengatur "default" bulan aktif (baik untuk Dashboard maupun Transactions).

**Tahapan Implementasi (Frontend):**
1. **Halaman Pengaturan (opsional)**: Buat opsi/dropdown di halaman *Setting* (atau halaman yang relevan) yang memungkinkan pengguna memilih default bulan, lalu simpan datanya ke `localStorage` (contoh: `localStorage.setItem('defaultActiveMonth', '2024-05')`).
2. **Penyesuaian Transactions**:
   - Buka `frontend/src/app/transactions/page.js`.
   - Inisialisasi awal *state* `selectedMonth` biarkan dengan `new Date().toISOString().slice(0, 7)`.
   - Gunakan hook `useEffect` untuk membaca `localStorage.getItem('defaultActiveMonth')` setelah komponen di-*mount*. Jika nilainya ada, perbarui *state* `selectedMonth`. (*Catatan: Jangan membaca `localStorage` langsung di `useState` untuk menghindari Hydration Error Next.js*).
3. **Penyesuaian Dashboard**:
   - Buka `frontend/src/app/page.js`.
   - Pada fungsi `fetchData`, cari kode di mana nilai `currentMonth` dan `currentYear` di-*hardcode* dari `new Date()`.
   - Ubah logika tersebut untuk membaca `localStorage.getItem('defaultActiveMonth')` terlebih dahulu. Jika ditemukan, lakukan pemisahan (split) *string* untuk mendapatkan bulan dan tahun aktif. Jika tidak ada, gunakan `new Date()` sebagai _fallback_.


## 3. Proteksi Akses (Redirect ke Login Page)
**Masalah**: Jika pengguna yang belum *login* mengakses menu/halaman dari URL secara langsung, halaman sempat merender UI (berkedip) sebelum akhirnya diarahkan kembali ke halaman login.

**Tahapan Implementasi (Frontend):**
1. Buat komponen baru bernama `AuthWrapper.jsx` di dalam folder `components` (atau `lib`).
2. Di dalam `AuthWrapper`, gunakan hook `usePathname` dari `next/navigation` untuk mendapatkan path URL saat ini.
3. Gunakan `useEffect` untuk mengecek ketersediaan token di `localStorage` (`localStorage.getItem('token')`).
4. Jika tidak ada token dan *path* saat ini bukanlah `/login` atau `/register`, arahkan pengguna secara paksa menggunakan `router.push('/login')`.
5. Selama proses pengecekan belum selesai (misalnya menggunakan *state* `isChecking`), kembalikan tampilan kosong (`return null;`) atau kembalikan komponen `Loading`. Hal ini mencegah render UI yang "berkedip".
6. Bungkus `{children}` pada `frontend/src/app/layout.js` dengan komponen `AuthWrapper` tersebut.


## 4. Optimasi Ukuran File Cetak PDF
**Masalah**: Dokumen PDF laporan yang dihasilkan dengan library `jsPDF` memiliki ukuran file (MB) yang terlalu besar dan tidak efisien.

**Tahapan Implementasi (Frontend):**
1. Buka file `frontend/src/lib/exportPdf.js`.
2. Aktifkan opsi kompresi *stream* bawaan pada `jsPDF`. Ubah inisialisasi dokumen dari `const doc = new jsPDF();` menjadi:
   ```javascript
   const doc = new jsPDF({ compress: true });
   ```
3. Kompresi gambar logo saat disisipkan ke dalam PDF. Cari baris pemanggilan `doc.addImage(...)` dan tambahkan parameter *alias* `FAST` di ujung argumen. Ubah:
   ```javascript
   doc.addImage('/hk.png', 'PNG', 14, 10, 8, 8);
   ```
   Menjadi:
   ```javascript
   doc.addImage('/hk.png', 'PNG', 14, 10, 8, 8, undefined, 'FAST');
   ```
4. Sebagai langkah pencegahan ekstra, perkecil resolusi dan kompres ukuran *file* fisik `/public/hk.png` menjadi sekecil mungkin jika belum dilakukan (menggunakan layanan seperti TinyPNG atau kompresi gambar standar).
