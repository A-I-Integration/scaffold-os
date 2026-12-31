// ============================================================
// SCAFFOLD OS – Auswertung der Absagegründe (reine Logik, ohne Datenbank)
//
// Grundlage sind die Anfragen mit Vermerk „nicht beauftragt“ (projects.data.nichtBeauftragt).
// Ausgewertet wird nach Grund, Kunde und Volumen (Angebotssumme netto) sowie nach Jahr der Ablage.
// Dazu die Objektart (Wohnbau, Gewerbe …), falls am Projekt eingetragen; sonst „nicht angegeben“.
// ============================================================
import type { NbGrund } from '@/lib/nicht-beauftragt'
import { objektartText } from '@/lib/objektart'

export interface AbsageZeile {
  kunde: string
  /** Ansprechpartner beim Kunden (Aufmaß Schritt 1), falls eingetragen */
  ansprechpartner?: string
  angebotNetto: number
  /** Schlüssel aus lib/objektart.ts; leer/fehlend = nicht angegeben */
  objektart?: string
  nichtBeauftragt?: { grund: NbGrund; text: string; am: string; preisabstandProzent?: number } | null
}

export interface AbsageGruppe { schluessel: string; anzahl: number; summeNetto: number }
export interface AbsageAuswertung {
  jahr: string | null
  anzahl: number
  summeNetto: number
  nachGrund: AbsageGruppe[]
  nachKunde: AbsageGruppe[]
  nachAnsprechpartner: AbsageGruppe[]
  nachVolumen: AbsageGruppe[]
  nachObjektart: AbsageGruppe[]
  /** Mittlerer Preisabstand in Prozent, nur über Absagen mit eingetragenem Abstand; null = keine Angabe vorhanden */
  preisabstandMittel: number | null
  preisabstandAnzahl: number
}

export const VOLUMEN_KLASSEN = [
  { name: 'ohne Angebotssumme', max: 0 },
  { name: 'bis 10.000 €', max: 10_000 },
  { name: '10.000 bis 50.000 €', max: 50_000 },
  { name: '50.000 bis 100.000 €', max: 100_000 },
  { name: 'über 100.000 €', max: Infinity },
] as const

export function volumenKlasse(netto: number): string {
  if (!Number.isFinite(netto) || netto <= 0) return VOLUMEN_KLASSEN[0].name
  for (const k of VOLUMEN_KLASSEN.slice(1)) if (netto <= k.max) return k.name
  return VOLUMEN_KLASSEN[VOLUMEN_KLASSEN.length - 1].name
}

const gruppiere = (liste: { schluessel: string; netto: number }[], reihenfolge?: string[]): AbsageGruppe[] => {
  const m = new Map<string, AbsageGruppe>()
  for (const e of liste) {
    const g = m.get(e.schluessel) ?? { schluessel: e.schluessel, anzahl: 0, summeNetto: 0 }
    g.anzahl += 1; g.summeNetto = Math.round((g.summeNetto + e.netto) * 100) / 100
    m.set(e.schluessel, g)
  }
  const aus = [...m.values()]
  if (reihenfolge) return aus.sort((a, b) => reihenfolge.indexOf(a.schluessel) - reihenfolge.indexOf(b.schluessel))
  return aus.sort((a, b) => b.anzahl - a.anzahl || b.summeNetto - a.summeNetto || a.schluessel.localeCompare(b.schluessel, 'de'))
}

/** Jahre der Ablage (neueste zuerst), aus dem Datum „am“ */
export function absageJahre(zeilen: AbsageZeile[]): string[] {
  const j = new Set<string>()
  for (const z of zeilen) { const a = z.nichtBeauftragt?.am; if (a && /^\d{4}/.test(a)) j.add(a.slice(0, 4)) }
  return [...j].sort().reverse()
}

export function wertAbsagenAus(zeilen: AbsageZeile[], jahr: string | null = null): AbsageAuswertung {
  const relevant = zeilen.filter((z) => z.nichtBeauftragt && (!jahr || (z.nichtBeauftragt.am || '').startsWith(jahr)))
  const netto = (z: AbsageZeile) => (Number.isFinite(z.angebotNetto) && z.angebotNetto > 0 ? z.angebotNetto : 0)
  const abst = relevant.map((z) => z.nichtBeauftragt!.preisabstandProzent).filter((p): p is number => typeof p === 'number' && Number.isFinite(p))
  return {
    jahr,
    anzahl: relevant.length,
    summeNetto: Math.round(relevant.reduce((s, z) => s + netto(z), 0) * 100) / 100,
    nachGrund: gruppiere(relevant.map((z) => ({ schluessel: z.nichtBeauftragt!.text || 'ohne Angabe', netto: netto(z) }))),
    nachKunde: gruppiere(relevant.map((z) => ({ schluessel: (z.kunde || '').trim() || 'ohne Kunde', netto: netto(z) }))),
    nachAnsprechpartner: gruppiere(relevant.map((z) => ({ schluessel: (z.ansprechpartner || '').trim() || 'nicht angegeben', netto: netto(z) }))),
    nachObjektart: gruppiere(relevant.map((z) => ({ schluessel: objektartText(z.objektart) || 'nicht angegeben', netto: netto(z) }))),
    nachVolumen: gruppiere(relevant.map((z) => ({ schluessel: volumenKlasse(z.angebotNetto), netto: netto(z) })), VOLUMEN_KLASSEN.map((k) => k.name)),
    preisabstandMittel: abst.length ? Math.round((abst.reduce((s, p) => s + p, 0) / abst.length) * 10) / 10 : null,
    preisabstandAnzahl: abst.length,
  }
}
