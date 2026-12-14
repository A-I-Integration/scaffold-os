'use client'

import { useCallback, useEffect, useState } from 'react'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Fahrtgeld“ (nur Chef)
// Fahrtgeld Wohnung ↔ Betrieb: Strecke aus Wohn- und Firmenadresse, Kilometersatz aus „Lohn & Konditionen“,
// gezählt wird nur an Tagen mit gebuchter Arbeitszeit. Der Betrag läuft in Lohnübersicht, Brutto-Vorschau und Steuerberater-Paket mit.
// ============================================================

interface Daten {
  einstellung: { aktiv: boolean; hin_rueck: boolean; entfernung_km: number | null; entfernung_manuell: boolean; berechnet_aus: string | null; berechnet_am: string | null }
  wohnadresse: string
  firmenadresse: string
  kmSatz: number | null
  behandlung?: string | null
  vorschau: { monat: string; tage: number; kmProTag: number | null; kmGesamt: number | null; betrag: number | null }
}
const inputCls = 'w-full rounded-lg bg-[#f5f5f7] border border-black/10 px-3 py-2 text-sm'
const euro = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const zahl = (n: number, max = 2) => n.toLocaleString('de-DE', { maximumFractionDigits: max })
const aktuellerMonat = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit' }).format(new Date()).slice(0, 7)
const monatText = (m: string) => { const [j, mm] = m.split('-'); return `${mm}/${j}` }

