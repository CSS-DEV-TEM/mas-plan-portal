'use client';
/**
 * MAS Plan Portal — Plan upload. Choose the day and the plant, read the Plan format file, check it, then: a new Pick is made for
 * that day and plant (the next Pick No, with its Pick ID and JOB ID) — or an existing Pick's plan is replaced — and the plan is
 * saved in the MAS Automate Pick System (the same Worker API and rules as its Upload page). A Pick column in the plan (1, 2 …)
 * puts each line in that Pick of the same day and plant. The reports (ZMMBE, ZINSR, Korber …) are uploaded in the main system.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Shell, { useShell } from '@/components/Shell';
import { api } from '@/lib/api';
import { fmt, fmtDate } from '@/lib/calc';
import { keepFile } from '@/lib/files';
import { applyMapping, detectMapping, FIELDS, guessSrc, guessSrcFromGrid, isHelpSheet, readWorkbook, usableCount, type Grid, type Mapping } from '@/lib/mapping';
import { todayLocal } from '@/lib/smart';
import { MAIN_URL } from '@/lib/portal';
import type { PickRound } from '@/components/DayPickBar';

export default function Page() {
  return <Shell><PlanUpload /></Shell>;
}

interface Sheet { name: string; grid: Grid; map: Mapping; rows: Record<string, unknown>[]; usable: number; missing: string[] }
interface Preview { added?: number; updated?: number; removed?: number; kept?: number; lines?: number }
interface Done { rid: string; uid: string | null; job: string; parts: string[] }

const num = (v: unknown) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
/** a plan date as yyyy-mm-dd (an Excel day number, a Date or text) */
const dayOf = (v: unknown) => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const n = typeof v === 'number' ? v : /^\d{5}(\.\d+)?$/.test(String(v ?? '').trim()) ? Number(v) : NaN;
  if (Number.isFinite(n) && n > 20000 && n < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5); return d.toISOString().slice(0, 10); }
  return String(v ?? '').trim().slice(0, 10);
};
const pickNo = (r: Record<string, unknown>) => { const m = /\d+/.exec(String(r.pick ?? '')); const n = m ? Number(m[0]) : 0; return n >= 1 && n <= 50 ? n : 0; };
const ridN = (rid: string, n: number) => rid.replace(/~\d+$/, `~${n}`);

