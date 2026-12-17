// ============================================================
// SCAFFOLD OS – Leistungsverzeichnis aus einer PDF (Text oder Scan) lesen – reine Logik
//
// Eingabe ist der erkannte Text je Seite (PDF-Textebene oder Texterkennung eines Scans). Gelesen werden nur Dinge, die dort stehen:
// Titel (Gliederung „02.01. Gerüstbauarbeiten“), Positionen (Ordnungszahl „02.01.0001.“, Menge, Einheit, Kurztext, Langtext).
// Kopf- und Fußzeilen der Seiten, Zwischensummen und Hinweise ohne Position werden nicht übernommen.
// Preise werden nicht gelesen: Sie sind in der Preisanfrage leer und trägt das Büro selbst ein.
// Was die Texterkennung nicht sicher liest (z. B. keine Menge), wird mit `unsicher` markiert; erfunden wird nichts.
// ============================================================

export interface LvEintrag {
  art: 'titel' | 'position'
  oz: string
  /** Titel: Überschrift; Position: erste Zeile unter der Ordnungszahl */
  kurztext: string
  langtext: string
  menge: number | null
  einheit: string
  /** Seite (ab 1), auf der der Eintrag beginnt */
  seite: number
  /** Menge oder Einheit konnten nicht gelesen werden */
  unsicher: boolean
  /** „nur EP“ hinter der Menge: Eventualposition, geht nicht in die Summe ein */
  nurEp?: boolean
}

export interface LvLesung {
  eintraege: LvEintrag[]
  /** Hinweise für die Anzeige, z. B. „3 Positionen ohne lesbare Menge“ */
  hinweise: string[]
}

const EINHEITEN: Record<string, string> = {
  m2: 'm²', 'm²': 'm²', qm: 'm²', m3: 'm³', 'm³': 'm³', cbm: 'm³', m: 'm', lfm: 'm', st: 'Stk.', 'st.': 'Stk.', stk: 'Stk.', 'stk.': 'Stk.',
  psch: 'psch.', 'psch.': 'psch.', pschl: 'psch.', h: 'h', std: 'h', kg: 'kg', t: 't', wo: 'Wo.', 'wo.': 'Wo.', tag: 'Tag', d: 'Tag', stwo: 'Stk./Wo.', mwo: 'm/Wo.', m2wo: 'm²/Wo.', 'm²wo': 'm²/Wo.', l: 'l',
}

const OZ_POSITION = /^(\d{1,3}(?:\.\d{1,3}){1,3}\.\d{3,4})\.?(?=\s|$)/
const TITEL = /^(\d{1,3}(?:\.\d{1,2}){0,2})\.?\s+(\p{Lu}[^\n]{2,100})$/u
const MENGE_EINHEIT = /(\d{1,3}(?:\.\d{3})*,\d{1,3}|\d+,\d{1,3}|\d{1,6})\s+([A-Za-zÄÖÜäöü²³.0-9]{1,6})(?=\s|$)/g
const SEITENKOPF_ENDE = /(Menge\s+AE|StL-?Nr|Ordnungszahl|Kurztext|\bOZ\b.*\bMenge\b)/i
const SEITENFUSS = /(Druckdatum|^\s*Seite:?\s*\d+|^\s*Blatt\s*\d+)/i
const SUMME = /^(Zwischensumme|Summe|Übertrag|Uebertrag|Gesamtsumme|Angebotssumme)\b/i
const RAUSCHEN = /^[\s\-–—_.:,;|'"`~=*]+$/

const zahl = (s: string): number => Number(s.replace(/\./g, '').replace(',', '.'))

/** Findet Menge und Einheit in der Zeile der Ordnungszahl (die Spalten dazwischen sind bei Scans oft Rauschen). */
export function leseMengeEinheit(zeile: string): { menge: number; einheit: string } | null {
  MENGE_EINHEIT.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = MENGE_EINHEIT.exec(zeile))) {
    const einheit = EINHEITEN[m[2].toLowerCase()]
    if (!einheit) continue
    // Zahlen ohne Komma nur nehmen, wenn eine Einheit folgt, die nicht „m“ allein vor Rauschen ist; sonst die erste Zahl mit Komma
    const menge = zahl(m[1])
    if (Number.isFinite(menge)) return { menge, einheit }
  }
  return null
}

const bereinige = (z: string): string => z.replace(/\s+/g, ' ').trim()

// ─── Kompakte Form (z. B. Architekten-Formular): Ordnungszahl „01.1“, Text, Menge und Einheit in derselben Zeile, „nur EP“ für Eventualpositionen ───
const KOMPAKT_POSITION = /^(\d{2}\.\d{1,2})\.?\s+(\S.*)$/
const KOMPAKT_TITEL = /^(\d{2})\.?\s+(\p{Lu}[^\n]{2,100})$/u
const KOMPAKT_KOPF = /\bLEISTUNGEN\b.*\bMENGE\b/i
const KOMPAKT_ENDE = /^(ZUSAMMENSTELLUNG|GESAMT[-\s])/i
const NUR_EP = /\s+nur\s+(EP|GP)\s*$/i

