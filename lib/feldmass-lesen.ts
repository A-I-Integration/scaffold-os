// ============================================================
// SCAFFOLD OS – Feldmaß-Blatt lesen (reine Logik, ohne Netz)
//
// Grundsatz wie bei der Lager-KI: Die KI liest nur Zahlen vom Blatt. Gerechnet wird hier, nicht von der KI.
// Steht auf dem Blatt eine Fläche je Zeile, wird sie mit Breite × Höhe verglichen; Abweichungen werden markiert,
// nie stillschweigend „korrigiert“. Übernommen wird erst nach Bestätigung durch den Nutzer.
// ============================================================
import { feldFlaeche, type Feldmass } from '@/lib/feldmass'

export interface GelesenesFeld { breite: number; hoehe: number; flaecheBlatt: number | null }
export interface GelesenerKonsolenEintrag { bezeichnung: string; anzahl: number; breite: number; lfmBlatt: number | null }
export interface GelesenSeite { name: string; felder: GelesenesFeld[]; konsolen: GelesenerKonsolenEintrag[] }
export interface GelesenesBlatt { seiten: GelesenSeite[]; hinweise: string[] }

const MAX_SEITEN = 12
const MAX_ZEILEN = 80
const runde2 = (n: number) => Math.round(n * 100 + 1e-7) / 100
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ').slice(0, max) : '')
const zahlOderNull = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? parseFloat(v.replace(/\s/g, '').replace(',', '.')) : NaN
  return Number.isFinite(n) && n > 0 ? n : null
}

/** Rohantwort der KI bereinigen. Zeilen mit unplausibler Breite (0,2–6 m) oder Höhe (1–60 m) fallen heraus und werden als Hinweis gemeldet. */
export function pruefeFeldmassAntwort(roh: unknown): GelesenesBlatt {
  const r = (roh && typeof roh === 'object' ? roh : {}) as Record<string, unknown>
  const hinweise: string[] = []
  const seiten: GelesenSeite[] = []
  for (const s of (Array.isArray(r.seiten) ? r.seiten : []).slice(0, MAX_SEITEN)) {
    const o = (s && typeof s === 'object' ? s : {}) as Record<string, unknown>
    const name = text(o.name, 40) || `Seite ${seiten.length + 1}`
    const felder: GelesenesFeld[] = []
    let verworfen = 0
    for (const f of (Array.isArray(o.felder) ? o.felder : []).slice(0, MAX_ZEILEN)) {
      const p = (f && typeof f === 'object' ? f : {}) as Record<string, unknown>
      const b = zahlOderNull(p.breite), h = zahlOderNull(p.hoehe)
      if (b === null || h === null || b < 0.2 || b > 6 || h < 1 || h > 60) { verworfen += 1; continue }
      felder.push({ breite: b, hoehe: h, flaecheBlatt: zahlOderNull(p.flaeche) })
    }
    const konsolen: GelesenerKonsolenEintrag[] = []
    for (const k of (Array.isArray(o.konsolen) ? o.konsolen : []).slice(0, MAX_ZEILEN)) {
      const p = (k && typeof k === 'object' ? k : {}) as Record<string, unknown>
      const n = zahlOderNull(p.anzahl), b = zahlOderNull(p.breite)
      if (n === null || b === null || !Number.isInteger(n) || n > 500 || b < 0.2 || b > 6) { verworfen += 1; continue }
      konsolen.push({ bezeichnung: text(p.bezeichnung, 40) || 'Konsole', anzahl: n, breite: b, lfmBlatt: zahlOderNull(p.lfm) })
    }
    if (verworfen > 0) hinweise.push(`${name}: ${verworfen} Zeile(n) unleserlich oder unplausibel, nicht übernommen.`)
    if (felder.length > 0 || konsolen.length > 0) seiten.push({ name, felder, konsolen })
  }
  const h = text(r.hinweis, 300)
  if (h) hinweise.push(h)
  return { seiten, hinweise }
}

export interface FeldPruefung { berechnet: number; abweichung: boolean }
/** Gegenprobe: Breite × Höhe gegen die Fläche, die auf dem Blatt steht (Toleranz 0,01 m²). Ohne Fläche auf dem Blatt: keine Abweichung, aber „ungeprüft“. */
export function pruefeFeld(f: GelesenesFeld): FeldPruefung & { geprueft: boolean } {
  const berechnet = feldFlaeche(f.breite, f.hoehe)
  if (f.flaecheBlatt === null) return { berechnet, abweichung: false, geprueft: false }
  return { berechnet, abweichung: Math.abs(berechnet - f.flaecheBlatt) > 0.0101, geprueft: true }
}
export function pruefeKonsole(k: GelesenerKonsolenEintrag): FeldPruefung & { geprueft: boolean } {
  const berechnet = runde2(k.anzahl * k.breite)
  if (k.lfmBlatt === null) return { berechnet, abweichung: false, geprueft: false }
  return { berechnet, abweichung: Math.abs(berechnet - k.lfmBlatt) > 0.0101, geprueft: true }
}

export interface BlattZusammenfassung { felder: number; konsolen: number; abweichend: number; ungeprueft: number }
export function fasseBlattZusammen(b: GelesenesBlatt): BlattZusammenfassung {
  let felder = 0, konsolen = 0, abweichend = 0, ungeprueft = 0
  for (const s of b.seiten) {
    for (const f of s.felder) { felder += 1; const p = pruefeFeld(f); if (p.abweichung) abweichend += 1; if (!p.geprueft) ungeprueft += 1 }
    for (const k of s.konsolen) { konsolen += 1; const p = pruefeKonsole(k); if (p.abweichung) abweichend += 1; if (!p.geprueft) ungeprueft += 1 }
  }
  return { felder, konsolen, abweichend, ungeprueft }
}

const de = (n: number) => String(n).replace('.', ',')

/**
 * Gelesenes Blatt an ein vorhandenes Feldmaß ANHÄNGEN. Bestehende Seiten und Eingaben bleiben unangetastet;
 * trägt eine gelesene Seite denselben Namen wie eine vorhandene, bekommt sie den Zusatz „(eingelesen)“.
 */
export function haengeBlattAn(vorhanden: Feldmass, b: GelesenesBlatt): Feldmass {
  const belegt = new Set(vorhanden.seiten.map((s) => s.name.trim().toLowerCase()))
  const neu = b.seiten.map((s) => {
    let name = s.name
    while (belegt.has(name.trim().toLowerCase())) name = `${name} (eingelesen)`
    belegt.add(name.trim().toLowerCase())
    return {
      name,
      felder: s.felder.map((f) => ({ breite: de(f.breite), hoehe: de(f.hoehe) })),
      konsolen: s.konsolen.map((k) => ({ bezeichnung: k.bezeichnung, anzahl: String(k.anzahl), breite: de(k.breite) })),
    }
  })
  return { ...vorhanden, seiten: [...vorhanden.seiten, ...neu] }
}
