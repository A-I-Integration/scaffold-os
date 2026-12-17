// ============================================================
// SCAFFOLD OS – Vermittler (Architekt, Behörde, Planer …): Prüfung und Bezeichnungen
// Der Vermittler fragt an, der Kunde (Bauherr) bekommt das Angebot. Der Vermittler ist ein eigener Stamm und
// wird bei jeder Anfrage nur ausgewählt, nicht neu getippt.
// ============================================================

export const VERMITTLER_ARTEN = ['architekt', 'behoerde', 'planer', 'generalunternehmer', 'sonstige'] as const
export type VermittlerArt = (typeof VERMITTLER_ARTEN)[number]

export const VERMITTLER_ART_LABEL: Record<VermittlerArt, string> = {
  architekt: 'Architekt',
  behoerde: 'Behörde',
  planer: 'Planer / Ingenieurbüro',
  generalunternehmer: 'Generalunternehmer',
  sonstige: 'Sonstige',
}

export interface VermittlerEingabe {
  art?: unknown; name?: unknown; ansprechpartner?: unknown; email?: unknown; phone?: unknown
  street?: unknown; zip?: unknown; city?: unknown; notiz?: unknown
}

export interface VermittlerZeile {
  art: VermittlerArt; name: string; ansprechpartner: string | null; email: string | null; phone: string | null
  street: string | null; zip: string | null; city: string | null; notiz: string | null
}

export interface Vermittler extends VermittlerZeile { id: string; is_active?: boolean }

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/

const text = (v: unknown, max: number): string | null => {
  const t = String(v ?? '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max)
  return t || null
}

/** Prüft eine Eingabe und macht daraus eine Zeile für die Tabelle. Fehler als ein deutscher Satz. */
export function pruefeVermittler(e: VermittlerEingabe): { ok: true; zeile: VermittlerZeile } | { ok: false; fehler: string } {
  const art = (VERMITTLER_ARTEN as readonly string[]).includes(String(e.art)) ? (e.art as VermittlerArt) : null
  if (!art) return { ok: false, fehler: 'Bitte die Art wählen (Architekt, Behörde, …).' }
  const name = text(e.name, 200)
  if (!name) return { ok: false, fehler: 'Bitte einen Namen eintragen (Büro oder Behörde).' }
  const email = text(e.email, 200)
  if (email && !EMAIL.test(email)) return { ok: false, fehler: 'Die E-Mail-Adresse ist ungültig.' }
  return {
    ok: true,
    zeile: {
      art, name, ansprechpartner: text(e.ansprechpartner, 200), email, phone: text(e.phone, 60),
      street: text(e.street, 200), zip: text(e.zip, 12), city: text(e.city, 100), notiz: text(e.notiz, 1000),
    },
  }
}

/** Kurzbeschreibung für Listen: „Name (Architekt)“. */
export const vermittlerLabel = (v: Pick<Vermittler, 'name' | 'art'>): string => `${v.name} (${VERMITTLER_ART_LABEL[v.art] ?? 'Sonstige'})`