/** Letzte Menge samt Einheit der Zeile: In dieser Form steht die Mengenspalte rechts, im Text davor kommen oft andere Zahlen (z. B. „H= 2,00 m“). */
function leseLetzteMengeEinheit(zeile: string): { menge: number; einheit: string; index: number } | null {
  MENGE_EINHEIT.lastIndex = 0
  let m: RegExpExecArray | null
  let letzte: { menge: number; einheit: string; index: number } | null = null
  while ((m = MENGE_EINHEIT.exec(zeile))) {
    const einheit = EINHEITEN[m[2].toLowerCase()]
    if (!einheit) continue
    const menge = zahl(m[1])
    if (Number.isFinite(menge)) letzte = { menge, einheit, index: m.index }
  }
  return letzte
}

function leseKompakt(seiten: string[]): LvEintrag[] {
  const eintraege: LvEintrag[] = []
  let aktuell: LvEintrag | null = null
  let lang: string[] = []
  const schliesse = () => { if (aktuell) aktuell.langtext = lang.join('\n').trim(); aktuell = null; lang = [] }
  let ende = false
  seiten.forEach((roh, si) => {
    if (ende) return
    const zeilen = roh.replace(/\r/g, '').split('\n')
    const kopf = zeilen.findIndex((z, i) => i < 14 && KOMPAKT_KOPF.test(z))
    for (let i = kopf >= 0 ? kopf + 1 : 0; i < zeilen.length && !ende; i++) {
      const z = bereinige(zeilen[i])
      if (!z || RAUSCHEN.test(z)) continue
      if (KOMPAKT_ENDE.test(z)) { schliesse(); ende = true; break }
      const pos = KOMPAKT_POSITION.exec(z)
      if (pos) {
        schliesse()
        const nurEp = NUR_EP.test(pos[2])
        const rest = pos[2].replace(NUR_EP, '')
        const me = leseLetzteMengeEinheit(rest)
        aktuell = { art: 'position', oz: pos[1], kurztext: bereinige(me ? rest.slice(0, me.index) : rest), langtext: '', menge: me?.menge ?? null, einheit: me?.einheit ?? '', seite: si + 1, unsicher: !me, ...(nurEp ? { nurEp: true } : {}) }
        eintraege.push(aktuell)
        continue
      }
      const ti = KOMPAKT_TITEL.exec(z)
      if (ti) { schliesse(); eintraege.push({ art: 'titel', oz: ti[1], kurztext: bereinige(ti[2]), langtext: '', menge: null, einheit: '', seite: si + 1, unsicher: false }); continue }
      if (aktuell) lang.push(z)
    }
  })
  schliesse()
  return eintraege
}

/** Wandelt den erkannten Text der Seiten in Titel und Positionen. */
export function leseLvAusSeiten(seiten: string[]): LvLesung {
  const standard = leseLvStandard(seiten)
  if (standard.eintraege.some((e) => e.art === 'position')) return standard
  const kompakt = leseKompakt(seiten)
  if (!kompakt.some((e) => e.art === 'position')) return standard
  const hinweise: string[] = []
  const ohneMenge = kompakt.filter((e) => e.art === 'position' && e.unsicher).length
  if (ohneMenge) hinweise.push(`${ohneMenge} ${ohneMenge === 1 ? 'Position hat' : 'Positionen haben'} keine lesbare Menge oder Einheit. Bitte nach dem Übernehmen prüfen.`)
  hinweise.push('Das Verzeichnis wurde in der kompakten Form gelesen (Ordnungszahl wie 01.1, Menge am Zeilenende). Bitte Mengen, Einheiten und „nur EP“ nach dem Übernehmen prüfen.')
  return { eintraege: kompakt, hinweise }
}

