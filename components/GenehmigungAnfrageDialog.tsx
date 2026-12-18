'use client'

import { useEffect, useMemo, useState } from 'react'
import { X, Send, Paperclip } from 'lucide-react'
import AbsenderWahl from '@/components/AbsenderWahl'
import { absenderFeld } from '@/lib/mail-absender-wahl'
import { istGueltigeEmail } from '@/lib/email-verlauf'
import { GENEHMIGUNG_ARTEN, type GenehmigungsArt } from '@/lib/genehmigungen'
import { genehmigungBetreff, genehmigungText } from '@/lib/genehmigung-anfrage'
import { MAX_FREIE_ANHAENGE, MAX_FREIE_ANHANG_BYTES, pruefeFreieAnhaenge } from '@/lib/mail-anhaenge'
import type { DokumentZeile } from '@/lib/dokumente'

// ============================================================
// SCAFFOLD OS – Genehmigung anfragen (aus der Anfrage)
// Mail an eine Firma, die die Genehmigung beschafft und dafür ein Angebot macht (z. B. Verkehrstechnik).
// Empfänger aus den Nachunternehmern oder frei; Dokumente der Anfrage lassen sich ankreuzen, weitere Dateien anhängen.
// Gesendet wird über /api/anfragen/[projektId]/mail; die Mail wird mit der Anfrage gespeichert.
// ============================================================

const FREI = '__frei__'
const INPUT = 'w-full px-3 py-2 bg-white border border-black/10 rounded-lg text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c]'
interface Empfaenger { id: string; firma: string; ansprechpartner: string | null; email: string }
const ART_LABEL: Record<string, string> = { vertrag: 'Vertrag', dokument: 'Dokument', grundriss: 'Grundriss', sonstiges: 'Datei' }

interface Props {
  projektId: string
  projektName: string
  adresse: string
  dokumente: DokumentZeile[]
  onClose: () => void
  onSent: () => void
}

