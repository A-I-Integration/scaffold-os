// ============================================================
// lib/calculations/geruest-hersteller.ts
// SCAFFOLD OS – Auswahl "erst Hersteller, dann System" im Aufmaß (Schritt 3)
// ============================================================
// Gruppiert die Gerüstsysteme (geruest-systeme.ts) und die Katalog-Serien
// (lib/data/katalog-serien.ts) nach Hersteller. Es ist nichts fest verdrahtet:
// jeder Hersteller aus den beiden Listen taucht automatisch auf, neue
// Systeme erscheinen ohne Änderung hier.
// ============================================================

import { GERUEST_SYSTEME, findeSystem } from '@/lib/calculations/geruest-systeme'
import { angeboteneKatalogSerien, findeKatalogSerie } from '@/lib/data/katalog-serien'

export interface HerstellerSystem {
  /** Kennung, die im Aufmaß als Gerüstsystem gespeichert wird (bei Katalog-Serien "katalog:…") */
  id: string
  /** Nur der Systemname, ohne Herstellernamen */
  name: string
  bauart: 'modul' | 'rahmen'
  ausKatalog: boolean
}

export interface HerstellerGruppe {
  /** Kleingeschrieben, damit "RUX" und "Rux" derselbe Hersteller sind */
  schluessel: string
  /** Anzeigename (erste Schreibweise, die vorkommt) */
  name: string
  systeme: HerstellerSystem[]
}

export const herstellerSchluessel = (hersteller: string): string => hersteller.trim().toLowerCase()

/** Reihenfolge der Hersteller: MJ Gerüst und Layher zuerst, die übrigen wie in der Systemliste. */
const VORAN = ['mj gerüst', 'layher']

export function herstellerGruppen(): HerstellerGruppe[] {
  const gruppen = new Map<string, HerstellerGruppe>()
  const gruppe = (hersteller: string): HerstellerGruppe => {
    const key = herstellerSchluessel(hersteller)
    let g = gruppen.get(key)
    if (!g) {
      g = { schluessel: key, name: hersteller.trim(), systeme: [] }
      gruppen.set(key, g)
    }
    return g
  }
  for (const s of GERUEST_SYSTEME) {
    gruppe(s.hersteller).systeme.push({ id: s.id, name: s.systemName, bauart: s.bauart === 'rahmen' ? 'rahmen' : 'modul', ausKatalog: false })
  }
  for (const k of angeboteneKatalogSerien()) {
    gruppe(k.hersteller).systeme.push({ id: k.id, name: k.name, bauart: k.bauart, ausKatalog: true })
  }
  const alle = [...gruppen.values()]
  const rang = (g: HerstellerGruppe) => {
    const i = VORAN.indexOf(g.schluessel)
    return i === -1 ? VORAN.length : i
  }
  // stabile Sortierung: nur die vorderen Hersteller werden nach vorn gezogen
  return alle
    .map((g, i) => ({ g, i }))
    .sort((a, b) => rang(a.g) - rang(b.g) || a.i - b.i)
    .map((x) => x.g)
}

/** Hersteller-Schlüssel zu einer gespeicherten Systemkennung (auch für ältere Projekte), sonst null. */
export function herstellerSchluesselVonSystem(systemId: string | undefined): string | null {
  const s = findeSystem(systemId)
  if (s) return herstellerSchluessel(s.hersteller)
  const k = findeKatalogSerie(systemId)
  return k ? herstellerSchluessel(k.hersteller) : null
}
