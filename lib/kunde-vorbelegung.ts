// ============================================================
// SCAFFOLD OS – Aufmaß Schritt 1: Ansprechpartner aus dem Kundenstamm vorbelegen
//
// Gewählter Kunde → Ansprechpartner (Name, Telefon, E-Mail) aus der Kundenakte.
// Nur LEERE Felder werden gefüllt, bereits Eingetragenes wird nie überschrieben.
// Die Adresse gehört NICHT dazu: die Stammadresse ist nicht die Baustelle.
// ============================================================
import { ansprechpartnerFuer, type KontaktKurz, type Vorgangsart } from '@/lib/kunden-zustaendigkeit'

export interface KundeKontakt {
  contact_person?: string | null
  phone?: string | null
  email?: string | null
}

export interface AnsprechpartnerFelder {
  ansprechpartnerName: string
  ansprechpartnerTelefon: string
  ansprechpartnerEmail: string
}

const t = (s: unknown): string => (typeof s === 'string' ? s.trim() : '')

export function ansprechpartnerAusKunde<T extends AnsprechpartnerFelder>(form: T, kunde: KundeKontakt): T {
  return {
    ...form,
    ansprechpartnerName: form.ansprechpartnerName.trim() ? form.ansprechpartnerName : t(kunde.contact_person),
    ansprechpartnerTelefon: form.ansprechpartnerTelefon.trim() ? form.ansprechpartnerTelefon : t(kunde.phone),
    ansprechpartnerEmail: form.ansprechpartnerEmail.trim() ? form.ansprechpartnerEmail : t(kunde.email),
  }
}

export interface KontaktMitNummer extends KontaktKurz { phone?: string | null; mobil?: string | null }

/**
 * Ist bei einem Ansprechpartner des Kunden ausdrücklich eine Vorgangsart (z. B. „Baustelle“) hinterlegt, tritt er an die Stelle des
 * Kunden-Ansprechpartners: Felder, die leer sind oder noch genau den Kundenwert tragen, bekommen seine Daten. Selbst Eingetragenes
 * bleibt unangetastet. Ohne ausdrücklich Zuständigen ändert sich nichts.
 */
export function ansprechpartnerAusZustaendigem<T extends AnsprechpartnerFelder>(form: T, kontakte: ReadonlyArray<KontaktMitNummer>, kunde: KundeKontakt, art: Vorgangsart = 'baustelle'): T {
  const v = ansprechpartnerFuer(kontakte, art)
  if (!v || v.grund !== 'zustaendig') return form
  const k = v.kontakt
  const neu = { name: t(k.name), telefon: t(k.phone) || t(k.mobil), email: t(k.email) }
  const ersetze = (aktuell: string, kundenwert: unknown, wert: string) => (wert && (!aktuell.trim() || aktuell.trim() === t(kundenwert)) ? wert : aktuell)
  return {
    ...form,
    ansprechpartnerName: ersetze(form.ansprechpartnerName, kunde.contact_person, neu.name),
    ansprechpartnerTelefon: ersetze(form.ansprechpartnerTelefon, kunde.phone, neu.telefon),
    ansprechpartnerEmail: ersetze(form.ansprechpartnerEmail, kunde.email, neu.email),
  }
}
