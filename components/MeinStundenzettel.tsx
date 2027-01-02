'use client'

import { useEffect, useState } from 'react'
import { ABSCHNITT_LABEL } from '@/lib/zeit-abschnitte'
import { fmtSaldo } from '@/lib/zeitkonto'

// ============================================================
// SCAFFOLD OS – Reiter „Stundenzettel“ für Mitarbeiter (Meine Touren)
// Pro Tag: was gebucht wurde (Von/Bis, Baustelle, Pause, Fahrzeit, Abschnitte), Ist/Soll und Plus-/Minusstunden.
// Oben die Monatssumme mit Übertrag, darunter (auf der Seite) die Lohnabrechnungen.
// ============================================================

interface Tag {
  datum: string; ist_min: number; soll_min: number; saldo_min: number; laeuft: boolean; abwesenheit: string | null; feiertag?: string | null
  buchungen: { id: string; von: string | null; bis: string | null; netto_h: number; pause_min: number; fahrzeit_min: number; baustelle: string | null; notiz: string | null }[]
  abschnitte: { id: string; art: string; von: string | null; bis: string | null; baustelle: string | null; notiz: string | null }[]
}
interface Antwort { monat: string; wochenstunden: number; tage: Tag[]; uebertrag_min: number; summe: { ist_min: number; soll_min: number; saldo_min: number }; gesamt_min: number; konto_start: string | null; aktiv: boolean; ausgleich_bis: string | null; schuld_ueber_grenze: boolean; guthaben_ueber_grenze: boolean }

