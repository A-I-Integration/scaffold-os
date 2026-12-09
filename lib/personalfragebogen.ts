import { istGueltigeIban, istIsoDatum, KONFESSIONEN } from './personalstamm'

// ============================================================
// SCAFFOLD OS – Personalfragebogen (Vorerfassung der Personaldaten für die Lohnabrechnung)
// Der Mitarbeiter füllt seinen Teil in „Meine Dokumente“ aus und unterschreibt; das Büro ergänzt die Arbeitgeber-Felder.
// Die Felder sind hier an einer Stelle beschrieben; Oberfläche, Prüfung und Druck lesen alle von dieser Liste.
// ============================================================

export type FeldTyp = 'text' | 'datum' | 'zahl' | 'ja_nein' | 'wahl' | 'haken' | 'iban'
export interface Feld { key: string; label: string; typ: FeldTyp; wer: 'ma' | 'buero'; abschnitt: string; optionen?: readonly { value: string; label: string }[]; breit?: boolean; pflicht?: boolean }

const JA_NEIN = [{ value: 'ja', label: 'ja' }, { value: 'nein', label: 'nein' }] as const
const SCHULABSCHLUSS = [{ value: 'ohne', label: 'ohne Schulabschluss' }, { value: 'haupt', label: 'Haupt-/Volksschulabschluss' }, { value: 'mittlere_reife', label: 'Mittlere Reife / gleichwertiger Abschluss' }, { value: 'abitur', label: 'Abitur / Fachabitur' }] as const
const BERUFSABSCHLUSS = [{ value: 'ohne', label: 'ohne beruflichen Ausbildungsabschluss' }, { value: 'ausbildung', label: 'Anerkannte Berufsausbildung' }, { value: 'meister', label: 'Meister / Techniker / gleichwertiger Fachschulabschluss' }, { value: 'bachelor', label: 'Bachelor' }, { value: 'master', label: 'Diplom / Magister / Master / Staatsexamen' }, { value: 'promotion', label: 'Promotion' }] as const
const STATUS_BEGINN = [{ value: 'arbeitnehmer', label: 'Arbeitnehmer/in' }, { value: 'elternzeit', label: 'Arbeitnehmer/in in Elternzeit' }, { value: 'arbeitslos', label: 'Arbeitslose/r' }, { value: 'beamter', label: 'Beamtin / Beamter' }, { value: 'hausfrau', label: 'Hausfrau / Hausmann' }, { value: 'schueler', label: 'Schüler/in' }, { value: 'schulentlassen', label: 'Schulentlassene/r' }, { value: 'selbstaendig', label: 'Selbständige/r' }, { value: 'student', label: 'Student/in' }, { value: 'alg', label: 'ALG-/Sozialhilfeempfänger/in' }, { value: 'studienbewerber', label: 'Studienbewerber/in' }, { value: 'wehrdienst', label: 'Wehr-/Zivildienstleistender' }, { value: 'sonstige', label: 'Sonstige' }] as const
const WB_ART = [{ value: 'geringfuegig', label: 'geringfügig entlohnt' }, { value: 'nicht_geringfuegig', label: 'nicht geringfügig entlohnt' }, { value: 'kurzfristig', label: 'kurzfristig beschäftigt' }] as const

const P = 'Persönliche Angaben', B = 'Beschäftigung', S = 'Steuer', V = 'Sozialversicherung', E = 'Entlohnung', W = 'Weitere Beschäftigungen', A = 'Arbeitspapiere'
const wochentage = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'] as const
const WOCHENTAG: Record<(typeof wochentage)[number], string> = { mo: 'Mo', di: 'Di', mi: 'Mi', do: 'Do', fr: 'Fr', sa: 'Sa', so: 'So' }

