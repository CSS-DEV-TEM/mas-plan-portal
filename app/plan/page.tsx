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
import type { PickRound } from '@/components/DayPickBar';

export default function Page() {
  return <Shell><PlanUpload /></Shell>;
}

interface Sheet { name: string; grid: Grid; map: Mapping; rows: Record<string, unknown>[]; usable: number; missing: string[] }
interface Preview { added?: number; updated?: number; removed?: number; kept?: number; lines?: number }
interface Done { rid: string; uid: string | null; job: string; parts: string[]; received: string; uploaded: string; recvErr?: string }

const num = (v: unknown) => { const n = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(n) ? n : 0; };
/** a plan date as yyyy-mm-dd (an Excel day number, a Date or text) */
const dayOf = (v: unknown) => {
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  const n = typeof v === 'number' ? v : /^\d{5}(\.\d+)?$/.test(String(v ?? '').trim()) ? Number(v) : NaN;
  if (Number.isFinite(n) && n > 20000 && n < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * 864e5); return d.toISOString().slice(0, 10); }
  return String(v ?? '').trim().slice(0, 10);
};
/** "14:05" → "2:05 PM" (the form the Plant summary reads and compares with the target time) */
const to12 = (hm: string) => { const m = /^(\d{1,2}):(\d{2})/.exec(hm); if (!m) return ''; const h = Number(m[1]); return `${((h + 11) % 12) + 1}:${m[2]} ${h < 12 ? 'AM' : 'PM'}`; };
const nowHM = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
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
  /** the time the plan was received (from the planner / mail) — saved as the Pick's Received time */
  const [recv, setRecv] = useState('');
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
      // simple: fill the plant from the file when it has only one (it can still be changed). The day is not taken from the
      // file's Date column (that can be another date) — a different date only shows a warning.
      const first = out[0];
      const ps = Array.from(new Set(first.rows.map((r) => String(r.plant ?? '').trim().toUpperCase()).filter(Boolean)));
      if (ps.length === 1 && plants.some((x) => x.code.toUpperCase() === ps[0])) setPlant(ps[0]);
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
  const blocked = !sh ? 'Choose the Plan file.' : sh.missing.length ? `Columns not found: ${sh.missing.join(', ')}` : !sh.usable ? 'No row with SO, LI and Item Code.' : !day ? 'Choose the day.' : target === 'new' && !plant ? 'Choose the plant of the new Pick.' : !recv ? 'Enter the time the plan was received.' : '';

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
      // the Received time of each Pick written (the Plant summary shows it and compares it with the target); the Upload time
      // is the time the plan lines were saved (kept by the system with the lines)
      const received = to12(recv);
      let recvErr = '';
      for (const to of Array.from(groups.keys())) {
        const codes = new Set<string>();
        const rp = /^\d{4}-\d{2}-\d{2}~([^~]*)~\d+$/.exec(to); if (rp && rp[1] && rp[1] !== '-') codes.add(rp[1].toUpperCase());
        for (const r of groups.get(to)!) { const c = String(r.plant ?? '').trim().toUpperCase(); if (c) codes.add(c); }
        for (const code of Array.from(codes)) {
          try { await api('/api/plants/received', { method: 'POST', body: { week: to, code, received } }); }
          catch (e) { recvErr = e instanceof Error ? e.message : 'Could not save the Received time.'; }
        }
      }
      await keepFile(file, ['plan'], rid);
      // the main system's bell: one notice per Pick the plan went to (a Worker older than API 145 has none — no harm)
      for (const to of Array.from(groups.keys())) {
        try { await api('/api/notify', { method: 'POST', body: { kind: 'portal-plan', rid: to, uid: to === rid ? uid : null, job: job.trim(), received, file: file?.name ?? '' } }); }
        catch { /* the plan is saved; the notice is only a convenience */ }
      }
      setDone({ rid, uid, job: job.trim(), parts, received, uploaded: to12(nowHM()), recvErr });
      toast(`Plan saved${uid ? ` · Pick ID ${uid}` : ''}`);
      setFile(null); setSheets([]); setPreview(null); setJob('');
      await loadRounds();
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not upload.'); }
    finally { setBusy(''); }
  };
  const pickTitle = (r: PickRound) => `${plantName(r.plant)} · Pick ${r.round}${r.pick_uid ? ` · ${r.pick_uid}` : ''}${r.job_id ? ` · JOB ${r.job_id}` : ''}`;
  const reset = () => { setDone(null); setFile(null); setSheets([]); setPreview(null); setErr(''); setTarget('new'); setJob(''); setRecv(''); };
  const otherDates = stats ? stats.dates.filter(([d]) => d !== day) : [];

  if (!canEdit) return <main className="page"><div className="notice warn">A Viewer cannot upload a plan.</div></main>;

  // after the upload: one clear result
  if (done) return (
    <main className="page anim sp-page">
      <section className="card sp-done" aria-live="polite">
        <div className="sp-tick" aria-hidden>✓</div>
        <h1>Plan uploaded</h1>
        {done.uid && <p className="sp-uid">Pick ID <b className="mono">{done.uid}</b>{done.job ? <> · JOB {done.job}</> : null}</p>}
        <div className="sp-times"><span><small>Received</small><b>{done.received}</b></span><span><small>Uploaded</small><b>{done.uploaded}</b></span></div>
        {done.recvErr && <div className="notice warn">The plan is saved, but the Received time was not: {done.recvErr}</div>}
        <ul className="sp-parts">{done.parts.map((x) => <li key={x}>{x}</li>)}</ul>
        <p className="muted small">Next: upload the reports (ZMMBE, ZINSR, Korber, ZROLLMGT) for this Pick in the main system.</p>
        <div className="sp-acts">
          <button className="btn" onClick={reset}>Upload another plan</button>
          <Link className="btn primary" href="/">Go to Home</Link>
        </div>
      </section>
    </main>
  );

  return (
    <main className="page anim sp-page">
      <div className="page-head"><div><h1>Upload a plan</h1><p className="muted" style={{ margin: 0 }}>Three steps: choose the file, check the day and plant, enter the time the plan was received, press Upload. The Upload time is saved by itself.</p></div></div>

      <section className="card sp-step" aria-labelledby="sp-1">
        <h2 id="sp-1"><span className="sp-n">1</span>Choose the Plan file</h2>
        <label className={`pu-drop${file ? ' has' : ''}`}>
          <input type="file" accept=".xlsx,.xls,.xlsm,.csv" onChange={(e) => { const f = e.target.files?.[0]; if (f) void read(f); e.target.value = ''; }} />
          <b>{file ? `📄 ${file.name}` : 'Click here to choose the Plan file'}</b>
          <span className="muted small">{file ? 'Click to choose another file' : 'Excel in the Plan format (SO, LI, Item Code, QTY …)'}</span>
        </label>
        {err && <div className="notice bad">{err}</div>}
        {sheets.length > 1 && <label className="pu-row">Sheet<select value={si} onChange={(e) => { setSi(Number(e.target.value)); setPreview(null); }}>{sheets.map((s, i) => <option key={s.name} value={i}>{s.name} · {fmt(s.usable)} lines</option>)}</select></label>}
        {sh && stats && (sh.missing.length ? <div className="notice bad">This file is missing columns: {sh.missing.join(', ')}</div> : (
          <div className="notice ok sp-sum">✓ <b>{fmt(sh.usable)} lines</b> · Plan QTY <b>{fmt(stats.qty, 2)}</b>{stats.rm.some(([k]) => k !== '(no remark)') ? <> · Remarks: {stats.rm.filter(([k]) => k !== '(no remark)').slice(0, 3).map(([k]) => k).join(', ')}</> : null}
            {sh.rows.length - sh.usable > 0 && <span className="muted"> · {fmt(sh.rows.length - sh.usable)} empty rows skipped</span>}</div>
        ))}
      </section>

      <section className="card sp-step" aria-labelledby="sp-2">
        <h2 id="sp-2"><span className="sp-n">2</span>Day, plant and Received time</h2>
        <div className="pu-row">
          <label>Day<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
          <label>Received time
            <span className="sp-recv"><input type="time" value={recv} onChange={(e) => setRecv(e.target.value)} required aria-required="true" /><button type="button" className="btn sm" onClick={() => setRecv(nowHM())}>Now</button></span>
          </label>
          <label>Plant
            <select value={plant} onChange={(e) => setPlant(e.target.value)}>
              <option value="">Choose the plant…</option>
              {plants.map((p) => <option key={p.code} value={p.code.toUpperCase()}>{p.name ? `${p.name} (${p.code})` : p.code}</option>)}
            </select>
          </label>
        </div>
        {otherDates.length > 0 && <div className="notice warn">The file has other dates: {otherDates.map(([d, n]) => `${fmtDate(d)} (${n} lines)`).join(', ')}. The Pick will be for {fmtDate(day)}.</div>}
        {sh && sh.map.how !== 'header' && <div className="notice warn">No header row found in the file — check the rows under “More options”.</div>}
      </section>

      <section className="card sp-step" aria-labelledby="sp-3">
        <h2 id="sp-3"><span className="sp-n">3</span>Upload</h2>
        {blocked ? <p className="muted">{blocked}</p> : (
          <p className="sp-what">{target === 'new'
            ? <>A <b>new Pick</b> will be made for <b>{plantName(plant)}</b> on <b>{fmtDate(day)}</b> with {fmt(sh!.usable)} lines.</>
            : <>The plan of <b>{pickTitle(rounds.find((r) => r.id === target)!)}</b> will be <b>replaced</b> with {fmt(sh!.usable)} lines.</>}
            {stats && stats.picks.length > 0 && <> The file’s Pick column sends lines to Pick {stats.picks.map(([n]) => n).join(', ')}.</>}</p>
        )}
        {preview && <div className="notice">Check: {fmt(preview.added ?? 0)} new lines, {fmt(preview.updated ?? 0)} updated, {fmt(preview.removed ?? 0)} removed, {fmt(preview.kept ?? 0)} kept. Nothing was saved.</div>}
        <button className="btn primary sp-go" disabled={!!blocked || !!busy} onClick={() => void upload()} aria-busy={busy === 'up' || undefined}>{busy === 'up' ? 'Uploading…' : target === 'new' ? 'Upload plan' : 'Replace the plan'}</button>

        <details className="sp-more">
          <summary>More options</summary>
          <div className="pu-row">
            <label>JOB ID (optional)<input value={job} maxLength={60} onChange={(e) => setJob(e.target.value)} placeholder="JOB-123" /></label>
            <label className="pu-wide">Put the plan in
              <select value={target} onChange={(e) => { setTarget(e.target.value); setPreview(null); }}>
                <option value="new">A new Pick (normal)</option>
                {mine.map((r) => <option key={r.id} value={r.id}>Replace the plan of {pickTitle(r)} · {fmt(r.lines)} lines</option>)}
              </select>
            </label>
          </div>
          {target !== 'new' && <button className="btn" disabled={!!blocked || !!busy} onClick={() => void check()} aria-busy={busy === 'check' || undefined}>{busy === 'check' ? 'Checking…' : 'Check first (nothing saved)'}</button>}
          {sh && <>
            <p className="muted small" style={{ marginBottom: 4 }}>First rows of the file:</p>
            <div className="table-wrap"><table className="tbl">
              <thead><tr><th>SO</th><th>LI</th><th>Item</th><th>Date</th><th className="n">QTY</th><th>Plant</th><th>Remarks</th><th>Pick</th></tr></thead>
              <tbody>{sh.rows.slice(0, 12).map((r, i) => <tr key={i}><td>{String(r.so ?? '')}</td><td>{String(r.li ?? '')}</td><td>{String(r.item ?? '')}</td><td>{dayOf(r.date)}</td><td className="n">{fmt(num(r.qty), 3)}</td><td>{String(r.plant ?? '')}</td><td>{String(r.remarks ?? '')}</td><td>{String(r.pick ?? '')}</td></tr>)}</tbody>
            </table></div>
            {sh.rows.length > 12 && <p className="muted small">… and {fmt(sh.rows.length - 12)} more rows</p>}
          </>}
        </details>
      </section>
    </main>
  );
}
