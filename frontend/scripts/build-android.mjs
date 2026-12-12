// Build frontend untuk aplikasi Android (Capacitor).
// APK tidak bisa memanggil localhost laptop, jadi API diarahkan ke server produksi.
// Ganti lewat env: ANDROID_API_URL=https://... npm run android:build
import { execSync } from "node:child_process";

const apiUrl = process.env.ANDROID_API_URL || "https://be.pencatatan.lxpx.my.id/api";
const env = { ...process.env, NEXT_PUBLIC_API_URL: apiUrl };

console.log(`API untuk APK: ${apiUrl}`);
execSync("npx next build", { stdio: "inherit", env });
execSync("npx cap sync android", { stdio: "inherit", env });
