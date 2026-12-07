// ============================================================
// SCAFFOLD OS – LV-Positionen aus einem gespeicherten Leistungsverzeichnis in das Aufmaß übernehmen (reine Logik)
//
// Jeder LV-Titel wird ein Titel, jede Position eine Leistung oder – wenn es eine Vorhalteposition ist – eine Vorhaltung.
// Übernommen werden Ordnungszahl, Kurztext, Langtext, Einheit, LV-Menge und Einheitspreis (mit Faktor).
// Vorschläge, die der Mensch prüft und ändern kann:
//   • Vorhalteposition erkannt an Kurztitel („vorhalten“, „Vorhaltung“, „Miete“, „Gebrauchsüberlassung“) oder an einer Einheit mit „Wo“.
//   • Sie wird der Leistung direkt davor im selben Titel zugeordnet, sofern diese noch keine Vorhalteposition hat.
//   • Grundvorhaltezeit aus dem Text: „Grundvorhaltezeit 8 Wochen“ oder „ab der 9. Woche“ (= 8 Wochen frei).
// Positionen, deren Ordnungszahl es im Aufmaß schon gibt, und gestrichene Positionen werden nicht übernommen (und genannt).
// ============================================================
import { preisMitFaktor } from '@/lib/rechnung-position'
import type { Leistungsverzeichnis } from '@/lib/leistungsverzeichnis'
import type { AmPosition } from '@/lib/aufmass-kern'

const istVorhaltung = (titel: string, einheit: string) => /vorhalt|\bmiete\b|gebrauchs(ü|ue)berlassung/i.test(titel) || /wo\.?$/i.test(einheit.trim())

/** Freie Vorhaltezeit in Wochen aus einem Positionstext; nichts erkannt → null. */
export function grundvorhaltungAusText(text: string): number | null {
  const a = text.match(/Grund(?:vorhalte|stand|einsatz)zeit[^0-9\n]{0,25}(\d{1,3})\s*Wo/i)
  if (a) return Number(a[1])
  const b = text.match(/ab\s+der\s+(\d{1,3})\.?\s*Woche/i)
  if (b && Number(b[1]) >= 1) return Number(b[1]) - 1
  return null
}

export interface LvUebernahme { positionen: AmPosition[]; uebersprungen: string[]; zugeordnet: number }

export function positionenAusLv(lv: Leistungsverzeichnis, vorhandeneOz: Iterable<string>, neueId: () => string): LvUebernahme {
  const belegt = new Set([...vorhandeneOz].map((x) => x.trim()))
  const positionen: AmPosition[] = []
  const uebersprungen: string[] = []
  let zugeordnet = 0
  for (const t of lv.titel ?? []) {
    const tOz = String(t.nr ?? '').trim() || String(t.nrText ?? '').replace(/^0+(?=\d)/, '')
    if (tOz && !belegt.has(tOz)) { positionen.push({ id: neueId(), oz: tOz, art: 'titel', kurztext: String(t.titel ?? '').trim() }); belegt.add(tOz) }
    let letzteLeistung: AmPosition | null = null
    for (const p of t.positionen ?? []) {
      const oz = String(p.nr ?? '').trim()
      const name = `${oz} ${p.titel ?? ''}`.trim()
      if (p.entfaellt) { uebersprungen.push(`${name}: gestrichen`); continue }
      if (!oz) { uebersprungen.push(`${name || 'Position ohne Nummer'}: keine Ordnungszahl`); continue }
      if (belegt.has(oz)) { uebersprungen.push(`${name}: Ordnungszahl schon im Aufmaß`); continue }
      belegt.add(oz)
      const langtext = (Array.isArray(p.text) ? p.text : []).map((x) => String(x)).join('\n').trim()
      const ep = Number(p.ep) > 0 ? (p.faktorProzent && p.faktorProzent > 0 && p.faktorProzent !== 100 ? preisMitFaktor(Number(p.ep), p.faktorProzent) : Number(p.ep)) : undefined
      const menge = Number(p.menge) > 0 ? Math.round(Number(p.menge) * 1000) / 1000 : undefined
      const basis = { id: neueId(), oz, kurztext: String(p.titel ?? '').trim().slice(0, 200), langtext, ...(ep !== undefined ? { einheitspreis: ep } : {}), ...(menge !== undefined ? { lvMenge: menge } : {}) }
      const einheit = String(p.einheit ?? '').trim()
      if (istVorhaltung(String(p.titel ?? ''), einheit)) {
        const miete: AmPosition = { ...basis, art: 'miete' }
        positionen.push(miete)
        if (letzteLeistung && !letzteLeistung.mietPositionId) {
          letzteLeistung.mietPositionId = miete.id
          const gvh = grundvorhaltungAusText(`${letzteLeistung.langtext ?? ''}\n${langtext}\n${miete.kurztext}`)
          if (gvh !== null) letzteLeistung.grundvorhaltungWochen = gvh
          zugeordnet++
        }
      } else {
        const leistung: AmPosition = { ...basis, art: 'leistung', einheit: einheit.replace(/^m2$/i, 'm²').replace(/^m3$/i, 'm³').slice(0, 12), grundvorhaltungWochen: grundvorhaltungAusText(langtext) ?? 0 }
        positionen.push(leistung)
        letzteLeistung = leistung
      }
    }
  }
  return { positionen, uebersprungen, zugeordnet }
}
