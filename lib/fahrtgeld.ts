// ============================================================
// SCAFFOLD OS – Fahrtgeld Wohnung ↔ Betrieb je Mitarbeiter
// Regel: Kilometersatz (aus den Lohn-Einstellungen) × Strecke × Tage, an denen der Mitarbeiter gestempelt hat.
// Urlaub, Krankheit und sonstige Fehltage haben keine Buchung und zählen deshalb von selbst nicht mit.
// Keine festen Zahlen im Code: der Satz kommt aus lohn_saetze, die Strecke aus der Mitarbeiterakte.
// ============================================================

export interface FahrtgeldEinstellung {
  employee_id: string
  aktiv: boolean
  /** Einfache Strecke Wohnung → Betrieb in km. */
  entfernung_km: number | null
  /** true: Hin- und Rückweg zählen (Strecke × 2 je Tag). */
  hin_rueck: boolean
}

export interface TagesBuchung { employee_id: string; work_date: string; hours?: number | string | null }
export interface KmSatzZeile { wert: number | string; gueltig_ab: string }

export interface FahrtgeldBerechnung { tage: number; kmProTag: number; kmGesamt: number; betrag: number }

/** Anzahl verschiedener Tage, an denen der Mitarbeiter im Monat Arbeitszeit gebucht hat (Stunden > 0). */
export function gestempelteTage(buchungen: TagesBuchung[], employeeId: string, monat?: string): number {
  const tage = new Set<string>()
  for (const b of buchungen || []) {
    if (b.employee_id !== employeeId) continue
    const tag = String(b.work_date || '').slice(0, 10)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tag)) continue
    if (monat && !tag.startsWith(monat)) continue
    const h = Number(b.hours)
    if (Number.isFinite(h) && h > 0) tage.add(tag)
  }
  return tage.size
}