export const FELDER: Feld[] = [
  { key: 'familienname', label: 'Familienname', typ: 'text', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'vorname', label: 'Vorname', typ: 'text', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'geburtsname', label: 'Geburtsname (falls abweichend)', typ: 'text', wer: 'ma', abschnitt: P },
  { key: 'strasse', label: 'Straße und Hausnummer (mit Anschriftenzusatz)', typ: 'text', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'plz', label: 'PLZ', typ: 'text', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'ort', label: 'Ort', typ: 'text', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'geburtsdatum', label: 'Geburtsdatum', typ: 'datum', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'geschlecht', label: 'Geschlecht', typ: 'wahl', wer: 'ma', abschnitt: P, pflicht: true, optionen: [{ value: 'maennlich', label: 'männlich' }, { value: 'weiblich', label: 'weiblich' }, { value: 'divers', label: 'divers' }] },
  { key: 'sv_nummer', label: 'Versicherungsnummer (laut Sozialversicherungsausweis)', typ: 'text', wer: 'ma', abschnitt: P },
  { key: 'geburtsort_land', label: 'Geburtsort und -land (nur bei fehlender Versicherungsnummer)', typ: 'text', wer: 'ma', abschnitt: P },
  { key: 'schwerbehindert', label: 'Schwerbehindert', typ: 'wahl', wer: 'ma', abschnitt: P, optionen: JA_NEIN },
  { key: 'staatsangehoerigkeit', label: 'Staatsangehörigkeit', typ: 'text', wer: 'ma', abschnitt: P, pflicht: true },
  { key: 'iban', label: 'IBAN', typ: 'iban', wer: 'ma', abschnitt: P },
  { key: 'bic', label: 'BIC', typ: 'text', wer: 'ma', abschnitt: P },
  { key: 'barzahlung', label: 'Barzahlung (statt Überweisung)', typ: 'haken', wer: 'ma', abschnitt: P },

  { key: 'schulabschluss', label: 'Höchster Schulabschluss', typ: 'wahl', wer: 'ma', abschnitt: B, optionen: SCHULABSCHLUSS },
  { key: 'berufsabschluss', label: 'Höchste Berufsausbildung', typ: 'wahl', wer: 'ma', abschnitt: B, optionen: BERUFSABSCHLUSS },
  { key: 'status_beginn', label: 'Status bei Beginn der Beschäftigung', typ: 'wahl', wer: 'ma', abschnitt: B, optionen: STATUS_BEGINN },
  { key: 'status_sonstige', label: 'Sonstiger Status (falls „Sonstige“)', typ: 'text', wer: 'ma', abschnitt: B },
  { key: 'personalnummer', label: 'Personalnummer', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'arbeitnehmernummer_sozialkasse', label: 'Arbeitnehmernummer Sozialkasse Bau', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'eintrittsdatum', label: 'Eintrittsdatum', typ: 'datum', wer: 'buero', abschnitt: B },
  { key: 'ersteintrittsdatum', label: 'Ersteintrittsdatum', typ: 'datum', wer: 'buero', abschnitt: B },
  { key: 'beschaeftigungsbetrieb', label: 'Beschäftigungsbetrieb', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'berufsbezeichnung', label: 'Berufsbezeichnung', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'taetigkeit', label: 'Ausgeübte Tätigkeit', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'urlaubsanspruch', label: 'Urlaubsanspruch (Tage je Kalenderjahr)', typ: 'zahl', wer: 'buero', abschnitt: B },
  { key: 'arbeitszeit_art', label: 'Arbeitszeit', typ: 'wahl', wer: 'buero', abschnitt: B, optionen: [{ value: 'vollzeit', label: 'Vollzeit' }, { value: 'teilzeit', label: 'Teilzeit' }] },
  ...wochentage.map((t): Feld => ({ key: `az_${t}`, label: `Arbeitszeit ${WOCHENTAG[t]} (Std.)`, typ: 'zahl', wer: 'buero', abschnitt: B })),
  { key: 'kostenstelle', label: 'Kostenstelle / Abteilungsnummer', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'personengruppe', label: 'Personengruppe', typ: 'text', wer: 'buero', abschnitt: B },
  { key: 'im_baugewerbe_seit', label: 'Im Baugewerbe beschäftigt seit', typ: 'datum', wer: 'buero', abschnitt: B },

  { key: 'steuer_id', label: 'Steuer-Identifikationsnummer', typ: 'text', wer: 'ma', abschnitt: S },
  { key: 'kinderfreibetraege', label: 'Kinderfreibeträge', typ: 'text', wer: 'ma', abschnitt: S },
  { key: 'steuerklasse', label: 'Steuerklasse / Faktor', typ: 'text', wer: 'ma', abschnitt: S },
  { key: 'konfession', label: 'Konfession', typ: 'wahl', wer: 'ma', abschnitt: S, optionen: KONFESSIONEN },
  { key: 'finanzamt_nr', label: 'Finanzamt-Nummer', typ: 'text', wer: 'buero', abschnitt: S },
  { key: 'pauschalierung', label: 'Pauschalierung', typ: 'wahl', wer: 'buero', abschnitt: S, optionen: [{ value: '2', label: '2 %' }, { value: '20', label: '20 %' }] },
  { key: 'abwaelzung', label: 'Abwälzung an Arbeitnehmer', typ: 'wahl', wer: 'buero', abschnitt: S, optionen: JA_NEIN },

  { key: 'krankenversicherung', label: 'Krankenversicherung', typ: 'wahl', wer: 'ma', abschnitt: V, optionen: [{ value: 'gesetzlich', label: 'gesetzlich' }, { value: 'privat', label: 'privat' }] },
  { key: 'krankenkasse', label: 'Name Krankenkasse / private Versicherung', typ: 'text', wer: 'ma', abschnitt: V },
  { key: 'uv_gefahrentarif', label: 'UV-Gefahrentarif', typ: 'text', wer: 'buero', abschnitt: V },
  { key: 'deuev_status', label: 'DEÜV-Status', typ: 'text', wer: 'buero', abschnitt: V },
  { key: 'rv_befreiung', label: 'Nur bei geringfügig Beschäftigten: Antrag auf Befreiung von der Versicherungspflicht in der Rentenversicherung wurde gestellt', typ: 'haken', wer: 'ma', abschnitt: V, breit: true },

  ...[1, 2].flatMap((n): Feld[] => [
    { key: `lohn${n}_bezeichnung`, label: `Entlohnung ${n}: Bezeichnung`, typ: 'text', wer: 'buero', abschnitt: E },
    { key: `lohn${n}_betrag`, label: `Entlohnung ${n}: Betrag`, typ: 'text', wer: 'buero', abschnitt: E },
    { key: `lohn${n}_gueltig_ab`, label: `Entlohnung ${n}: gültig ab`, typ: 'datum', wer: 'buero', abschnitt: E },
    { key: `lohn${n}_stundenlohn`, label: `Entlohnung ${n}: Stundenlohn`, typ: 'text', wer: 'buero', abschnitt: E },
    { key: `lohn${n}_stundenlohn_ab`, label: `Entlohnung ${n}: Stundenlohn gültig ab`, typ: 'datum', wer: 'buero', abschnitt: E },
  ]),
  { key: 'vwl_empfaenger', label: 'VWL (nur wenn Vertrag vorliegt): Empfänger', typ: 'text', wer: 'buero', abschnitt: E },
  { key: 'vwl_betrag', label: 'VWL: Betrag', typ: 'text', wer: 'buero', abschnitt: E },
  { key: 'vwl_ag_anteil', label: 'VWL: Arbeitgeberanteil (monatlich)', typ: 'text', wer: 'buero', abschnitt: E },
  { key: 'vwl_seit', label: 'VWL: seit wann', typ: 'datum', wer: 'buero', abschnitt: E },
  { key: 'vwl_vertragsnr', label: 'VWL: Vertragsnummer', typ: 'text', wer: 'buero', abschnitt: E },
  { key: 'vwl_iban', label: 'VWL: IBAN', typ: 'iban', wer: 'buero', abschnitt: E },
  { key: 'vwl_bic', label: 'VWL: BIC', typ: 'text', wer: 'buero', abschnitt: E },

  { key: 'weitere_beschaeftigungen', label: 'Üben Sie weitere Beschäftigungen aus?', typ: 'wahl', wer: 'ma', abschnitt: W, optionen: JA_NEIN, pflicht: true },
  ...[1, 2].flatMap((n): Feld[] => [
    { key: `wb${n}_von`, label: `Weitere Beschäftigung ${n}: von`, typ: 'datum', wer: 'ma', abschnitt: W },
    { key: `wb${n}_bis`, label: `Weitere Beschäftigung ${n}: bis`, typ: 'datum', wer: 'ma', abschnitt: W },
    { key: `wb${n}_arbeitgeber`, label: `Weitere Beschäftigung ${n}: Arbeitgeber`, typ: 'text', wer: 'ma', abschnitt: W },
    { key: `wb${n}_art`, label: `Weitere Beschäftigung ${n}: Art der Tätigkeit`, typ: 'wahl', wer: 'ma', abschnitt: W, optionen: WB_ART },
    { key: `wb${n}_stunden`, label: `Weitere Beschäftigung ${n}: wöchentliche Arbeitszeit`, typ: 'text', wer: 'ma', abschnitt: W },
  ]),
  { key: 'zusammenrechnung_450', label: 'Ergibt die Zusammenrechnung der monatlichen Arbeitsentgelte mehr als 450 EUR? (Hinweis für den Arbeitgeber)', typ: 'wahl', wer: 'buero', abschnitt: W, optionen: JA_NEIN, breit: true },
  { key: 'bea_widerspruch', label: 'Ich widerspreche der elektronischen Übermittlung der Arbeits- und Nebeneinkommensbescheinigungen an die Bundesagentur für Arbeit (Bea)', typ: 'haken', wer: 'ma', abschnitt: W, breit: true },

  ...[['pap_arbeitsvertrag', 'Arbeitsvertrag liegt vor'], ['pap_lst_vorarbeitgeber', 'Bescheinigung über Lohnsteuerabzug / Beschäftigungstage bei Vorarbeitgebern liegt vor'], ['pap_sv_ausweis', 'SV-Ausweis liegt vor'], ['pap_rv_befreiung', 'Antrag Befreiung RV-Pflicht liegt vor'], ['pap_pkv', 'Bescheinigung der privaten Krankenversicherung liegt vor'], ['pap_vwl', 'VWL-Vertrag liegt vor'], ['pap_schulbescheinigung', 'Schul-/Studienbescheinigung liegt vor'], ['pap_schwerbehinderung', 'Schwerbehindertenausweis hat vorgelegen'], ['pap_sozialkasse', 'Unterlagen Sozialkasse Bau/Maler liegen vor']]
    .map(([key, label]): Feld => ({ key, label, typ: 'haken', wer: 'buero', abschnitt: A })),
]

