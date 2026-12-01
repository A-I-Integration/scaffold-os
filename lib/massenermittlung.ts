// ============================================================
// SCAFFOLD OS – Massenermittlung (reine Logik, kein UI)
//
// Aufbau wie in der Gerüstbau-Fakturierung üblich: Teilköpfe (Bauteil), darunter Positionszeilen mit Maßen, am Ende jeder Gruppe
// automatisch eine Teilsumme. Zu jeder Positionszeile gehören Aufbaudatum, Mietbeginn, Dauer und Mietmassen.
//
// Regeln (aus nachgerechneten Beispielwerten abgeleitet, nicht aus einer einzelnen Datei):
//  • Masse     = Produkt der angegebenen Maße (Stück, Länge, Tiefe, Höhe; 0 oder leer = nicht beteiligt), auf 2 Nachkommastellen gerundet.
//                Beispiel: 36,50 × 8,23 = 300,395 → 300,40.
//  • Mietbeginn = Aufbaudatum + Grundvorhaltung (Wochen × 7 Tage). GVH-Ende = Mietbeginn − 1 Tag.
//  • Mietende   = Abbaudatum der Zeile; sonst endgültiges Mietende des Kopfes; sonst vorläufiges Mietende des Kopfes.
//  • Dauer      = (Mietende − Mietbeginn + 1 Tag) / 7 Wochen. Berechnete Wochen = aufgerundet (angefangene Woche).
//                Beispiel: 17.10.2025 bis 31.07.2026 = 288 Tage = 41,14 Wochen → 42 Wochen.
//  • Mietmassen = Masse × berechnete Wochen. Beispiel: 300,40 × 42 = 12.616,80.
//  • Summen: Aufbau = Masse der Zeilen mit Aufbaudatum, Abbau = Masse der Zeilen mit Abbaudatum, Gesamt = alle Positionszeilen.
// ============================================================
import { istIso, plusTage, tageZwischen } from '@/lib/vorhaltung'
import { zahlAusEingabeStreng } from '@/lib/zahl-eingabe'

export type MeTyp = 'TK' | 'POS'

export interface MeZeile {
  id: string
  typ: MeTyp
  bauteil: string
  achsen: string
  baufortschritt: string
  text: string
  stueck: number | null
  laenge: number | null
  tiefe: number | null
  hoehe: number | null
  /** feste Masse statt Rechnung aus den Maßen (z. B. aus Aufmaßblatt) */
  masseManuell: number | null
  /** Aufbaudatum (ISO) */
  aufbau: string
  /** Abbaudatum (ISO) */
  abbau: string
}

export interface MeKopf {
  grundposition: string
  /** freie Vorhaltezeit in Wochen ab Aufbau (0 = Miete ab Aufbau) */
  grundvorhaltungWochen: number
  mietposition: string
  mieteEndeVorlaeufig: string
  mieteEndeEndgueltig: string
}

export interface Massenermittlung {
  kopf: MeKopf
  zeilen: MeZeile[]
}

export const LEERER_KOPF: MeKopf = { grundposition: '', grundvorhaltungWochen: 0, mietposition: '', mieteEndeVorlaeufig: '', mieteEndeEndgueltig: '' }

export const runde2 = (n: number) => Math.round((n + Number.EPSILON * Math.sign(n)) * 100) / 100
const runde3 = (n: number) => Math.round((n + Number.EPSILON * Math.sign(n)) * 1000) / 1000
/** Rundung mit Toleranz gegen Gleitkomma-Fehler: 300,395 wird 300,40 (nicht 300,39). */
const rundeKaufm = (n: number, stellen: number) => {
  const f = 10 ** stellen
  return Math.round(Math.round(n * f * 1e6) / 1e6) / f
}
void runde2; void runde3

let zaehler = 0
export const neueId = () => `me-${Date.now().toString(36)}-${(zaehler++).toString(36)}`

export const leereZeile = (typ: MeTyp = 'POS', vorlage?: Partial<MeZeile>): MeZeile => ({
  id: neueId(), typ, bauteil: '', achsen: '', baufortschritt: '', text: '', stueck: null, laenge: null, tiefe: null, hoehe: null, masseManuell: null, aufbau: '', abbau: '',
  ...vorlage,
})

