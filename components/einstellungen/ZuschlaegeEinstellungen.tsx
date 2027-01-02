'use client'

import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import { LOHNAUSGLEICH_VORSCHLAG, normalisiereZuschlaege, tagAnzeige, ZUSCHLAG_AUS } from '@/lib/zuschlaege'

// ============================================================
// SCAFFOLD OS – Einstellungen → Planung & Betrieb: Zuschläge und Lohnausgleich (nur Administrator kann speichern).
// Die Brutto-Vorschau rechnet Feiertags- und Sonntagszuschlag sowie Lohnausgleich aus den Stempelzeiten, aber nur, was hier eingeschaltet ist.
// ============================================================

const zahl = (v: string) => Number(v.replace(',', '.').trim())
const anzeige = (n: number) => String(n).replace('.', ',')
/** „24.12., 25.12.“ → ['12-24', '12-25'] oder null bei Fehler */
function tageLesen(text: string): string[] | null {
  const teile = text.split(/[,;\s]+/).filter(Boolean)
  const aus: string[] = []
  for (const t of teile) {
    const m = /^(\d{1,2})\.(\d{1,2})\.?$/.exec(t)
    if (!m) return null
    aus.push(`${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`)
  }
  return aus
}

export default function ZuschlaegeEinstellungen() {
  const [ftAktiv, setFtAktiv] = useState(false)
  const [ftProzent, setFtProzent] = useState('')
  const [ftSonntag, setFtSonntag] = useState('')
  const [soAktiv, setSoAktiv] = useState(false)
  const [soProzent, setSoProzent] = useState('')
  const [naAktiv, setNaAktiv] = useState(false)
  const [naProzent, setNaProzent] = useState('')
  const [naVon, setNaVon] = useState('20:00')
  const [naBis, setNaBis] = useState('05:00')
  const [maAktiv, setMaAktiv] = useState(false)
  const [maProzent, setMaProzent] = useState('')
  const [maGrenze, setMaGrenze] = useState('')
  const [laAktiv, setLaAktiv] = useState(false)
  const [laTage, setLaTage] = useState('')
  const [laedt, setLaedt] = useState(true)
  const [speichert, setSpeichert] = useState(false)
  const [meldung, setMeldung] = useState<{ art: 'ok' | 'fehler'; text: string } | null>(null)

  useEffect(() => {
    let a = true
    fetch('/api/company', { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!a || !j?.success || !j.company) return
      const z = normalisiereZuschlaege(j.company.zuschlaege)
      setFtAktiv(z.feiertag.aktiv); setFtProzent(z.feiertag.aktiv ? anzeige(z.feiertag.prozent) : ''); setFtSonntag(z.feiertag.aktiv ? anzeige(z.feiertag.prozentSonntag) : '')
      setSoAktiv(z.sonntag.aktiv); setSoProzent(z.sonntag.aktiv ? anzeige(z.sonntag.prozent) : '')
      setNaAktiv(z.nacht.aktiv); setNaProzent(z.nacht.aktiv ? anzeige(z.nacht.prozent) : ''); setNaVon(z.nacht.von); setNaBis(z.nacht.bis)
      setMaAktiv(z.mehrarbeit.aktiv); setMaProzent(z.mehrarbeit.aktiv ? anzeige(z.mehrarbeit.prozent) : ''); setMaGrenze(z.mehrarbeit.grenzeStunden != null ? anzeige(z.mehrarbeit.grenzeStunden) : '')
      setLaAktiv(z.lohnausgleich.aktiv); setLaTage(z.lohnausgleich.tage.map(tagAnzeige).join(', '))
    }).catch(() => undefined).finally(() => { if (a) setLaedt(false) })
    return () => { a = false }
  }, [])

  async function speichern() {
    setMeldung(null)
    const tage = tageLesen(laTage)
    if (tage === null) { setMeldung({ art: 'fehler', text: 'Lohnausgleich: Tage bitte als TT.MM. eintragen, getrennt durch Komma (z. B. 24.12., 25.12.).' }); return }
    const ft = zahl(ftProzent), fts = zahl(ftSonntag), so = zahl(soProzent)
    if (ftAktiv && (!Number.isFinite(ft) || !Number.isFinite(fts))) { setMeldung({ art: 'fehler', text: 'Feiertagszuschlag: bitte beide Prozentwerte eintragen (0 ist erlaubt).' }); return }
    if (soAktiv && !Number.isFinite(so)) { setMeldung({ art: 'fehler', text: 'Sonntagszuschlag: bitte den Prozentwert eintragen.' }); return }
    const na = zahl(naProzent), ma = zahl(maProzent), grenze = maGrenze.trim() === '' ? null : zahl(maGrenze)
    if (naAktiv && (!Number.isFinite(na) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(naVon) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(naBis) || naVon === naBis)) { setMeldung({ art: 'fehler', text: 'Nachtzuschlag: bitte Prozent und zwei verschiedene Uhrzeiten (HH:MM) eintragen.' }); return }
    if (maAktiv && (!Number.isFinite(ma) || (grenze !== null && !Number.isFinite(grenze)))) { setMeldung({ art: 'fehler', text: 'Mehrarbeitszuschlag: bitte Prozent eintragen und die Wochengrenze als Zahl oder leer lassen.' }); return }
    const werte = {
      feiertag: { aktiv: ftAktiv, prozent: ftAktiv ? ft : 0, prozentSonntag: ftAktiv ? fts : 0 },
      sonntag: { aktiv: soAktiv, prozent: soAktiv ? so : 0 },
      nacht: { aktiv: naAktiv, prozent: naAktiv ? na : 0, von: naVon, bis: naBis },
      mehrarbeit: { aktiv: maAktiv, prozent: maAktiv ? ma : 0, grenzeStunden: maAktiv ? grenze : null },
      lohnausgleich: { aktiv: laAktiv, tage },
    }
    setSpeichert(true)
    try {
      const r = await fetch('/api/company', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ zuschlaege: werte }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) throw new Error(j?.error || 'Speichern fehlgeschlagen.')
      setMeldung({ art: 'ok', text: 'Gespeichert.' })
    } catch (e) { setMeldung({ art: 'fehler', text: e instanceof Error ? e.message : 'Speichern fehlgeschlagen.' }) }
    finally { setSpeichert(false) }
  }

  const feld = 'w-28 px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c] disabled:opacity-40'
  void ZUSCHLAG_AUS

  return (
    <div className="bg-[#f5f5f7] rounded-xl p-6 border border-black/10 space-y-4" data-testid="zuschlaege-einstellungen">
      <div>
        <h2 className="text-lg font-bold text-[#1d1d1f]">Zuschläge und Lohnausgleich</h2>
        <p className="text-sm text-[#86868b]">Was hier eingeschaltet ist, rechnet die Brutto-Vorschau aus den Stempelzeiten. Basis ist der hinterlegte Stundenlohn des Mitarbeiters am jeweiligen Tag. Was aus ist, wird nicht gerechnet.</p>
      </div>
      {laedt ? <p className="text-sm text-[#86868b]">Lädt …</p> : (
        <>
          <div className="rounded-lg border border-black/10 bg-white p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f]"><input type="checkbox" className="h-5 w-5" checked={ftAktiv} onChange={(e) => setFtAktiv(e.target.checked)} data-testid="zuschlag-feiertag-aktiv" />Feiertagszuschlag</label>
            <p className="text-xs text-[#515154]">Für Stunden an gesetzlichen Feiertagen (Bundesland laut Firmenprofil). Zuschlag in Prozent auf den Stundenlohn.</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">Normal <input className={feld} inputMode="decimal" value={ftProzent} onChange={(e) => setFtProzent(e.target.value)} disabled={!ftAktiv} data-testid="zuschlag-feiertag-prozent" /> %</label>
              <label className="flex items-center gap-2">Übrige Feiertage am Sonntag <input className={feld} inputMode="decimal" value={ftSonntag} onChange={(e) => setFtSonntag(e.target.value)} disabled={!ftAktiv} data-testid="zuschlag-feiertag-sonntag" /> %</label>
            </div>
            <p className="text-[11px] text-[#86868b]">„Normal“ gilt Mo–Sa sowie am Sonntag für Ostern, Pfingsten, 1. Mai und 1. Weihnachtstag.</p>
          </div>
          <div className="rounded-lg border border-black/10 bg-white p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f]"><input type="checkbox" className="h-5 w-5" checked={soAktiv} onChange={(e) => setSoAktiv(e.target.checked)} data-testid="zuschlag-sonntag-aktiv" />Sonntagszuschlag</label>
            <p className="text-xs text-[#515154]">Für Stunden an Sonntagen, die kein Feiertag sind.</p>
            <label className="flex items-center gap-2 text-sm">Zuschlag <input className={feld} inputMode="decimal" value={soProzent} onChange={(e) => setSoProzent(e.target.value)} disabled={!soAktiv} data-testid="zuschlag-sonntag-prozent" /> %</label>
          </div>
          <div className="rounded-lg border border-black/10 bg-white p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f]"><input type="checkbox" className="h-5 w-5" checked={naAktiv} onChange={(e) => setNaAktiv(e.target.checked)} data-testid="zuschlag-nacht-aktiv" />Nachtzuschlag</label>
            <p className="text-xs text-[#515154]">Für Stunden im Nachtfenster, gerechnet aus Beginn und Ende der Stempelzeit (Uhrzeit wie in Deutschland). Pausen werden nicht abgezogen, mehr als die Netto-Stunden des Eintrags zählen nie. Einträge ohne Beginn und Ende (nachgetragene Stunden) zählen nicht.</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">Zuschlag <input className={feld} inputMode="decimal" value={naProzent} onChange={(e) => setNaProzent(e.target.value)} disabled={!naAktiv} data-testid="zuschlag-nacht-prozent" /> %</label>
              <label className="flex items-center gap-2">von <input className={feld} type="time" value={naVon} onChange={(e) => setNaVon(e.target.value)} disabled={!naAktiv} data-testid="zuschlag-nacht-von" /></label>
              <label className="flex items-center gap-2">bis <input className={feld} type="time" value={naBis} onChange={(e) => setNaBis(e.target.value)} disabled={!naAktiv} data-testid="zuschlag-nacht-bis" /> Uhr</label>
            </div>
          </div>
          <div className="rounded-lg border border-black/10 bg-white p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f]"><input type="checkbox" className="h-5 w-5" checked={maAktiv} onChange={(e) => setMaAktiv(e.target.checked)} data-testid="zuschlag-mehrarbeit-aktiv" />Mehrarbeitszuschlag</label>
            <p className="text-xs text-[#515154]">Für Stunden einer Kalenderwoche (Mo–So) über der Grenze, auch über die Monatsgrenze hinweg. Die Grenze leer lassen: dann gelten die Wochenstunden, die beim Mitarbeiter hinterlegt sind.</p>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="flex items-center gap-2">Zuschlag <input className={feld} inputMode="decimal" value={maProzent} onChange={(e) => setMaProzent(e.target.value)} disabled={!maAktiv} data-testid="zuschlag-mehrarbeit-prozent" /> %</label>
              <label className="flex items-center gap-2">ab <input className={feld} inputMode="decimal" value={maGrenze} onChange={(e) => setMaGrenze(e.target.value)} disabled={!maAktiv} placeholder="leer" data-testid="zuschlag-mehrarbeit-grenze" /> Std. pro Woche</label>
            </div>
          </div>
          <div className="rounded-lg border border-black/10 bg-white p-3 space-y-2">
            <label className="flex items-center gap-2 text-sm font-semibold text-[#1d1d1f]"><input type="checkbox" className="h-5 w-5" checked={laAktiv} onChange={(e) => setLaAktiv(e.target.checked)} data-testid="zuschlag-lohnausgleich-aktiv" />Lohnausgleich</label>
            <p className="text-xs text-[#515154]">Für die Tage unten zahlt der Betrieb Lohn ohne Arbeit: Tages-Soll abzüglich gearbeiteter Stunden, zum Stundenlohn. Nur Mo–Fr, nicht an Tagen mit Urlaub oder Krankheit.</p>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <input className="flex-1 min-w-[12rem] px-3 py-2 bg-black/10 border border-black/10 rounded-xl text-sm text-[#1d1d1f] focus:outline-none focus:border-[#e8590c] disabled:opacity-40" value={laTage} onChange={(e) => setLaTage(e.target.value)} disabled={!laAktiv} placeholder="24.12., 25.12., 26.12., 31.12., 01.01." data-testid="zuschlag-lohnausgleich-tage" />
              <button type="button" disabled={!laAktiv} onClick={() => setLaTage(LOHNAUSGLEICH_VORSCHLAG.map(tagAnzeige).join(', '))} className="rounded-lg border border-black/10 bg-white px-3 py-2 text-xs hover:bg-black/5 disabled:opacity-40">Weihnachten und Jahreswechsel einsetzen</button>
            </div>
          </div>
          <p className="text-[11px] text-[#86868b]">Die Zuschläge stehen nebeneinander: Wer z. B. nachts an einem Feiertag arbeitet, bekommt beide.</p>
          {meldung && <p className={`text-sm ${meldung.art === 'ok' ? 'text-emerald-700' : 'text-red-700'}`} role={meldung.art === 'fehler' ? 'alert' : undefined} data-testid="zuschlaege-meldung">{meldung.text}</p>}
          <button type="button" onClick={() => void speichern()} disabled={speichert} className="w-full rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 py-3 font-bold text-white transition-colors flex items-center justify-center gap-2" data-testid="zuschlaege-speichern">
            <Save className="h-4 w-4" />{speichert ? 'Speichert…' : 'Zuschläge speichern'}
          </button>
        </>
      )}
    </div>
  )
}
