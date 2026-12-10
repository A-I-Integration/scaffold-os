'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { FELD, KNOPF, KNOPF_HAUPT, LABEL, Feldgruppe, Fehlerzeile, Seitenkopf, eur } from '@/components/fachtabelle/dicht'
import { RWE_ARTEN, RWE_ART_LABEL, erfassungsZeilen, leseZahl, nettoSumme, positionAusLeistung, rweHinweise, type RweArt, type RweZettel } from '@/lib/rwe'

// RWE-Modul: Rahmenpreisliste pflegen, Einsatz anlegen (Daten der Anforderung), Regiezettel erfassen, Erfassungsblatt für iSES/OPTIMUS drucken.
interface Leistung { id: string; leistungsnr: string; leistungstext: string; einheit: string; einzelpreis: number | string; art: RweArt; aktiv: boolean }
interface PosEingabe { leistungsnr: string; leistungstext: string; einheit: string; einzelpreis: string; art: RweArt; menge_manuell: string }
interface Zettel { id: string; datum: string; mitarbeiter: string | null; stunden: number; anfahrten: number }
interface Einsatz {
  id?: string; ses_nr: string; bestellposition: string; werk: string; zeitraum_von: string; zeitraum_bis: string; kontierung: string; bemerkung: string
  status: 'offen' | 'erfasst' | 'abgerechnet'; positionen: PosEingabe[]; zettel: Zettel[]
}
const zahlText = (n: unknown) => (n === null || n === undefined || n === '' ? '' : String(n).replace('.', ','))
const leer = (): Einsatz => ({ ses_nr: '', bestellposition: '', werk: '', zeitraum_von: '', zeitraum_bis: '', kontierung: '', bemerkung: '', status: 'offen', positionen: [], zettel: [] })
const vonServer = (e: any): Einsatz => ({
  id: e.id, ses_nr: e.ses_nr || '', bestellposition: e.bestellposition || '', werk: e.werk || '', zeitraum_von: e.zeitraum_von || '', zeitraum_bis: e.zeitraum_bis || '',
  kontierung: e.kontierung || '', bemerkung: e.bemerkung || '', status: e.status || 'offen', zettel: e.zettel || [],
  positionen: (e.positionen || []).map((p: any) => ({ leistungsnr: p.leistungsnr, leistungstext: p.leistungstext, einheit: p.einheit, einzelpreis: zahlText(p.einzelpreis), art: p.art, menge_manuell: zahlText(p.menge_manuell) })),
})
const STATUS_LABEL = { offen: 'Offen', erfasst: 'In iSES erfasst', abgerechnet: 'Abgerechnet' } as const