const hm = (min: number) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`
const ABW: Record<string, string> = { vacation: 'Urlaub', sick: 'Krank', training: 'Schulung', other: 'Abwesend' }
const tagText = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })
const heuteMonat = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()).slice(0, 7)
const monatPlus = (m: string, n: number) => { const [j, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(j, mo - 1 + n, 1)); return d.toISOString().slice(0, 7) }
const monatName = (m: string) => new Date(m + '-01T12:00:00').toLocaleDateString('de-DE', { month: 'long', year: 'numeric' })
const farbe = (min: number) => (min < 0 ? 'text-red-700' : min > 0 ? 'text-emerald-700' : 'text-[#6e6e73]')

export default function MeinStundenzettel({ employeeId }: { employeeId: string }) {
  const [monat, setMonat] = useState(heuteMonat())
  const [daten, setDaten] = useState<Antwort | null>(null)
  const [fehler, setFehler] = useState('')

  useEffect(() => {
    let aktiv = true
    setDaten(null); setFehler('')
    fetch(`/api/mein-stundenzettel?employee_id=${employeeId}&monat=${monat}`, { cache: 'no-store' })
      .then((r) => r.json())
      .then((j) => { if (!aktiv) return; if (j.success) setDaten(j); else setFehler(j.error || 'Stundenzettel konnte nicht geladen werden.') })
      .catch(() => aktiv && setFehler('Stundenzettel konnte nicht geladen werden.'))
    return () => { aktiv = false }
  }, [employeeId, monat])

  return (
    <section className="space-y-3" data-testid="mein-stundenzettel">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-semibold">🕒 Mein Stundenzettel</h2>
        <div className="flex items-center gap-1 text-sm">
          <button onClick={() => setMonat(monatPlus(monat, -1))} className="px-2 py-1 rounded-lg bg-black/5" aria-label="Vorheriger Monat">←</button>
          <span className="px-2 font-medium min-w-[9rem] text-center">{monatName(monat)}</span>
          <button onClick={() => setMonat(monatPlus(monat, 1))} disabled={monat >= heuteMonat()} className="px-2 py-1 rounded-lg bg-black/5 disabled:opacity-40" aria-label="Nächster Monat">→</button>
        </div>
      </div>
      {fehler && <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm text-amber-900">{fehler}</div>}
      {!daten && !fehler && <p className="text-sm text-[#86868b]" data-testid="mein-stundenzettel-laedt">Stundenzettel wird geladen …</p>}
      {daten && (
        <>
          <div className={`grid grid-cols-2 ${daten.aktiv ? 'sm:grid-cols-4' : 'sm:grid-cols-2'} gap-2`} data-testid="mein-stundenzettel-summe">
            <div className="bg-white border border-black/10 rounded-xl p-3"><div className="text-xs text-[#6e6e73]">Gearbeitet</div><div className="text-lg font-bold">{hm(daten.summe.ist_min)} h</div></div>
            <div className="bg-white border border-black/10 rounded-xl p-3"><div className="text-xs text-[#6e6e73]">Soll</div><div className="text-lg font-bold">{hm(daten.summe.soll_min)} h</div></div>
            {daten.aktiv && <div className="bg-white border border-black/10 rounded-xl p-3"><div className="text-xs text-[#6e6e73]">Plus/Minus im Monat</div><div className={`text-lg font-bold ${farbe(daten.summe.saldo_min)}`}>{fmtSaldo(daten.summe.saldo_min)} h</div></div>}
            {daten.aktiv && <div className="bg-white border border-black/10 rounded-xl p-3"><div className="text-xs text-[#6e6e73]">Arbeitszeitkonto</div><div className={`text-lg font-bold ${farbe(daten.gesamt_min)}`}>{fmtSaldo(daten.gesamt_min)} h</div><div className="text-[11px] text-[#86868b]">davon Übertrag {fmtSaldo(daten.uebertrag_min)}</div></div>}
          </div>
          {!daten.aktiv && <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900" data-testid="mein-stundenzettel-kein-konto">Für dich ist kein Arbeitszeitkonto eingerichtet. Deshalb werden hier keine Plus- oder Minusstunden gerechnet, nur Ist und Soll zur Information.</div>}
          {daten.schuld_ueber_grenze && <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900" data-testid="mein-stundenzettel-warnung">Achtung: Die Arbeitszeitschuld liegt über 30 Stunden. Das ist im Gerüstbau-Tarifvertrag (§ 2 Abs. 2 TV Mindestlohn) als Höchstgrenze genannt. Bitte mit der Disposition klären.</div>}
          {daten.guthaben_ueber_grenze && <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-900" data-testid="mein-stundenzettel-warnung">Achtung: Das Guthaben liegt über 150 Stunden. Das ist im Gerüstbau-Tarifvertrag (§ 2 Abs. 2 TV Mindestlohn) als Höchstgrenze genannt. Bitte mit der Disposition klären.</div>}
          <div className="bg-white border border-black/10 rounded-xl divide-y divide-black/5">
            {daten.tage.length === 0 && <p className="p-4 text-sm text-[#86868b]">In diesem Monat gibt es noch keine Buchungen.</p>}
            {daten.tage.map((t) => (
              <div key={t.datum} className="p-3" data-testid="mein-stundenzettel-tag">
                <div className="flex items-baseline justify-between gap-2 flex-wrap">
                  <span className="font-semibold">{tagText(t.datum)}{t.laeuft ? <span className="ml-2 text-xs text-emerald-700">heute</span> : null}{t.feiertag ? <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-amber-50 text-amber-800" data-testid="mein-stundenzettel-feiertag">{t.feiertag}</span> : null}{t.abwesenheit ? <span className="ml-2 text-xs px-1.5 py-0.5 rounded bg-blue-50 text-blue-800">{ABW[t.abwesenheit] ?? 'Abwesend'}</span> : null}</span>
                  <span className="text-sm tabular-nums">{hm(t.ist_min)} h{t.soll_min > 0 ? <span className="text-[#6e6e73]"> von {hm(t.soll_min)}</span> : null}{daten.aktiv && !t.laeuft && (t.soll_min > 0 || t.ist_min > 0) ? <b className={`ml-2 ${farbe(t.saldo_min)}`}>{fmtSaldo(t.saldo_min)}</b> : null}</span>
                </div>
                {t.buchungen.map((b) => (
                  <div key={b.id} className="text-sm text-[#3a3a3c] mt-1">
                    {b.von ?? '–'}–{b.bis ?? 'läuft'} Uhr · <b>{b.netto_h.toLocaleString('de-DE', { maximumFractionDigits: 2 })} h</b>
                    {b.baustelle ? ` · ${b.baustelle}` : ''}{b.pause_min ? ` · Pause ${b.pause_min} min` : ''}{b.fahrzeit_min ? ` · Fahrzeit ${b.fahrzeit_min} min` : ''}{b.notiz ? ` · ${b.notiz}` : ''}
                  </div>
                ))}
                {t.abschnitte.length > 0 && (
                  <ul className="mt-1 text-xs text-[#6e6e73] space-y-0.5">
                    {t.abschnitte.map((a) => <li key={a.id}>{a.von}–{a.bis} · {ABSCHNITT_LABEL[a.art] ?? a.art}{a.baustelle ? ` · ${a.baustelle}` : ''}</li>)}
                  </ul>
                )}
                {t.buchungen.length === 0 && t.abschnitte.length === 0 && !t.abwesenheit && !t.laeuft && <div className="text-sm text-[#86868b] mt-1">Nichts gebucht</div>}
              </div>
            ))}
          </div>
          <p className="text-[11px] text-[#86868b]">Soll = {daten.wochenstunden} Wochenstunden ÷ 5 je Werktag. Genehmigter Urlaub und Krankheit zählen ohne Minus. Gesetzliche Feiertage (nach Bundesland der Firma) haben Soll 0; wer arbeitet, bekommt die Stunden als Plus.{daten.aktiv ? ` Arbeitszeitkonto seit ${daten.konto_start?.split('-').reverse().join('.')}, Ausgleichszeitraum bis ${daten.ausgleich_bis?.split('-').reverse().join('.')} (höchstens 12 Monate). Plus und Minus gehören monatlich auf die Lohnabrechnung.` : ''}</p>
        </>
      )}
    </section>
  )
}
