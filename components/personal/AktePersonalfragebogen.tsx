'use client'

import { useCallback, useEffect, useState } from 'react'
import FragebogenFelder from '@/components/personal/FragebogenFelder'
import { fragebogenDruckHtml, type FragebogenDaten } from '@/lib/personalfragebogen'
import type { Aenderung } from '@/lib/personalfragebogen-uebernahme'

// ============================================================
// SCAFFOLD OS – Mitarbeiterakte, Reiter „Personalfragebogen“ (nur Chef)
// Anfordern → Mitarbeiter füllt aus und unterschreibt → Büro ergänzt die Arbeitgeber-Felder → Drucken.
// ============================================================

interface Stand { status: 'angefordert' | 'eingereicht'; daten: FragebogenDaten; buero: FragebogenDaten; angefordert_am: string; eingereicht_am: string | null; unterschrift: string | null; unterschrift_hash: string | null }
const zeit = (iso: string) => new Date(iso).toLocaleString('de-DE', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin' })
const btn = 'rounded-xl px-4 py-2 text-sm font-semibold'

export default function AktePersonalfragebogen({ employeeId }: { employeeId: string }) {
  const [stand, setStand] = useState<Stand | null>(null)
  const [vorschlag, setVorschlag] = useState<FragebogenDaten>({})
  const [name, setName] = useState('')
  const [buero, setBuero] = useState<FragebogenDaten>({})
  const [mail, setMail] = useState(true)
  const [geladen, setGeladen] = useState(false)
  const [uebernahme, setUebernahme] = useState<Aenderung[]>([])
  const [gewaehlt, setGewaehlt] = useState<Record<string, boolean>>({})
  const [meldung, setMeldung] = useState<{ ok: boolean; text: string } | null>(null)

  const lade = useCallback(async () => {
    try {
      const r = await fetch(`/api/personalfragebogen?employee_id=${employeeId}&t=${Date.now()}`, { cache: 'no-store' })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Laden fehlgeschlagen.' }); return }
      setUebernahme(j.uebernahme || []); setGewaehlt(Object.fromEntries((j.uebernahme || []).filter((a: Aenderung) => !a.fehler).map((a: Aenderung) => [a.key, true])))
      setStand(j.stand); setName(j.name); setVorschlag(j.vorschlag?.buero || {})
      setBuero(j.stand ? (Object.keys(j.stand.buero || {}).length ? j.stand.buero : j.vorschlag?.buero || {}) : {})
      setGeladen(true)
    } catch { setMeldung({ ok: false, text: 'Laden fehlgeschlagen.' }) }
  }, [employeeId])
  useEffect(() => { void lade() }, [lade])

  async function aktion(body: Record<string, unknown>, okText: (j: { mail?: string; anzahl?: number }) => string) {
    setMeldung(null)
    const r = await fetch('/api/personalfragebogen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ employee_id: employeeId, ...body }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) { setMeldung({ ok: false, text: j.error || 'Aktion fehlgeschlagen.' }); return }
    setMeldung({ ok: true, text: okText(j) }); await lade()
  }
  const mailText: Record<string, string> = { gesendet: ' Die Mail wurde gesendet.', kein_versand: ' Es wurde keine Mail gesendet, weil der Mailversand nicht eingerichtet ist.', fehler: ' Die Mail konnte nicht gesendet werden.', keine_adresse: ' Es wurde keine Mail gesendet, weil beim Mitarbeiter keine E-Mail-Adresse hinterlegt ist.', nicht_gewuenscht: '' }

  function drucken() {
    if (!stand) return
    const w = window.open('', '_blank'); if (!w) return
    const sig = stand.eingereicht_am && stand.unterschrift ? { bild: stand.unterschrift, am: zeit(stand.eingereicht_am), hash: stand.unterschrift_hash } : undefined
    w.document.open(); w.document.write(fragebogenDruckHtml(name, { ...stand.daten, ...buero }, sig)); w.document.close(); w.focus(); w.print()
  }

  if (!geladen) return <p className="text-sm text-[#86868b]">{meldung ? <span className="text-red-700">{meldung.text}</span> : 'Lade …'}</p>
  return (
    <div className="space-y-5" data-testid="akte-fragebogen">
      <div className="flex flex-wrap items-center gap-3">
        {!stand ? <span className="rounded-full bg-black/5 px-2 py-0.5 text-xs font-semibold" data-testid="akf-status">Noch nicht angefordert</span>
          : stand.status === 'eingereicht' ? <span className="rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5 text-xs font-semibold" data-testid="akf-status">Unterschrieben und abgegeben am {stand.eingereicht_am ? zeit(stand.eingereicht_am) : ''}</span>
          : <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-xs font-semibold" data-testid="akf-status">Angefordert, Mitarbeiter füllt aus</span>}
      </div>
      <p className="text-xs text-[#86868b]">Der Mitarbeiter füllt seine Angaben in „Meine Dokumente“ aus und unterschreibt. Die grau markierten Arbeitgeber-Felder (Entlohnung, Steuer, Sozialversicherung, Arbeitspapiere) trägst du hier ein. Die Unterschrift ist eine einfache elektronische Unterschrift. Bei Minderjährigen bitte ausdrucken und vom gesetzlichen Vertreter unterschreiben lassen.</p>
      {meldung && <p className={`text-sm ${meldung.ok ? 'text-emerald-700' : 'text-red-700'}`} data-testid="akf-meldung">{meldung.text}</p>}

      {!stand && (
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={mail} onChange={(e) => setMail(e.target.checked)} data-testid="akf-mail" /> Mitarbeiter per Mail informieren</label>
          <button type="button" onClick={() => aktion({ aktion: 'anfordern', mail }, (j) => `Angefordert. Der Mitarbeiter sieht den Fragebogen in „Meine Dokumente“.${mailText[j.mail ?? 'nicht_gewuenscht'] ?? ''}`)} className={`${btn} bg-[#e8590c] hover:bg-[#d9480f] text-white`} data-testid="akf-anfordern">Personalfragebogen anfordern</button>
        </div>
      )}

      {stand && (
        <>
          {stand.status === 'angefordert' && Object.keys(stand.daten).length > 0 && <p className="text-sm text-[#6e6e73]">Der Mitarbeiter hat einen Zwischenstand gespeichert, aber noch nicht abgegeben.</p>}
          {stand.status === 'eingereicht' && (
            <section className="space-y-2" data-testid="akf-angaben">
              <h3 className="text-sm font-semibold text-[#424245]">Angaben des Mitarbeiters</h3>
              <p className="text-xs text-[#86868b]">Zum Ansehen und für den Ausdruck. Ändern kann sie nur der Mitarbeiter: mit „Zur Korrektur zurückgeben“ geht der Fragebogen wieder an ihn, die Unterschrift entfällt dann.</p>
              <FragebogenFelder wer="ma" werte={stand.daten} aendern={() => undefined} gesperrt />
              <button type="button" onClick={() => { if (window.confirm('Den Fragebogen zur Korrektur an den Mitarbeiter zurückgeben? Die Unterschrift entfällt, er muss neu unterschreiben.')) void aktion({ aktion: 'zurueckgeben' }, () => 'Zur Korrektur zurückgegeben.') }} className="text-sm underline text-[#6e6e73]" data-testid="akf-zurueck">Zur Korrektur zurückgeben</button>
            </section>
          )}
          {stand.status === 'eingereicht' && (
            <section className="space-y-2" data-testid="akf-uebernahme">
              <h3 className="text-sm font-semibold text-[#424245]">In den Personalstamm übernehmen</h3>
              {uebernahme.length === 0 ? <p className="text-sm text-[#86868b]">Der Personalstamm enthält bereits alle Angaben aus dem Fragebogen.</p> : (
                <>
                  <p className="text-xs text-[#86868b]">Abweichende Angaben (Arbeitgeber-Felder gelten ab dem letzten Speichern). Wähle aus, was übernommen werden soll; vorhandene Werte werden dabei ersetzt.</p>
                  <ul className="divide-y divide-black/5 rounded-xl border border-black/10 bg-white overflow-hidden text-sm">
                    {uebernahme.map((a) => (
                      <li key={a.key} className="px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-1" data-testid="akf-uebernahme-zeile">
                        <input type="checkbox" disabled={!!a.fehler} checked={!!gewaehlt[a.key]} onChange={(e) => setGewaehlt((g) => ({ ...g, [a.key]: e.target.checked }))} data-testid={`akf-uebernehmen-${a.key}`} />
                        <span className="font-medium min-w-[10rem]">{a.label}</span>
                        <span className="text-[#6e6e73]">{a.alt || 'leer'} →</span><span className="font-semibold">{a.neu}</span>
                        {a.fehler && <span className="text-red-700 text-xs">Nicht übernehmbar: {a.fehler}</span>}
                      </li>
                    ))}
                  </ul>
                  <button type="button" disabled={!Object.values(gewaehlt).some(Boolean)} onClick={() => aktion({ aktion: 'uebernehmen', felder: Object.keys(gewaehlt).filter((k) => gewaehlt[k]) }, (j: { anzahl?: number }) => `${j.anzahl ?? ''} Angaben in den Personalstamm übernommen.`.trim())} className={`${btn} bg-[#e8590c] hover:bg-[#d9480f] disabled:opacity-40 text-white`} data-testid="akf-uebernehmen">Ausgewählte übernehmen</button>
                </>
              )}
            </section>
          )}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-[#424245]">Angaben des Arbeitgebers (grau im Formular)</h3>
            {Object.keys(vorschlag).length > 0 && Object.keys(stand.buero || {}).length === 0 && <p className="text-xs text-[#86868b]">Aus dem Personalstamm vorausgefüllt, bitte prüfen.</p>}
            <FragebogenFelder wer="buero" werte={buero} aendern={(k, w) => setBuero((b) => ({ ...b, [k]: w }))} />
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={() => aktion({ aktion: 'buero', buero }, () => 'Arbeitgeber-Angaben gespeichert.')} className={`${btn} bg-[#e8590c] hover:bg-[#d9480f] text-white`} data-testid="akf-speichern">Arbeitgeber-Angaben speichern</button>
              <button type="button" onClick={drucken} className={`${btn} bg-black/5 hover:bg-black/10`} data-testid="akf-drucken">Drucken</button>
            </div>
          </section>
        </>
      )}
    </div>
  )
}