export default function RweSeite() {
  const [leistungen, setLeistungen] = useState<Leistung[]>([])
  const [einsaetze, setEinsaetze] = useState<Einsatz[]>([])
  const [bereich, setBereich] = useState<'einsaetze' | 'preise'>('einsaetze')
  const [aktiv, setAktiv] = useState<Einsatz | null>(null)
  const [fehler, setFehler] = useState(''); const [meldung, setMeldung] = useState(''); const [laedt, setLaedt] = useState(true); const [arbeitet, setArbeitet] = useState(false)
  const [neuZettel, setNeuZettel] = useState({ datum: new Date().toISOString().slice(0, 10), mitarbeiter: '', stunden: '', anfahrten: '1' })
  const [neuL, setNeuL] = useState({ leistungsnr: '', leistungstext: '', einheit: 'STD', einzelpreis: '', art: 'sonstige' as RweArt })

  const aufruf = async (body: Record<string, unknown>) => {
    const r = await fetch('/api/rwe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok || !j.success) throw new Error(j.error || 'Speichern fehlgeschlagen.')
    return j
  }
  const lade = useCallback(async (waehle?: string) => {
    setLaedt(true); setFehler('')
    try {
      const r = await fetch('/api/rwe', { cache: 'no-store' }); const j = await r.json()
      if (!r.ok || !j.success) throw new Error(j.error || 'Laden fehlgeschlagen.')
      setLeistungen(j.leistungen); const liste = (j.einsaetze as any[]).map(vonServer); setEinsaetze(liste)
      setAktiv((a) => { const id = waehle || a?.id; return id ? liste.find((e) => e.id === id) || null : a })
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Laden fehlgeschlagen.') } finally { setLaedt(false) }
  }, [])
  useEffect(() => { void lade() }, [lade])

  const zeilen = useMemo(() => {
    if (!aktiv) return []
    return erfassungsZeilen(aktiv.positionen.map((p) => ({ ...p, einzelpreis: leseZahl(p.einzelpreis) ?? 0, menge_manuell: p.menge_manuell.trim() === '' ? null : leseZahl(p.menge_manuell) })), aktiv.zettel as RweZettel[])
  }, [aktiv])
  const hinweise = aktiv ? rweHinweise(aktiv, zeilen) : []
  const setze = (patch: Partial<Einsatz>) => setAktiv((a) => (a ? { ...a, ...patch } : a))
  const setzePos = (i: number, patch: Partial<PosEingabe>) => setAktiv((a) => (a ? { ...a, positionen: a.positionen.map((p, j) => (j === i ? { ...p, ...patch } : p)) } : a))

  const speichern = async () => {
    if (!aktiv) return; setArbeitet(true); setFehler(''); setMeldung('')
    try {
      const j = await aufruf({ aktion: 'einsatz_speichern', ...aktiv, positionen: aktiv.positionen })
      setMeldung('Gespeichert.'); await lade(j.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } finally { setArbeitet(false) }
  }
  const loeschen = async () => {
    if (!aktiv?.id || !window.confirm('Diesen Einsatz mit allen Regiezetteln löschen?')) return
    try { await aufruf({ aktion: 'einsatz_loeschen', id: aktiv.id }); setAktiv(null); await lade() } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const zettelSpeichern = async () => {
    if (!aktiv?.id) { setFehler('Bitte den Einsatz zuerst speichern.'); return }
    try {
      await aufruf({ aktion: 'zettel_speichern', einsatz_id: aktiv.id, datum: neuZettel.datum, mitarbeiter: neuZettel.mitarbeiter, stunden: neuZettel.stunden || '0', anfahrten: neuZettel.anfahrten || '0' })
      setNeuZettel({ ...neuZettel, mitarbeiter: '', stunden: '' }); setFehler(''); await lade(aktiv.id)
    } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const zettelLoeschen = async (id: string) => { try { await aufruf({ aktion: 'zettel_loeschen', id }); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } }
  const pdf = async () => {
    if (!aktiv) return
    const { erzeugeErfassungsblatt } = await import('@/lib/rwe-pdf')
    erzeugeErfassungsblatt(aktiv, zeilen, aktiv.zettel as RweZettel[]).save(`RWE-Erfassungsblatt-${aktiv.ses_nr || 'Einsatz'}.pdf`)
  }
  const leistungSpeichern = async () => {
    try { await aufruf({ aktion: 'leistung_speichern', ...neuL }); setNeuL({ leistungsnr: '', leistungstext: '', einheit: 'STD', einzelpreis: '', art: 'sonstige' }); setFehler(''); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const leistungAendern = async (l: Leistung, patch: Partial<Leistung>) => {
    try { await aufruf({ aktion: 'leistung_speichern', ...l, ...patch }); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') }
  }
  const leistungLoeschen = async (id: string) => { if (!window.confirm('Leistung aus der Preisliste entfernen? Bestehende Einsätze behalten ihre Preise.')) return; try { await aufruf({ aktion: 'leistung_loeschen', id }); await lade(aktiv?.id) } catch (e) { setFehler(e instanceof Error ? e.message : 'Fehler') } }

  return (
    <div className="p-4 space-y-3 text-[12.5px]" data-testid="rwe-seite">
      <Seitenkopf titel="RWE" hinweis="Rahmenpreise, Einsätze und Regiezettel. Das Erfassungsblatt dient zum Abtippen in iSES und OPTIMUS." />
      <div className="flex gap-2">
        {(['einsaetze', 'preise'] as const).map((b) => (
          <button key={b} className={`${KNOPF} ${bereich === b ? 'font-semibold bg-[#e9ecef]' : ''}`} onClick={() => setBereich(b)}>{b === 'einsaetze' ? 'Einsätze' : 'Rahmenpreisliste'}</button>
        ))}
      </div>
      {fehler && <Fehlerzeile>{fehler}</Fehlerzeile>}
      {meldung && <div className="border border-green-300 bg-green-50 px-3 py-1.5">{meldung}</div>}
      {laedt && <div>Lädt …</div>}

      {bereich === 'preise' && (
        <Feldgruppe className="space-y-2">
          <table className="w-full border-collapse" data-testid="rwe-preisliste">
            <thead><tr className="text-left"><th className="p-1">Leistungsnr.</th><th className="p-1">Leistungstext</th><th className="p-1">ME</th><th className="p-1">Art</th><th className="p-1 text-right">Einzelpreis</th><th /></tr></thead>
            <tbody>
              {leistungen.map((l) => (
                <tr key={l.id} className="border-t"><td className="p-1">{l.leistungsnr}</td><td className="p-1">{l.leistungstext}</td><td className="p-1">{l.einheit}</td>
                  <td className="p-1">{RWE_ART_LABEL[l.art]}</td>
                  <td className="p-1 text-right"><input className={`${FELD} w-24 text-right`} defaultValue={zahlText(Number(l.einzelpreis).toFixed(2))} inputMode="decimal" aria-label={`Preis ${l.leistungsnr}`}
                    onBlur={(e) => { if (e.target.value !== zahlText(Number(l.einzelpreis).toFixed(2))) void leistungAendern(l, { einzelpreis: e.target.value }) }} /></td>
                  <td className="p-1"><button className={KNOPF} onClick={() => leistungLoeschen(l.id)}>Entfernen</button></td></tr>
              ))}
              {!leistungen.length && !laedt && <tr><td colSpan={6} className="p-2 text-slate-500">Noch keine Leistungen. Unten die erste anlegen.</td></tr>}
            </tbody>
          </table>
          <div className="flex flex-wrap items-end gap-2 border-t pt-2">
            <label className={LABEL}>Leistungsnr.<input className={`${FELD} w-32`} value={neuL.leistungsnr} onChange={(e) => setNeuL({ ...neuL, leistungsnr: e.target.value })} /></label>
            <label className={LABEL}>Leistungstext<input className={`${FELD} w-64`} value={neuL.leistungstext} onChange={(e) => setNeuL({ ...neuL, leistungstext: e.target.value })} /></label>
            <label className={LABEL}>ME<input className={`${FELD} w-16`} value={neuL.einheit} onChange={(e) => setNeuL({ ...neuL, einheit: e.target.value })} /></label>
            <label className={LABEL}>Art<select className={FELD} value={neuL.art} onChange={(e) => setNeuL({ ...neuL, art: e.target.value as RweArt })}>{RWE_ARTEN.map((a) => <option key={a} value={a}>{RWE_ART_LABEL[a]}</option>)}</select></label>
            <label className={LABEL}>Einzelpreis<input className={`${FELD} w-24 text-right`} inputMode="decimal" value={neuL.einzelpreis} onChange={(e) => setNeuL({ ...neuL, einzelpreis: e.target.value })} /></label>
            <button className={KNOPF} onClick={leistungSpeichern}>Leistung anlegen</button>
          </div>
        </Feldgruppe>
      )}

      {bereich === 'einsaetze' && (
        <div className="grid gap-3 lg:grid-cols-[260px_1fr]">
          <Feldgruppe className="space-y-1">
            <button className={`${KNOPF_HAUPT} w-full`} style={{ background: '#d9622b' }} onClick={() => { setAktiv(leer()); setMeldung('') }}>Neuer Einsatz</button>
            {einsaetze.map((e) => (
              <button key={e.id} className={`${KNOPF} w-full text-left ${aktiv?.id === e.id ? 'bg-[#fdeee5]' : ''}`} onClick={() => { setAktiv(e); setMeldung('') }}>
                {e.ses_nr || e.bestellposition || 'Ohne Nummer'} · {e.werk || '-'}<br /><span className="text-slate-500">{STATUS_LABEL[e.status]}</span>
              </button>
            ))}
          </Feldgruppe>

          {aktiv && (
            <div className="space-y-3" data-testid="rwe-einsatz">
              <Feldgruppe className="grid gap-2 sm:grid-cols-3">
                <label className={LABEL}>SES-Nr.<input className={FELD} value={aktiv.ses_nr} onChange={(e) => setze({ ses_nr: e.target.value })} /></label>
                <label className={LABEL}>Bestellposition<input className={FELD} value={aktiv.bestellposition} onChange={(e) => setze({ bestellposition: e.target.value })} /></label>
                <label className={LABEL}>Werk<input className={FELD} value={aktiv.werk} onChange={(e) => setze({ werk: e.target.value })} /></label>
                <label className={LABEL}>Zeitraum von<input type="date" className={FELD} value={aktiv.zeitraum_von} onChange={(e) => setze({ zeitraum_von: e.target.value })} /></label>
                <label className={LABEL}>Zeitraum bis<input type="date" className={FELD} value={aktiv.zeitraum_bis} onChange={(e) => setze({ zeitraum_bis: e.target.value })} /></label>
                <label className={LABEL}>Kontierung<input className={FELD} value={aktiv.kontierung} onChange={(e) => setze({ kontierung: e.target.value })} /></label>
                <label className={LABEL}>Status<select className={FELD} value={aktiv.status} onChange={(e) => setze({ status: e.target.value as Einsatz['status'] })}>{Object.entries(STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
                <label className={`${LABEL} sm:col-span-2`}>Bemerkung (nur intern)<input className={FELD} value={aktiv.bemerkung} onChange={(e) => setze({ bemerkung: e.target.value })} /></label>
              </Feldgruppe>

              <Feldgruppe className="space-y-2">
                <div className="font-semibold">Positionen der Anforderung</div>
                <table className="w-full border-collapse" data-testid="rwe-positionen">
                  <thead><tr className="text-left"><th className="p-1">Pos.</th><th className="p-1">Leistungsnr.</th><th className="p-1">Text</th><th className="p-1 text-right">Menge</th><th className="p-1">ME</th><th className="p-1 text-right">Einzelpreis</th><th className="p-1 text-right">Wert</th><th /></tr></thead>
                  <tbody>
                    {aktiv.positionen.map((p, i) => (
                      <tr key={i} className="border-t">
                        <td className="p-1">{zeilen[i]?.pos}</td><td className="p-1">{p.leistungsnr}</td><td className="p-1">{p.leistungstext}</td>
                        <td className="p-1 text-right"><input className={`${FELD} w-20 text-right`} inputMode="decimal" aria-label={`Menge ${p.leistungsnr}`} placeholder={zahlText(zeilen[i]?.menge)} value={p.menge_manuell} onChange={(e) => setzePos(i, { menge_manuell: e.target.value })} /></td>
                        <td className="p-1">{p.einheit}</td>
                        <td className="p-1 text-right"><input className={`${FELD} w-20 text-right`} inputMode="decimal" aria-label={`Einzelpreis ${p.leistungsnr}`} value={p.einzelpreis} onChange={(e) => setzePos(i, { einzelpreis: e.target.value })} /></td>
                        <td className="p-1 text-right tabular-nums">{eur(zeilen[i]?.wert ?? 0)}</td>
                        <td className="p-1"><button className={KNOPF} onClick={() => setze({ positionen: aktiv.positionen.filter((_, j) => j !== i) })}>Entfernen</button></td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot><tr className="border-t font-semibold"><td colSpan={6} className="p-1 text-right">Nettowert EUR</td><td className="p-1 text-right tabular-nums" data-testid="rwe-netto">{eur(nettoSumme(zeilen))}</td><td /></tr></tfoot>
                </table>
                <div className="text-slate-500">Leere Menge: wird aus den Regiezetteln berechnet (Stunden bzw. An-/Abfahrten). Eine eingetragene Menge hat Vorrang.</div>
                <select className={FELD} aria-label="Leistung hinzufügen" value="" onChange={(e) => { const l = leistungen.find((x) => x.id === e.target.value); if (l) { const p = positionAusLeistung({ ...l, einzelpreis: Number(l.einzelpreis) }); setze({ positionen: [...aktiv.positionen, { ...p, einzelpreis: zahlText(p.einzelpreis), menge_manuell: '' }] }) } }}>
                  <option value="">+ Leistung aus Rahmenpreisliste hinzufügen</option>
                  {leistungen.filter((l) => l.aktiv).map((l) => <option key={l.id} value={l.id}>{l.leistungsnr} {l.leistungstext}</option>)}
                </select>
              </Feldgruppe>

              <Feldgruppe className="space-y-2">
                <div className="font-semibold">Regiezettel</div>
                <table className="w-full border-collapse" data-testid="rwe-zettel">
                  <thead><tr className="text-left"><th className="p-1">Datum</th><th className="p-1">Mitarbeiter</th><th className="p-1 text-right">Stunden</th><th className="p-1 text-right">An-/Abfahrten</th><th /></tr></thead>
                  <tbody>{aktiv.zettel.map((z) => (
                    <tr key={z.id} className="border-t"><td className="p-1">{z.datum.split('-').reverse().join('.')}</td><td className="p-1">{z.mitarbeiter}</td><td className="p-1 text-right">{zahlText(z.stunden)}</td><td className="p-1 text-right">{zahlText(z.anfahrten)}</td>
                      <td className="p-1"><button className={KNOPF} onClick={() => zettelLoeschen(z.id)}>Entfernen</button></td></tr>
                  ))}</tbody>
                </table>
                <div className="flex flex-wrap items-end gap-2">
                  <label className={LABEL}>Datum<input type="date" className={FELD} value={neuZettel.datum} onChange={(e) => setNeuZettel({ ...neuZettel, datum: e.target.value })} /></label>
                  <label className={LABEL}>Mitarbeiter<input className={FELD} value={neuZettel.mitarbeiter} onChange={(e) => setNeuZettel({ ...neuZettel, mitarbeiter: e.target.value })} /></label>
                  <label className={LABEL}>Stunden<input className={`${FELD} w-20 text-right`} inputMode="decimal" value={neuZettel.stunden} onChange={(e) => setNeuZettel({ ...neuZettel, stunden: e.target.value })} /></label>
                  <label className={LABEL}>An-/Abfahrten<input className={`${FELD} w-20 text-right`} inputMode="decimal" value={neuZettel.anfahrten} onChange={(e) => setNeuZettel({ ...neuZettel, anfahrten: e.target.value })} /></label>
                  <button className={KNOPF} onClick={zettelSpeichern}>Zettel hinzufügen</button>
                </div>
              </Feldgruppe>

              {hinweise.length > 0 && <div className="border px-3 py-2" style={{ background: '#fffbe6', borderColor: '#d0d3d6' }} data-testid="rwe-hinweise">{hinweise.map((h) => <div key={h}>{h}</div>)}</div>}
              <div className="flex flex-wrap gap-2">
                <button className={KNOPF_HAUPT} style={{ background: '#d9622b' }} disabled={arbeitet} onClick={speichern}>Einsatz speichern</button>
                <button className={KNOPF} onClick={pdf} disabled={!zeilen.length}>Erfassungsblatt als PDF</button>
                {aktiv.id && <button className={KNOPF} onClick={loeschen}>Einsatz löschen</button>}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
