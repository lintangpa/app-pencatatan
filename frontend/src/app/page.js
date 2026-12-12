'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  PiggyBank, FileText, Loader2, ChevronRight, Plus, Trash2, CalendarClock, Wallet, ArrowDownLeft, ArrowUpRight,
  ArrowLeftRight, PieChart, Check, HandCoins,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { AlertDialog } from '@/components/ui/alert-dialog-custom';
import { AssistantCard } from '@/components/AssistantCard';
import { CategoryIcon } from '@/components/CategoryIcon';
import { UsageBar } from '@/components/PeriodPicker';
import { useAppData } from '@/components/AppDataProvider';
import { api } from '@/lib/api';
import { formatIDR, formatShort, formatDate, dayLabel, periodLabel, shiftYm } from '@/lib/format';

export default function Home() {
  const { version, notifyChanged, openTxForm, ready } = useAppData();
  const [loading, setLoading] = useState(true);
  const [d, setD] = useState({ summary: null, stats: null, transactions: [], savings: [], notes: [], bills: [], networth: null, nextHasBudget: true });

  const [isNoteOpen, setIsNoteOpen] = useState(false);
  const [newNote, setNewNote] = useState({ title: '', content: '' });
  const [noteToDelete, setNoteToDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [payingBill, setPayingBill] = useState(null);

  const fetchData = useCallback(async () => {
    try {
      const periods = await api('/periods');
      const cur = periods.current;
      const next = periods.periods.find((p) => p.key === shiftYm(cur, 1));
      const [summary, stats, transactions, savings, notes, bills, networth] = await Promise.all([
        api(`/periods/${cur}`),
        api(`/stats?period=${cur}`).catch(() => null),
        api(`/transactions?period=${cur}`),
        api('/savings'),
        api('/notes'),
        api('/bills').catch(() => ({ bills: [] })),
        api('/networth').catch(() => null),
      ]);
      setD({ summary, stats, transactions, savings, notes, bills: bills.bills, networth, nextHasBudget: !!(next && (next.budget_count > 0 || next.max_budget > 0)) });
    } catch (err) {
      if (err.status !== 401) toast.error(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { if (ready) fetchData(); }, [ready, version, fetchData]);

  const handleCreateNote = async (e) => {
    e.preventDefault();
    if (!newNote.title) return toast.error('Judul catatan wajib diisi');
    setBusy(true);
    try {
      await api('/notes', { method: 'POST', body: newNote });
      toast.success('Catatan ditambahkan');
      setIsNoteOpen(false);
      setNewNote({ title: '', content: '' });
      fetchData();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const handleDeleteNote = async () => {
    if (!noteToDelete) return;
    setBusy(true);
    try {
      await api(`/notes/${noteToDelete.id}`, { method: 'DELETE' });
      toast.success('Catatan dihapus');
      setNoteToDelete(null);
      fetchData();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  const payBill = async (b) => {
    setPayingBill(b.id);
    try {
      const res = await api(`/bills/${b.id}/pay`, { method: 'POST', body: {} });
      toast.success(`${b.name} dicatat sudah dibayar (${periodLabel(res.period)})`);
      notifyChanged();
    } catch (err) { toast.error(err.message); } finally { setPayingBill(null); }
  };

  if (loading || !d.summary) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center">
        <Loader2 className="w-10 h-10 text-primary-ink animate-spin" />
      </div>
    );
  }

  const { summary, stats } = d;
  const { period, totals } = summary;
  const hasBudget = totals.dana > 0 || totals.allocated > 0;
  const budgetCats = summary.categories
    .filter((c) => c.type === 'expense' && (c.budget_amount > 0 || c.spent > 0))
    .sort((a, b) => (b.used_pct ?? -1) - (a.used_pct ?? -1) || b.spent - a.spent)
    .slice(0, 5);
  const upcomingBills = d.bills.filter((b) => b.active).sort((a, b) => a.days_to_due - b.days_to_due).slice(0, 4);
  const recent = d.transactions.slice(0, 5);
  const usedPct = totals.dana > 0 ? Math.min((totals.expense / totals.dana) * 100, 100) : 0;

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 space-y-6 pb-24 text-foreground">
      <AssistantCard summary={summary} stats={stats} transactions={d.transactions} savings={d.savings} bills={d.bills} nextHasBudget={d.nextHasBudget} onChanged={notifyChanged} />

      {/* KARTU PERIODE */}
      <Card className="relative overflow-hidden rounded-3xl border-0 bg-gradient-to-br from-primary via-primary to-accent text-primary-foreground shadow-xl shadow-primary/20">
        <div className="absolute -top-16 -right-16 w-48 h-48 rounded-full bg-white/5" />
        <CardContent className="relative p-5 sm:p-6 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider">Sisa dana {periodLabel(period.key)}</p>
              <p className={`text-3xl sm:text-4xl font-black mt-1 ${totals.sisa < 0 ? 'text-rose-100' : ''}`}>{formatIDR(totals.sisa)}</p>
              <p className="text-xs mt-1">{formatDate(period.start, { day: 'numeric', month: 'short' })} – {formatDate(period.end, { day: 'numeric', month: 'short' })} · {period.days_left} hari lagi</p>
            </div>
            {totals.per_day_left != null && hasBudget && (
              <div className="text-right bg-black/15 rounded-2xl px-3 py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider">Aman sampai gajian</p>
                <p className="text-lg font-black">{formatShort(totals.per_day_left)}<span className="text-xs font-semibold">/hari</span></p>
              </div>
            )}
          </div>

          {hasBudget ? (
            <div className="space-y-1.5">
              <div className="h-2.5 rounded-full bg-white/20 overflow-hidden">
                <div className={`h-full rounded-full ${totals.sisa < 0 ? 'bg-rose-300' : 'bg-white'}`} style={{ width: `${usedPct}%` }} />
              </div>
              <p className="text-[11px]">{Math.round(totals.progress_pct)}% dari dana {formatIDR(totals.dana)} sudah terpakai</p>
            </div>
          ) : (
            <Link href="/management" className="flex items-center justify-between gap-2 bg-black/15 hover:bg-black/20 rounded-2xl px-4 py-3 text-sm font-semibold">
              <span className="flex items-center gap-2"><PieChart className="w-4 h-4" /> Budget periode ini belum diatur. Atur sekarang</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          )}

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Pemasukan', value: totals.income, icon: ArrowDownLeft },
              { label: 'Pengeluaran', value: totals.expense, icon: ArrowUpRight },
              { label: 'Ditabung', value: totals.savings, icon: PiggyBank },
            ].map((x) => (
              <div key={x.label} className="bg-black/15 rounded-2xl p-2.5">
                <p className="text-[10px] font-semibold flex items-center gap-1"><x.icon className="w-3 h-3" />{x.label}</p>
                <p className="font-black text-sm sm:text-base truncate">{formatShort(x.value)}</p>
              </div>
            ))}
          </div>
          {stats?.compare?.change_pct != null && totals.expense > 0 && (
            <p className="text-[11px]">
              {stats.compare.change_pct <= 0 ? '🎉 ' : ''}Pengeluaran {Math.abs(Math.round(stats.compare.change_pct))}% {stats.compare.change_pct <= 0 ? 'lebih hemat' : 'lebih boros'} dibanding bulan lalu {stats.compare.mode === 'same' ? 'di tanggal yang sama' : ''}.
              {' '}<Link href="/statistics" className="underline font-semibold">Statistik</Link>
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* BUDGET KATEGORI */}
        <Section title="Budget kategori" icon={PieChart} href="/management" linkLabel="Atur">
          {budgetCats.length > 0 ? (
            <Card className="rounded-2xl border-primary/10 bg-card/60">
              <CardContent className="p-2">
                {budgetCats.map((c) => (
                  <div key={c.id} className="flex items-center gap-3 px-2 py-2.5">
                    <CategoryIcon icon={c.icon} color={c.color} size="sm" />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="font-semibold truncate">{c.name}</span>
                        <span className={`text-xs font-bold shrink-0 ${c.budget_amount > 0 && c.remaining < 0 ? 'text-rose-700 dark:text-rose-400' : 'text-muted-foreground'}`}>
                          {c.budget_amount > 0 ? (c.remaining < 0 ? `lewat ${formatShort(-c.remaining)}` : `sisa ${formatShort(c.remaining)}`) : `${formatShort(c.spent)} · tanpa jatah`}
                        </span>
                      </div>
                      <UsageBar budget={c.budget_amount} spent={c.spent} saved={c.saved} className="h-1.5" />
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : (
            <Empty text="Belum ada jatah kategori. Atur di halaman Budget supaya Kalin bisa mengingatkan." />
          )}
        </Section>

        {/* TAGIHAN */}
        <Section title="Tagihan terdekat" icon={CalendarClock} href="/bills" linkLabel="Semua">
          {upcomingBills.length > 0 ? (
            <Card className="rounded-2xl border-primary/10 bg-card/60">
              <CardContent className="p-2">
                {upcomingBills.map((b) => (
                  <div key={b.id} className="flex items-center gap-3 px-2 py-2.5">
                    <CategoryIcon icon={b.category_icon || 'receipt'} color={b.category_color || 'purple'} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold truncate">{b.name}</p>
                      <p className={`text-[11px] font-semibold ${b.status === 'overdue' ? 'text-rose-700 dark:text-rose-400' : b.status === 'today' || b.status === 'soon' ? 'text-amber-700 dark:text-amber-400' : 'text-muted-foreground'}`}>
                        {b.status === 'overdue' ? `Terlambat ${-b.days_to_due} hari` : b.status === 'today' ? 'Hari ini' : `${formatDate(b.next_due, { day: 'numeric', month: 'short' })} · ${b.days_to_due} hari lagi`}
                      </p>
                    </div>
                    <span className="text-sm font-bold">{formatShort(b.amount)}</span>
                    {b.days_to_due <= 3 && (
                      <Button size="sm" variant="outline" disabled={payingBill === b.id} onClick={() => payBill(b)} className="h-11 rounded-xl border-primary/20 text-primary-ink">
                        {payingBill === b.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        <span className="ml-1">Bayar</span>
                      </Button>
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>
          ) : (
            <Empty text="Belum ada tagihan rutin. Tambahkan listrik, internet, kos, dll. supaya Kalin mengingatkan." href="/bills" cta="Tambah tagihan" />
          )}
        </Section>
      </div>

      {/* SALDO BERSIH */}
      <Section title="Saldo bersih" icon={Wallet} href="/wallets" linkLabel="Dompet">
        {d.networth && d.networth.wallets.length > 0 ? (
          <Card className="rounded-2xl border-primary/10 bg-card/60">
            <CardContent className="p-4 space-y-3">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <div>
                  <p className="text-xs text-muted-foreground font-semibold">Dompet + piutang − utang</p>
                  <p className="text-2xl font-black">{formatIDR(d.networth.net)}</p>
                </div>
                <div className="flex gap-3 text-xs">
                  {d.networth.piutang > 0 && <Link href="/debts" className="text-sky-700 dark:text-sky-400 font-semibold flex items-center gap-1"><HandCoins className="w-3.5 h-3.5" />Piutang {formatShort(d.networth.piutang)}</Link>}
                  {d.networth.utang > 0 && <Link href="/debts" className="text-rose-700 dark:text-rose-400 font-semibold">Utang {formatShort(d.networth.utang)}</Link>}
                </div>
              </div>
              <div className="flex gap-2 overflow-x-auto no-scrollbar -mx-1 px-1">
                {d.networth.wallets.map((w) => (
                  <div key={w.id} className="shrink-0 flex items-center gap-2 rounded-2xl border border-primary/10 bg-background/50 pl-1.5 pr-3 py-1.5">
                    <CategoryIcon icon={w.icon} color={w.color} size="xs" />
                    <div>
                      <p className="text-[11px] text-muted-foreground leading-tight">{w.name}</p>
                      <p className={`text-sm font-bold leading-tight ${w.balance < 0 ? 'text-rose-700 dark:text-rose-400' : ''}`}>{formatShort(w.balance)}</p>
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        ) : (
          <Empty text="Catat dompet (Tunai, rekening, e-wallet) untuk melihat saldo dan saldo bersihmu." href="/wallets" cta="Tambah dompet" />
        )}
      </Section>

      {/* TRANSAKSI TERAKHIR */}
      <Section title="Transaksi terakhir" icon={ArrowLeftRight} href="/transactions" linkLabel="Semua">
        {recent.length > 0 ? (
          <Card className="rounded-2xl border-primary/10 bg-card/60">
            <CardContent className="p-2">
              {recent.map((t) => (
                <button key={t.id} type="button" onClick={() => openTxForm({ tx: t })} className="w-full flex items-center gap-3 px-2 py-2.5 rounded-xl hover:bg-primary/5 text-left">
                  {t.type === 'transfer'
                    ? <CategoryIcon icon="wallet" color="blue" size="sm" />
                    : <CategoryIcon icon={t.category_icon} color={t.category_color} size="sm" />}
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold line-clamp-2">{t.note || t.category_name || 'Transfer'}</p>
                    <p className="text-[11px] text-muted-foreground truncate">{dayLabel(t.transaction_date)} · {t.type === 'transfer' ? `${t.wallet_name} → ${t.to_wallet_name}` : t.category_name}</p>
                  </div>
                  <span className={`text-sm font-bold ${t.type === 'income' ? 'text-emerald-700 dark:text-emerald-400' : t.type === 'transfer' ? 'text-sky-700 dark:text-sky-400' : ''}`}>
                    {t.type === 'income' ? '+' : t.type === 'transfer' ? '' : '−'}{formatShort(t.amount)}
                  </span>
                </button>
              ))}
            </CardContent>
          </Card>
        ) : (
          <Empty text="Belum ada transaksi di periode ini." onClick={() => openTxForm()} cta="Catat sekarang" />
        )}
      </Section>

      {/* TABUNGAN */}
      <Section title="Tabungan impian" icon={PiggyBank} href="/savings" linkLabel="Semua">
        <div className="flex overflow-x-auto gap-4 pb-2 snap-x no-scrollbar">
          {d.savings.length > 0 ? d.savings.map((s) => (
            <Card key={s.id} className="min-w-[240px] border-primary/10 bg-card/40 rounded-2xl snap-start p-4 space-y-3">
              <div className="flex justify-between items-start">
                <p className="font-bold text-sm truncate pr-2">{s.name}</p>
                <span className="text-[10px] font-bold text-primary-ink bg-primary/10 px-1.5 py-0.5 rounded">{Math.min(Math.round(s.progress_percentage), 100)}%</span>
              </div>
              <div className="h-2 w-full bg-primary/10 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-primary to-accent" style={{ width: `${Math.min(s.progress_percentage, 100)}%` }} />
              </div>
              <div className="flex justify-between items-center text-[10px] font-medium">
                <span className="text-foreground font-bold">{formatIDR(s.current_amount)}</span>
                <span className="text-muted-foreground">dari {formatIDR(s.target_amount)}</span>
              </div>
            </Card>
          )) : <Empty text="Belum ada target tabungan." href="/savings" cta="Buat target" />}
        </div>
      </Section>

      {/* CATATAN */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold flex items-center gap-2"><FileText className="text-primary-ink w-5 h-5" /> Catatan penting</h2>
          <Button size="sm" onClick={() => setIsNoteOpen(true)} className="rounded-full h-11 px-4 text-sm font-bold"><Plus className="w-3.5 h-3.5 mr-1" /> Tambah</Button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {d.notes.length > 0 ? d.notes.map((n) => (
            <Card key={n.id} className="border-primary/10 bg-card/40 rounded-2xl">
              <CardContent className="p-4 flex items-start justify-between gap-2">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm font-bold">{n.title}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{n.content || 'Tidak ada detail.'}</p>
                  <p className="text-[10px] text-muted-foreground pt-1">{new Date(n.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}</p>
                </div>
                <Button variant="ghost" size="icon" aria-label="Hapus catatan" className="size-11 rounded-full text-destructive/60 hover:text-destructive hover:bg-destructive/10" onClick={() => setNoteToDelete(n)}>
                  <Trash2 className="w-4 h-4" />
                </Button>
              </CardContent>
            </Card>
          )) : <div className="sm:col-span-2"><Empty text='Belum ada catatan. Klik "Tambah" untuk mencatat sesuatu.' /></div>}
        </div>
      </section>

      <Dialog open={isNoteOpen} onOpenChange={setIsNoteOpen}>
        <DialogContent className="bg-card border-primary/20">
          <DialogHeader><DialogTitle>Tambah catatan</DialogTitle></DialogHeader>
          <form onSubmit={handleCreateNote} className="space-y-4">
            <div className="space-y-2">
              <Label className="text-muted-foreground">Judul</Label>
              <Input placeholder="misal: Rencana belanja" value={newNote.title} onChange={(e) => setNewNote({ ...newNote, title: e.target.value })} required className="bg-muted/50 border-primary/10 h-11 text-base" />
            </div>
            <div className="space-y-2">
              <Label className="text-muted-foreground">Isi</Label>
              <textarea placeholder="Tulis detail catatanmu di sini..." value={newNote.content} onChange={(e) => setNewNote({ ...newNote, content: e.target.value })} rows={4}
                className="w-full rounded-lg border border-primary/10 bg-muted/50 px-2.5 py-1.5 text-base outline-none focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm" />
            </div>
            <DialogFooter>
              <Button type="submit" className="w-full h-11 font-bold" disabled={busy}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Simpan catatan</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!noteToDelete} onOpenChange={(v) => !v && setNoteToDelete(null)} title="Hapus catatan?"
        description="Catatan akan dihapus permanen." onConfirm={handleDeleteNote} loading={busy} />
    </div>
  );
}

function Section({ title, icon: Icon, href, linkLabel, children }) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold flex items-center gap-2"><Icon className="text-primary-ink w-5 h-5" /> {title}</h2>
        {href && (
          <Link href={href} className="min-h-11 -mr-2 px-2 text-sm font-semibold text-primary-ink hover:underline inline-flex items-center">{linkLabel}<ChevronRight className="w-3.5 h-3.5" /></Link>
        )}
      </div>
      {children}
    </section>
  );
}

function Empty({ text, href, cta, onClick }) {
  return (
    <div className="w-full py-6 px-4 text-center text-xs text-muted-foreground bg-muted/10 rounded-2xl border border-dashed border-primary/15 space-y-2">
      <p>{text}</p>
      {cta && (href
        ? <Link href={href} className="inline-block font-bold text-primary-ink hover:underline">{cta} →</Link>
        : <button type="button" onClick={onClick} className="font-bold text-primary-ink hover:underline">{cta} →</button>)}
    </div>
  );
}
