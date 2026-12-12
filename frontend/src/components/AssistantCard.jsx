"use client";

// Kartu asisten "Kalin" di Beranda: sapaan, insight keuangan, dan catat cepat lewat ketikan.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, Send, X } from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppData } from "@/components/AppDataProvider";
import { greeting, buildInsights, parseQuickEntry } from "@/lib/assistant";
import { api } from "@/lib/api";
import { formatIDR, formatThousands, digitsOnly, periodLabel } from "@/lib/format";

/**
 * @param {{ summary: any, stats?: any, transactions: any[], savings: any[], bills: any[], nextHasBudget: boolean, onChanged: () => void }} props
 */
export function AssistantCard({ summary, stats, transactions, savings, bills, nextHasBudget, onChanged }) {
  const router = useRouter();
  const { categories, templates, frequent, settings, notifyChanged, refreshTemplates } = useAppData();
  const [index, setIndex] = useState(0);
  const [hello, setHello] = useState({ text: "Halo", emoji: "👋" });
  const [busy, setBusy] = useState(false);
  const [quickText, setQuickText] = useState("");
  // Pesan langsung dari Kalin (menggantikan toast)
  const [kalinSays, setKalinSays] = useState(null); // { text, mood }
  const [draft, setDraft] = useState(null);
  const [justSaved, setJustSaved] = useState(false);
  const [lastSaved, setLastSaved] = useState("");

  useEffect(() => setHello(greeting()), []);

  const insights = useMemo(
    () => buildInsights({ summary, stats, transactions, savings, bills, frequent, templates, nextHasBudget }),
    [summary, stats, transactions, savings, bills, frequent, templates, nextHasBudget]
  );
  useEffect(() => setIndex(0), [insights.items.length]);

  const current = insights.items[index];
  const mood = kalinSays?.mood || (justSaved ? "celebrate" : draft ? "amazed" : current?.mood || "happy");
  const draftCategories = categories.filter((c) => c.type === draft?.type && !c.archived);

  const say = (text, m = "worried") => setKalinSays({ text, mood: m });

  const runAction = async (action) => {
    if (!action) return;
    if (action.type === "go") return router.push(action.payload);
    setBusy(true);
    try {
      if (action.type === "copy-budget") {
        const res = await api(`/periods/${action.payload}/copy-previous`, { method: "POST", body: {} });
        say(`Siap! Budget ${periodLabel(action.payload)} sudah kusiapkan (${res.count} kategori) ✨`, "celebrate");
        onChanged?.();
      } else if (action.type === "make-favorite") {
        const f = action.payload;
        await api("/templates", { method: "POST", body: { name: f.note, type: f.type, amount: f.amount, category_id: f.category_id, wallet_id: f.wallet_id } });
        say(`"${f.note}" sudah jadi favorit ⭐ Cari di tombol + atau form catat.`, "celebrate");
        refreshTemplates();
      }
    } catch (err) {
      say(`Waduh, gagal: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleParse = (e) => {
    e.preventDefault();
    const lastCategoryId = {};
    try {
      lastCategoryId.expense = Number(localStorage.getItem("lastCategory:expense")) || null;
      lastCategoryId.income = Number(localStorage.getItem("lastCategory:income")) || null;
    } catch {}
    const parsed = parseQuickEntry(quickText, { categories, history: transactions, lastCategoryId });
    if (!parsed) return;
    if (parsed.error) return say(parsed.error);
    setKalinSays(null);
    setDraft(parsed);
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    if (!draft.category_id) return say("Kategorinya belum dipilih. Masuk ke kategori mana nih?");
    if (!(draft.amount > 0)) return say("Nominalnya masih kosong, isi dulu ya.");
    setBusy(true);
    try {
      const res = await api("/transactions", {
        method: "POST",
        body: {
          type: draft.type, amount: draft.amount, transaction_date: draft.date, note: draft.note,
          category_id: draft.category_id, is_talangan: draft.is_talangan,
          wallet_id: settings?.default_wallet_id || null,
        },
      });
      try { localStorage.setItem(`lastCategory:${draft.type}`, String(draft.category_id)); } catch {}
      setKalinSays(null);
      setLastSaved(`${draft.note} ${formatIDR(draft.amount)}${res.period && res.period !== summary?.period?.key ? ` (periode ${periodLabel(res.period)})` : ""}`);
      setDraft(null);
      setQuickText("");
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2500);
      notifyChanged();
    } catch (err) {
      say(`Gagal kusimpan: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  const bubbleText = kalinSays
    ? kalinSays.text
    : justSaved
      ? `Yeay, sudah kucatat! ✨ ${lastSaved || ""}`
      : draft
        ? "Begini yang kutangkap. Cek dulu ya sebelum disimpan:"
        : current?.text || "Semua aman terkendali. Ada yang mau dicatat?";

  return (
    <Card className="rounded-3xl border-accent/25 bg-gradient-to-br from-primary/10 via-card/60 to-accent/15 overflow-hidden">
      <CardContent className="p-4 sm:p-5 space-y-4">
        <div className="flex items-start gap-3 sm:gap-4">
          <Mascot mood={mood} size={76} />
          <div className="flex-1 min-w-0 space-y-2">
            <p className="font-black text-lg leading-tight">
              {hello.text}{settings?.username ? `, ${settings.username}` : ""}! {hello.emoji}
              <span className="block text-xs font-semibold text-muted-foreground">Aku Kalin, asisten keuanganmu</span>
            </p>
            <div className="relative bg-card/90 border border-accent/20 rounded-2xl rounded-tl-sm px-3 py-2.5 text-sm shadow-sm">
              <p>{bubbleText}</p>
              {!draft && !justSaved && !kalinSays && current?.action && (
                <Button size="sm" variant="outline" disabled={busy} onClick={() => runAction(current.action)}
                  className="mt-2 h-8 rounded-xl border-accent/30 text-accent hover:bg-accent/10">
                  {busy && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                  {current.action.label}
                </Button>
              )}
              {!draft && !justSaved && !kalinSays && insights.items.length > 1 && (
                <div className="flex items-center justify-end gap-1 mt-1 -mb-1">
                  <button type="button" aria-label="Info sebelumnya" onClick={() => setIndex((i) => (i - 1 + insights.items.length) % insights.items.length)} className="size-11 -my-2 flex items-center justify-center rounded-full hover:bg-accent/10 text-accent">
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] text-muted-foreground tabular-nums">{index + 1}/{insights.items.length}</span>
                  <button type="button" aria-label="Info berikutnya" onClick={() => setIndex((i) => (i + 1) % insights.items.length)} className="size-11 -my-2 flex items-center justify-center rounded-full hover:bg-accent/10 text-accent">
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {draft ? (
          <div className="space-y-2 p-3 rounded-2xl bg-card/80 border border-primary/15">
            <div className="grid grid-cols-2 gap-2">
              <Input value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} className="col-span-2 h-10 text-base bg-background/60" placeholder="Catatan" />
              <Input inputMode="numeric" value={draft.amount ? `Rp ${formatThousands(draft.amount)}` : ""} onChange={(e) => setDraft({ ...draft, amount: Number(digitsOnly(e.target.value)) || 0 })} className="h-10 text-base font-bold text-primary-ink bg-background/60" />
              <Input type="date" value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} className="h-10 text-base bg-background/60" />
              <Select value={draft.category_id ? String(draft.category_id) : ""} onValueChange={(v) => setDraft({ ...draft, category_id: Number(v) })}>
                <SelectTrigger className="h-10 bg-background/60"><SelectValue placeholder="Kategori" /></SelectTrigger>
                <SelectContent className="bg-card border-primary/20 z-[100]">
                  {draftCategories.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}
                </SelectContent>
              </Select>
              <Select value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v, category_id: null, is_talangan: v === "expense" && draft.is_talangan })}>
                <SelectTrigger className="h-10 bg-background/60"><SelectValue /></SelectTrigger>
                <SelectContent className="bg-card border-primary/20 z-[100]">
                  <SelectItem value="expense">Pengeluaran</SelectItem>
                  <SelectItem value="income">Pemasukan</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.is_talangan && <p className="text-xs text-sky-700 dark:text-sky-400 font-semibold">Ditandai talangan (masuk Piutang)</p>}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => { setDraft(null); setKalinSays(null); }} disabled={busy} className="h-10 rounded-xl border-primary/20">
                <X className="w-4 h-4 mr-1" /> Batal
              </Button>
              <Button onClick={handleSaveDraft} disabled={busy} className="flex-1 h-10 rounded-xl font-bold">
                {busy && <Loader2 className="w-4 h-4 mr-2 animate-spin" />} Simpan
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleParse} className="flex gap-2">
            <Input value={quickText} onChange={(e) => { setQuickText(e.target.value); if (kalinSays) setKalinSays(null); }}
              aria-label="Catat cepat lewat Kalin" placeholder='Catat cepat: "kopi 25rb" atau "bensin 50rb kemarin"' className="h-11 rounded-2xl bg-card/80 border-accent/20 text-base" enterKeyHint="send" />
            <Button type="submit" size="icon" aria-label="Proses" className="h-11 w-11 shrink-0 rounded-2xl bg-gradient-to-br from-primary to-accent">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
