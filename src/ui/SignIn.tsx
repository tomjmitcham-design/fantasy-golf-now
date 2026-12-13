import { useState } from 'react'
import { BRAND } from '../brand'
import { sb } from '../online/client'

export function SignIn() {
  const [mode, setMode] = useState<'in' | 'up' | 'reset'>('up')
  const [email, setEmail] = useState('')
  const [pw, setPw] = useState('')
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const redirect = window.location.origin + window.location.pathname
    const r = mode === 'up' ? await sb.auth.signUp({ email, password: pw, options: { emailRedirectTo: redirect } })
      : mode === 'in' ? await sb.auth.signInWithPassword({ email, password: pw })
      : await sb.auth.resetPasswordForEmail(email, { redirectTo: redirect })
    setBusy(false)
    if (r.error) return setMsg({ ok: false, t: r.error.message })
    if (mode === 'up' && !(r.data as { session?: unknown }).session) setMsg({ ok: true, t: `Check your email: we've sent a link to ${email} to confirm your account.` })
    if (mode === 'reset') setMsg({ ok: true, t: `If ${email} has an account, a reset link is on its way.` })
  }
  return (
    <div className="grid2" style={{ alignItems: 'center' }}>
      <div>
        <h1>{BRAND.name}</h1>
        <p style={{ fontSize: 19 }}>{BRAND.tagline}</p>
        <ul>
          <li>Pick 15 golfers with £100m. Start 9, bench 6.</li>
          <li>Choose a captain for double points.</li>
          <li>One free transfer a week, mini-leagues with your mates.</li>
          <li>Every PGA Tour week from The American Express to the TOUR Championship.</li>
        </ul>
      </div>
      <form className="box" onSubmit={submit}>
        <div className="tabs">
          <button type="button" aria-pressed={mode === 'up'} onClick={() => setMode('up')}>Sign up</button>
          <button type="button" aria-pressed={mode === 'in'} onClick={() => setMode('in')}>Sign in</button>
        </div>
        <div className="filters" style={{ gridTemplateColumns: '1fr' }}>
          <label>Email<input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {mode !== 'reset' && <label>Password<input type="password" required minLength={8} autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={pw} onChange={(e) => setPw(e.target.value)} /></label>}
        </div>
        <button className="btn red" disabled={busy} style={{ width: '100%' }}>{mode === 'up' ? 'Create account' : mode === 'in' ? 'Sign in' : 'Send reset link'}</button>
        {mode === 'in' && <p><button type="button" className="lk" onClick={() => setMode('reset')}>Forgotten your password?</button></p>}
        {mode === 'up' && <p style={{ fontSize: 14, color: 'var(--mute)' }}>By signing up you agree to the <a href="#/terms">terms</a> and <a href="#/privacy">privacy policy</a>.</p>}
        {msg && <p className={msg.ok ? 'news g' : 'err'} role="status">{msg.t}</p>}
      </form>
    </div>
  )
}
