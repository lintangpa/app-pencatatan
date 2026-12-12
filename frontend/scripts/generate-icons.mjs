// Buat semua ikon HaloKalin dari file sumber di public/brand.
// Jalankan ulang setiap kali logo berubah: npm run icons
//
// Sumber:
//   public/brand/app-icon-1024.png   ikon aplikasi (kotak hijau)  → favicon, PWA, apple-touch, ikon Android lama
//   public/brand/app-icon.svg        versi vektornya, disalin ke /app-icon.svg untuk browser
//   public/brand/logo-mark-white.svg logo putih tanpa latar      → lapisan depan ikon adaptif Android
//   public/brand/logo-mark.svg       logo hijau tanpa latar      → splash screen Android
import sharp from "sharp";
import { readFile, writeFile, readdir, access, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pub = (...p) => path.join(root, "public", ...p);
const res = (...p) => path.join(root, "android", "app", "src", "main", "res", ...p);

const appIconSvg = await readFile(pub("brand", "app-icon.svg"));
const logoWhiteSvg = await readFile(pub("brand", "logo-mark-white.svg"));
const logoSvg = await readFile(pub("brand", "logo-mark.svg"));

// app-icon.svg memakai filter yang tidak bisa dirender sharp, jadi sumber rasternya app-icon-1024.png
const appIconHiRes = await readFile(pub("brand", "app-icon-1024.png"));
const appIcon = (size) => sharp(appIconHiRes).resize(size, size, { kernel: "lanczos3" }).png();

// ---------- Web ----------
const webPngs = {
  "favicon-16x16.png": 16,
  "favicon-32x32.png": 32,
  "apple-touch-icon.png": 180,
  "android-chrome-192x192.png": 192,
  "android-chrome-512x512.png": 512,
  "app-icon-192.png": 192,
  "app-icon-512.png": 512,
};
for (const [name, size] of Object.entries(webPngs)) {
  await appIcon(size).toFile(pub(name));
}
// iOS tidak mendukung transparansi di apple-touch-icon: beri latar hijau di sudutnya
await sharp(await appIcon(180).toBuffer()).flatten({ background: "#008145" }).toFile(pub("apple-touch-icon.png"));
await writeFile(pub("app-icon.svg"), appIconSvg);

// favicon.ico berisi PNG 16, 32, 48
async function makeIco(sizes) {
  const images = await Promise.all(sizes.map((s) => appIcon(s).toBuffer()));
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const dir = Buffer.alloc(16 * images.length);
  let offset = 6 + dir.length;
  images.forEach((img, i) => {
    const s = sizes[i];
    dir.writeUInt8(s >= 256 ? 0 : s, i * 16);
    dir.writeUInt8(s >= 256 ? 0 : s, i * 16 + 1);
    dir.writeUInt8(0, i * 16 + 2);
    dir.writeUInt8(0, i * 16 + 3);
    dir.writeUInt16LE(1, i * 16 + 4);
    dir.writeUInt16LE(32, i * 16 + 6);
    dir.writeUInt32LE(img.length, i * 16 + 8);
    dir.writeUInt32LE(offset, i * 16 + 12);
    offset += img.length;
  });
  return Buffer.concat([header, dir, ...images]);
}
const ico = await makeIco([16, 32, 48]);
await writeFile(pub("favicon.ico"), ico);
await writeFile(path.join(root, "src", "app", "favicon.ico"), ico);
console.log("✓ ikon web");

// ---------- Android ----------
const hasAndroid = await access(res()).then(() => true, () => false);
if (!hasAndroid) {
  console.log("- folder android belum ada, ikon Android dilewati");
  process.exit(0);
}

const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, scale] of Object.entries(densities)) {
  const legacy = Math.round(48 * scale);
  const fg = Math.round(108 * scale);

  // Ikon lama (Android 7 ke bawah): ikon kotak & versi bulat
  await appIcon(legacy).toFile(res(`mipmap-${d}`, "ic_launcher.png"));
  const circle = Buffer.from(
    `<svg width="${legacy}" height="${legacy}"><circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}"/></svg>`
  );
  await sharp(await appIcon(legacy).toBuffer())
    .resize(Math.round(legacy * 1.12), Math.round(legacy * 1.12)) // perbesar sedikit agar sudut bulat ikon tidak terlihat
    .extract({
      left: Math.round(legacy * 0.06),
      top: Math.round(legacy * 0.06),
      width: legacy,
      height: legacy,
    })
    .composite([{ input: circle, blend: "dest-in" }])
    .png()
    .toFile(res(`mipmap-${d}`, "ic_launcher_round.png"));

  // Ikon adaptif (Android 8+): logo putih di tengah. Seluruh uang kertas harus muat di lingkaran aman 66dp dari 108dp
  const logoW = Math.round(fg * 0.52);
  const logo = await sharp(logoWhiteSvg, { density: 300 }).resize({ width: logoW }).png().toBuffer();
  await sharp({ create: { width: fg, height: fg, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toFile(res(`mipmap-${d}`, "ic_launcher_foreground.png"));

  // Ikon splash Android 12+: kanvas 288dp, isi harus muat di lingkaran 192dp di tengah
  const sp = Math.round(288 * scale);
  const spLogo = await sharp(logoSvg, { density: 300 }).resize({ width: Math.round(150 * scale) }).png().toBuffer();
  await mkdir(res(`drawable-${d}`), { recursive: true });
  await sharp({ create: { width: sp, height: sp, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite([{ input: spLogo, gravity: "center" }])
    .png()
    .toFile(res(`drawable-${d}`, "splash_icon.png"));
}

// Latar ikon adaptif: gradasi hijau yang sama dengan app-icon.svg
await writeFile(
  res("drawable", "ic_launcher_background.xml"),
  `<?xml version="1.0" encoding="utf-8"?>
<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle">
    <gradient
        android:angle="315"
        android:startColor="#00A05A"
        android:endColor="#006636"
        android:type="linear" />
</shape>
`
);
for (const f of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
  await writeFile(
    res("mipmap-anydpi-v26", f),
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_background"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`
  );
}

// Splash screen Android 11 ke bawah: logo hijau di tengah layar putih, ukuran mengikuti file splash bawaan
const splashDirs = (await readdir(res())).filter((d) => d === "drawable" || d.startsWith("drawable-land") || d.startsWith("drawable-port"));
for (const d of splashDirs) {
  const file = res(d, "splash.png");
  const exists = await access(file).then(() => true, () => false);
  if (!exists) continue;
  const { width, height } = await sharp(file).metadata();
  const logoW = Math.round(Math.min(width, height) * 0.4);
  const logo = await sharp(logoSvg, { density: 300 }).resize({ width: logoW }).png().toBuffer();
  const buf = await sharp({ create: { width, height, channels: 4, background: "#FFFFFF" } })
    .composite([{ input: logo, gravity: "center" }])
    .png()
    .toBuffer();
  await writeFile(file, buf);
}
console.log("✓ ikon & splash Android");