export const ABSCHNITTE = [P, B, S, V, E, W, A]
export const FELD_NACH_KEY: Record<string, Feld> = Object.fromEntries(FELDER.map((f) => [f.key, f]))
export type FragebogenDaten = Record<string, string | boolean>
export const felderFuer = (wer: 'ma' | 'buero') => FELDER.filter((f) => f.wer === wer)

const TEXT_MAX = 200

/** Bereinigt die Eingabe: nur bekannte Felder des erlaubten Teils, passender Typ, begrenzte Länge. Leere Werte entfallen. */
export function bereinige(eingabe: unknown, wer: 'ma' | 'buero'): { ok: true; daten: FragebogenDaten } | { ok: false; fehler: string } {
  if (!eingabe || typeof eingabe !== 'object' || Array.isArray(eingabe)) return { ok: false, fehler: 'Angaben fehlen.' }
  const roh = eingabe as Record<string, unknown>
  const daten: FragebogenDaten = {}
  for (const f of felderFuer(wer)) {
    const v = roh[f.key]
    if (v === undefined || v === null || v === '' || v === false) continue
    if (f.typ === 'haken') { if (v === true) daten[f.key] = true; continue }
    if (typeof v !== 'string') return { ok: false, fehler: `„${f.label}“ ist ungültig.` }
    const t = v.trim()
    if (!t) continue
    if (t.length > TEXT_MAX) return { ok: false, fehler: `„${f.label}“ ist zu lang.` }
    if (f.typ === 'datum' && !istIsoDatum(t)) return { ok: false, fehler: `„${f.label}“ ist kein gültiges Datum.` }
    if (f.typ === 'wahl' && !f.optionen!.some((o) => o.value === t)) return { ok: false, fehler: `„${f.label}“: ungültige Auswahl.` }
    if (f.typ === 'iban' && !istGueltigeIban(t)) return { ok: false, fehler: `„${f.label}“ ist keine gültige IBAN.` }
    if (f.typ === 'zahl' && !/^\d{1,3}([.,]\d{1,2})?$/.test(t)) return { ok: false, fehler: `„${f.label}“ muss eine Zahl sein.` }
    daten[f.key] = f.typ === 'iban' ? t.replace(/\s+/g, '').toUpperCase() : t
  }
  return { ok: true, daten }
}

