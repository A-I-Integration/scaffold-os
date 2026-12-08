'use client'

import { useEffect, useState } from 'react'
import { Send } from 'lucide-react'
import { ZWECKE, type Zuordnung, type Zweck } from '@/lib/mail-absender'

// ============================================================
// SCAFFOLD OS – Reiter „Versand“ auf der Seite E-Mail: welches gemeinsame Postfach sendet was?
// Je Zweck (Rechnungen und Mahnungen, Angebote, alles andere) ein Postfach oder „Automatisch“.
// Ändern darf nur der Admin; die Disposition sieht die Zuordnung.
// ============================================================

interface Konto { id: string; name: string; adresse: string; art: string; sendefaehig: boolean }
const INPUT = 'w-full px-3 py-2 bg-white border border-black/15 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c] disabled:opacity-60'

export default function MailAbsender() {
  const [konten, setKonten] = useState<Konto[] | null>(null)
  const [wahl, setWahl] = useState<Zuordnung>({})
  const [gespeichert, setGespeichert] = useState<Zuordnung>({})
  const [darfAendern, setDarfAendern] = useState(false)
  const [automatik, setAutomatik] = useState('')
  const [hinweis, setHinweis] = useState('')
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)
  const [laeuft, setLaeuft] = useState(false)

  useEffect(() => {
    let aktiv = true
    fetch('/api/mail-absender', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!aktiv) return
      if (!j.success) { setMeldung({ ok: false, text: j.error || 'Die Zuordnung konnte nicht geladen werden.' }); setKonten([]); return }
      setKonten(j.konten || []); setWahl(j.zuordnung || {}); setGespeichert(j.zuordnung || {}); setDarfAendern(!!j.darfAendern); setAutomatik(j.automatik || ''); setHinweis(j.hinweis || '')
    }).catch(() => { if (aktiv) { setMeldung({ ok: false, text: 'Die Zuordnung konnte nicht geladen werden.' }); setKonten([]) } })
    return () => { aktiv = false }
  }, [])

  async function speichern() {
    setLaeuft(true); setMeldung(null)
    try {
      const r = await fetch('/api/mail-absender', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(wahl) })
      const j = await r.json()
      if (!j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
      setGespeichert(j.zuordnung || {}); setWahl(j.zuordnung || {}); setMeldung({ ok: true, text: 'Gespeichert. Ab jetzt wird so versendet.' })
    } catch (e) { setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    setLaeuft(false)
  }

  const geaendert = ZWECKE.some((z) => (wahl[z.id] || '') !== (gespeichert[z.id] || ''))
  const waehlbar = (konten || []).filter((k) => k.sendefaehig)
  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-sky-500/30 space-y-4" data-testid="mail-absender">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f] flex items-center gap-2"><Send className="h-5 w-5" /> Versand: welches Postfach sendet was?</h2>
        <p className="text-sm text-[#86868b]">Lege fest, von welchem gemeinsamen Postfach Rechnungen, Angebote und alles andere verschickt werden. Postfächer verbindest du im Reiter „Postfächer“.</p>
      </div>
      {hinweis && <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{hinweis}</p>}
      {konten === null ? <p className="text-sm text-[#86868b]">Lädt…</p> : (
        <>
          {waehlbar.length === 0 && <p className="rounded-xl bg-black/5 p-3 text-sm text-[#1d1d1f]">Es ist noch kein gemeinsames Postfach verbunden, über das gesendet werden kann. Bis dahin gilt für alles „Automatisch“.</p>}
          <div className="space-y-3">
            {ZWECKE.map((z) => (
              <div key={z.id} className="grid grid-cols-1 gap-1 md:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] md:items-center md:gap-4">
                <label htmlFor={`absender-${z.id}`} className="text-sm font-semibold text-[#1d1d1f]">{z.name}{'hinweis' in z ? <span className="block text-xs font-normal text-[#86868b]">{z.hinweis}</span> : null}</label>
                <select id={`absender-${z.id}`} className={INPUT} disabled={!darfAendern || laeuft} value={wahl[z.id] || ''} data-testid={`absender-${z.id}`}
                  onChange={(e) => { const v = e.target.value; setMeldung(null); setWahl((w) => { const n = { ...w }; if (v) n[z.id as Zweck] = v; else delete n[z.id as Zweck]; return n }) }}>
                  <option value="">Automatisch{automatik ? ` – ${automatik}` : ''}</option>
                  {waehlbar.map((k) => <option key={k.id} value={k.id}>{k.name} · {k.art}</option>)}
                </select>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#86868b]">„Automatisch“ sendet wie bisher: über das zuerst verbundene Microsoft-Postfach, sonst über den Systemversand. Klappt der Versand über das gewählte Postfach nicht, erscheint eine Fehlermeldung – es wird nicht heimlich über ein anderes Postfach gesendet.</p>
          {(konten || []).some((k) => !k.sendefaehig) && <p className="text-xs text-amber-800">Nicht wählbar (bitte neu verbinden): {(konten || []).filter((k) => !k.sendefaehig).map((k) => k.adresse).join(', ')}</p>}
          {meldung && <p role={meldung.ok ? 'status' : 'alert'} className={`text-sm ${meldung.ok ? 'text-green-700' : 'text-red-600'}`} data-testid="absender-meldung">{meldung.text}</p>}
          {darfAendern
            ? <button type="button" onClick={() => void speichern()} disabled={laeuft || !geaendert} className="rounded-xl bg-sky-600 px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-sky-500 disabled:opacity-50" data-testid="absender-speichern">{laeuft ? 'Speichert…' : 'Zuordnung speichern'}</button>
            : <p className="text-xs text-[#86868b]">Ändern darf nur der Admin.</p>}
        </>
      )}
    </div>
  )
}
