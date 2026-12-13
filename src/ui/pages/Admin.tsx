// Admin screen: run the weekly scoring jobs by hand and correct a golfer's scorecard.
// Only admins (the admins table) can use it; the database refuses everyone else.
import { useEffect, useMemo, useState } from 'react'
import { sb, check } from '../../online/client'
import { GOLFERS } from '../../data/golfers'
import { GAMEWEEKS, tournamentForGw } from '../../data/schedule'
import { pts, useGame } from '../common'

type Hole = { par: number | ''; strokes: number | ''; manual: boolean }
type Job = 'lock' | 'sync' | 'score' | 'finalize'
const JOB_LABEL: Record<Job, string> = { lock: 'Lock teams (deadline passed)', sync: 'Fetch scores from the feed', score: 'Work out points', finalize: 'Finish the gameweek' }
const blank = (): Hole[] => Array.from({ length: 18 }, () => ({ par: '', strokes: '', manual: false }))

async function job(action: Job, gw: number) {
  const { data, error } = await sb.functions.invoke('score-gameweek', { body: { action, gw } })
  if (error) {
    const body = await (error as { context?: Response }).context?.json?.().catch(() => null)
    throw new Error(body?.error ?? error.message)
  }
  return data
}

export function Admin() {
  const { toast } = useGame()
  const [allowed, setAllowed] = useState<boolean | null>(null)
  const [gw, setGw] = useState(1)
  const [state, setState] = useState<string>('')
  const [busy, setBusy] = useState(false)
  const [sure, setSure] = useState(false)
  const [log, setLog] = useState<string>('')
  const [name, setName] = useState('')
  const [round, setRound] = useState(1)
  const [holes, setHoles] = useState<Hole[]>(blank)
  const [orig, setOrig] = useState<Hole[]>(blank)
  const [result, setResult] = useState<{ status: string; position: number | null; points: number } | null>(null)
  const golferId = useMemo(() => GOLFERS.find((g) => g.name.toLowerCase() === name.trim().toLowerCase())?.id ?? null, [name])

  useEffect(() => {
    sb.rpc('is_admin').then((r) => setAllowed(r.data === true))
    sb.from('gameweeks').select('gw,state').neq('state', 'final').order('gw').limit(1).then((r) => { if (r.data?.[0]) setGw(r.data[0].gw) })
  }, [])
  useEffect(() => { sb.from('gameweeks').select('state').eq('gw', gw).single().then((r) => setState(r.data?.state ?? '')) }, [gw, log])

  const loadCard = async () => {
    if (golferId == null) { setHoles(blank()); setOrig(blank()); setResult(null); return }
    const rows = check(await sb.from('hole_scores').select('hole,par,strokes,source').eq('gw', gw).eq('golfer_id', golferId).eq('round', round)) as { hole: number; par: number; strokes: number; source: string }[]
    const h = blank()
    for (const r of rows) h[r.hole - 1] = { par: r.par, strokes: r.strokes, manual: r.source === 'manual' }
    setHoles(h); setOrig(h.map((x) => ({ ...x })))
    const res = await sb.from('golfer_results').select('status,position,points').eq('gw', gw).eq('golfer_id', golferId).maybeSingle()
    setResult(res.data ?? null)
  }
  useEffect(() => { loadCard().catch((e) => toast((e as Error).message)) }, [golferId, gw, round]) // eslint-disable-line react-hooks/exhaustive-deps

  const changed = holes.map((h, i) => h.par !== orig[i].par || h.strokes !== orig[i].strokes)
  const valid = holes.every((h, i) => !changed[i] || (typeof h.par === 'number' && h.par >= 3 && h.par <= 5 && typeof h.strokes === 'number' && h.strokes >= 1 && h.strokes <= 15))

  const runJob = async (a: Job) => {
    setBusy(true)
    try { setLog(`${JOB_LABEL[a]}: ${JSON.stringify(await job(a, gw))}`); toast('Done') } catch (e) { setLog(`${JOB_LABEL[a]} failed: ${(e as Error).message}`) }
    setBusy(false); setSure(false)
  }
  const saveCard = async () => {
    setBusy(true)
    try {
      for (let i = 0; i < 18; i++) if (changed[i]) check(await sb.rpc('correct_hole', { p_gw: gw, p_golfer: golferId, p_round: round, p_hole: i + 1, p_par: holes[i].par, p_strokes: holes[i].strokes }))
      await job('score', gw)
      toast('Scorecard saved and points worked out again')
      await loadCard()
    } catch (e) { toast((e as Error).message) }
    setBusy(false)
  }
  const set = (i: number, k: 'par' | 'strokes', v: string) => setHoles((hs) => hs.map((h, j) => (j === i ? { ...h, [k]: v === '' ? '' : Number(v) } : h)))

  if (allowed === null) return <p>Loading…</p>
  if (!allowed) return <div className="box"><h3>Admin</h3><p>This page is for the game's admins only.</p></div>
  const total = (k: 'par' | 'strokes', from: number, to: number) => holes.slice(from, to).reduce((a, h) => a + (typeof h[k] === 'number' ? (h[k] as number) : 0), 0)

  return (
    <>
      <h1>Admin</h1>
      <div className="box" style={{ marginBottom: 16 }}>
        <label className="row" style={{ gap: 8 }}>Gameweek
          <select value={gw} onChange={(e) => setGw(Number(e.target.value))} style={{ width: 'auto' }}>
            {GAMEWEEKS.map((t) => <option key={t.gw} value={t.gw!}>GW{t.gw} {t.name}</option>)}
          </select>
          <span style={{ color: 'var(--mute)' }}>{state && `(${state})`}</span>
        </label>
      </div>

      <div className="box" style={{ marginBottom: 16 }}>
        <h3>Weekly jobs</h3>
        <p style={{ color: 'var(--mute)', fontSize: 14, marginTop: 0 }}>These run on their own once the schedule is set up. Use them here to run a step now. Finishing a gameweek rolls on free transfers and can't be undone.</p>
        <div className="row">
          {(['lock', 'sync', 'score'] as Job[]).map((a) => <button key={a} className="btn alt" disabled={busy} onClick={() => runJob(a)}>{JOB_LABEL[a]}</button>)}
          {sure ? <button className="btn red" style={{ color: '#fff' }} disabled={busy} onClick={() => runJob('finalize')}>Yes, finish GW{gw}</button>
            : <button className="btn alt" disabled={busy || state === 'final'} onClick={() => setSure(true)}>{JOB_LABEL.finalize}</button>}
        </div>
        {log && <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, marginTop: 12 }}>{log}</pre>}
      </div>

      <div className="box">
        <h3>Correct a scorecard</h3>
        <p style={{ color: 'var(--mute)', fontSize: 14, marginTop: 0 }}>Fix a hole the feed got wrong, or type in a round the feed is missing. Your fixes are kept when the feed updates. Saving works out everyone's points again.</p>
        <div className="row" style={{ gap: 8, marginBottom: 12 }}>
          <input list="admin-golfers" placeholder="Golfer name" value={name} onChange={(e) => setName(e.target.value)} style={{ minWidth: 220 }} />
          <datalist id="admin-golfers">{GOLFERS.map((g) => <option key={g.id} value={g.name} />)}</datalist>
          <label className="row" style={{ gap: 6 }}>Round<select value={round} onChange={(e) => setRound(Number(e.target.value))} style={{ width: 70 }}>{[1, 2, 3, 4].map((r) => <option key={r}>{r}</option>)}</select></label>
        </div>
        {golferId == null ? <p style={{ color: 'var(--mute)' }}>Pick a golfer from the list.</p> : <>
          <p style={{ fontSize: 14 }}>{tournamentForGw(gw).name}, round {round}. {result ? <>Status <b>{result.status.replace('_', ' ')}</b>{result.position ? `, position ${result.position}` : ''}, <b>{pts(result.points)}</b> pts this week.</> : 'No result yet.'}</p>
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead><tr><th>Hole</th>{holes.map((_, i) => <th key={i} className="n">{i + 1}</th>)}<th className="n">Total</th></tr></thead>
              <tbody>
                {(['par', 'strokes'] as const).map((k) => (
                  <tr key={k}><th>{k === 'par' ? 'Par' : 'Score'}</th>
                    {holes.map((h, i) => <td key={i} className="n" style={{ background: changed[i] ? '#fff3c4' : h.manual ? '#e6f4ea' : undefined }}>
                      <input aria-label={`Hole ${i + 1} ${k}`} inputMode="numeric" value={h[k]} onChange={(e) => set(i, k, e.target.value.replace(/\D/g, '').slice(0, 2))} style={{ width: 34, textAlign: 'center', padding: 2 }} />
                    </td>)}
                    <td className="n"><b>{total(k, 0, 18) || ''}</b></td>
                  </tr>))}
              </tbody>
            </table>
          </div>
          <p style={{ fontSize: 13, color: 'var(--mute)' }}>Yellow: changed, not saved yet. Green: a fix saved earlier.</p>
          <button className="btn" disabled={busy || !changed.some(Boolean) || !valid} onClick={saveCard}>{busy ? 'Saving…' : `Save ${changed.filter(Boolean).length || ''} change${changed.filter(Boolean).length === 1 ? '' : 's'}`}</button>
          {!valid && <span style={{ marginLeft: 8, color: 'var(--red, #c00)', fontSize: 14 }}>Par must be 3 to 5 and a score 1 to 15.</span>}
        </>}
      </div>
    </>
  )
}