/** Pflichtangaben des Mitarbeiters, die zum Abgeben fehlen. */
export function fehlendePflicht(daten: FragebogenDaten): string[] {
  const fehlend = felderFuer('ma').filter((f) => f.pflicht && !daten[f.key]).map((f) => f.label)
  if (!daten.iban && !daten.barzahlung) fehlend.push('IBAN (oder Barzahlung ankreuzen)')
  if (daten.weitere_beschaeftigungen === 'ja' && !daten.wb1_arbeitgeber) fehlend.push('Weitere Beschäftigung 1: Arbeitgeber')
  return fehlend
}

/** Stabile Zeichenkette der Mitarbeiter-Angaben (Schlüssel sortiert) für die Prüfsumme. */
export const kanonisch = (daten: FragebogenDaten) => JSON.stringify(Object.keys(daten).sort().map((k) => [k, daten[k]]))

type Stamm = { first_name?: string | null; last_name?: string | null; personalnummer?: string | null }
type Pers = Partial<Record<'geburtsname' | 'geburtsdatum' | 'staatsangehoerigkeit' | 'strasse' | 'plz' | 'ort' | 'sv_nummer' | 'steuer_id' | 'iban' | 'bic' | 'krankenkasse' | 'konfession' | 'eintrittsdatum' | 'taetigkeit', string | null>> & { steuerklasse?: number | string | null; kinderfreibetraege?: number | string | null }
const s = (v: unknown) => (v === null || v === undefined || String(v).trim() === '' ? undefined : String(v).trim())

