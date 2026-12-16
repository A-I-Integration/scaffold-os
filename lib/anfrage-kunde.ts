// Neue Anfrage mit neuem Kunden: erst die Daten der Firma, darunter der Ansprechpartner (wird als Hauptkontakt angelegt).
import type { KontaktEntwurf } from '@/lib/kunden-kontakte'

export interface FirmaEingabe { name: string; email: string; phone: string; street?: string; zip?: string; city?: string; privat?: boolean }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface NeuerKundeDaten {
  kunde: { name: string; contact_person: string | null; email: string | null; phone: string | null; street: string | null; zip: string | null; city: string | null; kundentyp: 'gewerblich' | 'privat' }
  /** Ansprechpartner, der als Hauptkontakt beim Kunden angelegt wird (null, wenn nichts eingetragen wurde). */
  kontakt: KontaktEntwurf | null
}

/**
 * Prüft Firma und Ansprechpartner. Ist bei der Firma keine E-Mail oder Telefonnummer eingetragen, werden die des
 * Ansprechpartners auch beim Kunden hinterlegt, damit der Versand von Angeboten und Rechnungen wie bisher funktioniert.
 */
export function neuerKundeDaten(firma: FirmaEingabe, ap: KontaktEntwurf): { fehler: string } | NeuerKundeDaten {
  const name = firma.name.trim()
  if (!name) return { fehler: 'Bitte Name oder Firma des Kunden eintragen.' }
  const plz = (firma.zip ?? '').trim()
  if (plz && !/^[0-9A-Za-z\- ]{3,10}$/.test(plz)) return { fehler: 'Die Postleitzahl der Firma ist ungültig.' }
  const fEmail = firma.email.trim()
  if (fEmail && !EMAIL.test(fEmail)) return { fehler: 'Die E-Mail-Adresse der Firma ist ungültig.' }
  const t: KontaktEntwurf = { anrede: ap.anrede.trim(), name: ap.name.trim(), bezeichnung: ap.bezeichnung.trim(), email: ap.email.trim(), phone: ap.phone.trim(), mobil: ap.mobil.trim(), notiz: ap.notiz.trim() }
  const hatAngaben = Object.values(t).some(Boolean)
  if (hatAngaben && !t.name) return { fehler: 'Bitte beim Ansprechpartner den Namen eintragen.' }
  if (t.email && !EMAIL.test(t.email)) return { fehler: `Die E-Mail-Adresse von ${t.name} ist ungültig.` }
  return {
    kunde: { name, contact_person: t.name || null, email: fEmail || t.email || null, phone: firma.phone.trim() || t.phone || null, street: (firma.street ?? '').trim() || null, zip: (firma.zip ?? '').trim() || null, city: (firma.city ?? '').trim() || null, kundentyp: firma.privat ? 'privat' : 'gewerblich' },
    kontakt: hatAngaben ? t : null,
  }
}
