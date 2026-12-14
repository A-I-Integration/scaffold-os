/**
 * Angebot aus einem bestehenden Projekt in ein neues Projekt übernehmen (z. B. dieselbe Anfrage von mehreren Firmen).
 * Kopiert alles, was das Angebot inhaltlich ausmacht (Aufmaß-Schritte, KI-Ergebnis, Anpassungen, Preise, Positionen …).
 * Nicht kopiert werden Identität und Verlauf des Quellprojekts: Kunde, Adresse, Ansprechpartner, Termine, Nummern,
 * Angebotsstatus, Nachträge, Zwischenaufmaße, Vorhaltung/Miete, Bauphasen. Diese behält das Zielprojekt.
 */
type Obj = Record<string, unknown>
const istObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)

/** Oberste Felder in project.data, die zum Verlauf oder zur Identität des Quellprojekts gehören. */
export const NICHT_KOPIEREN: ReadonlySet<string> = new Set([
  'entwurf', 'id',
  'angebotsStatus', 'angebotNr', 'auftragsbestaetigungNr', 'bauvorhabenNr', 'angebotRueckmeldungen',
  'nachtraege', 'zwischenaufmasse', 'positionsEreignisse', 'positionsMiete',
  'vorhaltung', 'vorhaltePerioden', 'mietVerlaengertBis', 'mietAbgerechnetBis',
  'aufmassStand', 'lagerAutomatikErgebnis', 'ladelisteLager', 'bauphasen', 'eintrag', 'eintraege',
])

/** Felder in step1, die das neue Projekt selbst festlegt (Kunde, Baustelle, Ansprechpartner, Termine). */
export const STEP1_EIGEN: readonly string[] = [
  'name', 'adresse', 'baustelle', 'customerId',
  'ansprechpartnerName', 'ansprechpartnerTelefon', 'ansprechpartnerEmail',
  'bauleiterName', 'bauleiterTelefon', 'bauleiterEmail',
  'projektbeginn', 'projektende',
]

/** Weitere Verlaufsfelder erkennt der Name: angenommen/versendet-Zeitstempel, Rechnungen, Abschläge, Mieterinnerungen. */
const VERLAUF_MUSTER = /^(angebot(angenommen|versendet|abgelehnt|rueckmeldung)|auftragsbest|rechnung|schluss|abschlag|storno|mieterinnerung|mietErinnerung)/i
const istVerlauf = (k: string) => NICHT_KOPIEREN.has(k) || VERLAUF_MUSTER.test(k)

export interface KopieErgebnis { data: Obj; kopierteFelder: string[] }

export function baueKopieData(quelle: unknown, ziel: unknown): KopieErgebnis {
  const q: Obj = istObj(quelle) ? quelle : {}
  const z: Obj = istObj(ziel) ? ziel : {}
  const out: Obj = { ...z }
  const kopiert: string[] = []
  for (const k of Object.keys(q)) {
    if (istVerlauf(k) || q[k] === undefined) continue
    out[k] = JSON.parse(JSON.stringify(q[k]))
    kopiert.push(k)
  }
  // step1: Inhalt der Quelle, aber Kunde/Baustelle/Ansprechpartner/Termine bleiben die des neuen Projekts
  if (istObj(q.step1)) {
    const eigen = istObj(z.step1) ? z.step1 : {}
    const s1: Obj = JSON.parse(JSON.stringify(q.step1))
    for (const f of STEP1_EIGEN) { if (f in eigen) s1[f] = eigen[f]; else delete s1[f] }
    out.step1 = s1
  }
  return { data: out, kopierteFelder: kopiert }
}
