import { zahlAusEingabeStreng } from '@/lib/zahl-eingabe'
import type { VermietungPosition } from '@/lib/materialvermietung'

// ============================================================
// SCAFFOLD OS – Mietpreisliste (Fahrgerüste nach Standhöhe, Staffelpreise nach Miettagen, Anlieferung nach Entfernung)
//
// Ein Eintrag der Liste ist ein Gerüst mit Standhöhe (art "geruest") oder eine Anlieferungszone (art "anlieferung").
// Die Staffel nennt je Mietdauer den Tagespreis netto: „ab 1 / 5 / 15 / 30 Miettage“. Es gilt die höchste Stufe, die die gesamte
// Mietdauer erreicht, und dieser Tagespreis gilt für alle Miettage (Annahme: so liest sich die Preisliste, bitte im Betrieb bestätigen).
// Ohne festes Mietende ist die Mietdauer offen; dann steht die erste Stufe („ab 1 Miettag“) im Angebot.
// ============================================================

export type PreislisteArt = 'geruest' | 'anlieferung'
export interface Staffelstufe { ab: number; preis: number }
export interface PreislisteEintrag { id?: string; art: PreislisteArt; gruppe: string; bezeichnung: string; staffel: Staffelstufe[]; sortierung?: number }

/** Stufen aufsteigend sortieren, ungültige verwerfen. */
export function bereinigeStaffel(roh: unknown): Staffelstufe[] {
  if (!Array.isArray(roh)) return []
  return roh
    .map((s) => ({ ab: Math.round(Number((s as Staffelstufe)?.ab)), preis: Math.round(Number((s as Staffelstufe)?.preis) * 100) / 100 }))
    .filter((s) => Number.isFinite(s.ab) && s.ab >= 1 && s.ab <= 3650 && Number.isFinite(s.preis) && s.preis >= 0)
    .sort((a, b) => a.ab - b.ab)
    .filter((s, i, l) => i === 0 || s.ab !== l[i - 1].ab)
}

/** Stufe, die bei dieser Mietdauer gilt (null = Mietende offen → erste Stufe). */
export function staffelStufe(staffel: Staffelstufe[], tage: number | null): Staffelstufe | null {
  const s = bereinigeStaffel(staffel)
  if (s.length === 0) return null
  if (tage === null || tage < 1) return s[0]
  let treffer = s[0]
  for (const st of s) if (tage >= st.ab) treffer = st
  return treffer
}

/** Position für die Materialvermietung. Gerüste: Preis je Tag nach Staffel, Anlieferung: Pauschale. */
export function positionAusPreisliste(e: PreislisteEintrag, tage: number | null): VermietungPosition | null {
  const stufe = staffelStufe(e.staffel, tage)
  if (!stufe) return null
  if (e.art === 'anlieferung') {
    return { kategorie: 'fremd', inventory_id: '', sku: '', bezeichnung: `Anlieferung ${e.bezeichnung} (Hin- und Rückfahrt)`, einheit: 'Pausch.', menge: 1, preismodell: 'pauschale', einzelpreis: stufe.preis }
  }
  const staffelText = e.staffel.length > 1 ? ` (Staffelpreis ab ${stufe.ab} Miettag${stufe.ab === 1 ? '' : 'en'})` : ''
  return { kategorie: 'fremd', inventory_id: '', sku: '', bezeichnung: `${e.gruppe}, Standhöhe ${e.bezeichnung}${staffelText}`.trim(), einheit: 'Stk.', menge: 1, preismodell: 'tag', einzelpreis: stufe.preis }
}

export type PreislisteErgebnis = { ok: true; eintrag: Omit<PreislisteEintrag, 'id'> } | { ok: false; fehler: string }

/** Eintrag aus der Eingabe prüfen. Preise dürfen mit Komma geschrieben werden. */
export function pruefePreislisteEintrag(b: { art?: unknown; gruppe?: unknown; bezeichnung?: unknown; staffel?: unknown; sortierung?: unknown }): PreislisteErgebnis {
  const art: PreislisteArt | null = b.art === 'geruest' || b.art === 'anlieferung' ? b.art : null
  if (!art) return { ok: false, fehler: 'Bitte angeben, ob es ein Gerüst oder eine Anlieferung ist.' }
  const gruppe = String(b.gruppe ?? '').trim().slice(0, 120)
  const bezeichnung = String(b.bezeichnung ?? '').trim().slice(0, 120)
  if (art === 'geruest' && !gruppe) return { ok: false, fehler: 'Bitte das Gerüst benennen (z. B. Uni Breit P2).' }
  if (!bezeichnung) return { ok: false, fehler: art === 'geruest' ? 'Bitte die Standhöhe eintragen (z. B. max. 4,35 m).' : 'Bitte die Zone eintragen (z. B. bis 10 km).' }
  const roh = Array.isArray(b.staffel) ? b.staffel : []
  const stufen = roh.map((s) => ({ ab: Number((s as Staffelstufe)?.ab), preis: typeof (s as Staffelstufe)?.preis === 'string' ? zahlAusEingabeStreng((s as Staffelstufe).preis) : Number((s as Staffelstufe)?.preis) }))
  if (stufen.some((s) => !Number.isFinite(s.ab) || s.ab < 1 || !Number.isFinite(s.preis) || s.preis < 0)) return { ok: false, fehler: 'Die Staffelstufen sind ungültig: Miettage ab 1 und ein Preis ab 0 €.' }
  const staffel = bereinigeStaffel(stufen)
  if (staffel.length === 0) return { ok: false, fehler: 'Bitte mindestens einen Preis eintragen.' }
  if (art === 'anlieferung' && staffel.length > 1) return { ok: false, fehler: 'Die Anlieferung hat einen Pauschalpreis, keine Staffel.' }
  const sortierung = Number.isFinite(Number(b.sortierung)) ? Math.round(Number(b.sortierung)) : 0
  return { ok: true, eintrag: { art, gruppe: art === 'anlieferung' ? 'Anlieferung' : gruppe, bezeichnung, staffel, sortierung } }
}
