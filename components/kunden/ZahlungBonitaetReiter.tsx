'use client'

import { useMemo, useState } from 'react'
import KundenKennzahlenKarte from './KundenKennzahlenKarte'
import KundenAbsagenKarte from './KundenAbsagenKarte'
import { absageScoreAbzug, type AbsageKennzahlen } from '@/lib/absage-kunde'
import KundenDeckungsbeitragKarte from './KundenDeckungsbeitrag'
import type { Kennzahlen, KennzahlRechnung } from '@/lib/kunden-kennzahlen'
import { BEWERTUNGEN, liesBetrag, type Bewertung } from '@/lib/kunden-bonitaet'
import { useBonitaetEinstellungen } from '@/lib/use-bonitaet-einstellungen'
import { berechneScore, type Ampel } from '@/lib/kunden-score'

const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €'
const FARBE: Record<Ampel, { ring: string; text: string; label: string }> = {
  gruen: { ring: '#2e9d4f', text: '#1b6b33', label: 'Unauffällig' },
  orange: { ring: '#e8920c', text: '#8a5a00', label: 'Beobachten' },
  rot: { ring: '#d3392f', text: '#b42318', label: 'Kritisch' },
  grau: { ring: '#b8b8b8', text: '#86868b', label: 'Zu wenig Daten' },
}

export interface BonitaetWerte { bewertung?: string | null; kreditlimit?: number | string | null; vorkasse?: boolean | null }