export default function AkteFahrtgeld({ employeeId }: { employeeId: string }) {
  const [d, setD] = useState<Daten | null>(null)
  const [monat, setMonat] = useState(aktuellerMonat())
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [handKm, setHandKm] = useState('')

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/mitarbeiter-fahrtgeld?employee_id=${employeeId}&monat=${monat}`, { cache: 'no-store' })
      const j = await r.json()
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Das Fahrtgeld konnte nicht geladen werden.' }); return }
      setD(j)
    } catch { setMeldung({ ok: false, text: 'Das Fahrtgeld konnte nicht geladen werden.' }) }
  }, [employeeId, monat])
  useEffect(() => { void lade() }, [lade])

  async function senden(body: Record<string, unknown>, okText: string) {
    setMeldung(null); setLaeuft(true)
    try {
      const r = await fetch('/api/mitarbeiter-fahrtgeld', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: employeeId, ...body }) })
      const j = await r.json().catch(() => ({ success: false, error: 'Speichern fehlgeschlagen.' }))
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Speichern fehlgeschlagen.' }); return false }
      setMeldung({ ok: true, text: okText })
      await lade()
      return true
    } finally { setLaeuft(false) }
  }

  if (!d) return <p className="text-sm text-[#86868b]" data-testid="fahrtgeld-laedt">{meldung ? '' : 'Lädt …'}{meldung && <span className="text-red-600">{meldung.text}</span>}</p>
  const e = d.einstellung
  const km = e.entfernung_km
  return (
    <div className="space-y-4" data-testid="akte-fahrtgeld">
      <div>
        <h3 className="font-semibold">Fahrtgeld Wohnung–Betrieb</h3>
        <p className="text-sm text-[#86868b]">Die Strecke wird aus der Wohnadresse des Mitarbeiters und der Firmenadresse berechnet. Bezahlt wird nur für Tage, an denen der Mitarbeiter Arbeitszeit gebucht hat. Urlaub, Krankheit und andere Fehltage zählen nicht.</p>
      </div>

      <div className="rounded-xl border border-black/10 p-4 space-y-2 text-sm">
        <div><span className="text-[#86868b]">Wohnadresse: </span>{d.wohnadresse || <span className="text-red-600">fehlt (oben bei den Stammdaten eintragen)</span>}</div>
        <div><span className="text-[#86868b]">Firmenadresse: </span>{d.firmenadresse || <span className="text-red-600">fehlt (Firmenprofil: Straße, PLZ, Ort)</span>}</div>
        <div><span className="text-[#86868b]">Kilometersatz: </span>{d.kmSatz ? `${zahl(d.kmSatz, 4)} € je km` : <span className="text-red-600">fehlt (Personal → Lohn &amp; Konditionen → Kilometersatz speichern)</span>}</div>
      </div>

      <div className="rounded-xl border border-black/10 p-4 space-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <button disabled={laeuft || !d.wohnadresse || !d.firmenadresse} onClick={() => senden({ berechnen: true }, 'Entfernung berechnet und gespeichert.')}
            className="rounded-lg bg-[#e8590c] text-white px-4 py-2 text-sm font-medium disabled:opacity-50" data-testid="fahrtgeld-berechnen">
            {laeuft ? 'Rechnet …' : 'Entfernung aus den Adressen berechnen'}
          </button>
          <div className="flex items-end gap-2">
            <div><label className="block text-xs text-[#86868b] mb-1">oder von Hand (einfache Strecke in km)</label><input value={handKm} onChange={ev => setHandKm(ev.target.value)} inputMode="decimal" className={inputCls} data-testid="fahrtgeld-km-hand" /></div>
            <button disabled={laeuft || !handKm.trim()} onClick={async () => { if (await senden({ entfernung_km: handKm }, 'Entfernung gespeichert.')) setHandKm('') }}
              className="rounded-lg bg-black/5 hover:bg-black/10 px-4 py-2 text-sm font-medium disabled:opacity-50" data-testid="fahrtgeld-km-speichern">Speichern</button>
          </div>
        </div>
        <p className="text-sm" data-testid="fahrtgeld-entfernung">
          Entfernung (einfache Strecke): {km ? <strong>{zahl(km, 1)} km</strong> : <span className="text-[#86868b]">noch nicht festgelegt</span>}
          {km ? <span className="text-[#86868b]">{e.entfernung_manuell ? ' · von Hand eingetragen' : e.berechnet_am ? ` · berechnet am ${new Date(e.berechnet_am).toLocaleDateString('de-DE')}` : ''}</span> : null}
        </p>
        <p className="text-xs text-[#86868b]">Der Routing-Dienst prüft die vorgeschlagenen Straßenrouten und nimmt die mit den wenigsten Kilometern. Er kennt nicht jede mögliche Verbindung. Weicht die Strecke vom Lohnbüro oder Steuerberater ab, kann die Entfernung hier von Hand überschrieben werden. Ändert sich die Wohnadresse, bitte neu berechnen.</p>

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={e.hin_rueck} disabled={laeuft} onChange={ev => senden({ hin_rueck: ev.target.checked }, ev.target.checked ? 'Hin- und Rückweg zählen.' : 'Nur die einfache Strecke zählt.')} data-testid="fahrtgeld-hinrueck" />
          Hin- und Rückweg zählen (Strecke × 2 je Tag)
        </label>

        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" checked={e.aktiv} disabled={laeuft || (!e.aktiv && !km)} onChange={ev => senden({ aktiv: ev.target.checked }, ev.target.checked ? 'Fahrtgeld ist eingeschaltet. Es läuft ab jetzt im Lohn mit.' : 'Fahrtgeld ist ausgeschaltet.')} data-testid="fahrtgeld-aktiv" />
          Fahrtgeld für diesen Mitarbeiter zahlen
        </label>
        {!e.aktiv && !km && <p className="text-xs text-[#86868b]">Zum Einschalten zuerst die Entfernung festlegen.</p>}
      </div>

      <div className="rounded-xl border border-black/10 p-4 space-y-2" data-testid="fahrtgeld-vorschau">
        <div className="flex items-center gap-2">
          <h4 className="font-semibold text-sm">Vorschau</h4>
          <input type="month" value={monat} onChange={ev => ev.target.value && setMonat(ev.target.value)} className="rounded-lg bg-[#f5f5f7] border border-black/10 px-2 py-1 text-sm" data-testid="fahrtgeld-monat" />
        </div>
        <p className="text-sm">Tage mit gebuchter Arbeitszeit im {monatText(d.vorschau.monat)}: <strong>{d.vorschau.tage}</strong></p>
        {d.vorschau.betrag !== null && d.vorschau.kmProTag !== null && d.vorschau.kmGesamt !== null && d.kmSatz
          ? <p className="text-sm">{d.vorschau.tage} Tage × {zahl(d.vorschau.kmProTag, 1)} km × {zahl(d.kmSatz, 4)} € = <strong>{euro(d.vorschau.betrag)}</strong> <span className="text-[#86868b]">({zahl(d.vorschau.kmGesamt, 1)} km)</span>{e.aktiv ? '' : ' · noch nicht eingeschaltet, zählt im Lohn nicht mit'}</p>
          : <p className="text-sm text-[#86868b]">Eine Berechnung ist möglich, sobald Entfernung und Kilometersatz vorhanden sind.</p>}
        {d.behandlung
          ? <p className="text-xs text-[#86868b]" data-testid="fahrtgeld-behandlung">Steuerliche Behandlung laut Betriebseinstellung: {d.behandlung}</p>
          : <p className="text-xs text-[#86868b]" data-testid="fahrtgeld-behandlung">Die steuerliche Behandlung ist noch nicht festgelegt. Bitte mit dem Steuerberater klären und unter Lohn &amp; Konditionen beim Kilometersatz auswählen.</p>}
      </div>

      {meldung && <p className={`text-sm ${meldung.ok ? 'text-green-700' : 'text-red-600'}`} role="status" data-testid="fahrtgeld-meldung">{meldung.text}</p>}
    </div>
  )
}