/** Vorbelegung aus dem Personalstamm; Mitarbeiter und Büro korrigieren selbst. */
export function vorbelegung(ma: Stamm, p: Pers | null): { ma: FragebogenDaten; buero: FragebogenDaten } {
  const nur = (o: Record<string, string | undefined>): FragebogenDaten => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as FragebogenDaten
  return {
    ma: nur({ familienname: s(ma.last_name), vorname: s(ma.first_name), geburtsname: s(p?.geburtsname), strasse: s(p?.strasse), plz: s(p?.plz), ort: s(p?.ort), geburtsdatum: s(p?.geburtsdatum), staatsangehoerigkeit: s(p?.staatsangehoerigkeit), sv_nummer: s(p?.sv_nummer), iban: s(p?.iban), bic: s(p?.bic), steuer_id: s(p?.steuer_id), steuerklasse: s(p?.steuerklasse), kinderfreibetraege: s(p?.kinderfreibetraege), krankenkasse: s(p?.krankenkasse), konfession: s(p?.konfession) }),
    buero: nur({ personalnummer: s(ma.personalnummer), eintrittsdatum: s(p?.eintrittsdatum), taetigkeit: s(p?.taetigkeit) }),
  }
}

export const wertText = (f: Feld, v: string | boolean | undefined): string => {
  if (v === undefined || v === '') return ''
  if (f.typ === 'haken') return v === true ? 'ja' : ''
  if (f.typ === 'wahl') return f.optionen!.find((o) => o.value === v)?.label ?? String(v)
  if (f.typ === 'datum') { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v)); return m ? `${m[3]}.${m[2]}.${m[1]}` : String(v) }
  return String(v)
}

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
/** Druckfertiges Blatt mit allen Angaben (Mitarbeiter und Büro) und, falls vorhanden, der Unterschrift. */
export function fragebogenDruckHtml(name: string, daten: FragebogenDaten, unterschrift?: { bild: string; am: string; hash?: string | null }): string {
  const bildOk = unterschrift && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(unterschrift.bild)
  const abschnitte = ABSCHNITTE.map((a) => {
    const zeilen = FELDER.filter((f) => f.abschnitt === a).map((f) => `<tr class="${f.wer}"><th>${esc(f.label)}</th><td>${esc(wertText(f, daten[f.key]))}</td></tr>`).join('')
    return `<h2>${esc(a)}</h2><table>${zeilen}</table>`
  }).join('')
  const fuss = bildOk
    ? `<p class="erkl">Erklärung des Arbeitnehmers: Ich versichere, dass die vorstehenden Angaben der Wahrheit entsprechen. Ich verpflichte mich, meinem Arbeitgeber alle Änderungen, insbesondere in Bezug auf weitere Beschäftigungen (in Bezug auf Art, Dauer und Entgelt) unverzüglich mitzuteilen.</p><div><img src="${unterschrift!.bild}" alt="Unterschrift" style="height:60pt"><p style="font-size:9pt;margin:4pt 0 0">Digital unterschrieben am ${esc(unterschrift!.am)}${unterschrift!.hash ? `<br>Prüfsumme (SHA-256) der Mitarbeiter-Angaben: ${esc(unterschrift!.hash)}` : ''}</p></div>`
    : `<p class="erkl">Erklärung des Arbeitnehmers: Ich versichere, dass die vorstehenden Angaben der Wahrheit entsprechen. Ich verpflichte mich, meinem Arbeitgeber alle Änderungen, insbesondere in Bezug auf weitere Beschäftigungen (in Bezug auf Art, Dauer und Entgelt) unverzüglich mitzuteilen.</p><p>Datum, Unterschrift Arbeitnehmer: ______________________</p>`
  return `<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Personalfragebogen ${esc(name)}</title><style>@page{size:A4;margin:15mm}body{font:9.5pt/1.35 Arial,Helvetica,sans-serif;color:#000}h1{font-size:15pt;margin:0 0 4pt}h2{font-size:11pt;margin:12pt 0 3pt;border-bottom:1px solid #000}table{width:100%;border-collapse:collapse}th,td{border:1px solid #999;padding:2pt 5pt;text-align:left;vertical-align:top}th{width:55%;font-weight:normal}tr.buero th,tr.buero td{background:#eee}.erkl{margin-top:14pt}.hinweis{font-size:8.5pt;color:#444}</style></head><body><h1>Personalfragebogen</h1><p class="hinweis">für geringfügig oder kurzfristig Beschäftigte · grau hinterlegte Felder sind vom Arbeitgeber auszufüllen · Mitarbeiter: ${esc(name)}</p>${abschnitte}${fuss}<p class="hinweis">Bei Minderjährigen: zusätzlich Unterschrift des gesetzlichen Vertreters auf dem Ausdruck.</p></body></html>`
}
