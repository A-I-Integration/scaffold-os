// ============================================================
// SCAFFOLD OS – Aufmaß zurücksetzen (reine Regeln, ohne Browser/DB)
//
// Der Knopf „Aufmaß zurücksetzen" im Cockpit leert ein Aufmaß so, dass
// Schritt 1–6 wieder neu ausgefüllt werden können. Es BLEIBT:
//   • Kunde (Name, Kundenstamm-Verknüpfung, Ansprechpartner, Bauleiter)
//   • Baustelle (Adresse, Bezeichnung, Land) und Projektart
//   • Termine (Projektbeginn, Projektende, Arbeitszeiten)
//   • Nummern und alles, was nicht zum Aufmaß selbst gehört
//     (Bauvorhaben-Nr., Angebots-Nr., Vorhaltung, Abrechnungsstand …)
// Es wird GELEERT: Gebäude/Fassaden, Gerüst, Sicherheit, Material,
// Planung, Berechnung und Angebotsstand, Scan-/Foto-/Plan-Auswertungen.
//
// GESPERRT, sobald Geschäftsvorgänge daran hängen (Angebot versendet
// oder angenommen, Zwischenaufmaße, Nachträge, Abbauereignisse,
// berechnete Vorhaltezeiträume, Lager-Automatik) oder das Projekt
// abgeschlossen ist. Dort würde ein Zurücksetzen Belege entwerten.
// ============================================================

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {})

/** Felder aus Schritt 1, die beim Zurücksetzen erhalten bleiben (Kunde, Baustelle, Termine). */
export const BEHALTENE_STEP1_FELDER = [
  'name', 'customerId', 'projektart',
  'adresse', 'baustelle', 'land',
  'ansprechpartnerName', 'ansprechpartnerTelefon', 'ansprechpartnerEmail',
  'bauleiterName', 'bauleiterTelefon', 'bauleiterEmail',
  'projektbeginn', 'projektende', 'arbeitszeiten',
] as const

/** Aufmaß-Inhalte auf oberster Ebene von projects.data, die beim Zurücksetzen entfernt werden. */
export const GELEERTE_DATEN_SCHLUESSEL = [
  'step2', 'step3', 'step4', 'step5', 'step6',
  'kiResult', 'materialList', 'dispositionsplan',
  'angebotAnpassungen', 'angebotRueckmeldungen', 'angebotsStatus', 'preisModus', 'festpreisProM2', 'pauschale',
  'lidarMeasurements', 'grundrissAnalyse', 'grundrissAnalyseStrukturiert', 'fotoAnalyse', 'fotoAnalyseStrukturiert',
] as const

function nichtLeer(v: unknown): boolean {
  if (Array.isArray(v)) return v.length > 0
  if (v && typeof v === 'object') return Object.keys(v as Obj).length > 0
  return v !== undefined && v !== null && v !== '' && v !== false
}

/** Grund, warum das Aufmaß NICHT zurückgesetzt werden darf – oder null, wenn es erlaubt ist. */
export function zuruecksetzenGesperrt(projekt: { status?: unknown; data?: unknown }): string | null {
  const d = obj(projekt.data)
  if (projekt.status === 'completed') return 'Das Projekt ist abgeschlossen. Bitte zuerst wieder öffnen.'
  const st = typeof d.angebotsStatus === 'string' ? d.angebotsStatus : ''
  if (st === 'versendet' || st === 'angenommen') return 'Das Angebot wurde schon versendet oder angenommen. Ein Zurücksetzen würde den Beleg entwerten.'
  if (nichtLeer(d.zwischenaufmasse)) return 'Für dieses Projekt gibt es Zwischenaufmaße. Ein Zurücksetzen ist nicht möglich.'
  if (nichtLeer(d.nachtraege)) return 'Für dieses Projekt gibt es Nachträge. Ein Zurücksetzen ist nicht möglich.'
  if (nichtLeer(d.positionsEreignisse)) return 'Für dieses Projekt gibt es Abbau-Ereignisse. Ein Zurücksetzen ist nicht möglich.'
  if (nichtLeer(d.vorhaltePerioden)) return 'Für dieses Projekt sind Vorhaltezeiträume berechnet. Ein Zurücksetzen ist nicht möglich.'
  if (nichtLeer(d.lagerAutomatikErgebnis)) return 'Für dieses Projekt wurde Material reserviert. Ein Zurücksetzen ist nicht möglich.'
  return null
}

/** Neue projects.data nach dem Zurücksetzen: Kunde, Baustelle, Termine und fremde Daten bleiben, das Aufmaß ist leer. */
export function zurueckgesetzteDaten(data: unknown): Obj {
  const alt = obj(data)
  const neu: Obj = { ...alt }
  for (const k of GELEERTE_DATEN_SCHLUESSEL) delete neu[k]
  const s1 = obj(alt.step1)
  const step1: Obj = {}
  for (const k of BEHALTENE_STEP1_FELDER) if (k in s1) step1[k] = s1[k]
  neu.step1 = step1
  return neu
}
