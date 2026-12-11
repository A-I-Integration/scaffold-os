'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ABSCHLAG_STANDARD_PROZENT, abrechnungsZeilen, abschlagAnteile, abschlagAusZeilen, istMietPosition, rechnungAusZeilen, type AbrechZeile, type FreiePosition } from '@/lib/freies-angebot'
import { abschlagAbzug, abzugsHinweis, baueAbzugsPositionen, istAbzugZuHoch, type AbschlagLike } from '@/lib/schlussrechnung'

// ============================================================
// SCAFFOLD OS – Abrechnung eines angenommenen freien Angebots. Feste Positionen sind vorausgewählt; Eventualpositionen (zum Beispiel
// die Miete nach der Grundstandzeit) werden erst berechnet, wenn die tatsächliche Menge (Mietzeit) eingetragen ist.
// Danach öffnet sich das Rechnungsformular mit diesen Positionen.
// ============================================================

export interface AbrechnungAngebot {
  id: string
  nummer: string
  ab_nummer?: string | null
  bestellnummer?: string | null
  objekt?: string | null
  project_id?: string | null
  positionen: FreiePosition[]
  customers?: { name: string; street?: string | null; zip?: string | null; city?: string | null } | null
}

const feld = 'w-full rounded border border-slate-300 bg-white px-2 py-1 text-sm text-slate-900'

