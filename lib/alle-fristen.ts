import { tageBis } from '@/lib/miete'

// ============================================================
// SCAFFOLD OS – „Alle Fristen“: ein Reiter mit allem, woran man denken muss
// Führt Fristen aus Prüfungen (Fahrzeuge, Geräte, Mitarbeiter, Betrieb, Material), Mitarbeiter-Papieren
// (Ausweis, Führerschein, Lehrgänge, Untersuchungen …) und Firmendokumenten in einer Liste zusammen.
// Reine Logik ohne Datenzugriff; Sortierung: überfällig zuerst, dann nach Datum.
// ============================================================

export type FristGruppe = 'ueberfaellig' | 'monat' | 'spaeter'
export interface AlleFristenEintrag { schluessel: string; bereich: string; wer: string; was: string; faellig: string; tage: number; gruppe: FristGruppe }

export interface QuelleFrist { id: string; fahrzeug_id: string; art: string; bezeichnung: string; faellig_am: string }
export interface QuelleObjekt { id: string; kennzeichen: string; bezeichnung: string; kategorie?: string; aktiv: boolean }
export interface QuelleMaDok { id: string; bezeichnung: string; gueltig_bis: string | null; mitarbeiter?: string }
export interface QuelleStammFrist { schluessel: string; mitarbeiter: string; was: string; gueltig_bis: string }
export interface QuelleFirmenDok { id: string; bezeichnung: string; gueltig_bis: string | null }

export const BEREICH_LABEL: Record<string, string> = { fahrzeug: 'Fahrzeuge', geraet: 'Geräte & Maschinen', mitarbeiter: 'Mitarbeiter', betrieb: 'Betrieb & Verträge', material: 'Gerüstmaterial' }
const MIT_BEZEICHNUNG = ['sonstiges', 'wartung', 'zertifikat', 'versicherung', 'vertrag']

export function gruppeVon(tage: number): FristGruppe { return tage < 0 ? 'ueberfaellig' : tage <= 30 ? 'monat' : 'spaeter' }

export function baueAlleFristen(
  q: { objekte: QuelleObjekt[]; fristen: QuelleFrist[]; fristArtLabel: Record<string, string>; maDokumente?: QuelleMaDok[]; stammFristen?: QuelleStammFrist[]; firmenDokumente?: QuelleFirmenDok[] },
  heute: string,
): AlleFristenEintrag[] {
  const liste: Omit<AlleFristenEintrag, 'tage' | 'gruppe'>[] = []
  const obj = new Map(q.objekte.filter((o) => o.aktiv).map((o) => [o.id, o]))
  for (const f of q.fristen) {
    const o = obj.get(f.fahrzeug_id)
    if (!o) continue
    const art = q.fristArtLabel[f.art] || f.art
    liste.push({ schluessel: `frist:${f.id}`, bereich: BEREICH_LABEL[o.kategorie || 'fahrzeug'] || 'Sonstiges', wer: o.bezeichnung ? `${o.kennzeichen} (${o.bezeichnung})` : o.kennzeichen, was: MIT_BEZEICHNUNG.includes(f.art) && f.bezeichnung ? `${art}: ${f.bezeichnung}` : art, faellig: f.faellig_am })
  }
  for (const d of q.maDokumente || []) if (d.gueltig_bis) liste.push({ schluessel: `madok:${d.id}`, bereich: 'Mitarbeiter-Papiere', wer: d.mitarbeiter || '–', was: d.bezeichnung, faellig: d.gueltig_bis })
  for (const s of q.stammFristen || []) liste.push({ schluessel: `stamm:${s.schluessel}`, bereich: 'Mitarbeiter-Papiere', wer: s.mitarbeiter, was: s.was, faellig: s.gueltig_bis })
  for (const d of q.firmenDokumente || []) if (d.gueltig_bis) liste.push({ schluessel: `firma:${d.id}`, bereich: 'Firmendokumente', wer: 'Firma', was: d.bezeichnung, faellig: d.gueltig_bis })
  return liste
    .map((e) => { const tage = tageBis(e.faellig, heute); return { ...e, tage, gruppe: gruppeVon(tage) } })
    .sort((a, b) => a.faellig.localeCompare(b.faellig) || a.wer.localeCompare(b.wer, 'de'))
}