export default function GenehmigungAnfrageDialog({ projektId, projektName, adresse, dokumente, onClose, onSent }: Props) {
  const [empfaengerListe, setEmpfaengerListe] = useState<Empfaenger[]>([])
  const [auswahl, setAuswahl] = useState('')
  const [frei, setFrei] = useState('')
  const [art, setArt] = useState<GenehmigungsArt>('verkehrsanordnung')
  const [betreff, setBetreff] = useState(genehmigungBetreff(projektName))
  const [text, setText] = useState(genehmigungText({ projektName, adresse, art: 'verkehrsanordnung' }))
  const [textVonHand, setTextVonHand] = useState(false)
  const [gewaehlt, setGewaehlt] = useState<string[]>([])
  const [dateien, setDateien] = useState<File[]>([])
  const [laeuft, setLaeuft] = useState(false)
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    let aktiv = true
    fetch('/api/nachunternehmer', { cache: 'no-store' }).then((r) => r.json())
      .then((j) => {
        if (!aktiv || !j?.success || !Array.isArray(j.nachunternehmer)) return
        const l = (j.nachunternehmer as { id: string; firma: string; ansprechpartner?: string | null; email?: string | null; is_active?: boolean | null }[])
          .filter((n) => n.email && n.is_active !== false)
          .map((n) => ({ id: String(n.id), firma: n.firma, ansprechpartner: n.ansprechpartner ?? null, email: String(n.email) }))
        setEmpfaengerListe(l)
        setAuswahl((a) => a || (l.length ? '' : FREI))
      })
      .catch(() => { if (aktiv) setAuswahl((a) => a || FREI) })
    return () => { aktiv = false }
  }, [])

  const empfaenger = useMemo(() => (auswahl === FREI ? frei : empfaengerListe.find((e) => e.id === auswahl)?.email ?? '').trim(), [auswahl, frei, empfaengerListe])

  function waehleArt(a: GenehmigungsArt) {
    setArt(a)
    if (!textVonHand) setText(genehmigungText({ projektName, adresse, art: a }))
  }
  function waehleDateien(neu: File[]) {
    const alle = [...dateien, ...neu]
    const fehler = pruefeFreieAnhaenge(alle.map((f) => ({ name: f.name, bytes: f.size })))
    if (fehler) { setMeldung({ ok: false, text: fehler }); return }
    setMeldung(null); setDateien(alle)
  }
  async function alsBase64(f: File): Promise<string> {
    const bytes = new Uint8Array(await f.arrayBuffer())
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }

  async function senden() {
    if (!istGueltigeEmail(empfaenger)) { setMeldung({ ok: false, text: 'Bitte einen Empfänger wählen oder eine gültige Adresse eingeben.' }); return }
    if (!betreff.trim()) { setMeldung({ ok: false, text: 'Bitte einen Betreff eingeben.' }); return }
    if (!text.trim()) { setMeldung({ ok: false, text: 'Bitte eine Nachricht eingeben.' }); return }
    const anzahl = gewaehlt.length + dateien.length
    if (!window.confirm(`Mail „${betreff.trim()}“ jetzt an ${empfaenger} senden${anzahl ? ` (mit ${anzahl} ${anzahl === 1 ? 'Anhang' : 'Anhängen'})` : ''}?`)) return
    setLaeuft(true); setMeldung(null)
    try {
      const freieAnhaenge = await Promise.all(dateien.map(async (f) => ({ name: f.name, content: await alsBase64(f) })))
      const res = await fetch(`/api/anfragen/${projektId}/mail`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...absenderFeld('sonstiges'), to: empfaenger, subject: betreff.trim(), text, dokumentIds: gewaehlt, freieAnhaenge: freieAnhaenge.length ? freieAnhaenge : undefined }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok || !json.success) throw new Error(json.error || 'Senden fehlgeschlagen')
      setMeldung({ ok: true, text: json.protokolliert === false ? `Mail an ${empfaenger} wurde gesendet, konnte aber nicht im Schriftverkehr gespeichert werden.` : `Mail an ${empfaenger} gesendet und im Schriftverkehr dieser Anfrage gespeichert.` })
      onSent()
    } catch (e) {
      setMeldung({ ok: false, text: e instanceof Error ? e.message : 'Senden fehlgeschlagen.' })
    } finally { setLaeuft(false) }
  }

  const gesendet = meldung?.ok === true
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose} data-testid="genehmigung-dialog">
      <div className="bg-white rounded-2xl w-full max-w-xl max-h-[90vh] overflow-y-auto p-5 space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-[#1d1d1f]">Genehmigung anfragen</h2>
          <button onClick={onClose} className="p-1 rounded hover:bg-black/5" aria-label="Schließen"><X className="h-4 w-4" /></button>
        </div>

        <div>
          <label className="block text-xs text-[#86868b] mb-1">Welche Genehmigung?</label>
          <select value={art} onChange={(e) => waehleArt(e.target.value as GenehmigungsArt)} className={INPUT} data-testid="genehmigung-art">
            {GENEHMIGUNG_ARTEN.map((a) => <option key={a.art} value={a.art}>{a.label}</option>)}
          </select>
        </div>

        <div>
          <label className="block text-xs text-[#86868b] mb-1">Empfänger</label>
          <select value={auswahl} onChange={(e) => setAuswahl(e.target.value)} className={INPUT} data-testid="genehmigung-empfaenger">
            <option value="" disabled>Bitte wählen …</option>
            {empfaengerListe.map((e) => <option key={e.id} value={e.id}>{e.firma}{e.ansprechpartner ? ` – ${e.ansprechpartner}` : ''} · {e.email}</option>)}
            <option value={FREI}>Andere Adresse eingeben …</option>
          </select>
          {auswahl === FREI && <input type="email" value={frei} onChange={(e) => setFrei(e.target.value)} placeholder="name@firma.de" className={`${INPUT} mt-2`} autoFocus data-testid="genehmigung-adresse" />}
        </div>

        <div>
          <label className="block text-xs text-[#86868b] mb-1 flex items-center gap-1"><Paperclip className="h-3 w-3" /> Dokumente dieser Anfrage anhängen</label>
          {dokumente.length === 0 ? (
            <p className="text-sm text-[#86868b]">Zu dieser Anfrage liegen noch keine Dokumente. Weitere Dateien lassen sich unten anhängen.</p>
          ) : (
            <ul className="space-y-1" data-testid="genehmigung-dokumente">
              {dokumente.map((d) => (
                <li key={d.id}>
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={gewaehlt.includes(d.id)} disabled={gesendet || laeuft}
                      onChange={(e) => setGewaehlt((l) => (e.target.checked ? [...l, d.id] : l.filter((x) => x !== d.id)))} />
                    <span className="min-w-0 truncate">{d.bezeichnung || d.name}</span>
                    <span className="text-xs text-[#86868b]">{ART_LABEL[d.art] || d.art}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          <label className="block text-xs text-[#86868b] mb-1 flex items-center gap-1"><Paperclip className="h-3 w-3" /> Weitere Dateien anhängen (optional)</label>
          <input id="genehmigung-dateien" type="file" multiple className="hidden" data-testid="genehmigung-dateien"
            onChange={(e) => { const fs = Array.from(e.target.files || []); e.target.value = ''; if (fs.length) waehleDateien(fs) }} />
          <button type="button" disabled={laeuft || gesendet || dateien.length >= MAX_FREIE_ANHAENGE} onClick={() => document.getElementById('genehmigung-dateien')?.click()}
            className="px-3 py-1.5 rounded-lg bg-black/5 hover:bg-black/10 text-sm disabled:opacity-50">Dateien auswählen …</button>
          {dateien.length > 0 && (
            <ul className="mt-2 space-y-1">
              {dateien.map((f, i) => (
                <li key={`${f.name}-${i}`} className="flex items-center gap-2 text-sm">
                  <span className="min-w-0 truncate">{f.name}</span>
                  {!gesendet && <button type="button" onClick={() => setDateien((l) => l.filter((_, j) => j !== i))} className="p-0.5 rounded hover:bg-black/10" aria-label="Anhang entfernen"><X className="h-3.5 w-3.5" /></button>}
                </li>
              ))}
            </ul>
          )}
          <p className="mt-1 text-[11px] text-[#86868b]">Höchstens {MAX_FREIE_ANHAENGE} weitere Dateien, zusammen {MAX_FREIE_ANHANG_BYTES / 1024 / 1024} MB. Ausführbare Dateitypen sind gesperrt.</p>
        </div>

        <div>
          <label className="block text-xs text-[#86868b] mb-1">Betreff</label>
          <input value={betreff} onChange={(e) => setBetreff(e.target.value)} maxLength={200} className={INPUT} />
        </div>
        <div>
          <label className="block text-xs text-[#86868b] mb-1">Nachricht</label>
          <textarea value={text} onChange={(e) => { setText(e.target.value); setTextVonHand(true) }} rows={9} className={INPUT} />
        </div>

        {!gesendet && <AbsenderWahl zweck="sonstiges" />}
        {meldung && <p className={`text-sm ${meldung.ok ? 'text-green-700' : 'text-red-600'}`}>{meldung.text}</p>}

        <div className="flex gap-2 justify-end">
          <button onClick={onClose} className="px-3 py-2 rounded-lg bg-black/5 hover:bg-black/10 text-sm">{gesendet ? 'Schließen' : 'Abbrechen'}</button>
          {!gesendet && (
            <button onClick={senden} disabled={laeuft} className="px-4 py-2 rounded-lg bg-[#e8590c] hover:bg-[#d9480f] text-white text-sm font-semibold disabled:opacity-50 flex items-center gap-1.5" data-testid="genehmigung-senden">
              <Send className="h-4 w-4" /> {laeuft ? 'Sendet …' : 'Senden'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
