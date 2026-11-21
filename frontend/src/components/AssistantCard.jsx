"use client";

// Kartu asisten "Kalin" di Dashboard: sapaan, insight keuangan, dan catat cepat lewat ketikan.
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Loader2, Send, X } from "lucide-react";
import { Mascot } from "@/components/Mascot";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { greeting, buildInsights, parseQuickEntry } from "@/lib/assistant";

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3001/api";

const formatIDR = (n) =>
  new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 }).format(n || 0);

const headers = () => ({ Authorization: localStorage.getItem("token"), "Content-Type": "application/json" });

/**
 * @param {{ months: any[], activeMonth: any|null, period: {year:number, month:number}, summary: any, savings: any[], onChanged: () => void }} props
 */
export function AssistantCard({ months, activeMonth, period, summary, savings, onChanged }) {
  const router = useRouter();
  const [transactions, setTransactions] = useState([]);
  const [index, setIndex] = useState(0);
  const [hello, setHello] = useState({ text: "Halo", emoji: "👋" });
  const [busy, setBusy] = useState(false);

  // catat cepat
  const [quickText, setQuickText] = useState("");
  // Pesan langsung dari Kalin (menggantikan toast), mis. nominal tidak ketemu / gagal simpan
  const [kalinSays, setKalinSays] = useState(null); // { text, mood }
  const [draft, setDraft] = useState(null); // hasil parse yang bisa diedit sebelum disimpan
  const [justSaved, setJustSaved] = useState(false);
  const [lastSaved, setLastSaved] = useState("");

  useEffect(() => {
    setHello(greeting());
  }, []);

  useEffect(() => {
    if (!activeMonth) {
      setTransactions([]);
      return;
    }
    fetch(`${API_URL}/transactions?month_budget_id=${activeMonth.id}`, { headers: headers() })
      .then((r) => (r.ok ? r.json() : []))
      .then((d) => setTransactions(Array.isArray(d) ? d : []))
      .catch(() => setTransactions([]));
  }, [activeMonth?.id, summary]);

  const categories = useMemo(
    () => (summary?.detail_kategori || []).map((c) => ({ id: c.id, name: c.name })),
    [summary]
  );

  const insights = useMemo(
    () => buildInsights({ summary, transactions, months, savings, period }),
    [summary, transactions, months, savings, period]
  );

  useEffect(() => setIndex(0), [insights.items.length]);

  const current = insights.items[index];
  const mood = kalinSays?.mood || (justSaved ? "celebrate" : draft ? "amazed" : current?.mood || "happy");

  const runAction = async (action) => {
    if (!action) return;
    if (action.type === "go") return router.push(action.payload);
    if (action.type === "copy-month") {
      const { year, month } = action.payload;
      // sumber: bulan terakhir sebelum bulan target
      const target = `${year}-${String(month).padStart(2, "0")}`;
      const source = action.payload.sourceId
        ? { id: action.payload.sourceId }
        : [...months]
            .filter((m) => `${m.year}-${String(m.month).padStart(2, "0")}` < target)
            .sort((a, b) => b.year - a.year || b.month - a.month)[0];
      if (!source) {
        router.push("/management");
        return;
      }
      setBusy(true);
      try {
        const res = await fetch(`${API_URL}/months/copy`, {
          method: "POST",
          headers: headers(),
          body: JSON.stringify({ month, year, source_month_id: source.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setKalinSays({ text: `Siap! Budget sudah kubuat dengan ${data.categories ?? 0} kategori ✨`, mood: "celebrate" });
          onChanged?.();
        } else {
          setKalinSays({ text: `Waduh, budgetnya gagal dibuat: ${data.message || "coba lagi ya"}.`, mood: "worried" });
        }
      } catch {
        setKalinSays({ text: "Aku nggak bisa terhubung ke server. Cek koneksi internetmu ya.", mood: "worried" });
      } finally {
        setBusy(false);
      }
    }
  };

  const handleParse = (e) => {
    e.preventDefault();
    if (!activeMonth) return setKalinSays({ text: "Budget periode ini belum dibuat, jadi belum bisa kucatat. Buat dulu ya!", mood: "worried" });
    const catName = (id) => categories.find((c) => String(c.id) === String(id))?.name;
    let lastCategoryName = null;
    try { lastCategoryName = localStorage.getItem("lastCategoryName"); } catch {}
    const parsed = parseQuickEntry(quickText, {
      categories,
      history: transactions.map((t) => ({ note: t.note, category_name: catName(t.category_budget_id) })),
      lastCategoryName,
    });
    if (!parsed) return;
    if (parsed.error) return setKalinSays({ text: parsed.error, mood: "worried" });
    setKalinSays(null);
    setDraft(parsed);
  };

  const handleSaveDraft = async () => {
    if (!draft) return;
    if (!draft.category_budget_id) return setKalinSays({ text: "Kategorinya belum dipilih. Masuk ke kategori mana nih?", mood: "worried" });
    if (!(draft.amount > 0)) return setKalinSays({ text: "Nominalnya masih kosong, isi dulu ya.", mood: "worried" });
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/transactions`, {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({
          month_budget_id: activeMonth.id,
          category_budget_id: draft.category_budget_id,
          type: draft.type,
          amount: draft.amount,
          transaction_date: draft.date,
          note: draft.note,
          is_reimbursed: draft.is_reimbursed,
        }),
      });
      if (res.ok) {
        const name = categories.find((c) => String(c.id) === draft.category_budget_id)?.name;
        try { if (name) localStorage.setItem("lastCategoryName", name); } catch {}
        setKalinSays(null);
        setLastSaved(`${draft.note} ${formatIDR(draft.amount)}`);
        setDraft(null);
        setQuickText("");
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 2500);
        onChanged?.();
      } else {
        const data = await res.json().catch(() => ({}));
        setKalinSays({ text: `Gagal kusimpan: ${data.message || "coba lagi ya"}.`, mood: "worried" });
      }
    } catch {
      setKalinSays({ text: "Aku nggak bisa terhubung ke server. Cek koneksi internetmu ya.", mood: "worried" });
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
              {hello.text}! {hello.emoji}
              <span className="block text-xs font-semibold text-muted-foreground">Aku Kalin, asisten keuanganmu</span>
            </p>
            <div className="relative bg-card/90 border border-accent/20 rounded-2xl rounded-tl-sm px-3 py-2.5 text-sm shadow-sm">
              <p>{bubbleText}</p>
              {!draft && !justSaved && !kalinSays && current?.action && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => runAction(current.action)}
                  className="mt-2 h-8 rounded-xl border-accent/30 text-accent hover:bg-accent/10"
                >
                  {busy && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                  {current.action.label}
                </Button>
              )}
              {!draft && !justSaved && !kalinSays && insights.items.length > 1 && (
                <div className="flex items-center justify-end gap-1 mt-1 -mb-1">
                  <button
                    type="button"
                    aria-label="Info sebelumnya"
                    onClick={() => setIndex((i) => (i - 1 + insights.items.length) % insights.items.length)}
                    className="p-1 rounded-full hover:bg-accent/10 text-accent"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {index + 1}/{insights.items.length}
                  </span>
                  <button
                    type="button"
                    aria-label="Info berikutnya"
                    onClick={() => setIndex((i) => (i + 1) % insights.items.length)}
                    className="p-1 rounded-full hover:bg-accent/10 text-accent"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Catat cepat */}
        {draft ? (
          <div className="space-y-2 p-3 rounded-2xl bg-card/80 border border-primary/15">
            <div className="grid grid-cols-2 gap-2">
              <Input
                value={draft.note}
                onChange={(e) => setDraft({ ...draft, note: e.target.value })}
                className="col-span-2 h-10 text-base bg-background/60"
                placeholder="Catatan"
              />
              <Input
                inputMode="numeric"
                value={draft.amount ? formatIDR(draft.amount) : ""}
                onChange={(e) => setDraft({ ...draft, amount: parseInt(e.target.value.replace(/\D/g, ""), 10) || 0 })}
                className="h-10 text-base font-bold text-primary bg-background/60"
              />
              <Input
                type="date"
                value={draft.date}
                onChange={(e) => setDraft({ ...draft, date: e.target.value })}
                className="h-10 text-base bg-background/60"
              />
              <Select value={draft.category_budget_id} onValueChange={(v) => setDraft({ ...draft, category_budget_id: v })}>
                <SelectTrigger className="h-10 bg-background/60">
                  <SelectValue placeholder="Kategori" />
                </SelectTrigger>
                <SelectContent className="bg-card border-primary/20 z-[100]">
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={draft.type} onValueChange={(v) => setDraft({ ...draft, type: v })}>
                <SelectTrigger className="h-10 bg-background/60">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-card border-primary/20 z-[100]">
                  <SelectItem value="expense">Pengeluaran</SelectItem>
                  <SelectItem value="income">Pemasukan</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {draft.is_reimbursed && <p className="text-xs text-blue-600 dark:text-blue-400 font-semibold">Ditandai talangan (belum lunas)</p>}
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
            <Input
              value={quickText}
              onChange={(e) => { setQuickText(e.target.value); if (kalinSays) setKalinSays(null); }}
              placeholder='Catat cepat: "kopi 25rb" atau "bensin 50rb kemarin"'
              className="h-11 rounded-2xl bg-card/80 border-accent/20 text-base"
              enterKeyHint="send"
            />
            <Button type="submit" size="icon" aria-label="Proses" className="h-11 w-11 shrink-0 rounded-2xl bg-gradient-to-br from-primary to-accent">
              <Send className="w-4 h-4" />
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
