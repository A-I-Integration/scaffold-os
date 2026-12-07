'use client'

import { useEffect, useState } from 'react'
import type { Rolle } from './nav-config'

// ============================================================
// SCAFFOLD OS – Hinweiszahlen an Menüpunkten.
// Nur echte Daten aus vorhandenen Schnittstellen. Ein Fehler oder eine fehlende Berechtigung blendet die Zahl aus;
// es wird nie eine Zahl geschätzt. Zahl 0 = kein Hinweis.
// ============================================================

export interface MenueZaehler { n: number; text: string }
export type ZaehlerQuelle = { href: string; url: string; rollen: Rolle[]; zahl: (j: Record<string, unknown>) => number; text: (n: number) => string; minuten: number; beiSeitenwechsel: boolean }

const BUERO: Rolle[] = ['admin', 'disponent']
const laenge = (v: unknown) => (Array.isArray(v) ? v.length : 0)
const ganz = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

export const ZAEHLER_QUELLEN: ZaehlerQuelle[] = [
  { href: '/externe-anfragen', url: '/api/anfragen?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.neu), text: (n) => `${n} neue ${n === 1 ? 'Anfrage' : 'Anfragen'}`, minuten: 1, beiSeitenwechsel: true },
  { href: '/aufgaben', url: '/api/aufgaben?faellig=1', rollen: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'], zahl: (j) => laenge(j.aufgaben), text: (n) => `${n} ${n === 1 ? 'Aufgabe' : 'Aufgaben'} fällig oder überfällig`, minuten: 5, beiSeitenwechsel: true },
  { href: '/regiebericht', url: '/api/regieberichte?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.offen), text: (n) => `${n} ${n === 1 ? 'Regiebericht' : 'Regieberichte'} noch nicht in einer Rechnung`, minuten: 5, beiSeitenwechsel: true },
  { href: '/kunden', url: '/api/genehmigungen?faellig=1', rollen: BUERO, zahl: (j) => laenge(j.genehmigungen), text: (n) => `${n} ${n === 1 ? 'Genehmigung läuft' : 'Genehmigungen laufen'} bald ab oder ${n === 1 ? 'ist' : 'sind'} abgelaufen`, minuten: 15, beiSeitenwechsel: false },
  // Rechnet über alle laufenden Baustellen und Rechnungen: bewusst selten und nicht bei jedem Seitenwechsel
  { href: '/monatsabrechnung', url: '/api/monatsabrechnung?anzahl=1', rollen: BUERO, zahl: (j) => ganz(j.ohneRechnung), text: (n) => `${n} ${n === 1 ? 'Baustelle' : 'Baustellen'} mit gestelltem Gerüst und noch ohne Rechnung`, minuten: 30, beiSeitenwechsel: false },
]

export const quellenFuer = (rolle: Rolle) => ZAEHLER_QUELLEN.filter((q) => q.rollen.includes(rolle))

/** Antwort einer Schnittstelle → Zahl; alles Unklare zählt als 0 (kein Hinweis). */
export function zahlAusAntwort(q: ZaehlerQuelle, j: unknown): number {
  if (!j || typeof j !== 'object' || (j as { success?: unknown }).success !== true) return 0
  try { return q.zahl(j as Record<string, unknown>) } catch { return 0 }
}

export function useMenueZaehler(rolle: Rolle, pathname: string | null): Record<string, MenueZaehler> {
  const [zahlen, setZahlen] = useState<Record<string, number>>({})
  const lade = (q: ZaehlerQuelle, lebt: () => boolean) =>
    fetch(q.url, { cache: 'no-store' }).then((r) => r.json()).then((j) => { if (lebt()) setZahlen((z) => ({ ...z, [q.href]: zahlAusAntwort(q, j) })) }).catch(() => {})

  // feste Abstände je Quelle
  useEffect(() => {
    let lebt = true
    const uhren = quellenFuer(rolle).map((q) => { void lade(q, () => lebt); return setInterval(() => void lade(q, () => lebt), q.minuten * 60000) })
    return () => { lebt = false; uhren.forEach(clearInterval) }
  }, [rolle])

  // leichte Quellen zusätzlich nach jedem Seitenwechsel (z. B. Aufgabe abgehakt → Zahl stimmt gleich wieder)
  useEffect(() => {
    let lebt = true
    for (const q of quellenFuer(rolle)) if (q.beiSeitenwechsel) void lade(q, () => lebt)
    return () => { lebt = false }
  }, [rolle, pathname])

  const aus: Record<string, MenueZaehler> = {}
  for (const q of quellenFuer(rolle)) { const n = zahlen[q.href] || 0; if (n > 0) aus[q.href] = { n, text: q.text(n) } }
  return aus
}
