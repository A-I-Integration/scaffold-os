// ============================================================
// SCAFFOLD OS – Versand-Zuordnung: welches Postfach sendet was? (reine Logik)
//
// Ein Betrieb kann mehrere gemeinsame Postfächer verbinden (info@, rechnungseingang@ …). Hier wird festgelegt,
// von welchem davon Rechnungen und Mahnungen, Angebote und alles andere verschickt werden.
// Gespeichert in company_settings.mail_absender als { rechnung?: Konto-ID, angebot?: Konto-ID, sonstiges?: Konto-ID }.
// Ohne Zuordnung („Automatisch“) gilt der bisherige Weg: das zuerst verbundene Microsoft-Postfach, sonst der Systemversand.
// Zugeordnet werden nur gemeinsame Postfächer – ein persönliches Postfach sendet nie für andere.
// ============================================================

export const ZWECKE = [
  { id: 'rechnung', name: 'Rechnungen und Mahnungen' },
  { id: 'angebot', name: 'Angebote' },
  { id: 'sonstiges', name: 'Alles andere', hinweis: 'Regieberichte, Nachrichten an Kunden, Lohnabrechnungen' },
] as const
export type Zweck = typeof ZWECKE[number]['id']
export type Zuordnung = Partial<Record<Zweck, string>>

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
export const istZweck = (v: unknown): v is Zweck => ZWECKE.some((z) => z.id === v)

/** Gespeicherte Zuordnung lesen; Unbekanntes und Beschädigtes fällt weg. */
export function leseZuordnung(roh: unknown): Zuordnung {
  const aus: Zuordnung = {}
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) return aus
  for (const z of ZWECKE) { const v = (roh as Record<string, unknown>)[z.id]; if (typeof v === 'string' && UUID.test(v)) aus[z.id] = v }
  return aus
}

export interface AbsenderKonto { id: string; email_address: string; bezeichnung?: string | null; provider?: string | null; employee_id?: string | null; ms_refresh_token?: string | null; smtp_host?: string | null; encrypted_password?: string | null }
/** Kann über dieses Postfach gesendet werden? Microsoft braucht die Anmeldung, IMAP/SMTP den Versandserver mit Passwort. */
export function sendefaehig(k: AbsenderKonto): boolean {
  if (k.employee_id) return false
  return (k.provider || 'imap') === 'microsoft' ? !!k.ms_refresh_token : !!k.smtp_host && !!k.encrypted_password
}
export const kontoName = (k: Pick<AbsenderKonto, 'email_address' | 'bezeichnung'>) => (k.bezeichnung && k.bezeichnung !== k.email_address ? `${k.bezeichnung} (${k.email_address})` : k.email_address)

/** Eingabe aus dem Formular prüfen: je Zweck eine Konto-ID oder leer (= Automatisch); nur vorhandene, sendefähige gemeinsame Postfächer. */
export function pruefeZuordnung(eingabe: unknown, konten: AbsenderKonto[]): { ok: true; zuordnung: Zuordnung } | { ok: false; fehler: string } {
  const e = eingabe && typeof eingabe === 'object' && !Array.isArray(eingabe) ? (eingabe as Record<string, unknown>) : {}
  const aus: Zuordnung = {}
  for (const z of ZWECKE) {
    const v = e[z.id]
    if (v === undefined || v === null || v === '') continue
    const konto = typeof v === 'string' ? konten.find((k) => k.id === v) : undefined
    if (!konto) return { ok: false, fehler: `Das gewählte Postfach für „${z.name}“ gibt es nicht mehr.` }
    if (!sendefaehig(konto)) return { ok: false, fehler: `Über ${konto.email_address} kann nicht gesendet werden. Bitte das Postfach neu verbinden.` }
    aus[z.id] = konto.id
  }
  return { ok: true, zuordnung: aus }
}

/** Welches Postfach sendet für diesen Zweck? null = Automatisch (bisheriger Weg). Ein zugeordnetes, aber entferntes Postfach zählt als Automatisch. */
export function waehleKonto<T extends AbsenderKonto>(zuordnung: Zuordnung, zweck: Zweck | undefined, konten: T[]): T | null {
  if (!zweck) return null
  const id = zuordnung[zweck]
  return (id && konten.find((k) => k.id === id && sendefaehig(k))) || null
}

// ---------- Auswahl beim einzelnen Versand ----------
/** Wert der Auswahl „Automatisch“ im Senden-Dialog */
export const AUTOMATISCH = 'auto'
export type AbsenderWunsch = { art: 'zuordnung' } | { art: 'automatisch' } | { art: 'konto'; id: string }
/** Was beim Senden gewählt wurde: nichts mitgegeben = Zuordnung aus „E-Mail → Versand“; 'auto' = Automatisch; sonst eine Konto-ID. */
export function leseWunsch(v: unknown): AbsenderWunsch | { art: 'ungueltig' } {
  if (v === undefined || v === null || v === '') return { art: 'zuordnung' }
  if (v === AUTOMATISCH) return { art: 'automatisch' }
  return typeof v === 'string' && UUID.test(v) ? { art: 'konto', id: v } : { art: 'ungueltig' }
}
/** Vorauswahl im Senden-Dialog: das zugeordnete Postfach, sonst „Automatisch“. */
export function vorauswahl(zuordnung: Zuordnung, zweck: Zweck, waehlbareIds: string[]): string {
  const id = zuordnung[zweck]
  return id && waehlbareIds.includes(id) ? id : AUTOMATISCH
}
