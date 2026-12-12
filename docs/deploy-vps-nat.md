# Pasang HaloKalin di VPS NAT (Sumopod) + Cloudflare Tunnel

Panduan ini untuk VPS NAT (tanpa IP publik sendiri, port 80/443 tidak tersedia), RAM 1–2 GB, Ubuntu 22.04/24.04.
Hasil akhirnya:

| Alamat | Isi | Jalan di VPS |
|---|---|---|
| `https://pencatatan.lxpx.my.id` | frontend (`frontend/out`) | Nginx, `127.0.0.1:8080` |
| `https://be.pencatatan.lxpx.my.id` | backend API | Node + PM2, `127.0.0.1:3001` |

Pengunjung → Cloudflare (HTTPS) → Cloudflare Tunnel → VPS. Tidak ada port web yang dibuka ke internet; yang terbuka hanya SSH.

> Ganti `lxpx.my.id`, `NAMA_USER`, `IP_NAT`, `PORT_SSH`, dan semua password di bawah dengan milikmu sendiri.

---

## 0. Persiapan (sekali saja)

1. **Backup database hosting lama.** Di phpMyAdmin hosting: pilih database → *Export* → *Quick* → SQL. Simpan file `.sql`-nya.
2. **Pindahkan DNS domain ke Cloudflare** (gratis):
   - Daftar di cloudflare.com → *Add a site* → `lxpx.my.id` → paket *Free*.
   - Cloudflare membaca record DNS yang ada. **Cek semuanya tersalin** (subdomain lain, record email/MX).
   - Di panel registrar tempat kamu membeli domain, ganti *nameserver* ke dua nameserver yang diberikan Cloudflare.
   - Tunggu status domain di Cloudflare jadi *Active* (beberapa menit sampai 24 jam).
   - Domain tetap diperpanjang di registrar lama; Cloudflare hanya mengurus DNS.
3. **Catat dari panel Sumopod:** `IP_NAT` dan `PORT_SSH` (port publik yang diteruskan ke SSH VPS).

---

## 1. Masuk & amankan VPS

Dari laptop (PowerShell):

```powershell
ssh root@IP_NAT -p PORT_SSH
```

Di VPS:

```bash
apt update && apt upgrade -y
apt install -y git curl ufw unzip

# user biasa (jangan jalankan aplikasi sebagai root)
adduser NAMA_USER
usermod -aG sudo NAMA_USER

# firewall: tolak semua yang masuk kecuali SSH (port di dalam VPS biasanya 22)
ufw default deny incoming
ufw default allow outgoing
ufw allow 22/tcp
ufw enable
```

Disarankan pakai SSH key (di laptop: `ssh-keygen`, lalu salin isi `~/.ssh/id_ed25519.pub` ke `/home/NAMA_USER/.ssh/authorized_keys` di VPS).

Mulai sekarang masuk sebagai user biasa:

```powershell
ssh NAMA_USER@IP_NAT -p PORT_SSH
```

### Swap 1 GB (wajib untuk RAM 1 GB, disarankan untuk 2 GB)

```bash
sudo fallocate -l 1G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee /etc/sysctl.d/99-swap.conf && sudo sysctl --system
```

---

## 2. Pasang Node.js 22 & PM2

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
node -v   # harus v22.x atau lebih baru
sudo npm install -g pm2
```

---

## 3. Pasang MariaDB (database ringan)

```bash
sudo apt install -y mariadb-server
sudo mysql_secure_installation   # jawab: set root password, hapus user anonim, tolak login root jarak jauh, hapus test db
```

Setelan hemat RAM:

```bash
sudo tee /etc/mysql/mariadb.conf.d/99-halokalin.cnf > /dev/null <<'EOF'
[mysqld]
bind-address = 127.0.0.1
innodb_buffer_pool_size = 128M
performance_schema = OFF
max_connections = 30
key_buffer_size = 8M
character-set-server = utf8mb4
collation-server = utf8mb4_unicode_ci
EOF
sudo systemctl restart mariadb
```

Buat database & user aplikasi:

```bash
sudo mysql <<'EOF'
CREATE DATABASE app_pencatatan CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'halokalin'@'localhost' IDENTIFIED BY 'GANTI_PASSWORD_DB_YANG_KUAT';
GRANT ALL PRIVILEGES ON app_pencatatan.* TO 'halokalin'@'localhost';
FLUSH PRIVILEGES;
EOF
```

### Import data lama

Dari laptop, kirim file backup ke VPS:

```powershell
scp -P PORT_SSH .\backup.sql NAMA_USER@IP_NAT:/home/NAMA_USER/
```

Di VPS:

```bash
# Dump dari MySQL 8 memakai collation yang tidak dikenal MariaDB; ganti dulu (aman dijalankan walau tidak ada)
sed -i 's/utf8mb4_0900_ai_ci/utf8mb4_unicode_ci/g' ~/backup.sql
mysql -u halokalin -p app_pencatatan < ~/backup.sql
```

Belum punya data (instalasi baru)? Lewati import; tabel dibuat otomatis saat backend pertama kali jalan.

---

## 4. Pasang backend

### Ambil kode dari GitHub

Repo `halokalin` privat, jadi buat *deploy key* (kunci khusus baca untuk VPS ini):

```bash
ssh-keygen -t ed25519 -C "vps-halokalin" -f ~/.ssh/halokalin_deploy -N ""
cat ~/.ssh/halokalin_deploy.pub
```

Salin hasilnya ke GitHub: repo `halokalin` → *Settings* → *Deploy keys* → *Add deploy key* (biarkan *Allow write access* tidak dicentang).

```bash
cat >> ~/.ssh/config <<'EOF'
Host github-halokalin
  HostName github.com
  User git
  IdentityFile ~/.ssh/halokalin_deploy
