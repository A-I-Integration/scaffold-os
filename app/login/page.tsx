'use client'

import { Suspense, useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { useRouter, useSearchParams } from 'next/navigation'
import { HardHat, Ruler, Route, Timer } from 'lucide-react'

// ============================================================
// SCAFFOLD OS – Login (Design v2 „Apple")
// Helle, ruhige Karte auf neutralem Grau. Die Anmelde-Logik ist
// unverändert (Supabase signInWithPassword + Rollen-Routing).
// Registrierung bleibt bewusst entfernt – Zugänge legt
// CEO/Dispo unter „Zugänge" an.
//
// Phase 88: Bei ?demo_abgelaufen=1 (gesetzt vom Proxy nach dem
// harten Demo-Logout) wird ein Hinweis auf die abgelaufene
// 24h-Frist angezeigt.
// ============================================================

export default function LoginPage() {
  // useSearchParams erfordert in Next 16 eine Suspense-Boundary,
  // sonst schlägt der statische Build fehl.
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  )
}

function LoginForm() {
  const searchParams = useSearchParams()
  const demoAbgelaufen = searchParams.get('demo_abgelaufen') === '1'
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  // Zweiter Schritt: Code der Authenticator-App (nur für Konten mit Zwei-Faktor-Anmeldung)
  const [mfaFaktorId, setMfaFaktorId] = useState<string | null>(null)
  const [mfaCode, setMfaCode] = useState('')
  const router = useRouter()
  const supabase = createClient()

  // Wer schon mit Passwort angemeldet ist, aber den Code noch nicht eingegeben hat
  // (der Proxy leitet hierher mit ?mfa=1), sieht direkt die Code-Eingabe.
  useEffect(() => {
    if (searchParams.get('mfa') !== '1') return
    ;(async () => {
      const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
        const { data: f } = await supabase.auth.mfa.listFactors()
        const faktor = f?.totp?.find(x => x.status === 'verified')
        if (faktor) setMfaFaktorId(faktor.id)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const weiterZurStartseite = async () => {
    // Rolle holen → direkt in den eigenen Bereich weiterleiten.
    const { data: { user } } = await supabase.auth.getUser()
    let target = '/meine-touren'
    if (user) {
      const { data: profile } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .single()
      const role = profile?.role
      if (role === 'admin' || role === 'disponent') target = '/dashboard'
      else if (role === 'bauleiter') target = '/aufmass/schritt1'
      else if (role === 'lager') target = '/lager'
      else if (role === 'statiker') target = '/statiker'
      else if (role === 'tagesplan') target = '/tagesplan'
    }
    router.push(target)
    router.refresh()
  }

  const handleMfa = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!mfaFaktorId) return
    setLoading(true)
    setError('')
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: mfaFaktorId })
    if (chErr || !ch) {
      setError('Der Code konnte nicht geprüft werden. Bitte erneut versuchen.')
      setLoading(false)
      return
    }
    const { error: vErr } = await supabase.auth.mfa.verify({ factorId: mfaFaktorId, challengeId: ch.id, code: mfaCode.trim() })
    if (vErr) {
      setError('Der Code stimmt nicht. Bitte den aktuellen Code der App eingeben.')
      setMfaCode('')
      setLoading(false)
      return
    }
    await weiterZurStartseite()
  }

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')

    // Demo-Gate: Nur aktiv, wenn auf dieser Instanz DEMO_LOGIN_EMAIL
    // gesetzt ist (Demo-Instanz). Sonst antwortet die Route mit
    // { demo: false } und der Login läuft exakt wie bisher.
    try {
      const gate = await fetch('/api/auth/demo-gate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phase: 'check' }),
      })
      if (gate.status === 403) {
        setError('Dieser Demo-Zugang wurde von diesem Anschluss bereits genutzt. Fordern Sie gern einen persönlichen Demo-Zugang über scaffoldos.de/anfrage?art=demo an.')
        setLoading(false)
        return
      }
    } catch {
      // Gate nicht erreichbar → Login normal versuchen (Demo nie hart blockieren)
    }

    // Anmeldung über den Server: Sperre nach Fehlversuchen und Anmeldeprotokoll.
    let antwort: { ok?: boolean; error?: string } = {}
    try {
      const r = await fetch('/api/auth/anmelden', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      })
      antwort = await r.json().catch(() => ({}))
      if (!r.ok) antwort.ok = false
    } catch {
      antwort = { ok: false, error: 'Keine Verbindung zum Server. Bitte erneut versuchen.' }
    }

    if (!antwort.ok) {
      setError(antwort.error || 'Anmeldung fehlgeschlagen.')
      setLoading(false)
      return
    }

    // Login erfolgreich → IP im Demo-Gate registrieren (fire-and-forget;
    // auf Nicht-Demo-Instanzen ein No-Op)
    fetch('/api/auth/demo-gate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, phase: 'register' }),
    }).catch(() => {})

    // Konto mit Zwei-Faktor-Anmeldung: erst den Code abfragen.
    const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
    if (aal?.nextLevel === 'aal2' && aal.currentLevel !== 'aal2') {
      const { data: f } = await supabase.auth.mfa.listFactors()
      const faktor = f?.totp?.find(x => x.status === 'verified')
      if (faktor) {
        setMfaFaktorId(faktor.id)
        setLoading(false)
        return
      }
    }

    await weiterZurStartseite()
  }

  return (
    <div className="min-h-screen bg-[#f5f5f7] flex items-center justify-center p-6">
      <div className="w-full max-w-4xl grid md:grid-cols-2 gap-12 items-center">

        {/* ─── Linke Seite: Marke & Nutzen ─── */}
        <div className="hidden md:block">
          <div className="inline-flex items-center gap-2.5 mb-6">
            <HardHat className="w-8 h-8 text-[#e8590c]" strokeWidth={1.5} />
            <span className="text-2xl font-semibold tracking-tight text-[#1d1d1f]">SCAFFOLD OS</span>
          </div>
          <p className="text-[#1d1d1f] text-2xl font-medium tracking-tight leading-snug mb-10">
            Die digitale Baustellenverwaltung für den Gerüstbau – vom Aufmaß bis zur Abrechnung.
          </p>
          <ul className="space-y-6">
            <li className="flex items-start gap-3.5">
              <Ruler className="w-5 h-5 text-[#e8590c] shrink-0 mt-0.5" strokeWidth={1.5} />
              <span className="text-[15px] text-[#6e6e73] leading-relaxed">
                <strong className="text-[#1d1d1f] font-medium">Aufmaß & Angebot:</strong> Baustelle erfassen, KI erstellt Materialliste und Kalkulation.
              </span>
            </li>
            <li className="flex items-start gap-3.5">
              <Route className="w-5 h-5 text-[#e8590c] shrink-0 mt-0.5" strokeWidth={1.5} />
              <span className="text-[15px] text-[#6e6e73] leading-relaxed">
                <strong className="text-[#1d1d1f] font-medium">Lager & Touren:</strong> Material reservieren, Touren disponieren, Fahrer navigieren digital.
              </span>
            </li>
            <li className="flex items-start gap-3.5">
              <Timer className="w-5 h-5 text-[#e8590c] shrink-0 mt-0.5" strokeWidth={1.5} />
              <span className="text-[15px] text-[#6e6e73] leading-relaxed">
                <strong className="text-[#1d1d1f] font-medium">Zeiterfassung:</strong> Kommen/Gehen stempeln, Krank & Urlaub eintragen – direkt am Handy.
              </span>
            </li>
          </ul>
        </div>

        {/* ─── Rechte Seite: Login-Karte ─── */}
        <div className="w-full bg-white rounded-3xl px-8 py-10 md:px-10 shadow-[0_8px_40px_rgba(0,0,0,0.06)] border border-black/[0.04]">
          {/* Mobile: Marke über der Karte-Inhalt */}
          <div className="flex md:hidden items-center gap-2 mb-6">
            <HardHat className="w-6 h-6 text-[#e8590c]" strokeWidth={1.5} />
            <span className="text-lg font-semibold tracking-tight text-[#1d1d1f]">SCAFFOLD OS</span>
          </div>

          <h1 className="text-2xl font-semibold tracking-tight text-[#1d1d1f]">Anmelden</h1>
          <p className="text-[#86868b] text-sm mt-1 mb-8">Mit Ihrem Firmenzugang einloggen.</p>

          {demoAbgelaufen && (
            <div className="mb-6 px-4 py-3 bg-[#fff4e6] border border-[#ffd8a8] rounded-xl text-sm text-[#d9480f] leading-relaxed">
              Ihr 24-Stunden-Demo-Zugang ist abgelaufen. Gern richten wir Ihnen einen
              persönlichen Demo-Zugang ein:{' '}
              <a href="/anfrage?art=demo" className="font-medium underline underline-offset-2">
                Demo anfordern
              </a>
            </div>
          )}

          {mfaFaktorId ? (
          <form onSubmit={handleMfa} className="space-y-5">
            <div>
              <label className="block text-[13px] font-medium text-[#6e6e73] mb-1.5">
                Code aus der Authenticator-App
              </label>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className="w-full px-4 py-3 bg-[#f5f5f7] border border-transparent rounded-xl text-[#1d1d1f] tracking-[0.4em] text-center text-lg focus:outline-none focus:bg-white focus:border-[#e8590c]/40 focus:ring-4 focus:ring-[#e8590c]/10 transition"
                placeholder="000000"
                autoFocus
                required
              />
            </div>
            {error && (
              <div className="px-4 py-3 bg-[#fff0f0] border border-[#ffc9c9] rounded-xl text-[#c92a2a] text-sm">
                {error}
              </div>
            )}
            <button
              type="submit"
              disabled={loading || mfaCode.length !== 6}
              className="w-full py-3 px-4 bg-[#e8590c] hover:bg-[#d9480f] text-white font-medium rounded-full transition-all disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Prüfen …' : 'Bestätigen'}
            </button>
          </form>
          ) : (
          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label className="block text-[13px] font-medium text-[#6e6e73] mb-1.5">
                E-Mail oder Benutzername
              </label>
              <input
                type="text"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-3 bg-[#f5f5f7] border border-transparent rounded-xl text-[#1d1d1f] placeholder-[#aeaeb2] focus:outline-none focus:bg-white focus:border-[#e8590c]/40 focus:ring-4 focus:ring-[#e8590c]/10 transition"
                placeholder="name@firma.de oder Benutzername"
                required
              />
            </div>

            <div>
              <label className="block text-[13px] font-medium text-[#6e6e73] mb-1.5">
                Passwort
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 bg-[#f5f5f7] border border-transparent rounded-xl text-[#1d1d1f] placeholder-[#aeaeb2] focus:outline-none focus:bg-white focus:border-[#e8590c]/40 focus:ring-4 focus:ring-[#e8590c]/10 transition"
                placeholder="••••••••"
                required
              />
            </div>

            {error && (
              <div className="px-4 py-3 bg-[#fff0f0] border border-[#ffc9c9] rounded-xl text-[#c92a2a] text-sm">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-[#e8590c] hover:bg-[#d9480f] text-white font-medium rounded-full transition-all disabled:opacity-50 disabled:cursor-not-allowed hover:scale-[1.01] active:scale-[0.99]"
            >
              {loading ? 'Anmelden …' : 'Anmelden'}
            </button>
          </form>
          )}

          <p className="mt-5 text-center">
            <a href="/passwort-vergessen" className="text-[#e8590c] hover:underline text-sm font-medium">
              Passwort vergessen?
            </a>
          </p>

          <p className="mt-5 text-center text-[13px] text-[#86868b] leading-relaxed">
            Noch kein Zugang? Ihre Geschäftsführung oder Disposition legt ihn unter „Zugänge" für Sie an.
          </p>
        </div>
      </div>
    </div>
  )
}