/** Reiter „Zahlung & Bonität“ (nur Admin): Ampelkreis mit Score, Posten, Bewertung/Limit/Vorkasse, Kennzahlen, Deckungsbeitrag. */
export default function ZahlungBonitaetReiter({ customerId, rechnungen, bereit, werte, onWerte, onSpeichern, speichert, beauftragtNetto, absagen, inputCls }: {
  customerId: string
  rechnungen: KennzahlRechnung[]
  bereit: boolean
  werte: BonitaetWerte
  onWerte: (patch: BonitaetWerte) => void
  onSpeichern: () => void
  speichert: boolean
  beauftragtNetto: number
  absagen: AbsageKennzahlen
  inputCls: string
}) {
  const [kz, setKz] = useState<Kennzahlen | null>(null)
  const einst = useBonitaetEinstellungen()
  const limit = liesBetrag(werte.kreditlimit)
  const bewertung = (BEWERTUNGEN as readonly string[]).includes(String(werte.bewertung)) ? (werte.bewertung as Bewertung) : null
  const erg = useMemo(() => berechneScore({
    rechnungen: kz?.rechnungen ?? 0, ueberfaellig: kz?.ueberfaellig ?? 0, mahnungen: kz?.mahnungen ?? 0, zahlungsdauerTage: kz?.zahlungsdauerTage ?? null,
    offen: kz?.offen ?? 0, beauftragtNetto, kreditlimit: limit !== null && !Number.isNaN(limit) ? limit : null, vorkasse: !!werte.vorkasse, bewertung,
    absageAbzug: absageScoreAbzug(absagen), absageText: absagen.quote === null ? undefined : `Absagequote ${Math.round(absagen.quote * 100)} % (${absagen.absagen} von ${absagen.entschieden} Angeboten)`,
  }, einst), [kz, beauftragtNetto, limit, werte.vorkasse, bewertung, einst, absagen])
  const f = FARBE[erg.ampel]
  const R = 54, U = 2 * Math.PI * R
  const anteil = erg.score === null ? 0 : erg.score / 100

  return (
    <div className="space-y-4" data-testid="zahlung-bonitaet">
      <div className="bg-white border border-[#b8b8b8] p-4 flex flex-wrap items-center gap-6" data-testid="score-karte">
        <div className="relative w-[132px] h-[132px] shrink-0" data-testid="score-kreis" data-ampel={erg.ampel}>
          <svg viewBox="0 0 132 132" className="w-full h-full -rotate-90">
            <circle cx="66" cy="66" r={R} fill="none" stroke="#eeeeee" strokeWidth="12" />
            <circle cx="66" cy="66" r={R} fill="none" stroke={f.ring} strokeWidth="12" strokeLinecap="round" strokeDasharray={`${U * anteil} ${U}`} />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-3xl font-semibold tabular-nums" style={{ color: f.text }} data-testid="score-zahl">{erg.score === null ? '–' : erg.score}</span>
            <span className="text-[11px] font-semibold" style={{ color: f.text }}>{f.label}</span>
          </div>
        </div>
        <div className="min-w-[240px] flex-1 space-y-1.5">
          <h3 className="text-sm font-semibold text-[#1d1d1f]">Zahlungs-Score</h3>
          {erg.score === null ? <p className="text-xs text-[#86868b]">Noch keine Rechnungen, Bewertung oder Kreditlimit – daraus lässt sich noch nichts ableiten.</p> : erg.posten.length === 0 ? <p className="text-xs text-[#86868b]">Keine Auffälligkeiten.</p> : (
            <ul className="text-xs text-[#1d1d1f] space-y-0.5" data-testid="score-posten">
              {erg.posten.map((p) => <li key={p.schluessel} className="flex justify-between gap-3 max-w-sm"><span>{p.text}</span><span className="tabular-nums text-[#b42318]">−{p.abzug}</span></li>)}
            </ul>
          )}
          <p className="text-[10px] text-[#86868b]">Vorschlag aus den eigenen Daten der App (Start 100 Punkte, Abzüge nach festen Regeln; grün ab {einst.gruenAb}, orange ab {einst.orangeAb}; einstellbar unter Einstellungen). Eine externe Auskunft (z. B. Creditreform) ist noch nicht angebunden.</p>
        </div>
      </div>

      <div className="bg-white border border-[#b8b8b8] p-3 space-y-2" data-testid="bonitaet-felder">
        <h3 className="text-sm font-semibold text-[#1d1d1f]">Bewertung, Kreditlimit, Vorkasse</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-3 gap-y-2">
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Bewertung (eigene Einstufung)</label>
            <select value={werte.bewertung || ''} onChange={(e) => onWerte({ bewertung: e.target.value || null })} className={inputCls} data-testid="kunde-bewertung">
              <option value="">nicht bewertet</option>
              {BEWERTUNGEN.map((b) => <option key={b} value={b}>{einst.bezeichnungen[b]}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-[#86868b] mb-1">Kreditlimit in € (leer = kein Limit)</label>
            <input inputMode="decimal" value={werte.kreditlimit == null ? '' : String(werte.kreditlimit).replace('.', ',')} onChange={(e) => { const n = liesBetrag(e.target.value); onWerte({ kreditlimit: e.target.value.trim() === '' ? null : Number.isNaN(n) ? e.target.value : n }) }} placeholder="z. B. 25000" className={inputCls} data-testid="kunde-kreditlimit" />
            <p className="text-[11px] text-[#86868b] mt-1">Offene Forderungen plus beauftragte, noch nicht abgerechnete Leistungen werden gegen das Limit gerechnet. Gesperrt wird nichts.</p>
          </div>
          <div className="flex items-center gap-2">
            <input id="kunde-vorkasse" type="checkbox" checked={!!werte.vorkasse} onChange={(e) => onWerte({ vorkasse: e.target.checked })} data-testid="kunde-vorkasse" />
            <label htmlFor="kunde-vorkasse" className="text-sm text-[#1d1d1f]">Nur gegen Vorkasse</label>
          </div>
        </div>
        <button type="button" onClick={onSpeichern} disabled={speichert} className="h-[24px] px-3 bg-[#d9622b] hover:bg-[#c4551f] text-white text-[12.5px] font-semibold disabled:opacity-50" data-testid="bonitaet-speichern">{speichert ? 'Speichert …' : 'Speichern'}</button>
        {beauftragtNetto > 0 && <p className="text-[11px] text-[#86868b]">Beauftragt, noch nicht abgerechnet (netto): {eur(beauftragtNetto)}</p>}
      </div>

      <KundenKennzahlenKarte rechnungen={rechnungen} bereit={bereit} onKennzahlen={setKz} />
      <KundenAbsagenKarte k={absagen} />
      <KundenDeckungsbeitragKarte customerId={customerId} />
    </div>
  )
}
