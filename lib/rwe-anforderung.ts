// ============================================================
// SCAFFOLD OS – RWE-Anforderung „Anforderung Gerüstbauarbeiten“ aus dem PDF lesen (reine Logik)
// Das Formular ist fest aufgebaut: Beschriftungen stehen an festen Stellen, die ausgefüllten Werte daneben oder darunter.
// Gelesen wird über die Lage der Textteile. Alles, was nicht eindeutig gefunden wird, bleibt leer und muss von Hand ergänzt werden.
// ============================================================

export interface PdfText { str: string; x: number; y: number }
export interface AnforderungDaten {
  scaffeye: string; aufbaudatum: string; baustelle: string; geruestart: string; breiten: string; lastklasse: string
  angefordert_durch: string; angefordert_am: string; sachkonto: string; kontierung: string; bemerkung: string
}
/** Lage des Felds „Für AN“ (Unterschrift des Auftragnehmers) und seiner Datumszeile, in PDF-Punkten */
export interface UnterschriftFeld { fuerAnX: number; fuerAnY: number; datumX: number; datumY: number }
export const LEERE_ANFORDERUNG: AnforderungDaten = { scaffeye: '', aufbaudatum: '', baustelle: '', geruestart: '', breiten: '', lastklasse: '', angefordert_durch: '', angefordert_am: '', sachkonto: '', kontierung: '', bemerkung: '' }

const ZEILE = 5 // zwei Textteile gelten als gleiche Zeile, wenn ihre Höhe höchstens so weit abweicht
const DATUM = /^\d{2}\.\d{2}\.\d{4}$/
const sauber = (items: PdfText[]) => items.filter((i) => i.str.trim()).map((i) => ({ ...i, str: i.str.trim() }))

/** Deutsches Datum TT.MM.JJJJ → ISO JJJJ-MM-TT; alles andere → ''. */
export function datumIso(t: string): string {
  const m = DATUM.exec(t.trim()); if (!m) return ''
  const [d, mo, j] = t.trim().split('.')
  return `${j}-${mo}-${d}`
}

/** Liest die Felder aus den Textteilen einer Seite. Erkannt wird nur, was die Beschriftungen des Formulars an der richtigen Stelle hat. */
export function leseAnforderung(roh: PdfText[]): { daten: AnforderungDaten; erkannt: boolean; feld: UnterschriftFeld | null } {
  const items = sauber(roh)
  const finde = (begriff: string) => items.find((i) => i.str.toLowerCase().startsWith(begriff.toLowerCase()))
  const erkannt = !!finde('Anforderung Gerüstbauarbeiten')
  const daten = { ...LEERE_ANFORDERUNG }
  if (!erkannt) return { daten, erkannt, feld: null }
  const zeile = (y: number) => items.filter((i) => Math.abs(i.y - y) <= ZEILE).sort((a, b) => a.x - b.x)
  /** Wert rechts von einer Beschriftung, vor der nächsten Beschriftung derselben Zeile (xBis) */
  const rechts = (label: string, xVon: number, xBis: number): string => {
    const l = finde(label); if (!l) return ''
    return zeile(l.y).filter((i) => i.x > xVon && i.x < xBis && i !== l).map((i) => i.str).join(' ').trim()
  }
  const sc = finde('Scaffeye Bezeichnung')
  if (sc) daten.scaffeye = items.filter((i) => Math.abs(i.x - sc.x) <= 8 && i.y < sc.y && i.y > sc.y - 22).map((i) => i.str).join(' ').trim()
  const auf = finde('Aufbaudatum')
  if (auf) daten.aufbaudatum = zeile(auf.y).map((i) => i.str).find((s) => DATUM.test(s)) || ''
  const bau = finde('Baustelle:'), art = finde('Gerüstart:'), br = finde('Breiten:'), lk = finde('Lastklasse:')
  const bis = (l: PdfText | undefined, fallback: number) => (l ? l.x : fallback)
  if (bau) daten.baustelle = rechts('Baustelle:', bau.x + 40, bis(finde('Zus. Gerüstausst.'), 260) - 1)
  if (art) daten.geruestart = rechts('Gerüstart:', art.x + 40, bis(finde('Std.:'), 260) - 1)
  if (br) daten.breiten = rechts('Breiten:', br.x + 30, 600)
  if (lk) daten.lastklasse = rechts('Lastklasse:', lk.x + 40, 600)
  const durch = finde('Angefordert durch:'), am = finde('Angefordert am:')
  if (durch && am) daten.angefordert_durch = rechts('Angefordert durch:', durch.x + 60, am.x - 1)
  if (am) daten.angefordert_am = rechts('Angefordert am:', am.x + 60, 600)
  const sach = finde('Sachkonto:'), kon = finde('Kontierung:')
  if (sach && kon) daten.sachkonto = rechts('Sachkonto:', sach.x + 40, kon.x - 1)
  if (kon) daten.kontierung = rechts('Kontierung:', kon.x + 40, 600)
  const bem = finde('Bemerkung/Begründung')
  const anf = finde('Angefordert durch:')
  if (bem && anf) {
    // Der Text kann im selben Textstück wie die Beschriftung stehen („Bemerkung/Begründung Mehraufwand: Text“) oder darunter
    const imLabel = bem.str.replace(/^Bemerkung\/Begründung(\s+Mehraufwand)?\s*:?\s*/i, '').trim()
    const darunter = items.filter((i) => i.y < bem.y - 3 && i.y > anf.y + 12).sort((a, b) => b.y - a.y || a.x - b.x).map((i) => i.str)
    daten.bemerkung = [imLabel, ...darunter].filter(Boolean).join(' ').trim()
  }
  // Feld „Für AN“: die Datumszeile direkt darunter (gleiche Spalte, nächstliegend unterhalb)
  const fuerAn = items.find((i) => i.str === 'Für AN') // genau: „Für Anforderer“ beginnt ebenso
  const datumZeile = fuerAn ? items.filter((i) => i.str.startsWith('Datum') && Math.abs(i.x - fuerAn.x) <= 8 && i.y < fuerAn.y).sort((a, b) => b.y - a.y)[0] : undefined
  const feld = fuerAn && datumZeile ? { fuerAnX: fuerAn.x, fuerAnY: fuerAn.y, datumX: datumZeile.x, datumY: datumZeile.y } : null
  return { daten, erkannt, feld }
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-zäöüß0-9 ]/g, ' ').split(/\s+/).filter(Boolean)
/** Passende Leistung zur Gerüstart: genau eine Leistung, deren Text alle Wörter der Gerüstart enthält. Sonst null (nichts raten). */
export function leistungZurGeruestart<T extends { leistungstext: string }>(geruestart: string, leistungen: T[]): T | null {
  const w = norm(geruestart); if (!w.length) return null
  const treffer = leistungen.filter((l) => { const t = norm(l.leistungstext); return w.every((x) => t.some((y) => y === x || y.startsWith(x))) })
  return treffer.length === 1 ? treffer[0] : null
}
