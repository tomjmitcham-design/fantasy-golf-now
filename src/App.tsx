import { useCallback, useEffect, useState } from 'react'
import type { Session } from '@supabase/supabase-js'
import { ONLINE, sb } from './online/client'
import { loadOnline } from './online/remote'
import { SignIn } from './ui/SignIn'
import { Legal } from './ui/pages/Legal'
import { HashRouter, NavLink, Route, Routes } from 'react-router-dom'
import { BRAND } from './brand'
import { advancePlay, fastForward, finishGameweek, initialState, load, passDeadline, save, type GameState } from './store/game'
import { tournamentForGw } from './data/schedule'
import { GameCtx } from './ui/common'
import { GolferDialog } from './ui/GolferDialog'
import { Status } from './ui/pages/Status'
import { PickTeam } from './ui/pages/PickTeam'
import { Transfers } from './ui/pages/Transfers'
import { Points } from './ui/pages/Points'
import { Leagues } from './ui/pages/Leagues'
import { DreamTeam, Help, Schedule, Statistics } from './ui/pages/Other'
import { Admin } from './ui/pages/Admin'

const NAV: [string, string][] = [['/', 'Status'], ['/pick-team', 'Pick Team'], ['/transfers', 'Transfers'], ['/points', 'Points'], ['/leagues', 'Leagues'], ['/schedule', 'Schedule'], ['/statistics', 'Statistics'], ['/dream-team', 'Dream Team'], ['/help', 'Help']]

function DemoControls({ s, act }: { s: GameState; act: (f: (s: GameState) => GameState, m?: string) => boolean }) {
  const [to, setTo] = useState(12)
  return (
    <div className="box admin" style={{ marginTop: 32 }}>
      <h3>Test controls</h3>
      <p style={{ color: 'var(--mute)', fontSize: 14, marginTop: 0 }}>Made-up scores, for testing only. Move the game clock to see deadlines, live scoring and results.</p>
      <p style={{ fontSize: 14 }}>Now: GW{s.clock.gw} {tournamentForGw(s.clock.gw).name}, {s.clock.phase === 'pre_deadline' ? 'before the deadline' : s.clock.phase === 'live' ? `live, round ${s.clock.thru.round} thru ${s.clock.thru.hole}` : 'season over'}.</p>
      <div className="row">
        {s.clock.phase === 'pre_deadline' && <button className="btn" disabled={!s.me} onClick={() => act(passDeadline, 'Deadline passed: the tournament has started')}>Pass the deadline</button>}
        {s.clock.phase === 'live' && <><button className="btn" onClick={() => act((x) => advancePlay(x, 9), 'Nine more holes played')}>Play 9 holes</button><button className="btn" onClick={() => act((x) => advancePlay(x, 18), 'A round played')}>Play a round</button><button className="btn" onClick={() => act(finishGameweek, 'Gameweek finished')}>Finish the gameweek</button></>}
        <label className="row" style={{ gap: 6 }}>Jump to GW<select value={to} onChange={(e) => setTo(Number(e.target.value))} style={{ width: 80 }}>{Array.from({ length: 30 }, (_, i) => i + 2).map((g) => <option key={g}>{g}</option>)}</select></label>
        <button className="btn alt" disabled={!s.me || s.clock.gw >= to} onClick={() => act((x) => fastForward(x, to), `Jumped to gameweek ${to}`)}>Jump</button>
        <button className="btn alt red" style={{ color: '#fff' }} onClick={() => act(() => initialState(), 'Everything reset')}>Reset everything</button>
      </div>
    </div>
  )
}

