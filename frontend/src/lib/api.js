// Pemanggil API sederhana: otomatis kirim token, parse JSON, dan lempar Error berisi pesan server.
export const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

export async function api(path, { method = "GET", body, signal } = {}) {
  const token = typeof window !== "undefined" ? localStorage.getItem("token") : null;
  // Ruang aktif (Pribadi / Keluarga). Tanpa nilai: ruang pribadi.
  const spaceId = typeof window !== "undefined" ? localStorage.getItem("spaceId") : null;
  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method,
      signal,
      headers: {
        ...(token ? { Authorization: token } : {}),
        ...(spaceId ? { "X-Space-Id": spaceId } : {}),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new Error("Tidak bisa terhubung ke server. Cek koneksi internetmu.");
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Sudah bukan anggota ruang itu (dikeluarkan / ruang dihapus): kembali ke ruang pribadi
    if (data?.code === "SPACE_FORBIDDEN" && typeof window !== "undefined") {
      localStorage.removeItem("spaceId");
      window.location.reload();
    }
    const e = new Error(data?.message || `Permintaan gagal (${res.status})`);
    e.status = res.status;
    e.data = data;
    throw e;
  }
  return data;
}
