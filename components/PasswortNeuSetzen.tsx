'use client'

import { anzeigeKennung } from '@/lib/benutzername'
import { useEffect, useState } from 'react'
import { zufallsPasswort, PASSWORT_MIN } from '@/lib/passwort'

// ============================================================
// SCAFFOLD OS – Passwort eines bestehenden Zugangs neu setzen (Admin und Disposition; Disposition nur für Mitarbeiter, Lager, Bauleitung)
// Für den Fall, dass die Mail „Passwort vergessen“ nicht ankommt.
// ============================================================

interface Zugang { id: string; name: string; email: string; rolle: string; ich: boolean }
const inputCls = 'w-full rounded-xl border border-black/15 bg-white px-3 py-2.5 text-sm'

export default function PasswortNeuSetzen() {
  const [zugaenge, setZugaenge] = useState<Zugang[] | null>(null)
  const [userId, setUserId] = useState('')
  const [passwort, setPasswort] = useState('')
  const [busy, setBusy] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let aktiv = true
    // 403 (keine Berechtigung) oder Fehler: der Block bleibt unsichtbar
    fetch('/api/admin/users/passwort', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => { if (aktiv && j.success) setZugaenge(j.zugaenge || []) })
      .catch(() => undefined)
    return () => { aktiv = false }
  }, [])

  async function setzen(vorgabe?: string) {
    const pw = vorgabe ?? passwort
    if (vorgabe) setPasswort(vorgabe)
    setMeldung(null); setBusy(true)
    try {
      const r = await fetch('/api/admin/users/passwort', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: userId, password: pw }) })
      const j = await r.json()
      if (!j.success) throw new Error(j.error || 'Das Passwort konnte nicht gesetzt werden.')
      setMeldung({ ok: true, text: `Das neue Passwort für ${anzeigeKennung(j.email) || 'den Zugang'} gilt ab sofort: ${pw}\nBitte persönlich oder am Telefon weitergeben, nicht per Mail. Es wird nirgends gespeichert und lässt sich später nicht mehr anzeigen; bei Bedarf einfach wieder neu setzen.` })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Das Passwort konnte nicht gesetzt werden.' }) }
    setBusy(false)
  }

  if (!zugaenge) return null
  const gewaehlt = zugaenge.find((z) => z.id === userId)
  return (
    <section className="rounded-2xl border border-black/10 bg-white p-6 space-y-4" data-testid="passwort-neu-setzen">
      <div>
        <h2 className="text-lg font-semibold text-[#1d1d1f]">Passwort neu setzen</h2>
        <p className="text-sm text-[#86868b]">Passwort vergessen, oder Zugang ohne E-Mail: hier ein neues Passwort für einen bestehenden Zugang vergeben und weitergeben. Ein altes Passwort lässt sich nicht anzeigen, es wird nur das neue einmal angezeigt. Admin und Disposition; die Disposition nur für Mitarbeiter, Lager und Bauleitung.</p>
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div>
          <label className="mb-1 block text-sm text-[#86868b]">Zugang *</label>
          <select value={userId} onChange={(e) => { setUserId(e.target.value); setMeldung(null) }} className={inputCls} data-testid="passwort-zugang">
            <option value="">– bitte wählen –</option>
            {zugaenge.map((z) => <option key={z.id} value={z.id}>{anzeigeKennung(z.email) || z.name || 'ohne E-Mail'}{z.name && z.email ? ` · ${z.name}` : ''}{z.rolle ? ` (${z.rolle})` : ''}{z.ich ? ' – das bist du' : ''}</option>)}
          </select>
        </div>
        <div>
          <label className="mb-1 block text-sm text-[#86868b]">Neues Passwort *</label>
          <div className="flex gap-2">
            <input value={passwort} onChange={(e) => { setPasswort(e.target.value); setMeldung(null) }} className={inputCls} placeholder={`mind. ${PASSWORT_MIN} Zeichen`} autoComplete="off" data-testid="passwort-neu" />
            <button type="button" onClick={() => { setPasswort(zufallsPasswort(12)); setMeldung(null) }} className="shrink-0 rounded-xl bg-black/10 px-3 text-sm transition hover:bg-black/15" data-testid="passwort-vorschlag">Vorschlagen</button>
          </div>
        </div>
      </div>
      {gewaehlt?.ich && <p className="text-sm text-amber-800">Du setzt dein eigenes Passwort neu. Beim nächsten Anmelden gilt das neue.</p>}
      <button type="button" onClick={() => void setzen(zufallsPasswort(12))} disabled={busy || !userId} className="mr-3 rounded-xl border border-black/15 px-5 py-2.5 font-semibold transition hover:bg-black/5 disabled:opacity-50" data-testid="passwort-erzeugen-setzen">Zufallspasswort erzeugen und gleich setzen</button>
      <button type="button" onClick={() => void setzen()} disabled={busy || !userId || !passwort} className="rounded-xl bg-[#e8590c] px-5 py-2.5 font-semibold text-white transition hover:bg-[#d9480f] disabled:opacity-50" data-testid="passwort-setzen">{busy ? 'Setze…' : 'Passwort setzen'}</button>
      {meldung && <div role={meldung.ok ? 'status' : 'alert'} className={`whitespace-pre-line rounded-xl p-4 text-sm ${meldung.ok ? 'border border-emerald-200 bg-emerald-50 text-emerald-700' : 'border border-red-200 bg-red-50 text-red-700'}`} data-testid="passwort-meldung">{meldung.text}</div>}
      {meldung?.ok && <button type="button" onClick={() => void navigator.clipboard?.writeText(passwort)} className="rounded-xl bg-black/10 px-4 py-2 text-sm transition hover:bg-black/15" data-testid="passwort-kopieren">Passwort kopieren</button>}
    </section>
  )
}