const faktor = (v: number | null) => (v != null && Number.isFinite(v) && v !== 0 ? v : null)

export function masseVon(z: MeZeile): number {
  if (z.typ !== 'POS') return 0
  if (z.masseManuell != null && Number.isFinite(z.masseManuell)) return rundeKaufm(z.masseManuell, 2)
  const f = [z.stueck, z.laenge, z.tiefe, z.hoehe].map(faktor).filter((x): x is number => x != null)
  if (f.length === 0) return 0
  return rundeKaufm(f.reduce((a, b) => a * b, 1), 2)
}

export function mietBeginn(z: MeZeile, kopf: MeKopf): string | null {
  if (z.typ !== 'POS' || !istIso(z.aufbau)) return null
  return plusTage(z.aufbau, Math.max(0, Math.round(kopf.grundvorhaltungWochen || 0)) * 7)
}
export const gvhEnde = (z: MeZeile, kopf: MeKopf): string | null => {
  const b = mietBeginn(z, kopf)
  return b ? plusTage(b, -1) : null
}
export function mietEnde(z: MeZeile, kopf: MeKopf): string | null {
  if (z.typ !== 'POS') return null
  for (const kandidat of [z.abbau, kopf.mieteEndeEndgueltig, kopf.mieteEndeVorlaeufig]) if (istIso(kandidat)) return kandidat
  return null
}

export interface MietWerte { beginn: string; ende: string; dauerWochen: number; wochen: number; mietmassen: number }

export function mietWerte(z: MeZeile, kopf: MeKopf): MietWerte | null {
  const beginn = mietBeginn(z, kopf)
  const ende = mietEnde(z, kopf)
  if (!beginn || !ende) return null
  const tage = tageZwischen(beginn, ende) + 1
  if (tage <= 0) return { beginn, ende, dauerWochen: 0, wochen: 0, mietmassen: 0 }
  const dauer = tage / 7
  const wochen = Math.ceil(rundeKaufm(dauer, 6))
  return { beginn, ende, dauerWochen: rundeKaufm(dauer, 2), wochen, mietmassen: rundeKaufm(masseVon(z) * wochen, 3) }
}

export type AnzeigeZeile =
  | { art: 'TK'; zeile: MeZeile; nr: number }
  | { art: 'POS'; zeile: MeZeile; nr: number; masse: number; miete: MietWerte | null }
  | { art: 'TS'; titel: string; nr: number; masse: number; mietmassen: number }

/** Zeilen für die Anzeige: nach jeder Gruppe (Teilkopf bis zum nächsten Teilkopf) automatisch eine Teilsumme. Laufende Nummern in Tausenderschritten. */
export function anzeigeZeilen(me: Massenermittlung): AnzeigeZeile[] {
  const aus: AnzeigeZeile[] = []
  let gruppe: { titel: string; masse: number; miet: number; offen: boolean } | null = null
  let tkNr = 0
  const schliesse = () => {
    if (gruppe && gruppe.offen) aus.push({ art: 'TS', titel: gruppe.titel, nr: tkNr * 1000 + 999, masse: rundeKaufm(gruppe.masse, 2), mietmassen: rundeKaufm(gruppe.miet, 3) })
    gruppe = null
  }
  let posNr = 0
  for (const z of me.zeilen) {
    if (z.typ === 'TK') {
      schliesse()
      tkNr += 1
      posNr = 0
      aus.push({ art: 'TK', zeile: z, nr: tkNr * 1000 })
      gruppe = { titel: z.bauteil || z.text || `Teil ${tkNr}`, masse: 0, miet: 0, offen: true }
    } else {
      posNr += 1
      const masse = masseVon(z)
      const miete = mietWerte(z, me.kopf)
      aus.push({ art: 'POS', zeile: z, nr: tkNr * 1000 + posNr * 10, masse, miete })
      if (gruppe) { gruppe.masse += masse; gruppe.miet += miete?.mietmassen ?? 0 }
    }
  }
  schliesse()
  return aus
}

export interface MeSummen { aufbau: number; abbau: number; gesamt: number; mietmassen: number; positionen: number }

