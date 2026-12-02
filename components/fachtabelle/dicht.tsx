'use client'

import type { ReactNode } from 'react'

// ============================================================
// SCAFFOLD OS – Bausteine der dichten Fachoberfläche
// Grundsätze: kleine Schrift (12,5 px), enge Zeilen (22 px), Tabellen statt Karten, kaum Rundung, ruhige Farben,
// Orange nur für Fokus und die eine Hauptaktion, Zahlen rechtsbündig mit gleich breiten Ziffern, keine Emojis, keine Verläufe.
// Neue Fachseiten nehmen diese Bausteine, statt Abstände und Farben jedes Mal neu zu erfinden.
// ============================================================

export const DICHT = {
  rand: '#b8b8b8',
  randHell: '#d0d3d6',
  kopfFlaeche: '#e9ecef',
  gruppeFlaeche: '#dfe5ea',
  summeFlaeche: '#f1f3f5',
  hinweisFlaeche: '#fffbe6',
  fokusFlaeche: '#fff6ee',
  auswahlFlaeche: '#fdeee5',
  akzent: '#f07832',
  hauptknopf: '#d9622b',
  fehler: '#b42318',
  fehlerFlaeche: '#fdecea',
} as const

/** Tabellenkopf links, rechts oder mittig ausgerichtet (klebt oben), Zelle ohne Innenabstand (für Eingabefelder), Zelle mit Text. */
const TH = 'px-1.5 py-1 border-b border-r border-[#c9ced3] bg-[#e9ecef] sticky top-0 z-10 whitespace-nowrap font-semibold select-none'
export const TH_L = `${TH} text-left`
export const TH_R = `${TH} text-right`
export const TH_C = `${TH} text-center`
export const TD = 'border-b border-r border-[#c9ced3] p-0 align-middle'
export const TD_TEXT = 'border-b border-r border-[#c9ced3] px-1.5 h-[22px] whitespace-nowrap overflow-hidden text-ellipsis align-middle'
/** Eingabefeld in einer Tabellenzelle: füllt die Zelle, Fokus als oranger Innenrahmen. */
export const ZELLE_IN = 'w-full h-[22px] px-1.5 bg-transparent text-[12.5px] leading-none outline-none focus:bg-[#fff6ee] focus:shadow-[inset_0_0_0_1.5px_#f07832]'
export const ZAHL = 'text-right tabular-nums'
/** Eingabefeld und Knopf im Kopfbereich einer Seite. */
export const FELD = 'h-[24px] px-1.5 border text-[12.5px] bg-white'
export const KNOPF = `${FELD} px-3 hover:bg-[#f3f5f7] disabled:opacity-50`
export const KNOPF_WARN = `${FELD} px-3 hover:bg-[#f3d6d6]`
export const KNOPF_HAUPT = 'h-[28px] px-4 text-[12.5px] font-semibold text-white disabled:opacity-60'
export const LABEL = 'text-[12px] flex flex-col gap-0.5'

export function Seitenkopf({ titel, hinweis }: { titel: string; hinweis?: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <h1 className="text-[16px] font-bold">{titel}</h1>
      {hinweis && <span className="text-[12px]">{hinweis}</span>}
    </div>
  )
}

/** Fläche mit dünnem Rahmen für Filter, Kopfdaten und Summen. */
export function Feldgruppe({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`border bg-white px-3 py-2 ${className}`} style={{ borderColor: DICHT.rand }}>{children}</div>
}

/** Rahmen um eine Tabelle; unten die Summen- oder Knopfleiste. */
export function Tabellenrahmen({ children, leiste }: { children: ReactNode; leiste?: ReactNode }) {
  return (
    <div className="border bg-white" style={{ borderColor: DICHT.rand }}>
      {children}
      {leiste && <div className="flex flex-wrap items-center gap-x-6 gap-y-1 px-3 py-1.5 border-t text-[12.5px] tabular-nums" style={{ background: DICHT.kopfFlaeche, borderColor: DICHT.rand }}>{leiste}</div>}
    </div>
  )
}

export function Fehlerzeile({ children }: { children: ReactNode }) {
  return <div className="border px-3 py-2 text-[12.5px]" style={{ borderColor: DICHT.fehler, background: DICHT.fehlerFlaeche }}>{children}</div>
}

export const eur = (n: number) => n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