export default function FreiesAngebotAbrechnung({ angebot, onClose }: { angebot: AbrechnungAngebot; onClose: () => void }) {
  const router = useRouter()
  const [zeilen, setZeilen] = useState<AbrechZeile[]>(() => abrechnungsZeilen(angebot.positionen))
  const [fehler, setFehler] = useState('')
  // Rechnungsart: Abschlag (Anteil je Position, Miete voll), Rechnung über die gewählten Positionen oder Schlussrechnung
  const [art, setArt] = useState<'abschlag' | 'standard' | 'schluss'>('standard')
  const [prozent, setProzent] = useState(String(ABSCHLAG_STANDARD_PROZENT))
  const [anteile, setAnteile] = useState<string[]>(() => abschlagAnteile(abrechnungsZeilen(angebot.positionen)).map(String))
  const setzeProzent = (wert: string) => {
    setProzent(wert)
    const n = Number(wert.replace(',', '.'))
    if (Number.isFinite(n) && n > 0 && n <= 100) setAnteile(abschlagAnteile(zeilen, n).map(String))
  }
  const setze = (i: number, teil: Partial<AbrechZeile>) => setZeilen((l) => l.map((z, j) => (j === i ? { ...z, ...teil } : z)))

  // Schlussrechnung: Abschlagsrechnungen dieser Baustelle werden abgezogen (netto; die Umsatzsteuer fällt nur auf den Rest an)
  const [abschlaege, setAbschlaege] = useState<AbschlagLike[]>([])
  const [gewaehlt, setGewaehlt] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!angebot.project_id) return
    let aktuell = true
    fetch(`/api/invoices?project_id=${angebot.project_id}`, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!aktuell || !j?.success || !Array.isArray(j.invoices)) return
      const liste = (j.invoices as (AbschlagLike & { invoice_type?: string })[]).filter((i) => i.invoice_type === 'abschlag' && i.status !== 'storniert')
      setAbschlaege(liste)
      // wie bei der Schlussrechnung aus dem Auftrag: bezahlte Abschläge sind vorausgewählt
      setGewaehlt(new Set(liste.map((i) => abschlagAbzug(i)).filter((a) => a.abziehbar && a.gezahlt).map((a) => a.id)))
    }).catch(() => { /* ohne Liste: Abzug von Hand im Rechnungsformular */ })
    return () => { aktuell = false }
  }, [angebot.project_id])
  const abzuege = useMemo(() => (art === 'schluss' ? abschlaege.filter((i) => gewaehlt.has(i.id)).map((i) => abschlagAbzug(i)) : []), [art, abschlaege, gewaehlt])
  const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

  function weiter() {
    if (art === 'abschlag' && !angebot.project_id) { setFehler('Eine Abschlagsrechnung braucht eine Baustelle. Bitte im Angebot die Baustelle wählen und speichern.'); return }
    const r = art === 'abschlag' ? abschlagAusZeilen(zeilen, anteile) : rechnungAusZeilen(zeilen)
    if (!r.ok) { setFehler(r.fehler); return }
    const gesamtNetto = Math.round(r.positionen.reduce((s, p) => s + p.menge * p.einzelpreis, 0) * 100) / 100
    if (istAbzugZuHoch(gesamtNetto, abzuege)) { setFehler('Die gewählten Abschläge sind so hoch wie die Leistung oder höher. Bitte die Auswahl prüfen.'); return }
    const hinweis = abzugsHinweis(gesamtNetto, abzuege)
    const k = angebot.customers
    try {
      sessionStorage.setItem('scaffold_invoice_draft', JSON.stringify({
        customer_name: k?.name || '', customer_address: [k?.street || '', [k?.zip, k?.city].filter(Boolean).join(' ')].filter(Boolean).join(', '),
        notes: `Zu Angebot ${angebot.nummer}${angebot.ab_nummer ? `, Auftragsbestätigung ${angebot.ab_nummer}` : ''}${angebot.bestellnummer ? `, Ihre Bestellnummer ${angebot.bestellnummer}` : ''}${angebot.objekt ? `\nObjekt: ${angebot.objekt}` : ''}${hinweis ? `\n${hinweis}` : ''}`,
        positions: [...r.positionen, ...baueAbzugsPositionen(abzuege)], project_id: angebot.project_id || null, freies_angebot_id: angebot.id, ...(art !== 'standard' ? { invoice_type: art } : {}),
      }))
    } catch { setFehler('Der Rechnungsentwurf konnte nicht zwischengespeichert werden.'); return }
    router.push('/rechnungen?neu=1')
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label="Angebot abrechnen" data-testid="fa-abrechnung">
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-lg bg-white text-slate-900 shadow-xl">
        <div className="border-b border-slate-200 px-4 py-3">
          <h2 className="text-base font-semibold">Angebot {angebot.nummer} abrechnen</h2>
          <p className="text-xs text-slate-600">Feste Positionen sind vorausgewählt. Eventualpositionen, zum Beispiel die Miete, trägst du mit der tatsächlichen Menge ein (etwa die Wochen der Mietzeit); sie werden dann angekreuzt.</p>
        </div>
        <div className="space-y-3 overflow-y-auto px-4 py-3">
          <fieldset className="rounded-md border border-slate-200 p-3" data-testid="fa-abr-art">
            <legend className="px-1 text-xs font-semibold text-slate-600">Rechnungsart</legend>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
              <label className="flex items-center gap-1.5"><input type="radio" name="fa-abr-art" checked={art === 'abschlag'} onChange={() => setArt('abschlag')} />Abschlagsrechnung</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="fa-abr-art" checked={art === 'standard'} onChange={() => setArt('standard')} />Rechnung</label>
              <label className="flex items-center gap-1.5"><input type="radio" name="fa-abr-art" checked={art === 'schluss'} onChange={() => setArt('schluss')} />Schlussrechnung</label>
              {art === 'abschlag' && <label className="flex items-center gap-1.5 text-xs">Abschlag auf die Leistung<input className="w-16 rounded border border-slate-300 bg-white px-2 py-1 text-right text-sm text-slate-900" inputMode="decimal" value={prozent} onChange={(e) => setzeProzent(e.target.value)} aria-label="Abschlag in Prozent" data-testid="fa-abr-prozent" />%</label>}
            </div>
            {art === 'abschlag' && <p className="mt-1 text-xs text-slate-600">Mietpositionen werden voll berechnet (100 %). Der Anteil lässt sich je Position ändern.</p>}
            {art === 'schluss' && abschlaege.length === 0 && <p className="mt-1 text-xs text-slate-600">Zu dieser Baustelle gibt es keine Abschlagsrechnung, die abzuziehen wäre.</p>}
            {art === 'schluss' && abschlaege.length > 0 && (
              <div className="mt-2" data-testid="fa-abr-abschlaege">
                <p className="text-xs font-semibold text-slate-900">Abschlagsrechnungen abziehen</p>
                <p className="mb-1 text-xs text-slate-600">Abgezogen wird netto, die Umsatzsteuer fällt nur auf den Restbetrag an. Vorausgewählt sind bezahlte Abschläge.</p>
                <ul className="space-y-1">
                  {abschlaege.map((i) => { const a = abschlagAbzug(i); return (
                    <li key={i.id}>
                      <label className={`flex items-center gap-2 text-xs ${a.abziehbar ? 'cursor-pointer' : 'opacity-60'}`}>
                        <input type="checkbox" disabled={!a.abziehbar} checked={gewaehlt.has(i.id)} onChange={() => setGewaehlt((alt) => { const n = new Set(alt); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n })} />
                        <span>{i.invoice_number} · {a.teilweise ? 'teilweise bezahlt' : a.gezahlt ? 'bezahlt' : 'noch nicht bezahlt'}{!a.abziehbar ? ' · anderer Steuersatz, nicht abziehbar' : ''}</span>
                        <span className="ml-auto font-medium">− {eur(a.netto)} € netto</span>
                      </label>
                    </li>
                  ) })}
                </ul>
              </div>
            )}
          </fieldset>
          {zeilen.map((z, i) => (
            <div key={i} className={`rounded-md border p-3 ${z.eventual ? 'border-amber-300 bg-amber-50' : 'border-slate-200'}`} data-testid="fa-abr-zeile">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={z.aktiv} onChange={(e) => setze(i, { aktiv: e.target.checked })} aria-label={`Position ${i + 1} berechnen`} />
                <span className="whitespace-pre-line">{z.eventual && <span className="font-semibold">Eventualposition: </span>}{z.text}</span>
              </label>
              <div className={`mt-2 grid gap-2 ${art === 'abschlag' ? 'grid-cols-4' : 'grid-cols-3'}`}>
                <label className="text-xs">{z.eventual ? 'Tatsächliche Menge (z. B. Wochen)' : 'Menge'}<input className={feld} inputMode="decimal" value={z.menge} placeholder={z.eventual ? 'z. B. 6' : ''} onChange={(e) => setze(i, { menge: e.target.value, ...(z.eventual && e.target.value.trim() ? { aktiv: true } : {}) })} data-testid="fa-abr-menge" /></label>
                <label className="text-xs">Einheit<input className={feld} maxLength={20} value={z.einheit} onChange={(e) => setze(i, { einheit: e.target.value })} /></label>
                <label className="text-xs">Einzelpreis netto €<input className={feld} inputMode="decimal" value={z.ep} onChange={(e) => setze(i, { ep: e.target.value })} /></label>
                {art === 'abschlag' && <label className="text-xs">Anteil %{istMietPosition(z) ? ' (Miete)' : ''}<input className={feld} inputMode="decimal" value={anteile[i] ?? ''} onChange={(e) => setAnteile((l) => l.map((a, j) => (j === i ? e.target.value : a)))} aria-label={`Anteil Position ${i + 1}`} data-testid="fa-abr-anteil" /></label>}
              </div>
            </div>
          ))}
          {fehler && <p className="text-sm font-semibold text-red-700" data-testid="fa-abr-fehler">{fehler}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-3 border-t border-slate-200 px-4 py-3">
          <button type="button" className="rounded-md bg-[#e8590c] px-4 py-2 text-sm font-semibold text-white hover:bg-[#d9480f]" onClick={weiter} data-testid="fa-abr-weiter">Rechnungsformular öffnen</button>
          <button type="button" className="rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50" onClick={onClose}>Abbrechen</button>
          <span className="text-xs text-slate-500">Steuersatz und Steuerfall wählst du im Rechnungsformular.</span>
        </div>
      </div>
    </div>
  )
}
