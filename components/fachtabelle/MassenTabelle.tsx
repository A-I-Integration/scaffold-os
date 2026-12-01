'use client'

import { useMemo, useRef } from 'react'
import { anzeigeZeilen, fmtDatum, fmtMasse, leereZeile, pruefHinweise, summen, type MeZeile, type Massenermittlung } from '@/lib/massenermittlung'
import { zahlAusEingabeStreng } from '@/lib/zahl-eingabe'

// Dichte Tabelle: kleine Schrift, enge Zeilen, Zahlen rechtsbündig, Tastatursteuerung.
//   Enter / Pfeil ab / auf: Zelle darunter / darüber · Tab: nächstes Feld · Strg+Enter: neue Zeile darunter
//   Strg+T: neuer Teilkopf · Strg+Entf: Zeile löschen · Strg+D: Zeile duplizieren
const FELDER = ['bauteil', 'achsen', 'baufortschritt', 'text', 'stueck', 'laenge', 'tiefe', 'hoehe', 'aufbau', 'abbau'] as const
type Feld = (typeof FELDER)[number]
const ZAHL: Feld[] = ['stueck', 'laenge', 'tiefe', 'hoehe']
const DATUM: Feld[] = ['aufbau', 'abbau']

const TH = 'px-1.5 py-1 text-left font-semibold border-b border-r whitespace-nowrap bg-[#e9ecef] sticky top-0 z-10'
const TD = 'border-b border-r p-0 align-middle'
const IN = 'w-full h-[22px] px-1.5 bg-transparent text-[12.5px] leading-none outline-none focus:bg-[#fff6ee] focus:shadow-[inset_0_0_0_1.5px_#f07832]'

const zahlText = (n: number | null) => (n == null ? '' : String(n).replace('.', ','))

