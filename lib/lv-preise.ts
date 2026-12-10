// ============================================================
// SCAFFOLD OS – LV-Preise im Angebot (reine Logik)
//
// Regel: Steht im Leistungsverzeichnis (LV) ein Einheitspreis, gilt dieser im Angebot: Menge × EP aus dem LV.
// Die Lager-Kalkulation (KI-Materialberechnung) überschreibt LV-Preise nie.
// Nur wo im LV KEIN Preis steht:
//   – Position in m² und eine Lager-Kalkulation liegt vor → Preis je m² aus dieser Kalkulation (Quelle „lager“, im Angebot markiert)
//   – sonst bleibt die Position ohne Preis (Quelle „offen“) und zählt nicht mit; der Mitarbeiter trägt einen Preis ein.
// ============================================================

export interface LvPosition { nr: string; text: string; menge: number; einheit: string; einzelpreis: number | null }
export type LvQuelle = 'lv' | 'lager' | 'offen'
export interface LvZeile extends LvPosition { ep: number | null; quelle: LvQuelle; gesamt: number }

const runde = (n: number) => Math.round(n * 100) / 100
const istM2 = (e: string) => /^(m²|m2|qm)$/i.test(e.trim())

/** Aus gespeicherten Daten (JSON) nur gültige Positionen übernehmen: Nummer/Text, Menge > 0, Einheit; Preis nur als Zahl > 0. */
export function bereinigeLvPositionen(roh: unknown): LvPosition[] {
  if (!Array.isArray(roh)) return []
  const out: LvPosition[] = []
  for (const x of roh) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    const menge = Number(o.menge)
    const nr = String(o.nr ?? '').trim().slice(0, 40)
    // Zeilenumbrüche bleiben (Kurztext und Langtext aus dem LV), Leerzeichen werden zusammengefasst; Obergrenze schützt vor Ausreißern
    const text = String(o.text ?? '').replace(/[ \t]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim().slice(0, 1500)
    if (!(menge > 0) || !Number.isFinite(menge) || (!nr && !text)) continue
    const ep = Number(o.einzelpreis)
    out.push({ nr, text, menge, einheit: String(o.einheit ?? '').trim().slice(0, 12) || 'Stk', einzelpreis: Number.isFinite(ep) && ep > 0 ? runde(ep) : null })
  }
  return out
}

/** Hat das LV mindestens einen Einheitspreis? Nur dann gilt der Modus „LV-Preise“. */
export function hatLvPreise(pos: LvPosition[] | null | undefined): boolean {
  return !!pos?.some((p) => p.einzelpreis != null && p.einzelpreis > 0)
}

/** Preis je m² aus der Lager-Kalkulation (Angebotspreis ÷ Fläche), sonst null. */
export function lagerPreisProM2(kiResult: { suggestedPrice?: number; totalAreaM2?: number; scaffoldClass?: string } | null | undefined): number | null {
  // Bei einer GAEB-Ausschreibung ist der „Angebotspreis“ die Summe der LV-Preise selbst: daraus darf kein m²-Preis für andere Positionen entstehen
  if (kiResult?.scaffoldClass === 'GAEB-Ausschreibung') return null
  const p = Number(kiResult?.suggestedPrice), a = Number(kiResult?.totalAreaM2)
  return p > 0 && a > 0 ? runde(p / a) : null
}

export function lvZeilen(pos: LvPosition[] | null | undefined, kiResult: { suggestedPrice?: number; totalAreaM2?: number; scaffoldClass?: string } | null | undefined): LvZeile[] {
  const lager = lagerPreisProM2(kiResult)
  return (pos ?? []).map((p): LvZeile => {
    if (p.einzelpreis != null && p.einzelpreis > 0) return { ...p, ep: p.einzelpreis, quelle: 'lv', gesamt: runde(p.menge * p.einzelpreis) }
    if (istM2(p.einheit) && lager != null) return { ...p, ep: lager, quelle: 'lager', gesamt: runde(p.menge * lager) }
    return { ...p, ep: null, quelle: 'offen', gesamt: 0 }
  })
}

export function lvSumme(zeilen: LvZeile[]): number {
  return runde(zeilen.reduce((s, z) => s + z.gesamt, 0))
}

export interface LvUebersicht { zeilen: LvZeile[]; summe: number; nLv: number; nLager: number; nOffen: number }

export function lvUebersicht(pos: LvPosition[] | null | undefined, kiResult: { suggestedPrice?: number; totalAreaM2?: number; scaffoldClass?: string } | null | undefined): LvUebersicht {
  const zeilen = lvZeilen(pos, kiResult)
  return { zeilen, summe: lvSumme(zeilen), nLv: zeilen.filter((z) => z.quelle === 'lv').length, nLager: zeilen.filter((z) => z.quelle === 'lager').length, nOffen: zeilen.filter((z) => z.quelle === 'offen').length }
}
