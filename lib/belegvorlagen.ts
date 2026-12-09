// ============================================================
// SCAFFOLD OS – Belegvorlagen (reine Logik, ohne Datenbank)
//
// Zentrale Textbausteine für Angebot, Auftragsbestätigung (AB) und Lieferschein.
// Platzhalter werden in den jeweiligen PDFs beim Erstellen eingesetzt.
// Platzhalter:
//   {kunde}, {anrede}, {bestellnummer}, {ab_nummer}, {datum},
//   {projekt}, {objekt}, {sachbearbeiter}, {firmenname}
// ============================================================

export type Kundenart = 'gewerblich' | 'privat'

export interface Belegvorlagen {
  angebotstextGewerblich: string
  angebotstextPrivat: string
  abBegleittext: string
  abHinweisDiebstahl: string
  abHinweisParabolspiegel: string
  abGrussformel: string
  lieferscheinBegleittext: string
}

export const LEER: Belegvorlagen = {
  angebotstextGewerblich: '',
  angebotstextPrivat: '',
  abBegleittext: '',
  abHinweisDiebstahl: '',
  abHinweisParabolspiegel: '',
  abGrussformel: '',
  lieferscheinBegleittext: '',
}

/** Vorbelegung, die eine Firma beim Einrichten übernehmen kann. */
export const STANDARD_TEXTE: Belegvorlagen = {
  angebotstextGewerblich: 'Sehr geehrte Damen und Herren,\n\nvielen Dank für Ihre Anfrage. Gemäß unseren Bedingungen für die Vermietung und Montage von Gerüsten unterbreiten wir Ihnen folgendes Angebot für das o. g. Objekt.',
  angebotstextPrivat: 'Sehr geehrte/r {anrede} {kunde},\n\nvielen Dank für Ihre Anfrage. Gerne unterbreiten wir Ihnen folgendes Angebot für die Gerüstarbeiten am o. g. Objekt. Bei Rückfragen stehen wir Ihnen jederzeit zur Verfügung.',
  abBegleittext: 'gemäß unseren Bedingungen für die Vermietung und Montage von Gerüsten bestätigen wir den uns erteilten Auftrag für o. g. Objekt wie folgt:\n\nBitte beachten Sie, dass ab Auftragseingang eine Vorlaufzeit aktuell von 1-2 Wochen besteht. Dies kann sich jedoch täglich ändern. Bitte stimmen Sie Ihre Termine rechtzeitig mit uns ab.',
  abHinweisDiebstahl: 'Der Auftragnehmer überlässt dem Auftraggeber für die Zeit der Gebrauchsüberlassung sein Gerüstmaterial zur Nutzung. Insofern finden die Vorschriften über das Mietrecht Anwendung.\n\nDer Auftraggeber nimmt vor Beginn der vereinbarten Gerüstarbeiten eine Beurteilung der Gefahr des Abhandenkommens des überlassenen Materials vor, welche sich entsprechend der ständigen Rechtsprechung in jedem Fall an folgenden Kriterien orientiert:\n\n· Größe und der Umfang der Baustelle\n· Anzahl der dort tätigen Bauhandwerker\n· Ausmaß des personellen Wechsels und Verkehrs auf der Baustelle\n· bedingt das Bauvorhaben besondere Sicherungsanforderungen\n· Umgebung und die Örtlichkeit der Baustelle\n· Vorkommen und Häufigkeit von Diebstählen in der Vergangenheit\n\nDer Auftraggeber verpflichtet sich, zu jedem Zeitpunkt die geeigneten, erforderlichen und ihm zumutbaren Maßnahmen zu ergreifen, um ein Abhandenkommen des überlassenen Materials entgegenzutreten.',
  abHinweisParabolspiegel: 'Parabolspiegel sind vor dem Gerüstaufbau bauseits zu entfernen bzw. zu demontieren. Sollte während der Montage der Parabolspiegel einen weiteren Aufbau nicht ermöglichen, wird dieser durch unser Personal demontiert und am Gerüst befestigt. Bitte beachten Sie, dass wir keinerlei Schäden übernehmen und Sie den Parabolspiegel neu ausrichten lassen müssen.\n\nDes Weiteren kann es zu Bildübertragungsstörungen kommen, da wir ausschließlich Stahlgerüste aufstellen.',
  abGrussformel: 'Wir danken für die Auftragserteilung und sichern Ihnen schon heute eine sach- und termingerechte Ausführung zu.\n\nWir bitten Sie, die Ihnen vorliegende Auftragsbestätigung unterzeichnet an uns zurückzusenden. Bei Nicht-Unterzeichnung gehen wir davon aus, dass uns der Auftrag nicht erteilt wird.',
  lieferscheinBegleittext: 'Hiermit bestätigen wir die Lieferung bzw. Rücknahme folgender Gerüstmaterialien. Bitte prüfen Sie die Positionen und bestätigen Sie den Empfang mit Unterschrift.',
}

export const LIMITS = { textMax: 5000, grussMax: 1000 }

export type PlatzhalterFelder = Partial<{
  kunde: string; anrede: string; bestellnummer: string; ab_nummer: string; datum: string;
  projekt: string; objekt: string; sachbearbeiter: string; firmenname: string;
}>

const PLATZHALTER: readonly (keyof PlatzhalterFelder)[] = [
  'kunde', 'anrede', 'bestellnummer', 'ab_nummer', 'datum',
  'projekt', 'objekt', 'sachbearbeiter', 'firmenname',
]

/** Setzt Platzhalter ein. Unbekannte Platzhalter bleiben stehen. Fehlende Werte werden zu leer. */
export function einsetzen(vorlage: string | null | undefined, felder: PlatzhalterFelder): string {
  const t = (vorlage ?? '').trim()
  if (!t) return ''
  return t.replace(/\{([a-z_]+)\}/g, (_, name: string) => {
    if (!(PLATZHALTER as readonly string[]).includes(name)) return `{${name}}`
    const v = (felder as any)[name]
    return typeof v === 'string' ? v : v == null ? '' : String(v)
  })
}

/** Wählt den Angebotstext anhand der Kundenart. */
export function waehleAngebotstext(vorlagen: Pick<Belegvorlagen, 'angebotstextGewerblich' | 'angebotstextPrivat'>, art: Kundenart): string {
  return art === 'privat' ? vorlagen.angebotstextPrivat : vorlagen.angebotstextGewerblich
}

/** Validierung einer Eingabe: Längenbegrenzungen. Fehler als Satz oder null. */
export function pruefeBelegvorlagen(b: Partial<Belegvorlagen>): string | null {
  const felder: (keyof Belegvorlagen)[] = ['angebotstextGewerblich', 'angebotstextPrivat', 'abBegleittext', 'abHinweisDiebstahl', 'abHinweisParabolspiegel', 'lieferscheinBegleittext']
  for (const f of felder) if (typeof b[f] === 'string' && (b[f] as string).length > LIMITS.textMax) return `Der Text ist zu lang (höchstens ${LIMITS.textMax} Zeichen).`
  if (typeof b.abGrussformel === 'string' && b.abGrussformel.length > LIMITS.grussMax) return `Die Grußformel ist zu lang (höchstens ${LIMITS.grussMax} Zeichen).`
  return null
}