EOF

cd ~
git clone -b feat/v2-kategori-permanen git@github-halokalin:lintangpa/halokalin.git
cd halokalin/backend
npm ci --omit=dev
```

> Setelah v2 digabung ke `main`, ganti `-b feat/v2-kategori-permanen` jadi `-b main`.

### Buat file `.env`

```bash
nano ~/halokalin/backend/.env
```

Isi:

```
DB_HOST=127.0.0.1
DB_USER=halokalin
DB_PASSWORD=GANTI_PASSWORD_DB_YANG_KUAT
DB_NAME=app_pencatatan
PORT=3001
SESSION_TTL_DAYS=30
RESET_SECRET=ISI_KODE_ACAK_PANJANG
```

Buat `RESET_SECRET` acak: `openssl rand -hex 24`. Kode ini dipakai di halaman `/admin/reset` untuk mereset password user.

```bash
chmod 600 ~/halokalin/backend/.env
```

### Jalankan dengan PM2

```bash
cd ~/halokalin/backend
pm2 start index.js --name halokalin-api
pm2 logs halokalin-api --lines 30   # tunggu sampai muncul "Database siap"
pm2 save
pm2 startup   # jalankan perintah sudo yang dicetaknya, supaya hidup lagi setelah VPS restart
```

Cek:

```bash
curl -s http://127.0.0.1:3001/api/periods   # harus menjawab {"message":"Token tidak ditemukan"}
```

Saat pertama start, migrasi database jalan otomatis (log: `[migrasi] ... selesai`). Kalau muncul `Migrasi database GAGAL`, lihat bagian *Masalah umum*.

---

## 5. Pasang frontend

### Build di laptop (bukan di VPS)

Build Next.js butuh RAM lebih dari 1 GB, jadi build di laptop:

```powershell
cd D:\App\Project\app-pencatatan\frontend
$env:NEXT_PUBLIC_API_URL = "https://be.pencatatan.lxpx.my.id/api"; npx next build
```

Hasilnya di folder `frontend\out`. Kirim ke VPS:

```powershell
scp -P PORT_SSH -r .\out NAMA_USER@IP_NAT:/home/NAMA_USER/halokalin-web-baru
```

### Nginx

```bash
sudo apt install -y nginx
sudo mkdir -p /var/www/halokalin
sudo rsync -a --delete ~/halokalin-web-baru/ /var/www/halokalin/

sudo tee /etc/nginx/sites-available/halokalin > /dev/null <<'EOF'
server {
    listen 127.0.0.1:8080;
    server_name pencatatan.lxpx.my.id;
    root /var/www/halokalin;
    index index.html;

    # Next.js static export dengan trailingSlash: /transactions/ -> /transactions/index.html
    location / {
        try_files $uri $uri/ $uri.html /404.html;
    }

    # file aset Next.js bernama hash -> boleh disimpan lama di browser
    location /_next/static/ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    gzip on;
    gzip_types text/css application/javascript application/json image/svg+xml;
}
EOF