/** Wert aus lohn_saetze, der am Monatsende gilt (jüngster Eintrag mit „gültig ab“ bis dahin). */
export function satzFuerMonat(saetze: KmSatzZeile[] | null | undefined, monat: string): number | null {
  const [j, m] = monat.split('-').map(Number)
  if (!j || !m) return null
  const ende = `${monat}-${String(new Date(j, m, 0).getDate()).padStart(2, '0')}`
  const gueltig = (saetze || []).filter(s => String(s.gueltig_ab) <= ende).sort((a, b) => String(b.gueltig_ab).localeCompare(String(a.gueltig_ab)))[0]
  if (!gueltig) return null
  const n = Number(gueltig.wert)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Kilometersatz, der am Monatsende gilt. */
export const kmSatzFuerMonat = satzFuerMonat

// ------------------------------------------------------------
// Steuerliche Behandlung des Fahrtgelds: wählt der Betrieb nach Rücksprache mit seinem Steuerberater.
// Gespeichert wie der Kilometersatz in lohn_saetze (Schlüssel fahrtgeld_behandlung, Wert = Code, mit „gültig ab“).
// Die Software bewertet nichts steuerlich, sie gibt die Auswahl nur in Lohnübersicht und Steuerberater-Paket weiter.
// ------------------------------------------------------------
export const FAHRTGELD_BEHANDLUNG_SCHLUESSEL = 'fahrtgeld_behandlung'
export const FAHRTGELD_BEHANDLUNGEN = [
  { code: 1, value: 'pauschal_15_svfrei', label: 'Pauschal versteuert 15 %, sozialversicherungsfrei' },
  { code: 2, value: 'laufender_lohn', label: 'Steuer- und sozialversicherungspflichtig (laufender Lohn)' },
  { code: 3, value: 'steuerfrei', label: 'Steuer- und sozialversicherungsfrei' },
] as const
export type FahrtgeldBehandlung = (typeof FAHRTGELD_BEHANDLUNGEN)[number]

export function behandlungVonCode(code: number | string | null | undefined): FahrtgeldBehandlung | null {
  const n = Number(code)
  return FAHRTGELD_BEHANDLUNGEN.find(b => b.code === n) ?? null
}

/** Behandlung, die am Monatsende gilt; null = noch nicht festgelegt. */
export function behandlungFuerMonat(saetze: KmSatzZeile[] | null | undefined, monat: string): FahrtgeldBehandlung | null {
  return behandlungVonCode(satzFuerMonat(saetze, monat))
}

/** Gemeinsame Liste aus lohn_saetze in Kilometersatz und Behandlung aufteilen. */
export function trenneLohnSaetze(zeilen: (KmSatzZeile & { schluessel?: string })[] | null | undefined): { kmSaetze: KmSatzZeile[]; behandlungen: KmSatzZeile[] } {
  const kmSaetze: KmSatzZeile[] = [], behandlungen: KmSatzZeile[] = []
  for (const z of zeilen || []) (z.schluessel === FAHRTGELD_BEHANDLUNG_SCHLUESSEL ? behandlungen : kmSaetze).push({ wert: z.wert, gueltig_ab: z.gueltig_ab })
  return { kmSaetze, behandlungen }
}

export function berechneFahrtgeld(e: { entfernungKm: number; hinRueck: boolean; satz: number; tage: number }): FahrtgeldBerechnung {
  const kmProTag = Math.round(e.entfernungKm * (e.hinRueck ? 2 : 1) * 100) / 100
  const kmGesamt = Math.round(kmProTag * e.tage * 100) / 100
  return { tage: e.tage, kmProTag, kmGesamt, betrag: Math.round(kmGesamt * e.satz * 100) / 100 }
}

export const FAHRTGELD_BEZEICHNUNG = 'Fahrtgeld Wohnung–Betrieb'

export interface FahrtgeldZeile {
  employee_id: string; art: 'kilometergeld'; bezeichnung: string; betrag: number; monat: string
  notiz: string; menge: number; satz: number
  /** Steuerliche Behandlung laut Betriebseinstellung; null = nicht festgelegt. */
  behandlung: string | null
}
export interface FahrtgeldErgebnis { zeilen: FahrtgeldZeile[]; hinweise: string[] }

const komma = (n: number, min = 2, max = 4) => n.toLocaleString('de-DE', { minimumFractionDigits: min, maximumFractionDigits: max })

/** Fahrtgeld-Zeilen eines Monats, als Sonderzahlung der Art „kilometergeld“, damit alle Lohn-Auswertungen sie ohne Umbau mitzählen. */
export function fahrtgeldImMonat(einstellungen: FahrtgeldEinstellung[] | null | undefined, buchungen: TagesBuchung[], saetze: KmSatzZeile[] | null | undefined, monat: string, namen?: Record<string, string>, behandlungSaetze?: KmSatzZeile[] | null): FahrtgeldErgebnis {
  const zeilen: FahrtgeldZeile[] = []
  const hinweise: string[] = []
  const satz = kmSatzFuerMonat(saetze, monat)
  const behandlung = behandlungFuerMonat(behandlungSaetze, monat)
  const aktive = (einstellungen || []).filter(e => e.aktiv)
  if (aktive.length && satz === null) {
    hinweise.push('Fahrtgeld ist eingeschaltet, aber es ist kein Kilometersatz hinterlegt. Bitte unter Lohn & Zulagen den Kilometersatz speichern.')
    return { zeilen, hinweise }
  }
  for (const e of aktive) {
    const name = namen?.[e.employee_id] || 'Ein Mitarbeiter'
    if (e.entfernung_km === null || !(Number(e.entfernung_km) > 0)) { hinweise.push(`${name}: Fahrtgeld ist eingeschaltet, aber die Entfernung fehlt.`); continue }
    const tage = gestempelteTage(buchungen, e.employee_id, monat)
    if (tage === 0) continue
    const r = berechneFahrtgeld({ entfernungKm: Number(e.entfernung_km), hinRueck: e.hin_rueck, satz: satz as number, tage })
    if (!(r.betrag > 0)) continue
    zeilen.push({
      employee_id: e.employee_id, art: 'kilometergeld', bezeichnung: FAHRTGELD_BEZEICHNUNG, betrag: r.betrag, monat,
      notiz: `${tage} Tage × ${komma(r.kmProTag, 1, 2)} km${e.hin_rueck ? ' (hin und zurück)' : ''} × ${komma(satz as number)} €`,
      menge: r.kmGesamt, satz: satz as number,
      behandlung: behandlung?.label ?? null,
    })
  }
  if (zeilen.length && !behandlung) hinweise.push('Die steuerliche Behandlung des Fahrtgelds ist noch nicht festgelegt. Bitte unter Lohn & Zulagen beim Kilometersatz auswählen, was der Steuerberater vorgegeben hat.')
  return { zeilen, hinweise }
}
