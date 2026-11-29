'use client';
/**
 * MAS Plan Portal — the simple home page: choose a day, see each Pick of that day as one card (plant, Pick ID, lines, Plan QTY,
 * picked, balance and a progress bar) and the two main jobs as big buttons. Read only.
 * Picked / balance come from the Remark report API (the same figures as the report); lines, Pick ID and JOB ID from /api/rounds.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useShell } from '@/components/Shell';
import { api } from '@/lib/api';
import { fmt, fmtDate } from '@/lib/calc';
import { todayLocal } from '@/lib/smart';
import { fmtTime } from '@/lib/summary';
import type { PickRound } from '@/components/DayPickBar';
import Dashboard from '@/components/Dashboard';

interface RLine { pick: string; qty: number; picked: number; balance: number }
interface Prog { lines: number; qty: number; picked: number; balance: number; done: number }

const addDays = (d: string, n: number) => { const t = new Date(d + 'T00:00:00'); t.setDate(t.getDate() + n); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
const dayName = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export default function SimpleHome() {
  const { user, subscribe, toast } = useShell();
  // ⬇ Image: the "Picks of the day" card (key figures and the Pick cards) saved as a PNG picture
  const shot = useRef<HTMLElement>(null);
  const [snap, setSnap] = useState(false);
  const savePng = async () => {
    if (!shot.current) return;
    setSnap(true);
    try {
      const { toPng } = await import('html-to-image');
      const el = shot.current;
      el.classList.add('sh-shot');
      const url = await toPng(el, {
        pixelRatio: 2, cacheBust: true, backgroundColor: getComputedStyle(document.body).backgroundColor || '#241d19',
        // not in the picture: the day buttons (the date is in the title) and the faint moving motifs
        filter: (n) => !(n instanceof HTMLElement && (n.classList.contains('sh-daynav') || n.classList.contains('season-scene') || n.classList.contains('sh-more'))),
      });
      el.classList.remove('sh-shot');
      const a = document.createElement('a'); a.href = url; a.download = `Picks_of_the_day_${day}.png`; a.click();
      toast(`Picks_of_the_day_${day}.png saved`);
    } catch (e) { shot.current?.classList.remove('sh-shot'); toast(e instanceof Error ? `Could not make the picture: ${e.message}` : 'Could not make the picture.'); }
    finally { setSnap(false); }
  };
  /** goes up when the plan changes in the main system (upload, delete): the cards are read again */
  const [ver, setVer] = useState(0);
  const canUpload = user.role !== 'viewer';
  const [day, setDay] = useState(todayLocal());
  const [rounds, setRounds] = useState<PickRound[] | null>(null);
  const [prog, setProg] = useState<Map<string, Prog>>(new Map());
  const [plants, setPlants] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { void api<{ plants: { code: string; name: string | null }[] }>('/api/plants').then((r) => setPlants(Object.fromEntries(r.plants.map((p) => [p.code.toUpperCase(), p.name || p.code])))).catch(() => {}); }, []);
  const load = useCallback(async () => {
    setBusy(true); setErr('');
    try {
      const [r, rep] = await Promise.all([
        api<{ rounds: PickRound[] }>(`/api/rounds?day=${day}`),
        api<{ lines: RLine[] }>(`/api/remark-report?from=${day}&to=${day}`).catch(() => ({ lines: [] as RLine[] })),
      ]);
      const m = new Map<string, Prog>();
      for (const l of rep.lines) {
        const p = m.get(l.pick) || { lines: 0, qty: 0, picked: 0, balance: 0, done: 0 };
        p.lines++; p.qty += Number(l.qty) || 0; p.picked += Number(l.picked) || 0; p.balance += Number(l.balance) || 0; if (Number(l.balance) <= 1e-9) p.done++;
        m.set(l.pick, p);
      }
      setRounds(r.rounds.filter((x) => Number(x.lines) > 0)); setProg(m); setVer((v) => v + 1);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not load.'); setRounds([]); }
    finally { setBusy(false); }
  }, [day]);
  useEffect(() => { void load(); }, [load]);
  // live: a plan uploaded or deleted in the main system (or here) shows at once; and again when the tab comes back
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const later = () => { clearTimeout(t); t = setTimeout(() => { void load(); }, 800); };
    const off = subscribe((m) => { if (m.type === 'data') later(); });
    const vis = () => { if (document.visibilityState === 'visible') later(); };
    document.addEventListener('visibilitychange', vis);
    return () => { off(); clearTimeout(t); document.removeEventListener('visibilitychange', vis); };
  }, [subscribe, load]);

  const tot = useMemo(() => {
    const t = { picks: rounds?.length ?? 0, lines: 0, qty: 0, picked: 0, balance: 0 };
    for (const r of rounds || []) { const p = prog.get(r.id); t.lines += r.lines; t.qty += Number(r.qty) || 0; if (p) { t.picked += p.picked; t.balance += p.balance; } else t.balance += Number(r.qty) || 0; }
    return t;
  }, [rounds, prog]);
  const pct = (picked: number, qty: number) => (qty > 0 ? Math.min(100, Math.round((picked / qty) * 100)) : 0);
  const today = todayLocal();

  return (
    <main className="page anim sh-home">
      <div className="sh-hello">
        <h1>Hello, {user.username}</h1>
        <p className="muted">What do you want to do?</p>
      </div>

      <div className="sh-actions">
        {canUpload && (
          <Link href="/plan/" className="sh-act primary">
            <span className="sh-ico" aria-hidden>⬆</span>
            <span><b>Upload a plan</b><small>Choose the Plan file → a new Pick is made</small></span>
          </Link>
        )}
        <Link href="/report/" className="sh-act">
          <span className="sh-ico" aria-hidden>📄</span>
          <span><b>Remark report</b><small>Plan vs picked for a Remark · Excel</small></span>
        </Link>
      </div>

      <section className="card" aria-labelledby="sh-day" ref={shot}>
        <div className="sh-dayhead">
          <h2 id="sh-day">Picks of the day</h2>
          <div className="sh-daynav">
            <button className="btn sm" onClick={() => setDay(addDays(day, -1))} aria-label="Day before">◀</button>
            <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="Day" />
            <button className="btn sm" onClick={() => setDay(addDays(day, 1))} aria-label="Next day">▶</button>
            {day !== today && <button className="btn sm" onClick={() => setDay(today)}>Today</button>}
            <button className="btn sm" onClick={() => void load()} disabled={busy} aria-busy={busy || undefined}>{busy ? '…' : '↻'}</button>
            <button className="btn sm primary" onClick={() => void savePng()} disabled={!rounds?.length || !!snap} aria-busy={snap || undefined} title="Download Picks of the day as a picture (PNG)">{snap ? 'Saving…' : '⬇ Image'}</button>
          </div>
        </div>
        <p className="muted small" style={{ marginTop: 0 }}>{dayName(day)}</p>

        {err && <div className="notice bad">{err}</div>}
        {rounds === null ? <p className="muted">Loading…</p> : !rounds.length ? (
          <div className="sh-empty">
            <p>No Pick on this day.</p>
            {canUpload && <Link href="/plan/" className="btn primary">Upload a plan</Link>}
          </div>
        ) : <>
          {/* the day's key figures — the same 16 cards as the main system's Day plan */}
          <Dashboard key={`${day}|${ver}`} planType="day" focus={{ day, round: null, only: 'kpis' }} />
          <div className="sh-picks">
            {(() => {
              // the whole day: every plant and Pick together — opens the Plant summary of the day
              const pc = pct(tot.picked, tot.qty), st = !tot.qty ? 'none' : tot.balance <= 1e-9 ? 'done' : tot.picked > 0 ? 'part' : 'none';
              const plantsN = new Set(rounds.map((r) => (r.plant || '-').toUpperCase())).size;
              return (
                <Link href={`/summary/?day=${day}`} className={`sh-pick sh-all ${st}`} aria-label="All plants of the day: open the Plant summary">
                  <header>
                    <b>All plants</b>
                    <span className={`pill ${st === 'done' ? 'ok' : st === 'part' ? 'warn' : ''}`}>{st === 'done' ? 'Done' : st === 'part' ? 'Picking' : 'Not picked'}</span>
                  </header>
                  <div className="sh-ids"><span>{fmt(plantsN)} plant{plantsN === 1 ? '' : 's'} · {fmt(tot.picks)} Pick{tot.picks === 1 ? '' : 's'}</span></div>
                  <div className="sh-ring" style={{ margin: '4px auto 2px' }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pc} aria-label="Picked">
                    <svg viewBox="0 0 100 100" aria-hidden>
                      <circle cx="50" cy="50" r="40" className="sh-ring-bg" fill="none" stroke="rgba(255,255,255,.16)" strokeWidth={9} />
                      {pc > 0 && <circle cx="50" cy="50" r="40" className="sh-ring-fg" fill="none" stroke="#fff6c8" strokeWidth={9} strokeLinecap="round" pathLength={100} strokeDasharray={`${pc} 100`} transform="rotate(-90 50 50)" />}
                    </svg>
                    <span><b>{pc}%</b><small>picked</small></span>
                  </div>
                  <div className="sh-nums">
                    <span><small>Lines</small><b>{fmt(tot.lines)}</b></span>
                    <span><small>Plan QTY</small><b>{fmt(tot.qty, 2)}</b></span>
                    <span><small>Picked</small><b>{fmt(tot.picked, 2)}</b></span>
                    <span><small>Balance</small><b>{fmt(tot.balance, 2)}</b></span>
                  </div>
                  <footer className="small">Open the Plant summary →</footer>
                </Link>
              );
            })()}
            {rounds.map((r) => {
              const p = prog.get(r.id);
              const qty = Number(r.qty) || 0, picked = p?.picked ?? 0, bal = p ? p.balance : qty, pc = pct(picked, qty);
              const state = !qty ? 'none' : bal <= 1e-9 ? 'done' : picked > 0 ? 'part' : 'none';
              return (
                <Link key={r.id} href={`/summary/?rid=${encodeURIComponent(r.id)}`} className={`sh-pick ${state}`} aria-label={`Pick ${r.round}: open the Plant summary`}>
                  <header>
                    <b>{(r.plant && plants[r.plant.toUpperCase()]) || r.plant || 'No plant'} · Pick {r.round}</b>
                    <span className={`pill ${state === 'done' ? 'ok' : state === 'part' ? 'warn' : ''}`}>{state === 'done' ? 'Done' : state === 'part' ? 'Picking' : 'Not picked'}</span>
                  </header>
                  <div className="sh-ids">{r.pick_uid ? <span className="mono">{r.pick_uid}</span> : null}{r.job_id ? <span>JOB {r.job_id}</span> : null}</div>
                  <div className="sh-ring" style={{ margin: '4px auto 2px' }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pc} aria-label="Picked">
                    <svg viewBox="0 0 100 100" aria-hidden>
                      <circle cx="50" cy="50" r="40" className="sh-ring-bg" fill="none" stroke="rgba(255,255,255,.16)" strokeWidth={9} />
                      {pc > 0 && <circle cx="50" cy="50" r="40" className="sh-ring-fg" fill="none" stroke="#fff6c8" strokeWidth={9} strokeLinecap="round" pathLength={100} strokeDasharray={`${pc} 100`} transform="rotate(-90 50 50)" />}
                    </svg>
                    <span><b>{pc}%</b><small>picked</small></span>
                  </div>
                  <div className="sh-nums">
                    <span><small>Lines</small><b>{fmt(r.lines)}</b></span>
                    <span><small>Plan QTY</small><b>{fmt(qty, 2)}</b></span>
                    <span><small>Picked</small><b>{fmt(picked, 2)}</b></span>
                    <span><small>Balance</small><b>{fmt(bal, 2)}</b></span>
                  </div>
                  <footer className="muted small">{p ? `${fmt(p.done)} of ${fmt(p.lines)} lines done` : ''}{r.src_at ? ` · uploaded ${fmtDate(r.src_at.slice(0, 10))} ${fmtTime(r.src_at)}` : ''}</footer>
                </Link>
              );
            })}
          </div>
        </>}
      </section>

    </main>
  );
}