sudo ln -sf /etc/nginx/sites-available/halokalin /etc/nginx/sites-enabled/halokalin
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl reload nginx
curl -sI http://127.0.0.1:8080/welcome/ | head -1   # harus HTTP/1.1 200 OK
```

---

## 6. Cloudflare Tunnel (pengganti port 80/443)

Cara termudah lewat dashboard:

1. Cloudflare → **Zero Trust** → *Networks* → **Tunnels** → *Create a tunnel* → pilih **Cloudflared** → beri nama `halokalin`.
2. Pilih sistem *Debian/Ubuntu 64-bit*. Cloudflare menampilkan perintah pemasangan berisi **token**. Jalankan perintah itu di VPS, bentuknya kira-kira:

   ```bash
   curl -L --output cloudflared.deb https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb
   sudo dpkg -i cloudflared.deb
   sudo cloudflared service install TOKEN_DARI_DASHBOARD
   ```

   Status tunnel di dashboard berubah jadi **Healthy**.
3. Tambahkan dua **Public hostname**:

   | Subdomain | Domain | Type | URL |
   |---|---|---|---|
   | `pencatatan` | `lxpx.my.id` | HTTP | `localhost:8080` |
   | `be.pencatatan` | `lxpx.my.id` | HTTP | `localhost:3001` |

   Cloudflare membuat record DNS-nya otomatis dan memasang HTTPS.

   > Subdomain dua tingkat (`be.pencatatan`) tercakup sertifikat gratis Cloudflare hanya kalau *Advanced Certificate* aktif. Kalau browser menampilkan error sertifikat untuk `be.pencatatan.lxpx.my.id`, pakai satu tingkat saja, misalnya `api-pencatatan.lxpx.my.id`, lalu build ulang frontend dengan `NEXT_PUBLIC_API_URL` yang baru.

4. Buka `https://pencatatan.lxpx.my.id` → harus tampil landing page HaloKalin, dan login berjalan.

---

## 7. Backup database otomatis (tiap hari, simpan 14 hari)

```bash
mkdir -p ~/backups
cat > ~/backup-halokalin.sh <<'EOF'
#!/bin/sh
set -e
# kredensial dibaca dari ~/.my.cnf, bukan ditulis di sini
mysqldump --single-transaction --routines app_pencatatan | gzip > "$HOME/backups/halokalin-$(date +%F).sql.gz"
find "$HOME/backups" -name 'halokalin-*.sql.gz' -mtime +14 -delete
EOF
chmod 700 ~/backup-halokalin.sh

cat > ~/.my.cnf <<'EOF'
[client]
user=halokalin
password=GANTI_PASSWORD_DB_YANG_KUAT
EOF
chmod 600 ~/.my.cnf

( crontab -l 2>/dev/null; echo "30 2 * * * $HOME/backup-halokalin.sh" ) | crontab -
~/backup-halokalin.sh && ls -lh ~/backups   # uji sekali
```

Sesekali unduh backup ke laptop (backup yang hanya ada di VPS ikut hilang kalau VPS rusak):

```powershell
scp -P PORT_SSH NAMA_USER@IP_NAT:/home/NAMA_USER/backups/halokalin-*.sql.gz .
```

---

## 8. Update aplikasi

**Backend** (setelah ada commit baru di GitHub):

```bash
~/backup-halokalin.sh                 # backup dulu, terutama kalau ada migrasi baru
cd ~/halokalin && git pull
cd backend && npm ci --omit=dev
pm2 restart halokalin-api && pm2 logs halokalin-api --lines 20
```

**Frontend:** build di laptop (langkah 5), kirim folder `out` ke `~/halokalin-web-baru`, lalu:

```bash
sudo rsync -a --delete ~/halokalin-web-baru/ /var/www/halokalin/
```

Kalau ada perubahan API, update backend dan frontend bersamaan.

---

## 9. Masalah umum

| Gejala | Cek |
|---|---|
| Aplikasi bilang "Server sedang bermasalah dengan database" | `pm2 logs halokalin-api` → biasanya password DB salah di `.env` atau MariaDB mati (`sudo systemctl status mariadb`). Setelah diperbaiki: `pm2 restart halokalin-api` |
| Halaman bisa dibuka tapi login gagal / "Tidak bisa terhubung ke server" | `curl http://127.0.0.1:3001/api/periods` di VPS; cek hostname `be.pencatatan` di tunnel; pastikan frontend di-build dengan `NEXT_PUBLIC_API_URL` yang benar |
| `502 Bad Gateway` dari Cloudflare | layanan di VPS mati: `pm2 status`, `sudo systemctl status nginx`, `sudo systemctl status cloudflared` |
| Halaman selain beranda 404 | konfigurasi Nginx `try_files` (langkah 5) belum dipakai: `sudo nginx -t && sudo systemctl reload nginx` |
| Import SQL gagal "Unknown collation utf8mb4_0900_ai_ci" | jalankan perintah `sed` di langkah 3 |
| VPS lambat / proses mati sendiri | `free -h` → pastikan swap aktif; `pm2 monit` untuk melihat pemakaian RAM |

Perintah berguna:

```bash
pm2 status                      # status backend
pm2 logs halokalin-api          # log backend
sudo journalctl -u cloudflared -n 50   # log tunnel
free -h && df -h                # RAM & disk
```
