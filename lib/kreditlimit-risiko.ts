// ============================================================
// SCAFFOLD OS – beauftragte, noch nicht abgerechnete Leistungen eines Kunden (reine Logik)
//
// Das Kreditlimit soll nicht nur gestellte, unbezahlte Rechnungen zählen, sondern auch Aufträge,
// die schon laufen oder beauftragt sind und noch nicht abgerechnet wurden.
//
// • Beauftragt = Projekt mit Angebotsstatus „angenommen“ (gleiche Regel wie der Stand-Filter beim Kunden,
//   lib/kunden-projektfilter.ts; ein Vermerk „nicht beauftragt“ hat Vorrang).
// • Angebotswert = Endpreis netto des Angebots (kommt von außen, damit hier keine Angebotsrechnung doppelt steht).
// • Abgerechnet = Summe der Nettobeträge aller nicht stornierten Belege des Projekts (Gutschriften sind negativ und mindern).
// • Rest = Angebotswert − abgerechnet, nie unter 0. Rechnungen über den Angebotswert hinaus (Nachträge) erzeugen keinen Minus-Rest.
// Alle Beträge dieser Datei sind NETTO. Die offene Forderung (lib/forderung.ts) ist brutto; der Hinweis nennt beides getrennt.
// ============================================================
import { standGruppe } from './kunden-projektfilter'

export interface RisikoProjekt { id: string; name?: string | null; data?: unknown }
export interface RisikoRechnung { project_id?: string | null; status: string; net_amount?: number | string | null }
export interface BeauftragtOffen { projektId: string; name: string; angebotNetto: number; abgerechnetNetto: number; restNetto: number }
export interface BeauftragtErgebnis {
  summeNetto: number
  posten: BeauftragtOffen[]
  /** beauftragte Projekte ohne berechneten Angebotswert (zählen mit 0, der Hinweis weist darauf hin) */
  ohneWert: number
}

const runde2 = (n: number) => Math.round(n * 100) / 100
const zahl = (x: unknown) => { const n = Number(x); return Number.isFinite(n) ? n : 0 }

export function beauftragtNichtAbgerechnet(
  projekte: RisikoProjekt[],
  rechnungen: RisikoRechnung[],
  angebotNetto: (data: unknown) => number,
): BeauftragtErgebnis {
  const posten: BeauftragtOffen[] = []
  let ohneWert = 0
  for (const p of projekte) {
    if (standGruppe(p.data) !== 'beauftragt') continue
    const angebot = runde2(Math.max(0, zahl(angebotNetto(p.data))))
    if (angebot <= 0) { ohneWert++; continue }
    const abgerechnet = runde2(rechnungen.filter((r) => r.project_id === p.id && r.status !== 'storniert').reduce((s, r) => s + zahl(r.net_amount), 0))
    const rest = runde2(Math.max(0, angebot - abgerechnet))
    if (rest > 0) posten.push({ projektId: p.id, name: (p.name ?? '').trim() || 'Baustelle', angebotNetto: angebot, abgerechnetNetto: abgerechnet, restNetto: rest })
  }
  return { summeNetto: runde2(posten.reduce((s, x) => s + x.restNetto, 0)), posten, ohneWert }
}