function PlanUpload() {
  const { user, toast } = useShell();
  const canEdit = user.role !== 'viewer';
  const [day, setDay] = useState(todayLocal());
  const [plants, setPlants] = useState<{ code: string; name: string | null }[]>([]);
  const [plant, setPlant] = useState('');
  const [rounds, setRounds] = useState<PickRound[]>([]);
  const [target, setTarget] = useState('new');
  const [job, setJob] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [sheets, setSheets] = useState<Sheet[]>([]);
  const [si, setSi] = useState(0);
  const [err, setErr] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState('');
  const [done, setDone] = useState<Done | null>(null);

  useEffect(() => { void api<{ plants: { code: string; name: string | null }[] }>('/api/plants').then((r) => setPlants(r.plants)).catch(() => setPlants([])); }, []);
  const loadRounds = useCallback(() => (day ? api<{ rounds: PickRound[] }>(`/api/rounds?day=${day}`).then((r) => setRounds(r.rounds)).catch(() => setRounds([])) : Promise.resolve()), [day]);
  useEffect(() => { void loadRounds(); }, [loadRounds]);
  const mine = rounds.filter((r) => !plant || (r.plant || '').toUpperCase() === plant);
  useEffect(() => { if (target !== 'new' && !mine.some((r) => r.id === target)) setTarget('new'); setPreview(null); }, [day, plant, rounds]); // eslint-disable-line react-hooks/exhaustive-deps
  const plantName = (c: string | null) => { const p = plants.find((x) => x.code.toUpperCase() === (c || '').toUpperCase()); return p?.name || c || 'No plant'; };

  const read = async (f: File) => {
    setErr(''); setDone(null); setPreview(null); setFile(f); setSheets([]);
    try {
      const all = readWorkbook(await f.arrayBuffer()).filter((s) => s.grid.length && !isHelpSheet(s.name));
      const plans = all.filter((s) => (guessSrc(s.name) ?? guessSrcFromGrid(s.grid)) === 'plan');
      const use = plans.length ? plans : all.filter((s) => !guessSrc(s.name) && all.length === 1); // one unnamed sheet: try it as a plan
      const out: Sheet[] = use.map((s) => {
        const map = detectMapping('plan', s.grid);
        const rows = applyMapping('plan', s.grid, map);
        const missing = FIELDS.plan.filter((x) => x.required && !(map.cols[x.id] >= 0)).map((x) => x.label);
        return { name: s.name, grid: s.grid, map, rows, usable: usableCount('plan', rows), missing };
      });
      if (!out.length) throw new Error(`${f.name}: no Plan format sheet found (SO, LI, Item Code, QTY).`);
      setSheets(out); setSi(0);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not read the file.'); }
  };
  const sh = sheets[si];
  const stats = useMemo(() => {
    if (!sh) return null;
    const rm = new Map<string, number>(), picks = new Map<number, number>(), dates = new Map<string, number>();
    let qty = 0;
    for (const r of sh.rows) {
      qty += num(r.qty);
      const k = String(r.remarks ?? '').trim() || '(no remark)'; rm.set(k, (rm.get(k) ?? 0) + 1);
      const n = pickNo(r); picks.set(n, (picks.get(n) ?? 0) + 1);
      const d = dayOf(r.date); if (d) dates.set(d, (dates.get(d) ?? 0) + 1);
    }
    return { qty, rm: Array.from(rm.entries()).sort((a, b) => b[1] - a[1]), picks: Array.from(picks.entries()).filter(([n]) => n > 0).sort((a, b) => a[0] - b[0]), dates: Array.from(dates.entries()).sort() };
  }, [sh]);
  const blocked = !sh ? 'Choose the Plan file.' : sh.missing.length ? `Columns not found: ${sh.missing.join(', ')}` : !sh.usable ? 'No row with SO, LI and Item Code.' : !day ? 'Choose the day.' : target === 'new' && !plant ? 'Choose the plant of the new Pick.' : '';

  const check = async () => {
    if (!sh || target === 'new') return;
    setBusy('check');
    try { setPreview(await api<Preview>('/api/upload', { method: 'POST', body: { src: 'plan', rows: sh.rows, dryRun: true, rid: target, mode: 'replace-round' } })); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not check.'); }
    finally { setBusy(''); }
  };
  const upload = async () => {
    if (!sh || blocked) return;
    setBusy('up');
    try {
      let rid = target, uid: string | null = null;
      if (target === 'new') {
        const r = await api<{ rid: string; round: number; pick_uid?: string | null }>('/api/rounds', { method: 'POST', body: { day, plant, job_id: job.trim() || undefined } });
        rid = r.rid; uid = r.pick_uid ?? null;
      } else {
        uid = rounds.find((r) => r.id === target)?.pick_uid ?? null;
        if (job.trim() && job.trim() !== (rounds.find((r) => r.id === target)?.job_id ?? '')) await api('/api/rounds', { method: 'PATCH', body: { rid, job_id: job.trim() } });
      }
      // a Pick column: each Pick No's lines go to that Pick of the same day and plant (blank = this Pick)
      const groups = new Map<string, Record<string, unknown>[]>();
      for (const r of sh.rows) { const n = pickNo(r); const to = n ? ridN(rid, n) : rid; if (!groups.has(to)) groups.set(to, []); groups.get(to)!.push(r); }
      const parts: string[] = [];
      for (const to of Array.from(groups.keys()).sort()) {
        const r = await api<Preview & { accepted?: number }>('/api/upload', { method: 'POST', body: { src: 'plan', fileName: file?.name, sheetName: sh.name, rows: groups.get(to), rid: to, mode: 'replace-round' } });
        const m = /~(\d+)$/.exec(to);
        parts.push(`Pick ${m ? m[1] : '?'}: ${fmt(groups.get(to)!.length)} lines (${fmt(r.added ?? 0)} new, ${fmt(r.updated ?? 0)} updated${r.removed ? `, ${fmt(r.removed)} removed` : ''})`);
      }
      await keepFile(file, ['plan'], rid);
      setDone({ rid, uid, job: job.trim(), parts });
      toast(`Plan saved${uid ? ` · Pick ID ${uid}` : ''}`);
      setFile(null); setSheets([]); setPreview(null); setJob('');
      await loadRounds();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not upload.'); }
    finally { setBusy(''); }
  };
  const pickTitle = (r: PickRound) => `${plantName(r.plant)} · Pick ${r.round}${r.pick_uid ? ` · ${r.pick_uid}` : ''}${r.job_id ? ` · JOB ${r.job_id}` : ''}`;

  if (!canEdit) return <main className="page"><div className="notice warn">A Viewer cannot upload a plan.</div></main>;
  return (
    <main className="page anim">
      <div className="page-head"><div><h1>Plan upload</h1><p className="muted" style={{ margin: 0 }}>Upload the Plan format: a Pick is made for the day and plant, and its lines go to the MAS Automate Pick System.</p></div></div>

      <section className="card" aria-labelledby="pu-1">
        <h2 id="pu-1">1 · Day, plant and Pick</h2>
        <div className="pu-row">
          <label>Day<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label>Plant
            <select value={plant} onChange={(e) => setPlant(e.target.value)}>
              <option value="">Plant…</option>
              {plants.map((p) => <option key={p.code} value={p.code.toUpperCase()}>{p.name ? `${p.name} (${p.code})` : p.code}</option>)}
            </select>
          </label>
          <label className="pu-wide">Pick
            <select value={target} onChange={(e) => { setTarget(e.target.value); setPreview(null); }}>
              <option value="new">+ New Pick (next Pick No{plant ? ` of ${plantName(plant)}` : ''})</option>
              {mine.map((r) => <option key={r.id} value={r.id}>Replace the plan of {pickTitle(r)} · {fmt(r.lines)} lines</option>)}
            </select>
          </label>
          <label>JOB ID (optional)<input value={job} maxLength={60} onChange={(e) => setJob(e.target.value)} placeholder="JOB-123" /></label>
        </div>
      </section>

      <section className="card" aria-labelledby="pu-2">
        <h2 id="pu-2">2 · Plan file</h2>
        <label className="pu-drop">
          <input type="file" accept=".xlsx,.xls,.xlsm,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
          <b>{file ? file.name : 'Choose the Plan format file'}</b><span className="muted small">SO, LI, Item Code, Date, QTY, Plant, Remarks, Pick … (the main system&apos;s Plan format)</span>
        </label>
        {err && <div className="notice bad">{err}</div>}
        {sheets.length > 1 && <label className="pu-row">Sheet<select value={si} onChange={(e) => { setSi(Number(e.target.value)); setPreview(null); }}>{sheets.map((s, i) => <option key={s.name} value={i}>{s.name} · {fmt(s.usable)} lines</option>)}</select></label>}
        {sh && stats && <>
          <div className="pu-kpis">
            <div><small>Lines</small><b>{fmt(sh.usable)}</b><small>{sh.rows.length - sh.usable ? `${fmt(sh.rows.length - sh.usable)} rows skipped` : 'all rows usable'}</small></div>
            <div><small>Plan QTY</small><b>{fmt(stats.qty, 2)}</b></div>
            <div><small>Remarks</small><b>{fmt(stats.rm.filter(([k]) => k !== '(no remark)').length)}</b><small>{stats.rm.slice(0, 3).map(([k, n]) => `${k} ${n}`).join(' · ')}</small></div>
            <div><small>Pick column</small><b>{stats.picks.length ? stats.picks.map(([n]) => n).join(', ') : '—'}</b><small>{stats.picks.length ? 'lines go to those Picks' : 'all lines to this Pick'}</small></div>
          </div>
          {sh.missing.length > 0 && <div className="notice bad">Columns not found: {sh.missing.join(', ')}</div>}
          {sh.map.how !== 'header' && <div className="notice warn">No header row found — columns taken by position ({sh.map.how} layout). Check the preview.</div>}
          {stats.dates.length > 0 && stats.dates.some(([d]) => d !== day) && <div className="notice warn">Dates in the file: {stats.dates.map(([d, n]) => `${fmtDate(d)} (${n})`).join(', ')} — the Pick is for {fmtDate(day)}.</div>}
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>SO</th><th>LI</th><th>Item</th><th>Date</th><th className="n">QTY</th><th>Plant</th><th>Remarks</th><th>Pick</th></tr></thead>
            <tbody>{sh.rows.slice(0, 12).map((r, i) => <tr key={i}><td>{String(r.so ?? '')}</td><td>{String(r.li ?? '')}</td><td>{String(r.item ?? '')}</td><td>{dayOf(r.date)}</td><td className="n">{fmt(num(r.qty), 3)}</td><td>{String(r.plant ?? '')}</td><td>{String(r.remarks ?? '')}</td><td>{String(r.pick ?? '')}</td></tr>)}</tbody>
          </table></div>
          {sh.rows.length > 12 && <p className="muted small">… and {fmt(sh.rows.length - 12)} more rows</p>}
        </>}
      </section>

      <section className="card" aria-labelledby="pu-3">
        <h2 id="pu-3">3 · Check and upload</h2>
        {preview && <div className="notice">Check: {fmt(preview.added ?? 0)} new lines, {fmt(preview.updated ?? 0)} updated, {fmt(preview.removed ?? 0)} removed, {fmt(preview.kept ?? 0)} kept.</div>}
        {blocked && <p className="muted">{blocked}</p>}
        <div className="pu-acts">
          {target !== 'new' && <button className="btn" disabled={!!blocked || !!busy} onClick={() => void check()} aria-busy={busy === 'check' || undefined}>{busy === 'check' ? 'Checking…' : 'Check (nothing saved)'}</button>}
          <button className="btn primary" disabled={!!blocked || !!busy} onClick={() => void upload()} aria-busy={busy === 'up' || undefined}>{busy === 'up' ? 'Uploading…' : target === 'new' ? `Create Pick & upload ${sh ? fmt(sh.usable) + ' lines' : ''}` : 'Replace the plan'}</button>
        </div>
        {done && (
          <div className="notice ok pu-done">
            <b>Plan saved{done.uid ? <> · Pick ID <span className="mono">{done.uid}</span></> : null}{done.job ? ` · JOB ${done.job}` : ''}</b>
            <ul>{done.parts.map((x) => <li key={x}>{x}</li>)}</ul>
            <span>Next: upload the reports (ZMMBE, ZINSR, ZCOMENT VIEW, Korber, ZROLLMGT) for this Pick in the main system{MAIN_URL ? <> — <a href={`${MAIN_URL}/upload/`} target="_blank" rel="noreferrer">open Uploads ↗</a></> : ''}. <Link href="/">See it on the Dashboard</Link>.</span>
          </div>
        )}
      </section>

      <section className="card" aria-labelledby="pu-4">
        <h2 id="pu-4">Picks of {fmtDate(day)}</h2>
        {!rounds.length ? <p className="muted">No Pick on this day yet.</p> : (
          <div className="table-wrap"><table className="tbl">
            <thead><tr><th>Pick</th><th>Pick ID</th><th>JOB ID</th><th className="n">Lines</th><th className="n">QTY</th><th>Plan uploaded</th><th>Reports</th></tr></thead>
            <tbody>{rounds.map((r) => <tr key={r.id}><td>{plantName(r.plant)} · Pick {r.round}</td><td className="mono">{r.pick_uid ?? '—'}</td><td>{r.job_id ?? '—'}</td><td className="n">{fmt(r.lines)}</td><td className="n">{fmt(r.qty, 2)}</td><td>{r.src_at ? new Date(r.src_at).toLocaleString() : '—'}{r.created_by ? ` · ${r.created_by}` : ''}</td><td>{(r.reports || []).join(', ') || '—'}</td></tr>)}</tbody>
          </table></div>
        )}
      </section>
    </main>
  );
}
