'use client'

import { useEffect, useState } from 'react'
import type { Rolle } from './nav-config'

// ============================================================
// SCAFFOLD OS – Hinweiszahlen an Menüpunkten.
// Nur echte Daten aus vorhandenen Schnittstellen. Ein Fehler oder eine fehlende Berechtigung blendet die Zahl aus;
// es wird nie eine Zahl geschätzt. Zahl 0 = kein Hinweis.
// ============================================================

export interface MenueZaehler { n: number; text: string; ampel?: { rot: number; orange: number; gruen: number } }
export type ZaehlerQuelle = { href: string; url: string; rollen: Rolle[]; zahl: (j: Record<string, unknown>) => number; text: (n: number) => string; minuten: number; beiSeitenwechsel: boolean; ampel?: (j: Record<string, unknown>) => { rot: number; orange: number; gruen: number } }

const BUERO: Rolle[] = ['admin', 'disponent']
const laenge = (v: unknown) => (Array.isArray(v) ? v.length : 0)
const ganz = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

function ampelAus(j: Record<string, unknown>): { rot: number; orange: number; gruen: number } {
  const a = (j.ampel ?? {}) as Record<string, unknown>
  return { rot: ganz(a.rot), orange: ganz(a.orange), gruen: ganz(a.gruen) }
}

