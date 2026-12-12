// ============================================================
// SCAFFOLD OS – Prüfprotokoll nach der Freigabe automatisch an den Auftraggeber (reine Logik)
//
// Sobald eine Prüfung mit Freigabe gespeichert ist, geht das Protokoll-PDF per Mail an die E-Mail-Adresse des Kunden am Projekt.
// TESTMODUS ist der Standard: Solange die Umgebungsvariable PRUEFPROTOKOLL_VERSAND_LIVE nicht auf 1 steht, geht JEDE Mail
// ausschließlich an die Testadresse; der Kunde bekommt nichts. Erst mit LIVE=1 geht sie an den Kunden.
// Pro Prüf-Ereignis wird höchstens einmal gesendet (projects.data.pruefprotokollVersand[ereignisId]).
// ============================================================
import { istGueltigeEmail } from './email-verlauf'

export const PRUEFPROTOKOLL_TESTADRESSE = 'info@a-i-integration.de'

export interface FreigabeAngaben { freigegeben?: boolean; maengel_festgestellt?: boolean; maengel_behoben?: boolean }

/** Nur eine tatsächliche Freigabe löst den Versand aus; offene Mängel sperren ihn. */
export function sollProtokollSenden(d: FreigabeAngaben | null | undefined): boolean {
  if (!d || d.freigegeben !== true) return false
  return !(d.maengel_festgestellt && !d.maengel_behoben)
}

export interface Empfaenger { to: string; test: boolean; kundenEmail: string | null }
/** Live nur bei live=true UND gültiger Kunden-Adresse; sonst Testadresse (live ohne Kunden-Adresse: kein Versand, to = ''). */
export function waehleEmpfaenger(kundenEmail: string | null | undefined, live: boolean): Empfaenger {
  const k = String(kundenEmail ?? '').trim()
  const gueltig = istGueltigeEmail(k) ? k : null
  if (!live) return { to: PRUEFPROTOKOLL_TESTADRESSE, test: true, kundenEmail: gueltig }
  return { to: gueltig ?? '', test: false, kundenEmail: gueltig }
}

export const istLive = (wert: string | undefined): boolean => String(wert ?? '').trim() === '1'

const de = (iso?: string | null) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : '')

export function baueProtokollMail(o: { projekt: string; adresse?: string | null; pruefdatum?: string | null; naechstePruefung?: string | null; firma?: string | null; empfaenger: Empfaenger }): { betreff: string; text: string } {
  const objekt = [o.projekt, o.adresse].filter(Boolean).join(', ')
  const datum = de(o.pruefdatum)
  const zeilen = [
    'Guten Tag,',
    '',
    `das Gerüst am Objekt ${objekt} wurde geprüft und freigegeben${datum ? ` (Prüfung vom ${datum})` : ''}. Das Prüfprotokoll finden Sie im Anhang.`,
    ...(de(o.naechstePruefung) ? ['', `Die nächste Prüfung ist für den ${de(o.naechstePruefung)} vorgesehen.`] : []),
    '',
    'Bei Fragen melden Sie sich gern.',
    '',
    'Mit freundlichen Grüßen',
    o.firma || 'Ihr Gerüstbauer',
  ]
  const betreff = `Prüfprotokoll Gerüst – ${objekt}`.slice(0, 200)
  if (!o.empfaenger.test) return { betreff, text: zeilen.join('\n') }
  const kopf = [`TESTMODUS: Diese Mail ging nur an ${o.empfaenger.to}.`, o.empfaenger.kundenEmail ? `Im Echtbetrieb ginge sie an: ${o.empfaenger.kundenEmail}` : 'Beim Kunden ist keine gültige E-Mail-Adresse hinterlegt – im Echtbetrieb würde nichts gesendet.', '', '---', '']
  return { betreff: `[TEST] ${betreff}`.slice(0, 200), text: [...kopf, ...zeilen].join('\n') }
}

export interface VersandVermerk { am: string; an: string; test: boolean }
export function schonVersendet(projektData: unknown, ereignisId: string): boolean {
  const v = projektData && typeof projektData === 'object' ? (projektData as Record<string, unknown>).pruefprotokollVersand : null
  return !!v && typeof v === 'object' && !Array.isArray(v) && typeof (v as Record<string, unknown>)[ereignisId] === 'object' && (v as Record<string, unknown>)[ereignisId] !== null
}
export function mitVersandVermerk(projektData: unknown, ereignisId: string, vermerk: VersandVermerk): Record<string, unknown> {
  const d = projektData && typeof projektData === 'object' && !Array.isArray(projektData) ? (projektData as Record<string, unknown>) : {}
  const alt = d.pruefprotokollVersand && typeof d.pruefprotokollVersand === 'object' && !Array.isArray(d.pruefprotokollVersand) ? (d.pruefprotokollVersand as Record<string, unknown>) : {}
  return { ...d, pruefprotokollVersand: { ...alt, [ereignisId]: vermerk } }
}