export default function App() {
  const [s, setS] = useState<GameState>(() => (ONLINE ? initialState() : load()))
  const [session, setSession] = useState<Session | null>(null)
  const [ready, setReady] = useState(!ONLINE)
  const reload = useCallback(async (sess: Session | null) => {
    if (!sess) { setReady(true); return }
    try { setS(await loadOnline(sess.user.email ?? '')) } catch (e) { setMsg('Could not load your team: ' + (e as Error).message) }
    setReady(true)
  }, [])
  useEffect(() => {
    if (!ONLINE) return
    sb.auth.getSession().then(({ data }) => { setSession(data.session); reload(data.session) })
    const { data } = sb.auth.onAuthStateChange((_e, sess) => { setSession(sess); if (sess) reload(sess) })
    return () => data.subscription.unsubscribe()
  }, [reload])
  const [msg, setMsg] = useState<string | null>(null)
  const [admin, setAdmin] = useState(false)
  useEffect(() => { if (ONLINE && session) sb.rpc('is_admin').then((r) => setAdmin(r.data === true)); else setAdmin(false) }, [session])
  const [gid, setGid] = useState<number | null>(null)
  useEffect(() => { if (!ONLINE) save(s) }, [s])
  useEffect(() => { if (msg) { const t = setTimeout(() => setMsg(null), 3200); return () => clearTimeout(t) } }, [msg])
  const act = useCallback((f: (s: GameState) => GameState, ok?: string) => {
    try { setS(f(s)); if (ok) setMsg(ok); return true } catch (e) { setMsg((e as Error).message); return false }
  }, [s])
  const run = useCallback(async (local: ((s: GameState) => GameState) | null, server: () => PromiseLike<unknown>, ok?: string) => {
    if (!ONLINE) return local ? act(local, ok) : false
    try {
      if (local) setS(local(s)) // show the change at once
      await server()
      if (ok) setMsg(ok)
      return true
    } catch (e) {
      setMsg((e as Error).message)
      return false
    } finally {
      await reload(session)
    }
  }, [s, act, reload, session])
  const signedOut = ONLINE && ready && !session
  return (
    <GameCtx.Provider value={{ s, act, run, toast: setMsg, openGolfer: setGid }}>
      <HashRouter>
        {!ONLINE && <div className="banner">Test version: scores are made up. Nothing here is real yet.</div>}
        <header>
          <div className="top">
            <a className="logo" href="#/" aria-label={`${BRAND.name} home`}><svg viewBox="0 0 30 34" aria-hidden="true"><line x1="6" y1="2" x2="6" y2="32" stroke="#fff" strokeWidth="2.5" /><path d="M7 3 L28 9 L7 15Z" fill="#e3342a" /><ellipse cx="6" cy="32" rx="5" ry="1.6" fill="#c8f169" /></svg>{BRAND.name}</a>
            {s.me && <div className="me"><b>{s.me.team}</b>{s.me.name}{session && <> · <button className="lk" style={{ color: '#cfe5d8' }} onClick={() => sb.auth.signOut().then(() => setS(initialState()))}>Sign out</button></>}</div>}
            {!s.me && session && <div className="me"><button className="lk" style={{ color: '#cfe5d8' }} onClick={() => sb.auth.signOut().then(() => setS(initialState()))}>Sign out</button></div>}
          </div>
          <nav aria-label="Main">{[...NAV, ...(admin ? [['/admin', 'Admin'] as [string, string]] : [])].map(([to, l]) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => (isActive ? 'active' : '')} aria-current={undefined}>{({ isActive }) => <span aria-current={isActive ? 'page' : undefined} style={{ display: 'contents' }}>{l}</span>}</NavLink>)}</nav>
        </header>
        <main>
          {!ready ? <p>Loading…</p> : signedOut ? (
            <Routes><Route path="/privacy" element={<Legal which="privacy" />} /><Route path="/terms" element={<Legal which="terms" />} /><Route path="*" element={<SignIn />} /></Routes>
          ) : <Routes>
            <Route path="/" element={<Status />} />
            <Route path="/pick-team" element={<PickTeam />} />
            <Route path="/transfers" element={<Transfers />} />
            <Route path="/points" element={<Points />} />
            <Route path="/points/:gw" element={<Points />} />
            <Route path="/leagues" element={<Leagues />} />
            <Route path="/schedule" element={<Schedule />} />
            <Route path="/statistics" element={<Statistics />} />
            <Route path="/dream-team" element={<DreamTeam />} />
            <Route path="/help" element={<Help />} />
            {ONLINE && <Route path="/admin" element={<Admin />} />}
            <Route path="/privacy" element={<Legal which="privacy" />} />
            <Route path="/terms" element={<Legal which="terms" />} />
          </Routes>}
          {!ONLINE && <DemoControls s={s} act={act} />}
        </main>
        <footer><div>{BRAND.name} · an independent fantasy golf game · not affiliated with the PGA TOUR, the Premier League or Fantasy Premier League. · <a href="#/terms">Terms</a> · <a href="#/privacy">Privacy</a></div></footer>
        {gid != null && <GolferDialog id={gid} onClose={() => setGid(null)} />}
        {msg && <div className="toast" role="status">{msg}</div>}
      </HashRouter>
    </GameCtx.Provider>
  )
}