export const ZAEHLER_QUELLEN: ZaehlerQuelle[] = [
  { href: '/externe-anfragen', url: '/api/anfragen?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.neu), text: (n) => `${n} neue ${n === 1 ? 'Anfrage' : 'Anfragen'}`, minuten: 1, beiSeitenwechsel: true },
  { href: '/anfragen-angebote', url: '/api/anfragen/antworten?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.neu), text: (n) => `${n} neue ${n === 1 ? 'Antwort' : 'Antworten'} zu Anfragen`, minuten: 2, beiSeitenwechsel: true },
  { href: '/terminplan', url: '/api/terminplan?anzahl=1', rollen: ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'], zahl: (j) => ganz(j.offen), text: (n) => `${n} offene ${n === 1 ? 'Einladung' : 'Einladungen'} im Terminplan`, minuten: 2, beiSeitenwechsel: true },
  // Ampel: rot = seit 3 Tagen überfällig, orange = seit 1 Tag überfällig, grün = übrige offene (siehe lib/aufgaben.ts)
  { href: '/aufgaben', url: '/api/aufgaben?ampel=1', rollen: ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'], zahl: (j) => { const a = ampelAus(j); return a.rot + a.orange }, ampel: ampelAus, text: (n) => `${n} ${n === 1 ? 'Aufgabe' : 'Aufgaben'} überfällig`, minuten: 5, beiSeitenwechsel: true },
  { href: '/regiebericht', url: '/api/regieberichte?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.offen), text: (n) => `${n} ${n === 1 ? 'Regiebericht' : 'Regieberichte'} noch nicht in einer Rechnung`, minuten: 5, beiSeitenwechsel: true },
  { href: '/genehmigungen', url: '/api/genehmigungen?faellig=1', rollen: ['admin', 'disponent', 'bauleiter'], zahl: (j) => laenge(j.genehmigungen), text: (n) => `${n} ${n === 1 ? 'Genehmigung läuft' : 'Genehmigungen laufen'} bald ab oder ${n === 1 ? 'ist' : 'sind'} abgelaufen`, minuten: 15, beiSeitenwechsel: false },
  // Rechnet über alle laufenden Baustellen und Rechnungen: bewusst selten und nicht bei jedem Seitenwechsel
  { href: '/monatsabrechnung', url: '/api/monatsabrechnung?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.ohneRechnung), text: (n) => `${n} ${n === 1 ? 'Baustelle' : 'Baustellen'} mit gestelltem Gerüst und noch ohne Rechnung`, minuten: 30, beiSeitenwechsel: false },
]

export const quellenFuer = (rolle: Rolle) => ZAEHLER_QUELLEN.filter((q) => q.rollen.includes(rolle))

/** Antwort einer Schnittstelle → Zahl; alles Unklare zählt als 0 (kein Hinweis). */
export function zahlAusAntwort(q: ZaehlerQuelle, j: unknown): number {
  if (!j || typeof j !== 'object' || (j as { success?: unknown }).success !== true) return 0
  try { return q.zahl(j as Record<string, unknown>) } catch { return 0 }
}

/** Ampelzahlen (rot, orange, grün) aus einer Antwort; Unklares = 0. */
export function ampelAusAntwort(q: ZaehlerQuelle, j: unknown): { rot: number; orange: number; gruen: number } {
  const leer = { rot: 0, orange: 0, gruen: 0 }
  if (!q.ampel || !j || typeof j !== 'object' || (j as { success?: unknown }).success !== true) return leer
  try { return q.ampel(j as Record<string, unknown>) } catch { return leer }
}

/** Persönliche Freigaben, die eine Zähler-Antwort mitliefert (steuern nur, ob ein Menüpunkt erscheint). */
export function freigabenAusAntwort(q: ZaehlerQuelle, j: unknown): string[] {
  if (q.href !== '/monatsabrechnung' || !j || typeof j !== 'object') return []
  const a = j as { success?: unknown; cockpit?: unknown }
  return a.success === true && a.cockpit === true ? ['cockpit'] : []
}

/** Gewählte Zählweise der Aufgaben-Ampel im Menü: nur die eigenen (Standard) oder alle offenen (bewusst umgestellt, nur Admin/Disposition/Bauleitung). */
export const AUFGABEN_MENUE_ALLE = 'scaffold-aufgaben-menue-alle'
export const AUFGABEN_MENUE_EVENT = 'scaffold-aufgaben-menue'
export function alleAufgabenImMenue(): boolean {
  try { return typeof window !== 'undefined' && window.localStorage.getItem(AUFGABEN_MENUE_ALLE) === '1' } catch { return false }
}

export function useMenueZaehler(rolle: Rolle, pathname: string | null): { zahlen: Record<string, MenueZaehler>; freigaben: string[] } {
  const [zahlen, setZahlen] = useState<Record<string, number>>({})
  const [ampeln, setAmpeln] = useState<Record<string, { rot: number; orange: number; gruen: number }>>({})
  const [freigaben, setFreigaben] = useState<string[]>([])
  const [rweAktiv, setRweAktiv] = useState(false)
  const lade = (q: ZaehlerQuelle, lebt: () => boolean) =>
    fetch(q.href === '/aufgaben' && alleAufgabenImMenue() ? `${q.url}&scope=alle` : q.url, { cache: 'no-store' }).then((r) => r.json()).then((j) => {
      if (!lebt()) return
      setZahlen((z) => ({ ...z, [q.href]: zahlAusAntwort(q, j) }))
      if (q.ampel) setAmpeln((a) => ({ ...a, [q.href]: ampelAusAntwort(q, j) }))
      if (q.href === '/monatsabrechnung') setFreigaben(freigabenAusAntwort(q, j))
    }).catch(() => {})

  // feste Abstände je Quelle
  useEffect(() => {
    let lebt = true
    const uhren = quellenFuer(rolle).map((q) => { void lade(q, () => lebt); return setInterval(() => void lade(q, () => lebt), q.minuten * 60000) })
    return () => { lebt = false; uhren.forEach(clearInterval) }
  }, [rolle])

  // RWE-Modul: Menüpunkt nur, wenn die Instanz es freigeschaltet hat (einmal je Sitzung abfragen; Fehler = nicht sichtbar)
  useEffect(() => {
    if (rolle !== 'admin' && rolle !== 'disponent') return
    let lebt = true
    fetch('/api/rwe?aktiv=1', { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (lebt) setRweAktiv(j?.success === true && j.aktiv === true) }).catch(() => {})
    return () => { lebt = false }
  }, [rolle])

  // Zählweise der Aufgaben-Ampel umgestellt: sofort neu laden
  useEffect(() => {
    let lebt = true
    const neu = () => { for (const q of quellenFuer(rolle)) if (q.href === '/aufgaben') void lade(q, () => lebt) }
    window.addEventListener(AUFGABEN_MENUE_EVENT, neu)
    return () => { lebt = false; window.removeEventListener(AUFGABEN_MENUE_EVENT, neu) }
  }, [rolle])

  // leichte Quellen zusätzlich nach jedem Seitenwechsel (z. B. Aufgabe abgehakt → Zahl stimmt gleich wieder)
  useEffect(() => {
    let lebt = true
    for (const q of quellenFuer(rolle)) if (q.beiSeitenwechsel) void lade(q, () => lebt)
    return () => { lebt = false }
  }, [rolle, pathname])

  const aus: Record<string, MenueZaehler> = {}
  for (const q of quellenFuer(rolle)) {
    const n = zahlen[q.href] || 0, ampel = ampeln[q.href]
    if (n > 0 || (ampel && ampel.gruen > 0)) aus[q.href] = { n, text: n > 0 ? q.text(n) : 'Keine Aufgabe überfällig', ...(ampel ? { ampel } : {}) }
  }
  return { zahlen: aus, freigaben: rweAktiv ? [...freigaben, 'rwe'] : freigaben }
}
