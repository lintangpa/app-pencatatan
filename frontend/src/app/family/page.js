"use client";

// Ruang bersama (Keluarga, Kos, dll.): buat, gabung dengan kode, anggota, undangan, keluar, hapus.
import { useCallback, useEffect, useState } from "react";
import { Copy, Crown, Loader2, LogOut, Plus, RefreshCw, Trash2, UserMinus, Users, ArrowRightLeft } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog } from "@/components/ui/alert-dialog-custom";
import { useAppData } from "@/components/AppDataProvider";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

export default function FamilyPage() {
  const { ready, spaces, space: activeSpace, refreshSpaces, switchSpace } = useAppData();
  const shared = spaces.filter((s) => s.kind === "shared");
  const [selectedId, setSelectedId] = useState(null);
  const [members, setMembers] = useState([]);
  const [createName, setCreateName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null); // { kind: 'remove'|'leave'|'owner', member }
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteName, setDeleteName] = useState("");

  const selected = shared.find((s) => s.id === selectedId) || shared[0] || null;
  const isOwner = selected?.role === "owner";

  const loadMembers = useCallback(async (id) => {
    if (!id) return setMembers([]);
    try { setMembers(await api(`/spaces/${id}/members`)); } catch (err) { toast.error(err.message); }
  }, []);
  useEffect(() => { if (ready) loadMembers(selected?.id); }, [ready, selected?.id, loadMembers]);

  const run = async (key, fn) => {
    setBusy(key);
    try { await fn(); } catch (err) { toast.error(err.message); } finally { setBusy(null); }
  };

  const create = (e) => {
    e.preventDefault();
    run("create", async () => {
      const r = await api("/spaces", { method: "POST", body: { name: createName } });
      toast.success(r.message);
      setCreateName("");
      await refreshSpaces();
      setSelectedId(r.id);
    });
  };
  const join = (e) => {
    e.preventDefault();
    run("join", async () => {
      const r = await api("/spaces/join", { method: "POST", body: { code: joinCode } });
      toast.success(r.message);
      setJoinCode("");
      await refreshSpaces();
      setSelectedId(r.id);
    });
  };
  const copyCode = async () => {
    try { await navigator.clipboard.writeText(selected.invite_code); toast.success("Kode undangan disalin"); }
    catch { toast.error("Gagal menyalin, salin manual ya"); }
  };
  const newCode = () => run("code", async () => {
    const r = await api(`/spaces/${selected.id}/invite-code`, { method: "POST" });
    toast.success(r.message);
    await refreshSpaces();
  });
  const update = (body, msg) => run("update", async () => {
    await api(`/spaces/${selected.id}`, { method: "PUT", body });
    toast.success(msg);
    await refreshSpaces();
  });
  const doConfirm = () => run("confirm", async () => {
    const { kind, member } = confirm;
    if (kind === "owner") {
      const r = await api(`/spaces/${selected.id}/transfer-owner`, { method: "POST", body: { user_id: member.id } });
      toast.success(r.message);
    } else {
      const r = await api(`/spaces/${selected.id}/members/${member.id}`, { method: "DELETE" });
      toast.success(r.message);
      if (kind === "leave" && activeSpace?.id === selected.id) await switchSpace(spaces.find((s) => s.kind === "personal").id);
    }
    setConfirm(null);
    await refreshSpaces();
    if (kind !== "leave") loadMembers(selected.id);
    else setSelectedId(null);
  });
  const doDelete = () => run("delete", async () => {
    const r = await api(`/spaces/${selected.id}`, { method: "DELETE", body: { confirm_name: deleteName } });
    toast.success(r.message);
    if (activeSpace?.id === selected.id) await switchSpace(spaces.find((s) => s.kind === "personal").id);
    setDeleteOpen(false);
    setDeleteName("");
    setSelectedId(null);
    await refreshSpaces();
  });

  const me = members.find((m) => m.is_me);

  return (
    <div className="max-w-4xl mx-auto p-4 md:p-8 pb-24 space-y-6 text-foreground">
      <div>
        <h1 className="text-2xl font-bold flex items-center gap-2"><Users className="text-accent w-6 h-6" /> Ruang keluarga</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          Catat bersama keluarga atau teman serumah. Transaksi, kategori, budget, tagihan, dan tabungan di ruang bersama terlihat oleh semua anggota.
          Dompet dan utang-piutang tetap pribadi.
        </p>
      </div>

      <div className="grid sm:grid-cols-2 gap-4">
        <Card className="rounded-2xl border-primary/10 bg-card/60">
          <CardContent className="p-4">
            <form onSubmit={create} className="space-y-2">
              <Label htmlFor="space-name" className="font-bold">Buat ruang baru</Label>
              <div className="flex gap-2">
                <Input id="space-name" value={createName} onChange={(e) => setCreateName(e.target.value)} placeholder="misal: Keluarga Pramudya" maxLength={100} className="h-11 text-base bg-muted/50 border-primary/10" />
                <Button type="submit" disabled={!createName.trim() || busy === "create"} className="h-11 font-bold shrink-0">
                  {busy === "create" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}<span className="ml-1">Buat</span>
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Kamu jadi pemilik dan dapat kode untuk mengundang anggota.</p>
            </form>
          </CardContent>
        </Card>
        <Card className="rounded-2xl border-primary/10 bg-card/60">
          <CardContent className="p-4">
            <form onSubmit={join} className="space-y-2">
              <Label htmlFor="join-code" className="font-bold">Gabung dengan kode</Label>
              <div className="flex gap-2">
                <Input id="join-code" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="misal: K7Q2XPA" maxLength={16} className="h-11 text-base font-mono tracking-widest uppercase bg-muted/50 border-primary/10" />
                <Button type="submit" variant="outline" disabled={!joinCode.trim() || busy === "join"} className="h-11 font-bold shrink-0 border-primary/20">
                  {busy === "join" && <Loader2 className="w-4 h-4 mr-1 animate-spin" />}Gabung
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Minta kodenya ke pemilik ruang.</p>
            </form>
          </CardContent>
        </Card>
      </div>

      {shared.length === 0 ? (
        <div className="py-12 text-center border-2 border-dashed border-primary/15 rounded-3xl px-6 space-y-1">
          <Users className="w-12 h-12 mx-auto text-accent/40" />
          <p className="font-bold">Belum ikut ruang bersama</p>
          <p className="text-sm text-muted-foreground">Buat ruang baru, atau gabung dengan kode dari anggota keluargamu.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {shared.length > 1 && (
            <div className="flex gap-2 overflow-x-auto no-scrollbar">
              {shared.map((s) => (
                <button key={s.id} type="button" onClick={() => setSelectedId(s.id)}
                  className={cn("shrink-0 min-h-11 px-4 rounded-full border text-sm font-bold", selected?.id === s.id ? "border-accent bg-accent/10 text-accent" : "border-primary/15 hover:bg-muted/60")}>
                  {s.name}
                </button>
              ))}
            </div>
          )}

          {selected && (
            <Card className="rounded-3xl border-primary/10 bg-card/60">
              <CardContent className="p-5 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xl font-black">{selected.name}</p>
                    <p className="text-sm text-muted-foreground">{selected.member_count} anggota · kamu {isOwner ? "pemilik" : "anggota"}</p>
                  </div>
                  {activeSpace?.id !== selected.id ? (
                    <Button onClick={() => switchSpace(selected.id)} className="h-11 font-bold">Buka ruang ini</Button>
                  ) : (
                    <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-accent/10 text-accent">Sedang dibuka</span>
                  )}
                </div>

                {isOwner && (
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Kode undangan</Label>
                      <div className="flex gap-2">
                        <span className="flex-1 h-11 flex items-center justify-center rounded-xl bg-muted/60 font-mono text-lg font-black tracking-[0.3em]">{selected.invite_code}</span>
                        <Button variant="outline" size="icon" aria-label="Salin kode undangan" onClick={copyCode} className="size-11 border-primary/20"><Copy className="w-4 h-4" /></Button>
                        <Button variant="outline" size="icon" aria-label="Buat kode baru" onClick={newCode} disabled={busy === "code"} className="size-11 border-primary/20">
                          {busy === "code" ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                        </Button>
                      </div>
                      <p className="text-[11px] text-muted-foreground">Bagikan ke anggota. Kode baru membuat kode lama tidak berlaku.</p>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs text-muted-foreground">Tanggal mulai periode ruang ini</Label>
                      <Select value={String(selected.period_start_day || 1)} onValueChange={(v) => update({ period_start_day: Number(v) }, v === "1" ? "Periode mengikuti bulan kalender" : `Periode ruang dimulai tiap tanggal ${v}`)}>
                        <SelectTrigger className="h-11 bg-muted/50 border-primary/10"><SelectValue /></SelectTrigger>
                        <SelectContent className="bg-card border-primary/20 max-h-72">
                          <SelectItem value="1">Tanggal 1 (bulan kalender)</SelectItem>
                          {Array.from({ length: 27 }, (_, i) => i + 2).map((d) => <SelectItem key={d} value={String(d)}>Tanggal {d}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <p className="text-[11px] text-muted-foreground">Berlaku untuk semua anggota di ruang ini.</p>
                    </div>
                    <RenameField space={selected} onSave={(name) => update({ name }, "Nama ruang diperbarui")} busy={busy === "update"} />
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-sm font-bold">Anggota</p>
                  <div className="divide-y divide-primary/5 rounded-2xl border border-primary/10">
                    {members.map((m) => (
                      <div key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                        <span className={cn("w-10 h-10 rounded-full flex items-center justify-center font-black shrink-0", m.role === "owner" ? "bg-accent/15 text-accent" : "bg-primary/10 text-primary-ink")}>
                          {m.username.slice(0, 1).toUpperCase()}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="font-semibold truncate flex items-center gap-1.5">
                            {m.username}{m.is_me && <span className="text-xs font-normal text-muted-foreground">(kamu)</span>}
                            {m.role === "owner" && <Crown className="w-3.5 h-3.5 text-amber-700 dark:text-amber-400" aria-label="Pemilik" />}
                          </p>
                          <p className="text-[11px] text-muted-foreground">{m.tx_count} catatan</p>
                        </div>
                        {isOwner && !m.is_me && (
                          <>
                            <Button variant="ghost" size="icon" aria-label={`Jadikan ${m.username} pemilik`} title="Serahkan kepemilikan" onClick={() => setConfirm({ kind: "owner", member: m })} className="size-11 text-muted-foreground"><ArrowRightLeft className="w-4 h-4" /></Button>
                            <Button variant="ghost" size="icon" aria-label={`Keluarkan ${m.username}`} title="Keluarkan" onClick={() => setConfirm({ kind: "remove", member: m })} className="size-11 text-destructive/70 hover:bg-destructive/10"><UserMinus className="w-4 h-4" /></Button>
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-1 border-t border-primary/10">
                  {!isOwner && me && (
                    <Button variant="outline" onClick={() => setConfirm({ kind: "leave", member: me })} className="h-11 mt-3 border-destructive/30 text-destructive hover:bg-destructive/10"><LogOut className="w-4 h-4 mr-1" /> Keluar dari ruang</Button>
                  )}
                  {isOwner && (
                    <Button variant="outline" onClick={() => setDeleteOpen(true)} className="h-11 mt-3 border-destructive/30 text-destructive hover:bg-destructive/10"><Trash2 className="w-4 h-4 mr-1" /> Hapus ruang</Button>
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      <AlertDialog open={!!confirm} onOpenChange={(v) => !v && setConfirm(null)} loading={busy === "confirm"} onConfirm={doConfirm}
        title={confirm?.kind === "owner" ? `Jadikan ${confirm?.member.username} pemilik?` : confirm?.kind === "leave" ? `Keluar dari ${selected?.name}?` : `Keluarkan ${confirm?.member.username}?`}
        description={confirm?.kind === "owner"
          ? "Kamu jadi anggota biasa. Hanya pemilik yang bisa mengundang, mengatur, dan menghapus ruang."
          : confirm?.kind === "leave"
            ? "Kamu tidak bisa melihat isi ruang ini lagi. Catatanmu tetap tersimpan di ruang ini."
            : "Dia tidak bisa membuka ruang ini lagi. Catatannya tetap tersimpan di ruang ini."} />

      <Dialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <DialogContent className="bg-card border-primary/20 sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Hapus ruang {selected?.name}?</DialogTitle>
            <DialogDescription>Semua transaksi, kategori, budget, tagihan, dan tabungan di ruang ini terhapus permanen untuk semua anggota. Ketik nama ruang untuk konfirmasi.</DialogDescription>
          </DialogHeader>
          <Input value={deleteName} onChange={(e) => setDeleteName(e.target.value)} placeholder={selected?.name} aria-label="Nama ruang untuk konfirmasi" className="h-11 text-base" />
          <div className="flex gap-2 justify-end">
            <Button variant="outline" onClick={() => setDeleteOpen(false)}>Batal</Button>
            <Button variant="destructive" disabled={deleteName.trim().toLowerCase() !== (selected?.name || "").toLowerCase() || busy === "delete"} onClick={doDelete}>
              {busy === "delete" && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}Hapus permanen
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function RenameField({ space, onSave, busy }) {
  const [name, setName] = useState(space.name);
  useEffect(() => setName(space.name), [space.name]);
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim() && name !== space.name) onSave(name.trim()); }} className="space-y-1.5 sm:col-span-2">
      <Label htmlFor="rename-space" className="text-xs text-muted-foreground">Nama ruang</Label>
      <div className="flex gap-2">
        <Input id="rename-space" value={name} onChange={(e) => setName(e.target.value)} maxLength={100} className="h-11 text-base bg-muted/50 border-primary/10" />
        <Button type="submit" variant="outline" disabled={busy || !name.trim() || name === space.name} className="h-11 border-primary/20">Simpan</Button>
      </div>
    </form>
  );
}
