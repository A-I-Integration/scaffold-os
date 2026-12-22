'use client'

import { useCallback, useEffect, useState } from 'react'
import type { BaustellenDb, KundenDeckungsbeitrag } from '@/lib/kunden-deckungsbeitrag'
import type { Kostensaetze } from '@/lib/kostensaetze'

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const proz = (n: number | null) => (n === null ? '–' : `${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} %`)
const zahlText = (n: number) => (n ? String(n).replace('.', ',') : '')

type Antwort = KundenDeckungsbeitrag & { success: boolean; error?: string; saetze: Kostensaetze; spalteFehlt?: boolean; gekappt?: boolean }

/** Deckungsbeitrag eines Kunden über alle Baustellen, mit einstellbaren Kostensätzen (nur Admin/Disposition; Sätze ändern nur Admin) */
export default function KundenDeckungsbeitragKarte({ customerId }: { customerId: string }) {
  const [daten, setDaten] = useState<Antwort | null>(null)
  const [fehler, setFehler] = useState('')
  const [verboten, setVerboten] = useState(false)
  const [laedt, setLaedt] = useState(true)
  const [form, setForm] = useState({ lohnnebenProzent: '', fahrzeugProStunde: '', gemeinkostenProzent: '' })
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState('')

  const laden = useCallback(async () => {
    setLaedt(true)
    try {
      const res = await fetch(`/api/kunden-deckungsbeitrag?customer_id=${customerId}`, { cache: 'no-store' })
      if (res.status === 401 || res.status === 403) { setVerboten(true); return }
      const j = (await res.json()) as Antwort
      if (!j.success) { setFehler(j.error || 'Nicht verfügbar'); return }
      setDaten(j); setFehler('')
      setForm({ lohnnebenProzent: zahlText(j.saetze.lohnnebenProzent), fahrzeugProStunde: zahlText(j.saetze.fahrzeugProStunde), gemeinkostenProzent: zahlText(j.saetze.gemeinkostenProzent) })
    } catch { setFehler('Laden fehlgeschlagen') } finally { setLaedt(false) }
  }, [customerId])

  useEffect(() => { Promise.resolve().then(laden) }, [laden])

  const speichern = async () => {
    setSpeichert(true); setMeldung('')
    try {
      const res = await fetch('/api/kostensaetze', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.success) { setMeldung(res.status === 403 ? 'Nur der Admin darf die Kostensätze ändern.' : j.error || 'Speichern fehlgeschlagen.'); return }
      setMeldung('Gespeichert.')
      await laden()
    } catch { setMeldung('Speichern fehlgeschlagen.') } finally { setSpeichert(false) }
  }

  if (verboten) return null
  const eingabe = (feld: keyof typeof form, titel: string, einheit: string, testid: string) => (
    <label className="block text-[12.5px]">
      <span className="text-black/70">{titel}</span>
      <div className="flex items-center gap-1 mt-0.5">
        <input data-testid={testid} inputMode="decimal" value={form[feld]} onChange={(e) => setForm({ ...form, [feld]: e.target.value })}
          className="w-24 h-[24px] px-1.5 bg-white border border-[#b8b8b8] text-[12.5px] text-right tabular-nums focus:outline-none focus:shadow-[inset_0_0_0_1.5px_#f07832]" placeholder="0" />
        <span className="text-black/70">{einheit}</span>
      </div>
    </label>
  )
  const mit2 = !!daten?.mitKostensaetzen

  return (
    <section className="bg-white border border-black/10 p-4 space-y-3 max-w-4xl" data-testid="kunden-deckungsbeitrag">
      <h4 className="font-semibold text-sm">Deckungsbeitrag dieses Kunden</h4>
      <p className="text-xs text-black/70">
        Summe über alle Baustellen des Kunden: Erlös (netto, ohne Vorhaltung) minus Personal, Spesen und externe Rechnungen. Das ist ein Deckungsbeitrag, kein Gewinn.
        {mit2 ? ' Dazu kommen die unten eingetragenen Kostensätze (Fahrzeug, Gemeinkosten).' : ' Ohne eingetragene Kostensätze zählen nur Personal, Spesen und externe Rechnungen.'}
      </p>
      {laedt && !daten && <p className="text-sm text-black/70">Lädt …</p>}
      {fehler && <p className="text-sm text-red-700">{fehler}</p>}
      {daten && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" data-testid="db-summe">
            <Kachel titel="Erlös (netto)" wert={eur(daten.summe.erloes)} />
            <Kachel titel="Kosten" wert={eur(daten.summe.personalkosten + daten.summe.spesen + daten.summe.fremdkosten + daten.summe.fahrzeugkosten + daten.summe.gemeinkosten)}
              hinweis={`${daten.summe.stunden.toLocaleString('de-DE')} Std. gebucht`} />
            <Kachel titel={mit2 ? 'Deckungsbeitrag II' : 'Deckungsbeitrag'} wert={eur(daten.summe.db2)} rot={daten.summe.db2 < 0} />
            <Kachel titel="Marge" wert={proz(daten.summe.marge2Prozent)} hinweis="vom Erlös" rot={daten.summe.db2 < 0} />
          </div>
          {mit2 && (
            <p className="text-xs text-black/70" data-testid="db-stufen">
              Deckungsbeitrag I (nach Personal, Spesen, externen Rechnungen): <strong>{eur(daten.summe.db1)}</strong>
              {daten.summe.fahrzeugkosten > 0 && <> · Fahrzeug {eur(daten.summe.fahrzeugkosten)}</>}
              {daten.summe.gemeinkosten > 0 && <> · Gemeinkosten {eur(daten.summe.gemeinkosten)}</>}
            </p>
          )}
          {daten.stundenOhneSatz > 0 && (
            <p className="text-xs text-red-700" data-testid="db-ohne-satz">
              {daten.stundenOhneSatz.toLocaleString('de-DE')} Std. von Mitarbeitern ohne Stundensatz ({daten.ohneSatz.join(', ')}) sind nicht bewertet. Der Deckungsbeitrag ist dadurch zu hoch.
            </p>
          )}
          {daten.gekappt && <p className="text-xs text-red-700">Es werden nur die ersten 200 Baustellen ausgewertet.</p>}
          {daten.baustellen.length === 0 ? (
            <p className="text-sm text-black/70">Für diesen Kunden sind keine Baustellen verknüpft.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[12.5px]" data-testid="db-tabelle">
                <thead><tr className="text-left text-black/70 border-b border-black/20">
                  <th className="py-1 pr-2 font-medium">Baustelle</th><th className="py-1 px-2 font-medium text-right">Erlös</th>
                  <th className="py-1 px-2 font-medium text-right">Personal</th><th className="py-1 px-2 font-medium text-right">Extern</th>
                  <th className="py-1 px-2 font-medium text-right">{mit2 ? 'DB II' : 'DB'}</th><th className="py-1 pl-2 font-medium text-right">Marge</th>
                </tr></thead>
                <tbody>
                  {daten.baustellen.map((b: BaustellenDb) => (
                    <tr key={b.id} className="border-b border-black/10">
                      <td className="py-1 pr-2">{b.name}</td>
                      <td className="py-1 px-2 text-right tabular-nums">{eur(b.erloes)}</td>
                      <td className="py-1 px-2 text-right tabular-nums">{eur(b.personalkosten + b.spesen)}</td>
                      <td className="py-1 px-2 text-right tabular-nums">{eur(b.fremdkosten)}</td>
                      <td className={`py-1 px-2 text-right tabular-nums font-semibold ${b.db2 < 0 ? 'text-red-700' : ''}`}>{eur(b.db2)}</td>
                      <td className="py-1 pl-2 text-right tabular-nums">{proz(b.marge2Prozent)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="border-t border-black/10 pt-3 space-y-2" data-testid="kostensaetze">
            <h5 className="text-[12.5px] font-semibold">Kostensätze (gelten für alle Kunden)</h5>
            <p className="text-xs text-black/70">Diese Werte trägt der Betrieb selbst ein. 0 oder leer bedeutet: wird nicht angesetzt. Ändern darf nur der Admin.</p>
            {daten.spalteFehlt && <p className="text-xs text-red-700">Die Spalte für Kostensätze fehlt in der Datenbank. Bitte zuerst phase-237-kostensaetze.sql ausführen.</p>}
            <div className="flex flex-wrap items-end gap-4">
              {eingabe('lohnnebenProzent', 'Lohnnebenkosten auf den Stundensatz', '%', 'kosten-lohnneben')}
              {eingabe('fahrzeugProStunde', 'Fahrzeugkosten je Arbeitsstunde', '€/Std.', 'kosten-fahrzeug')}
              {eingabe('gemeinkostenProzent', 'Gemeinkosten auf die Personalkosten', '%', 'kosten-gemein')}
              <button type="button" onClick={speichern} disabled={speichert} data-testid="kosten-speichern"
                className="h-[24px] px-3 bg-[#d9622b] hover:bg-[#c4551f] text-white text-[12.5px] font-semibold disabled:opacity-50">{speichert ? 'Speichert …' : 'Speichern'}</button>
            </div>
            {meldung && <p className="text-xs text-black/70" data-testid="kosten-meldung">{meldung}</p>}
          </div>
        </>
      )}
    </section>
  )
}

function Kachel({ titel, wert, hinweis, rot = false }: { titel: string; wert: string; hinweis?: string; rot?: boolean }) {
  return (
    <div className="rounded border border-black/30 bg-white p-3">
      <div className="text-xs text-black/70">{titel}</div>
      <div className={`text-lg font-bold tabular-nums ${rot ? 'text-red-700' : 'text-black'}`}>{wert}</div>
      {hinweis && <div className="text-xs text-black/70 mt-0.5">{hinweis}</div>}
    </div>
  )
}