export default function MassenTabelle({ me, onChange }: { me: Massenermittlung; onChange: (m: Massenermittlung) => void }) {
  const zeilen = useMemo(() => anzeigeZeilen(me), [me])
  const sum = useMemo(() => summen(me), [me])
  const hinweise = useMemo(() => new Map(pruefHinweise(me).map((h) => [h.zeileId, h.text])), [me])
  const wurzel = useRef<HTMLDivElement>(null)

  const setZeilen = (z: MeZeile[]) => onChange({ ...me, zeilen: z })
  const aendere = (id: string, patch: Partial<MeZeile>) => setZeilen(me.zeilen.map((z) => (z.id === id ? { ...z, ...patch } : z)))
  const index = (id: string) => me.zeilen.findIndex((z) => z.id === id)
  const einfuegen = (nach: number, z: MeZeile) => { const n = [...me.zeilen]; n.splice(nach + 1, 0, z); setZeilen(n) }

  const fokus = (id: string, feld: string) => {
    requestAnimationFrame(() => (wurzel.current?.querySelector(`[data-z="${id}"][data-f="${feld}"]`) as HTMLInputElement | null)?.focus())
  }
  const nachbar = (id: string, feld: string, richtung: 1 | -1) => {
    const ids = me.zeilen.filter((z) => z.typ === 'POS' || !ZAHL.includes(feld as Feld)).map((z) => z.id)
    const i = ids.indexOf(id) + richtung
    if (i >= 0 && i < ids.length) fokus(ids[i], feld)
  }

  const taste = (e: React.KeyboardEvent<HTMLInputElement>, z: MeZeile, feld: Feld) => {
    const i = index(z.id)
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
      e.preventDefault()
      const neu = leereZeile('POS', { bauteil: z.bauteil, aufbau: z.aufbau })
      einfuegen(i, neu); fokus(neu.id, feld === 'bauteil' ? 'text' : feld)
    } else if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); nachbar(z.id, feld, 1) }
    else if (e.key === 'ArrowUp') { e.preventDefault(); nachbar(z.id, feld, -1) }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 't') {
      e.preventDefault(); const tk = leereZeile('TK'); einfuegen(i, tk); fokus(tk.id, 'bauteil')
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
      e.preventDefault(); const kopie = { ...z, id: leereZeile().id }; einfuegen(i, kopie); fokus(kopie.id, feld)
    } else if ((e.ctrlKey || e.metaKey) && e.key === 'Delete') {
      e.preventDefault(); setZeilen(me.zeilen.filter((x) => x.id !== z.id))
    }
  }

  const zelle = (z: MeZeile, feld: Feld, breite: string) => {
    const zahl = ZAHL.includes(feld)
    const datum = DATUM.includes(feld)
    const wert = zahl ? zahlText(z[feld as 'stueck']) : (z[feld as 'text'] as string)
    return (
      <td className={TD} style={{ width: breite }}>
        <input
          data-z={z.id} data-f={feld}
          type={datum ? 'date' : 'text'}
          inputMode={zahl ? 'decimal' : undefined}
          className={`${IN} ${zahl ? 'text-right tabular-nums' : ''}`}
          defaultValue={wert}
          key={`${z.id}-${feld}-${wert}`}
          onKeyDown={(e) => taste(e, z, feld)}
          onBlur={(e) => {
            const v = e.currentTarget.value.trim()
            if (zahl) {
              const n = v === '' ? null : zahlAusEingabeStreng(v)
              if (n != null && !Number.isFinite(n)) { e.currentTarget.value = zahlText(z[feld as 'stueck']); return }
              if (n !== z[feld as 'stueck']) aendere(z.id, { [feld]: n } as Partial<MeZeile>)
            } else if (v !== wert) aendere(z.id, { [feld]: v } as Partial<MeZeile>)
          }}
        />
      </td>
    )
  }

  return (
    <div ref={wurzel} className="border bg-white" style={{ borderColor: '#b8b8b8' }}>
      <div className="overflow-auto" style={{ maxHeight: 'calc(100vh - 250px)' }}>
        <table className="border-collapse text-[12.5px] w-full" style={{ borderColor: '#d0d3d6' }}>
          <thead>
            <tr>
              <th className={TH} style={{ width: 62 }}>Nr.</th>
              <th className={TH} style={{ width: 110 }}>Bauteil</th>
              <th className={TH} style={{ width: 80 }}>Achsen</th>
              <th className={TH} style={{ width: 90 }}>Baufortschritt</th>
              <th className={TH}>Bezeichnung</th>
              <th className={`${TH} text-right`} style={{ width: 52 }}>Stück</th>
              <th className={`${TH} text-right`} style={{ width: 68 }}>Länge</th>
              <th className={`${TH} text-right`} style={{ width: 68 }}>Tiefe</th>
              <th className={`${TH} text-right`} style={{ width: 68 }}>Höhe</th>
              <th className={`${TH} text-right`} style={{ width: 82 }}>Masse</th>
              <th className={TH} style={{ width: 118 }}>Aufbau</th>
              <th className={TH} style={{ width: 118 }}>Abbau</th>
              <th className={TH} style={{ width: 82 }}>Mietbeginn</th>
              <th className={TH} style={{ width: 82 }}>Mietende</th>
              <th className={`${TH} text-right`} style={{ width: 58 }}>Wochen</th>
              <th className={`${TH} text-right`} style={{ width: 96 }}>Mietmassen</th>
              <th className={TH} style={{ width: 24 }} />
            </tr>
          </thead>
          <tbody>
            {zeilen.length === 0 && (
              <tr><td colSpan={17} className="px-3 py-6 text-center text-[12.5px]">Noch keine Zeilen. Strg+T legt einen Teilkopf an, danach Strg+Enter für Positionen.</td></tr>
            )}
            {zeilen.map((a) => {
              if (a.art === 'TK') {
                return (
                  <tr key={a.zeile.id} style={{ background: '#dfe5ea' }}>
                    <td className={`${TD} px-1.5 tabular-nums font-semibold`}>{a.nr}</td>
                    {zelle(a.zeile, 'bauteil', '110px')}
                    {zelle(a.zeile, 'achsen', '80px')}
                    {zelle(a.zeile, 'baufortschritt', '90px')}
                    <td className={TD} colSpan={13}>
                      <input data-z={a.zeile.id} data-f="text" className={`${IN} font-semibold`} defaultValue={a.zeile.text} key={`${a.zeile.id}-t-${a.zeile.text}`}
                        onKeyDown={(e) => taste(e, a.zeile, 'text')} onBlur={(e) => { const v = e.currentTarget.value.trim(); if (v !== a.zeile.text) aendere(a.zeile.id, { text: v }) }} />
                    </td>
                  </tr>
                )
              }
              if (a.art === 'TS') {
                return (
                  <tr key={`ts-${a.nr}`} style={{ background: '#f1f3f5' }} className="font-semibold">
                    <td className={`${TD} px-1.5 tabular-nums`}>{a.nr}</td>
                    <td className={`${TD} px-1.5`} colSpan={8}>Teilsumme {a.titel}</td>
                    <td className={`${TD} px-1.5 text-right tabular-nums`}>{fmtMasse(a.masse)}</td>
                    <td className={TD} colSpan={5} />
                    <td className={`${TD} px-1.5 text-right tabular-nums`}>{a.mietmassen ? fmtMasse(a.mietmassen) : ''}</td>
                    <td className={TD} />
                  </tr>
                )
              }
              const z = a.zeile
              const warn = hinweise.get(z.id)
              return (
                <tr key={z.id} title={warn} style={warn ? { background: '#fffbe6' } : undefined}>
                  <td className={`${TD} px-1.5 tabular-nums`}>{a.nr}</td>
                  {zelle(z, 'bauteil', '110px')}
                  {zelle(z, 'achsen', '80px')}
                  {zelle(z, 'baufortschritt', '90px')}
                  {zelle(z, 'text', '')}
                  {zelle(z, 'stueck', '52px')}
                  {zelle(z, 'laenge', '68px')}
                  {zelle(z, 'tiefe', '68px')}
                  {zelle(z, 'hoehe', '68px')}
                  <td className={`${TD} px-1.5 text-right tabular-nums`}>{fmtMasse(a.masse)}</td>
                  {zelle(z, 'aufbau', '118px')}
                  {zelle(z, 'abbau', '118px')}
                  <td className={`${TD} px-1.5 tabular-nums`}>{fmtDatum(a.miete?.beginn)}</td>
                  <td className={`${TD} px-1.5 tabular-nums`}>{fmtDatum(a.miete?.ende)}</td>
                  <td className={`${TD} px-1.5 text-right tabular-nums`} title={a.miete ? `Dauer ${fmtMasse(a.miete.dauerWochen)} Wochen` : undefined}>{a.miete ? a.miete.wochen : ''}</td>
                  <td className={`${TD} px-1.5 text-right tabular-nums`}>{a.miete ? fmtMasse(a.miete.mietmassen) : ''}</td>
                  <td className={`${TD} text-center`}>
                    <button type="button" tabIndex={-1} aria-label="Zeile löschen" className="w-5 h-5 leading-none hover:bg-[#f3d6d6]" onClick={() => setZeilen(me.zeilen.filter((x) => x.id !== z.id))}>×</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-3 py-1.5 border-t text-[12.5px] tabular-nums" style={{ background: '#e9ecef', borderColor: '#b8b8b8' }}>
        <span>Positionen: <b>{sum.positionen}</b></span>
        <span>Aufbau: <b>{fmtMasse(sum.aufbau)}</b></span>
        <span>Abbau: <b>{fmtMasse(sum.abbau)}</b></span>
        <span>Gesamt: <b>{fmtMasse(sum.gesamt)}</b></span>
        <span>Mietmassen: <b>{fmtMasse(sum.mietmassen)}</b></span>
        {hinweise.size > 0 && <span style={{ color: '#8a4b00' }}>{hinweise.size} Zeile(n) mit Hinweis (gelb, Maus darüber)</span>}
      </div>
    </div>
  )
}