function leseLvStandard(seiten: string[]): LvLesung {
  const eintraege: LvEintrag[] = []
  let aktuell: LvEintrag | null = null
  let langZeilen: string[] = []
  let kurzOffen = false

  const schliesse = () => {
    if (aktuell && aktuell.art === 'position') aktuell.langtext = langZeilen.join('\n').replace(/\n{3,}/g, '\n\n').trim()
    aktuell = null; langZeilen = []; kurzOffen = false
  }

  seiten.forEach((roh, si) => {
    const zeilen = roh.replace(/\r/g, '').split('\n')
    // Kopf der Seite bis zur Spaltenüberschrift („Menge AE EP …“) überspringen; fehlt sie, gilt die ganze Seite
    let start = 0
    const kopfEnde = zeilen.findIndex((z, i) => i < 14 && SEITENKOPF_ENDE.test(z))
    if (kopfEnde >= 0) start = kopfEnde + 1
    for (let i = start; i < zeilen.length; i++) {
      const z = bereinige(zeilen[i])
      if (!z || RAUSCHEN.test(z)) { if (aktuell && langZeilen.length && langZeilen[langZeilen.length - 1] !== '') langZeilen.push(''); continue }
      if (SEITENFUSS.test(z)) continue
      if (SUMME.test(z)) { schliesse(); continue }
      const pos = OZ_POSITION.exec(z)
      if (pos) {
        schliesse()
        const me = leseMengeEinheit(z.slice(pos[0].length))
        aktuell = { art: 'position', oz: pos[1].replace(/\.$/, ''), kurztext: '', langtext: '', menge: me?.menge ?? null, einheit: me?.einheit ?? '', seite: si + 1, unsicher: !me }
        eintraege.push(aktuell)
        kurzOffen = true
        continue
      }
      const ti = TITEL.exec(z)
      // Titelzeilen haben höchstens zwei Gliederungsgruppen und stehen nicht mitten im Langtext einer Position, sofern sie wie Text weiterlaufen
      if (ti && !/[,;]$/.test(z) && !(aktuell && !kurzOffen && ti[1].split('.').length > 2)) {
        schliesse()
        aktuell = { art: 'titel', oz: ti[1].replace(/\.$/, ''), kurztext: bereinige(ti[2]), langtext: '', menge: null, einheit: '', seite: si + 1, unsicher: false }
        eintraege.push(aktuell)
        aktuell = null
        continue
      }
      if (!aktuell) continue // Hinweise und Vortexte vor der ersten Position bleiben draußen
      if (kurzOffen) { aktuell.kurztext = z; kurzOffen = false; continue }
      langZeilen.push(z)
    }
  })
  schliesse()

  const hinweise: string[] = []
  const ohneMenge = eintraege.filter((e) => e.art === 'position' && e.unsicher).length
  if (ohneMenge) hinweise.push(`${ohneMenge} ${ohneMenge === 1 ? 'Position hat' : 'Positionen haben'} keine lesbare Menge oder Einheit. Bitte nach dem Übernehmen prüfen.`)
  if (!eintraege.some((e) => e.art === 'position')) hinweise.push('Es wurde keine Position mit Ordnungszahl (z. B. 02.01.0001.) gefunden.')
  return { eintraege, hinweise }
}

/** Titel samt ihren Positionen, damit die Anzeige einen Titel an- oder abwählen kann. */
export interface LvGruppe { titel: LvEintrag | null; positionen: LvEintrag[] }
export function gruppiere(eintraege: LvEintrag[]): LvGruppe[] {
  const gruppen: LvGruppe[] = []
  for (const e of eintraege) {
    if (e.art === 'titel') {
      // Ein Titel, der direkt von einem tieferen Titel gefolgt wird (02. → 02.01.), bleibt nur als Überschrift der Untergruppe stehen
      gruppen.push({ titel: e, positionen: [] })
    } else {
      if (!gruppen.length) gruppen.push({ titel: null, positionen: [] })
      gruppen[gruppen.length - 1].positionen.push(e)
    }
  }
  return gruppen.filter((g) => g.positionen.length > 0)
}

export interface UebernahmeOptionen { mitLangtext: boolean; mitOz: boolean }
export interface UebernommeneZeile { text: string; menge: string; einheit: string; ep: string; eventual: boolean; titel?: boolean; hinweis?: boolean }

const MENGE_TEXT = (m: number | null) => (m === null ? '' : m.toLocaleString('de-DE', { maximumFractionDigits: 3 }))

/** Macht aus den angekreuzten Gruppen die Zeilen des Freien Angebots (Einzelpreis leer, zum Eintragen). */
export function zuAngebotsZeilen(gruppen: LvGruppe[], waehle: (e: LvEintrag) => boolean, opt: UebernahmeOptionen): UebernommeneZeile[] {
  const zeilen: UebernommeneZeile[] = []
  for (const g of gruppen) {
    const pos = g.positionen.filter(waehle)
    if (!pos.length) continue
    if (g.titel) zeilen.push({ text: [opt.mitOz ? g.titel.oz : '', g.titel.kurztext].filter(Boolean).join(' '), menge: '', einheit: '', ep: '', eventual: false, titel: true })
    for (const p of pos) {
      const kopf = [opt.mitOz ? p.oz : '', p.kurztext].filter(Boolean).join(' ')
      zeilen.push({ text: (opt.mitLangtext && p.langtext ? `${kopf}\n${p.langtext}` : kopf).slice(0, 3000), menge: MENGE_TEXT(p.menge), einheit: p.einheit, ep: '', eventual: !!p.nurEp })
    }
  }
  return zeilen
}
