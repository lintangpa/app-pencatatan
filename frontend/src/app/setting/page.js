"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Loader2, Plus, Settings2, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CategoryIcon } from "@/components/CategoryIcon";
import { CategoryManager } from "@/components/CategoryManager";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { savePeriodStartDay, setPeriodStartDay, activePeriodMonth } from "@/lib/utils";
import { formatShort, formatThousands, digitsOnly, periodLabel } from "@/lib/format";

export default function SettingPage() {
  const { settings, setSettings, activeWallets, templates, refreshTemplates, notifyChanged, isShared, space, spaces, refreshSpaces } = useAppData();
  const personal = spaces.find((s) => s.kind === "personal");
  const [startDay, setStartDay] = useState("1");
  const [activeYm, setActiveYm] = useState("");
  const [chipInput, setChipInput] = useState("");
  const [managerOpen, setManagerOpen] = useState(false);
  const [pw, setPw] = useState({ old: "", new: "", confirm: "" });
  const [pwBusy, setPwBusy] = useState(false);

  // Pengaturan ini untuk ruang Pribadi (ruang bersama diatur di halaman Ruang keluarga)
  useEffect(() => {
    if (!personal) return;
    setStartDay(String(personal.period_start_day || 1));
    setActiveYm(isShared ? "" : activePeriodMonth());
  }, [personal?.period_start_day, isShared]); // eslint-disable-line react-hooks/exhaustive-deps

  const saveSettings = async (body, msg) => {
    try {
      const res = await api("/users/settings", { method: "PUT", body });
      setSettings((s) => ({ ...s, ...res }));
      if (msg) toast.success(msg);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    }
  };

  const handleStartDayChange = async (val) => {
    const prev = startDay;
    setStartDay(val);
    try {
      await savePeriodStartDay(val);
      // cache periode harus tetap milik ruang yang sedang dibuka
      if (isShared) setPeriodStartDay(space.period_start_day);
      await refreshSpaces();
      setActiveYm(isShared ? "" : activePeriodMonth());
      setSettings((s) => ({ ...s, period_start_day: Number(val) }));
      notifyChanged();
      toast.success(val === "1" ? "Periode mengikuti bulan kalender" : `Periode budget dimulai tiap tanggal ${val}`);
    } catch (err) {
      setStartDay(prev);
      toast.error(err.message || "Gagal menyimpan pengaturan periode");
    }
  };

  const chips = settings?.quick_chips || [];
  const addChip = async (e) => {
    e.preventDefault();
    const v = Number(chipInput);
    if (!(v > 0)) return;
    if (chips.includes(v)) return toast.error("Nominal itu sudah ada");
    if (chips.length >= 8) return toast.error("Maksimal 8 chip");
    if (await saveSettings({ quick_chips: [...chips, v].sort((a, b) => a - b) })) setChipInput("");
  };
  const removeChip = (v) => saveSettings({ quick_chips: chips.filter((c) => c !== v) });

  const moveTemplate = async (i, dir) => {
    const ids = templates.map((t) => t.id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { await api("/templates/reorder", { method: "PUT", body: { ids } }); refreshTemplates(); } catch (err) { toast.error(err.message); }
  };
  const deleteTemplate = async (t) => {
    try { await api(`/templates/${t.id}`, { method: "DELETE" }); toast.success(`Favorit "${t.name}" dihapus`); refreshTemplates(); } catch (err) { toast.error(err.message); }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pw.new !== pw.confirm) return toast.error("Konfirmasi password baru tidak cocok");
    setPwBusy(true);
    try {
      await api("/users/change-password", { method: "PUT", body: { oldPassword: pw.old, newPassword: pw.new } });
      toast.success("Password berhasil diubah");
      setPw({ old: "", new: "", confirm: "" });
    } catch (err) { toast.error(err.message); } finally { setPwBusy(false); }
  };

  return (
    <div className="max-w-2xl mx-auto p-4 md:p-8 pb-24 space-y-5">
      <h1 className="text-2xl font-bold">Pengaturan</h1>

      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle>Periode budget</CardTitle>
          <CardDescription>Atur tanggal mulai periode, misalnya tanggal gajian. Mulai tanggal itu, transaksi masuk ke periode bulan berikutnya. Tersimpan di akunmu, jadi sama di semua perangkat.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {isShared && (
            <p className="text-sm p-3 rounded-xl bg-accent/10">
              Kamu sedang membuka ruang <b>{space?.name}</b>. Pengaturan di bawah untuk ruang <b>Pribadi</b>; periode ruang bersama diatur di{" "}
              <Link href="/family" className="font-bold text-primary-ink underline">Ruang keluarga</Link>.
            </p>
          )}
          <Select value={startDay} onValueChange={handleStartDayChange}>
            <SelectTrigger className="bg-background/50 h-11 w-full sm:w-64"><SelectValue placeholder="Pilih tanggal" /></SelectTrigger>
            <SelectContent className="bg-card border-primary/20 max-h-72">
              <SelectItem value="1">Tanggal 1 (bulan kalender)</SelectItem>
              {Array.from({ length: 27 }, (_, i) => i + 2).map((d) => <SelectItem key={d} value={String(d)}>Tanggal {d}</SelectItem>)}
            </SelectContent>
          </Select>
          {activeYm && (
            <p className="text-xs text-muted-foreground">
              Periode aktif hari ini: <b className="text-accent">{periodLabel(activeYm)}</b>
              {startDay !== "1" && <> (tanggal {startDay} bulan lalu s/d tanggal {Number(startDay) - 1} bulan ini)</>}
            </p>
          )}
        </CardContent>
      </Card>

      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle>Kategori</CardTitle>
          <CardDescription>Kategori pengeluaran & pemasukan berlaku untuk semua bulan.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => setManagerOpen(true)} className="h-11 rounded-xl border-primary/20 text-primary-ink font-semibold"><Settings2 className="w-4 h-4 mr-1" /> Kelola kategori</Button>
        </CardContent>
      </Card>

      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle>Catat lebih cepat</CardTitle>
          <CardDescription>Chip nominal di form catat, dan dompet yang otomatis terpilih.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>Chip nominal cepat</Label>
            <div className="flex flex-wrap gap-2">
              {chips.map((c) => (
                <span key={c} className="inline-flex items-center gap-1 h-8 pl-3 pr-1 rounded-full bg-primary/10 text-primary-ink text-sm font-bold">
                  {formatShort(c)}
                  <button type="button" aria-label={`Hapus ${formatShort(c)}`} onClick={() => removeChip(c)} className="size-8 -mr-1 rounded-full hover:bg-primary/20 flex items-center justify-center"><X className="w-3.5 h-3.5" /></button>
                </span>
              ))}
            </div>
            <form onSubmit={addChip} className="flex gap-2 max-w-xs">
              <Input inputMode="numeric" value={chipInput ? formatThousands(chipInput) : ""} onChange={(e) => setChipInput(digitsOnly(e.target.value).slice(0, 12))} placeholder="misal: 2.000 (parkir)" className="h-10 bg-background/50" />
              <Button type="submit" variant="outline" className="h-10 border-primary/20"><Plus className="w-4 h-4" /></Button>
            </form>
          </div>

          <div className="space-y-2">
            <Label>Dompet default</Label>
            <Select value={settings?.default_wallet_id ? String(settings.default_wallet_id) : "none"}
              onValueChange={(v) => saveSettings({ default_wallet_id: v === "none" ? null : Number(v) }, "Dompet default disimpan")}>
              <SelectTrigger className="bg-background/50 h-11 w-full sm:w-64"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-card border-primary/20">
                <SelectItem value="none">Tidak dicatat</SelectItem>
                {activeWallets.map((w) => <SelectItem key={w.id} value={String(w.id)}>{w.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {activeWallets.length === 0 && <p className="text-xs text-muted-foreground">Belum ada dompet. Tambahkan di halaman Dompet.</p>}
          </div>

          <div className="space-y-2">
            <Label className="flex items-center gap-1"><Star className="w-4 h-4 text-amber-500 fill-amber-500" /> Favorit</Label>
            {templates.length === 0 ? (
              <p className="text-xs text-muted-foreground">Belum ada. Di form catat, isi catatan lalu tekan &quot;Favorit&quot;.</p>
            ) : (
              <div className="space-y-1">
                {templates.map((t, i) => (
                  <div key={t.id} className="flex items-center gap-2 p-2 rounded-xl border border-primary/10 bg-background/40">
                    <CategoryIcon icon={t.category_icon} color={t.category_color} size="xs" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{t.name}</p>
                      <p className="text-[11px] text-muted-foreground">{t.amount ? formatShort(t.amount) : "nominal diisi saat catat"} · {t.category_name || "tanpa kategori"}{t.wallet_name ? ` · ${t.wallet_name}` : ""}</p>
                    </div>
                    <button type="button" aria-label="Naik" disabled={i === 0} onClick={() => moveTemplate(i, -1)} className="size-11 rounded-full hover:bg-primary/10 disabled:opacity-25 flex items-center justify-center"><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" aria-label="Turun" disabled={i === templates.length - 1} onClick={() => moveTemplate(i, 1)} className="size-11 rounded-full hover:bg-primary/10 disabled:opacity-25 flex items-center justify-center"><ArrowDown className="w-4 h-4" /></button>
                    <button type="button" aria-label="Hapus" onClick={() => deleteTemplate(t)} className="size-11 rounded-full text-destructive/70 hover:bg-destructive/10 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <Card className="border-primary/20 bg-card/50">
        <CardHeader>
          <CardTitle>Ubah password</CardTitle>
          <CardDescription>Perangkat lain yang sedang login akan dikeluarkan.</CardDescription>
        </CardHeader>
        <form onSubmit={handleChangePassword}>
          <CardContent className="space-y-4">
            {[["old", "Password lama"], ["new", "Password baru"], ["confirm", "Ulangi password baru"]].map(([k, l]) => (
              <div key={k} className="space-y-2">
                <Label htmlFor={`pw-${k}`}>{l}</Label>
                <Input id={`pw-${k}`} type="password" value={pw[k]} onChange={(e) => setPw({ ...pw, [k]: e.target.value })} required className="bg-background/50" />
              </div>
            ))}
          </CardContent>
          <CardFooter>
            <Button type="submit" className="w-full font-bold" disabled={pwBusy}>{pwBusy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Simpan password</Button>
          </CardFooter>
        </form>
      </Card>

      <CategoryManager open={managerOpen} onOpenChange={setManagerOpen} />
    </div>
  );
}
