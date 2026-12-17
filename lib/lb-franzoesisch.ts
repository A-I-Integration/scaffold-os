// ============================================================
// SCAFFOLD OS – Ausschreibungen in Fremdsprache (Luxemburg: Französisch)
//
// 1. Sprache erkennen (Stoppwörter, keine KI).
// 2. Positionen aus dem französischen „Bordereau“ lesen: Nummer „018.70.01.00“, Titel, Menge/Einheit
//    aus der Zeile „p.f.e.t.l..: ____ fft 1,00“ bzw. „p.u.e.t.l..: ____ j 6,00“. Nur was dort steht.
// 3. Die Übersetzung ins Deutsche macht lib/lb-uebersetzen.ts. Das Original bleibt immer erhalten.
// ============================================================

import type { LbTextBlock, LbPosition } from '@/lib/lb-einlesen'

export type LvSprache = 'de' | 'fr' | 'en' | 'unbekannt'

const WOERTER: Record<Exclude<LvSprache, 'unbekannt'>, RegExp> = {
  de: /\b(?:und|der|die|das|nicht|mit|für|von|zu|ist|wird|werden|einschließlich|gerüst|stück|pauschal)\b/gi,
  fr: /\b(?:et|le|la|les|des|du|de|pour|dans|avec|est|sont|par|sur|une?|prix|travaux|ouvrages?|conformément|rémunère|forfaitairement|échafaudages?)\b/gi,
  en: /\b(?:and|the|of|for|with|is|are|shall|including|scaffolding|price|works|to|in)\b/gi,
}

/** Sprache des Textes: die mit den meisten Stoppwörtern, aber nur wenn sie klar vorne liegt. */
export function erkenneSprache(text: string): LvSprache {
  const probe = text.slice(0, 40_000)
  const zaehl = (['de', 'fr', 'en'] as const).map((s) => [s, (probe.match(WOERTER[s]) || []).length] as const).sort((a, b) => b[1] - a[1])
  const [erste, zweite] = zaehl
  if (erste[1] < 15 || erste[1] < zweite[1] * 1.5) return 'unbekannt'
  return erste[0]
}

const EINHEIT: Record<string, string> = {
  fft: 'psch.', ff: 'psch.', forf: 'psch.', ens: 'psch.', ens_: 'psch.',
  j: 'Tag', jr: 'Tag', jour: 'Tag', jours: 'Tag',
  h: 'h', hr: 'h',
  m: 'm', ml: 'm', m1: 'm',
  m2: 'm²', 'm²': 'm²',
  m3: 'm³', 'm³': 'm³',
  u: 'Stk', pce: 'Stk', pc: 'Stk', pièce: 'Stk', piece: 'Stk', pcs: 'Stk',
  kg: 'kg', t: 't', to: 't',
  mois: 'Monat', sem: 'Woche',
}

/** Einheit aus dem LV auf die deutsche Schreibweise der App; unbekannte bleiben unverändert. */
export function einheitDeutsch(roh: string): string {
  const k = roh.trim().toLowerCase().replace(/\.$/, '')
  return EINHEIT[k] ?? roh.trim()
}

const ZAHL = (s: string): number => {
  const t = s.replace(/\s/g, '')
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) return parseFloat(t.replace(/\./g, '').replace(',', '.'))
  return parseFloat(t.replace(',', '.'))
}

const KOPF = /^\s*(\d{3}\.\d{2}\.\d{2}\.\d{2})\s+(.+?)\s*$/
// Je nach PDF-Leser steht „Einheit Menge“ in derselben Zeile wie die Marke „p.f.e.t.l..:“ oder in einer der nächsten Zeilen (Linien aus „____“ dazwischen).
const MARKE = /p\.\s*[uf]\.\s*e\.\s*t\.\s*l\.*\s*:?/i
const EINHEIT_MENGE = /(?:^|[\s_])([A-Za-zµ²³.]{1,8})\s+(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:,\d+)?)\s*$/
const ABSCHNITT = /^\s*\d+\s+OUVRAGES?\s*-\s*[A-Z]{2,5}\s+(.+?)\s*$/i

/**
 * Positionen aus einem französischen „Bordereau“ (Leistungsverzeichnis mit Mengenzeile je Position).
 * Wiederholt sich der Kopf einer Position auf der Folgeseite, zählt er als Fortsetzung. Positionen ohne Mengenzeile („xxx“) entfallen.
 */
export function positionenAusFranzoesisch(blocks: LbTextBlock[]): (LbPosition & { abschnitt?: string })[] {
  const out: (LbPosition & { abschnitt?: string })[] = []
  let abschnitt = ''
  let offen: { nr: string; titel: string[]; seite: string; abschnitt: string } | null = null
  let titelOffen = false
  let mengeZeilen = 0
  for (const b of blocks) {
    b.text.split(/\r?\n/).forEach((zeileRoh, i) => {
      let zeile = zeileRoh
      const a = ABSCHNITT.exec(zeile)
      if (a) { abschnitt = a[1]; return }
      const k = KOPF.exec(zeile)
      if (k) {
        if (offen && offen.nr === k[1] && offen.abschnitt === abschnitt) { titelOffen = false; return }
        mengeZeilen = 0
        offen = { nr: k[1], titel: [k[2]], seite: `${b.fundstelle}, Zeile ${i + 1}`, abschnitt }
        titelOffen = true
        return
      }
      if (!offen) return
      if (titelOffen) {
        const t = zeile.trim()
        if (/^Formule de r[ée]vision/i.test(t) || !t) { titelOffen = false; return }
        if (/^\(.*\)$/.test(t) || /^[\p{L}(]/u.test(t)) { offen.titel.push(t); return }
        titelOffen = false
        return
      }
      const marke = MARKE.exec(zeile)
      if (marke) { mengeZeilen = 4; zeile = zeile.slice(marke.index + marke[0].length) }
      if (mengeZeilen > 0) {
        mengeZeilen--
        const m = EINHEIT_MENGE.exec(zeile.replace(/_{2,}/g, ' ').trimEnd())
        if (m) {
          const menge = ZAHL(m[2])
          if (menge > 0) {
            out.push({
              nr: offen.nr, text: offen.titel.join(' ').replace(/\s+/g, ' ').trim(), menge, einheit: einheitDeutsch(m[1]),
              fundstelle: offen.seite, abschnitt: offen.abschnitt || undefined,
            })
          }
          offen = null; mengeZeilen = 0
        }
      }
    })
  }
  return out
}