export function summen(me: Massenermittlung): MeSummen {
  let aufbau = 0, abbau = 0, gesamt = 0, miet = 0, n = 0
  for (const z of me.zeilen) {
    if (z.typ !== 'POS') continue
    const m = masseVon(z)
    n += 1
    gesamt += m
    if (istIso(z.aufbau)) aufbau += m
    if (istIso(z.abbau)) abbau += m
    miet += mietWerte(z, me.kopf)?.mietmassen ?? 0
  }
  return { aufbau: rundeKaufm(aufbau, 2), abbau: rundeKaufm(abbau, 2), gesamt: rundeKaufm(gesamt, 2), mietmassen: rundeKaufm(miet, 3), positionen: n }
}

/** Hinweise zur Prüfung vor der Abrechnung (ohne Eingriff in die Daten). */
export function pruefHinweise(me: Massenermittlung): { zeileId: string; text: string }[] {
  const h: { zeileId: string; text: string }[] = []
  for (const z of me.zeilen) {
    if (z.typ !== 'POS') continue
    const m = masseVon(z)
    if (m === 0) h.push({ zeileId: z.id, text: 'Keine Masse: Länge, Höhe oder Stück eintragen.' })
    if (istIso(z.abbau) && istIso(z.aufbau) && z.abbau < z.aufbau) h.push({ zeileId: z.id, text: 'Abbau liegt vor dem Aufbau.' })
    if (istIso(z.aufbau) && !mietEnde(z, me.kopf)) h.push({ zeileId: z.id, text: 'Kein Mietende: Abbaudatum oder vorläufiges Mietende im Kopf eintragen.' })
  }
  return h
}

/** Zeilen aus den Abschnitten des Aufmaßes (Schritt 2: Bezeichnung, Länge, Höhe) übernehmen. */
export function zeilenAusAbschnitten(abschnitte: { bezeichnung?: string; laenge?: string | number; hoehe?: string | number }[], bauteil = ''): MeZeile[] {
  const num = (v: unknown) => { const n = zahlAusEingabeStreng(v); return Number.isFinite(n) && n > 0 ? n : null }
  return abschnitte
    .map((a) => leereZeile('POS', { bauteil, text: String(a.bezeichnung ?? '').trim(), laenge: num(a.laenge), hoehe: num(a.hoehe) }))
    .filter((z) => z.laenge != null || z.hoehe != null || z.text)
}

export const fmtMasse = (n: number, stellen = 2) => n.toLocaleString('de-DE', { minimumFractionDigits: stellen, maximumFractionDigits: stellen })
export const fmtDatum = (iso: string | null | undefined) => (iso && istIso(iso) ? iso.split('-').reverse().join('.') : '')

/** Defensiv aus gespeicherten Daten lesen (alte oder fehlerhafte Einträge brechen die Seite nicht). */
export function normalisiere(raw: unknown): Massenermittlung {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const k = (o.kopf && typeof o.kopf === 'object' ? o.kopf : {}) as Record<string, unknown>
  const txt = (v: unknown, max = 200) => (typeof v === 'string' ? v.slice(0, max) : '')
  const iso = (v: unknown) => (istIso(v) ? v : '')
  const zahl = (v: unknown): number | null => { if (v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null }
  const zeilen = (Array.isArray(o.zeilen) ? o.zeilen : []).slice(0, 5000).map((r): MeZeile => {
    const x = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>
    return {
      id: typeof x.id === 'string' && x.id ? x.id.slice(0, 60) : neueId(), typ: x.typ === 'TK' ? 'TK' : 'POS',
      bauteil: txt(x.bauteil, 80), achsen: txt(x.achsen, 80), baufortschritt: txt(x.baufortschritt, 80), text: txt(x.text, 300),
      stueck: zahl(x.stueck), laenge: zahl(x.laenge), tiefe: zahl(x.tiefe), hoehe: zahl(x.hoehe), masseManuell: zahl(x.masseManuell),
      aufbau: iso(x.aufbau), abbau: iso(x.abbau),
    }
  })
  return {
    kopf: {
      grundposition: txt(k.grundposition, 40), grundvorhaltungWochen: Math.max(0, Math.min(520, Math.round(Number(k.grundvorhaltungWochen) || 0))),
      mietposition: txt(k.mietposition, 40), mieteEndeVorlaeufig: iso(k.mieteEndeVorlaeufig), mieteEndeEndgueltig: iso(k.mieteEndeEndgueltig),
    },
    zeilen,
  }
}
