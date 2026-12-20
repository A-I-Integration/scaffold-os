'use client'

import { useEffect, useState } from 'react'
import { createClient } from '@/lib/supabase/client'
import { ShieldCheck } from 'lucide-react'

// ============================================================
// SCAFFOLD OS – Konto-Sicherheit: Zwei-Faktor-Anmeldung (Phase 223)
//
// Jeder angemeldete Benutzer kann hier eine Authenticator-App
// (z. B. Microsoft Authenticator, Google Authenticator) koppeln.
// Danach verlangt die Anmeldung zusätzlich den 6-stelligen Code.
// Nutzt die Zwei-Faktor-Funktion von Supabase Auth (TOTP).
// ============================================================

interface Faktor { id: string; status: string; friendly_name?: string }

export default function KontoSicherheitPage() {
  const supabase = createClient()
  const [angemeldet, setAngemeldet] = useState<boolean | null>(null)
  const [faktoren, setFaktoren] = useState<Faktor[]>([])
  const [enroll, setEnroll] = useState<{ id: string; qr: string; secret: string } | null>(null)
  const [code, setCode] = useState('')
  const [meldung, setMeldung] = useState('')
  const [fehler, setFehler] = useState('')
  const [busy, setBusy] = useState(false)

  const laden = async () => {
    const { data: { user } } = await supabase.auth.getUser()
    setAngemeldet(!!user)
    if (!user) return
    const { data } = await supabase.auth.mfa.listFactors()
    setFaktoren((data?.totp || []) as Faktor[])
  }

  useEffect(() => {
    let aktiv = true
    ;(async () => {
      const { data: { user } } = await supabase.auth.getUser()
      if (!aktiv) return
      setAngemeldet(!!user)
      if (!user) return
      const { data } = await supabase.auth.mfa.listFactors()
      if (aktiv) setFaktoren((data?.totp || []) as Faktor[])
    })()
    return () => { aktiv = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const aktiv = faktoren.find(f => f.status === 'verified')

  const starten = async () => {
    setBusy(true); setFehler(''); setMeldung('')
    // Unfertige Kopplungen vom letzten Versuch entfernen
    for (const f of faktoren.filter(x => x.status !== 'verified')) {
      await supabase.auth.mfa.unenroll({ factorId: f.id })
    }
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Authenticator-App' })
    if (error || !data) {
      setFehler('Die Zwei-Faktor-Anmeldung konnte nicht gestartet werden. Ist sie auf dem Server freigeschaltet? ' + (error?.message || ''))
      setBusy(false)
      return
    }
    setEnroll({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret })
    setBusy(false)
  }

  const bestaetigen = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!enroll) return
    setBusy(true); setFehler('')
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId: enroll.id })
    if (chErr || !ch) { setFehler('Der Code konnte nicht geprüft werden.'); setBusy(false); return }
    const { error } = await supabase.auth.mfa.verify({ factorId: enroll.id, challengeId: ch.id, code: code.trim() })
    if (error) { setFehler('Der Code stimmt nicht. Bitte den aktuellen Code der App eingeben.'); setCode(''); setBusy(false); return }
    setEnroll(null); setCode(''); setMeldung('Zwei-Faktor-Anmeldung ist eingeschaltet. Ab der nächsten Anmeldung wird der Code abgefragt.')
    await laden()
    setBusy(false)
  }

  const entfernen = async () => {
    if (!aktiv) return
    if (!window.confirm('Zwei-Faktor-Anmeldung wirklich ausschalten? Das Konto ist danach nur noch mit dem Passwort geschützt.')) return
    setBusy(true); setFehler(''); setMeldung('')
    const { error } = await supabase.auth.mfa.unenroll({ factorId: aktiv.id })
    if (error) setFehler('Ausschalten nicht möglich: ' + error.message)
    else setMeldung('Zwei-Faktor-Anmeldung ist ausgeschaltet.')
    await laden()
    setBusy(false)
  }

  const feld = 'w-full px-4 py-3 bg-[#f5f5f7] border border-transparent rounded-xl text-[#1d1d1f] focus:outline-none focus:bg-white focus:border-[#e8590c]/40 focus:ring-4 focus:ring-[#e8590c]/10 transition'

  return (
    <div className="min-h-screen bg-[#f5f5f7] p-6">
      <div className="max-w-xl mx-auto bg-white rounded-3xl px-8 py-10 shadow-[0_8px_40px_rgba(0,0,0,0.06)] border border-black/[0.04]">
        <div className="flex items-center gap-2.5 mb-2">
          <ShieldCheck className="w-6 h-6 text-[#e8590c]" strokeWidth={1.5} />
          <h1 className="text-2xl font-semibold tracking-tight text-[#1d1d1f]">Zwei-Faktor-Anmeldung</h1>
        </div>
        <p className="text-sm text-[#86868b] mb-6">
          Zusätzlich zum Passwort fragt die Anmeldung einen 6-stelligen Code aus einer Authenticator-App auf Ihrem Handy ab.
        </p>

        {angemeldet === false && <p className="text-sm text-[#c92a2a]">Bitte zuerst <a className="underline" href="/login">anmelden</a>.</p>}

        {meldung && <div className="mb-4 px-4 py-3 bg-[#ebfbee] border border-[#b2f2bb] rounded-xl text-sm text-[#2b8a3e]">{meldung}</div>}
        {fehler && <div className="mb-4 px-4 py-3 bg-[#fff0f0] border border-[#ffc9c9] rounded-xl text-sm text-[#c92a2a]">{fehler}</div>}

        {angemeldet && !enroll && aktiv && (
          <div className="space-y-4">
            <p className="text-sm text-[#1d1d1f]">Status: <strong>eingeschaltet</strong></p>
            <button onClick={entfernen} disabled={busy} className="px-5 py-2.5 rounded-full border border-[#ffc9c9] text-[#c92a2a] text-sm font-medium disabled:opacity-50">Ausschalten</button>
          </div>
        )}

        {angemeldet && !enroll && !aktiv && (
          <div className="space-y-4">
            <p className="text-sm text-[#1d1d1f]">Status: <strong>ausgeschaltet</strong></p>
            <button onClick={starten} disabled={busy} className="px-5 py-2.5 rounded-full bg-[#e8590c] hover:bg-[#d9480f] text-white text-sm font-medium disabled:opacity-50">Einrichten</button>
          </div>
        )}

        {enroll && (
          <form onSubmit={bestaetigen} className="space-y-5">
            <ol className="list-decimal pl-5 text-sm text-[#1d1d1f] space-y-1">
              <li>Authenticator-App auf dem Handy öffnen und „Konto hinzufügen“ wählen.</li>
              <li>Den QR-Code scannen.</li>
              <li>Den angezeigten 6-stelligen Code unten eingeben.</li>
            </ol>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={enroll.qr} alt="QR-Code zum Koppeln der Authenticator-App" className="w-48 h-48 mx-auto" />
            <p className="text-xs text-[#86868b] break-all text-center">Falls der Scan nicht klappt, im Code-Feld der App eingeben: {enroll.secret}</p>
            <input
              type="text" inputMode="numeric" autoComplete="one-time-code" value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className={feld + ' tracking-[0.4em] text-center text-lg'} placeholder="000000" required
            />
            <button type="submit" disabled={busy || code.length !== 6} className="w-full py-3 px-4 bg-[#e8590c] hover:bg-[#d9480f] text-white font-medium rounded-full disabled:opacity-50">Bestätigen</button>
          </form>
        )}
      </div>
    </div>
  )
}
