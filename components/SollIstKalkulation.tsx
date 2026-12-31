'use client'

import { useEffect, useMemo, useState } from 'react'
import { berechneSollIst, hatVorkalkulation, LEERE_VORKALKULATION, type Ampel, type IstWerte, type SollIstSaetze, type Vorkalkulation } from '@/lib/vorkalkulation'

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const std = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Std.'
const text = (n: number | null) => (n === null ? '' : String(n).replace('.', ','))
const FARBE: Record<Ampel, string> = { ok: 'text-emerald-700', gelb: 'text-amber-700', rot: 'text-red-700' }

type Form = { sollStunden: string; sollSatz: string; sollSpesen: string; sollFremdkosten: string; sollGeraete: string; istGeraete: string }
const formAus = (v: Vorkalkulation): Form => ({ sollStunden: text(v.sollStunden), sollSatz: text(v.sollSatz), sollSpesen: text(v.sollSpesen), sollFremdkosten: text(v.sollFremdkosten), sollGeraete: text(v.sollGeraete), istGeraete: text(v.istGeraete) })

/** Vorkalkulation und Soll-Ist einer Baustelle (nur Admin/Disposition). Die Sollwerte trägt das Büro selbst ein. */
export default function SollIstKalkulation({ projectId, ist, auftragswertNetto, prozentAbgerechnet, vorschlagStunden }: {
  projectId: string; ist: IstWerte; auftragswertNetto: number; prozentAbgerechnet: number | null; vorschlagStunden?: number | null
}) {
  const [vk, setVk] = useState<Vorkalkulation>(LEERE_VORKALKULATION)
  const [form, setForm] = useState<Form>(formAus(LEERE_VORKALKULATION))
  const [saetze, setSaetze] = useState<SollIstSaetze | null>(null)
  const [spalteFehlt, setSpalteFehlt] = useState(false)
  const [fehler, setFehler] = useState('')
  const [meldung, setMeldung] = useState('')
  const [speichert, setSpeichert] = useState(false)
  const [bereit, setBereit] = useState(false)

  useEffect(() => {
    let aktiv = true
    fetch(`/api/vorkalkulation?project_id=${projectId}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!aktiv) return
      if (!j.success) { setFehler(j.error || 'Nicht verfügbar'); return }
      setVk(j.vorkalkulation); setSpalteFehlt(!!j.spalteFehlt)
      setForm(formAus(j.vorkalkulation))
    }).catch(() => { if (aktiv) setFehler('Laden fehlgeschlagen') }).finally(() => { if (aktiv) setBereit(true) })
    // Kostensätze des Betriebs (Fahrzeuge €/Std., Gemeinkosten %); ohne Zugriff oder ohne Sätze bleibt alles wie bisher
    fetch('/api/kostensaetze', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (aktiv && j?.success && j.saetze) setSaetze({ fahrzeugProStunde: Number(j.saetze.fahrzeugProStunde) || 0, gemeinkostenProzent: Number(j.saetze.gemeinkostenProzent) || 0 }) }).catch(() => {})
    return () => { aktiv = false }
  }, [projectId])

  const si = useMemo(() => berechneSollIst(vk, ist, auftragswertNetto, prozentAbgerechnet, saetze), [vk, ist, auftragswertNetto, prozentAbgerechnet, saetze])

  const speichern = async () => {
    setSpeichert(true); setMeldung('')
    try {
      const r = await fetch('/api/vorkalkulation', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ project_id: projectId, ...form }) })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.success) { setMeldung(j.error || 'Speichern fehlgeschlagen.'); return }
      setVk(j.vorkalkulation); setMeldung('Gespeichert.')
    } catch { setMeldung('Speichern fehlgeschlagen.') } finally { setSpeichert(false) }
  }

  const eingabe = (feld: keyof Form, titel: string, einheit: string, testid: string) => (
    <label className="block text-sm">
      <span className="text-black/70">{titel}</span>
      <div className="mt-0.5 flex items-center gap-1">
        <input data-testid={testid} inputMode="decimal" value={form[feld]} onChange={(e) => setForm({ ...form, [feld]: e.target.value })} className="w-28 rounded border border-black/40 px-2 py-1 text-right tabular-nums" placeholder="–" />
        <span className="text-black/70">{einheit}</span>
      </div>
    </label>
  )
  const wert = (z: { schluessel: string }, n: number) => (z.schluessel === 'stunden' ? std(n) : eur(n))

  return (
    <div className="rounded border border-black/30 bg-white p-3 space-y-2" data-testid="soll-ist-kalkulation">
      <h4 className="font-semibold text-sm">Vorkalkulation und Soll-Ist</h4>
      {fehler && <p className="text-sm text-black/70">{fehler}</p>}
      {spalteFehlt && <p className="text-sm text-red-700">Die Spalte für die Vorkalkulation fehlt in der Datenbank. Bitte zuerst phase-239-vorkalkulation.sql ausführen.</p>}
      <div className="flex flex-wrap items-end gap-4">
        {eingabe('sollStunden', 'Soll-Stunden', 'Std.', 'vk-stunden')}
        {eingabe('sollSatz', 'Kalkulierter Stundensatz', '€/Std.', 'vk-satz')}
        {eingabe('sollSpesen', 'Soll-Spesen', '€', 'vk-spesen')}
        {eingabe('sollFremdkosten', 'Soll-Fremdkosten (netto)', '€', 'vk-fremd')}
        {eingabe('sollGeraete', 'Soll Kran und Geräte', '€', 'vk-geraete-soll')}
        {eingabe('istGeraete', 'Kran und Geräte bisher', '€', 'vk-geraete-ist')}
        <button type="button" onClick={speichern} disabled={speichert || !bereit} data-testid="vk-speichern" className="rounded border border-black/40 bg-white px-3 py-1.5 text-sm font-semibold hover:bg-[#f0f0f0] disabled:opacity-50">{speichert ? 'Speichert …' : 'Speichern'}</button>
      </div>
      {vorschlagStunden && !form.sollStunden && (
        <p className="text-xs text-black/70">Die Kalkulation dieser Baustelle schätzt {vorschlagStunden.toLocaleString('de-DE')} Std. <button type="button" className="underline" data-testid="vk-vorschlag" onClick={() => setForm({ ...form, sollStunden: text(vorschlagStunden) })}>Als Soll-Stunden übernehmen</button></p>
      )}
      {meldung && <p className="text-xs text-black/70" data-testid="vk-meldung">{meldung}</p>}
      {!hatVorkalkulation(vk) ? (
        <p className="text-sm text-black/70" data-testid="vk-leer">Noch keine Sollwerte eingetragen. Trag die geplanten Werte ein und speichere, dann erscheint der Vergleich mit den Ist-Werten.</p>
      ) : (
        <>
          <table className="w-full border-collapse text-sm" data-testid="vk-tabelle">
            <thead><tr className="bg-[#f0f0f0] text-left">{['', 'Soll', 'Ist', 'Abweichung', '% vom Soll'].map((h, i) => <th key={h + i} className={`border border-black/20 px-2 py-1 ${i > 0 ? 'text-right' : ''}`}>{h}</th>)}</tr></thead>
            <tbody>
              {si.zeilen.map((z) => (
                <tr key={z.schluessel} data-testid={`vk-zeile-${z.schluessel}`}>
                  <td className="border border-black/20 px-2 py-1">{z.titel}</td>
                  <td className="border border-black/20 px-2 py-1 text-right tabular-nums">{z.soll === null ? '–' : wert(z, z.soll)}</td>
                  <td className="border border-black/20 px-2 py-1 text-right tabular-nums">{wert(z, z.ist)}</td>
                  <td className={`border border-black/20 px-2 py-1 text-right tabular-nums ${z.ampel ? FARBE[z.ampel] : ''}`}>{z.differenz === null ? '–' : `${z.differenz > 0 ? '+' : ''}${wert(z, z.differenz)}`}</td>
                  <td className={`border border-black/20 px-2 py-1 text-right tabular-nums ${z.ampel ? FARBE[z.ampel] : ''}`}>{z.prozent === null ? '–' : `${z.prozent.toLocaleString('de-DE')} %`}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {si.unvollstaendig && <p className="text-xs text-black/70">Es sind nicht alle Kostenarten geplant (Personal braucht Stunden und Stundensatz). „Kosten gesamt“ und das Soll-Ergebnis sind erst vergleichbar, wenn Personal, Spesen und Fremdkosten ein Soll haben (0 ist erlaubt).</p>}
          {si.prognose && (
            <p className="text-sm" data-testid="vk-prognose">
              Hochrechnung (Annahme: Kosten laufen im gleichen Verhältnis wie die Abrechnung): Endkosten etwa {eur(si.prognose.kosten)}{si.prognose.ergebnis !== null && <>, Ergebnis etwa {eur(si.prognose.ergebnis)}</>}.
            </p>
          )}
          <p className="text-xs text-black/70">Ampel: Ist über 100 % vom Soll = gelb, über 115 % = rot. Die Ist-Personalkosten enthalten den oben eingestellten Lohnnebenkosten-Zuschlag.</p>
          <p className="text-xs text-black/70" data-testid="vk-hinweis-zusatz">Fahrzeuge und Gemeinkosten rechnen mit den Kostensätzen des Betriebs (dieselben wie im Deckungsbeitrag je Kunde) und erscheinen, sobald dort ein Satz eingetragen ist. Kran und Geräte trägst du hier von Hand ein, dafür gibt es keine Buchung. „Kosten gesamt“, Ergebnis und Hochrechnung enthalten diese Zusatzkosten.</p>
        </>
      )}
    </div>
  )
}
