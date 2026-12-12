// ============================================================
// SCAFFOLD OS – Regeln für Entwurf-Speicherungen aus dem Browser (reine Logik, ohne Server und Browser)
//
// Die Schritte 1–5 ohne ?id= halten ihre Eingaben im Browser (localStorage) und schicken sie beim „Weiter“
// als Entwurf (data.entwurf = true) an /api/projects. Bisher ersetzte so eine Sendung die Schritte step1–step5
// des Projekts vollständig – auch mit leeren Schritten, die der Browser gar nicht kannte. Alles, was inzwischen im
// Aufmaß-Cockpit direkt in der Datenbank eingetragen war (Fassaden, Dach, Gerüst …), war danach weg.
//
// Jetzt gilt: Die Datenbank ist die einzige Quelle. Ein Entwurf aus dem Browser darf nur ERGÄNZEN:
//   1. Er darf kein Projekt treffen, das kein Entwurf mehr ist (Schritt 6 hat gespeichert) → abgelehnt.
//   2. Leere Schritte ({}) aus dem Browser überschreiben nichts.
//   3. Jeder Schritt wird Feld für Feld zusammengeführt (Datenbank-Stand + Browser-Felder), nicht ersetzt.
//   4. Name und Adresse werden nur gesetzt, wenn das Projekt noch keine hat oder der Browser einen Wert liefert,
//      der nicht leer und nicht der Platzhalter ist.
// ============================================================

export const ENTWURF_SCHRITTE = ['step1', 'step2', 'step3', 'step4', 'step5'] as const

const istObjekt = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

export interface EntwurfPruefung {
  /** null = erlaubt; sonst der Grund der Ablehnung (Text für die Antwort) */
  fehler: string | null
  /** die Daten, die tatsächlich in das Projekt geschrieben werden (bereits mit dem Bestand zusammengeführt) */
  data: Record<string, unknown>
  /** Name/Adresse nur, wenn sie geändert werden sollen */
  name?: string
  adresse?: string
}

/** Ist das eine Entwurf-Sendung aus Schritt 1–5 (ohne Projekt-ID in der Adresszeile)? */
export function istEntwurfSendung(data: unknown): boolean {
  return istObjekt(data) && data.entwurf === true
}

/**
 * Führt eine Entwurf-Sendung mit dem gespeicherten Projekt zusammen.
 * `bisher` ist der Stand der Datenbank (data, name, adresse, status), `neu` die Sendung des Browsers.
 */
export function pruefeEntwurfSendung(
  bisher: { data?: unknown; name?: unknown; adresse?: unknown; status?: unknown },
  neu: { data?: unknown; name?: unknown; adresse?: unknown },
): EntwurfPruefung {
  const alt = istObjekt(bisher.data) ? bisher.data : {}
  const eingabe = istObjekt(neu.data) ? neu.data : {}
  // Regel 1: ein fertig gespeichertes Projekt wird vom Browser-Entwurf nie mehr angefasst
  const nochEntwurf = alt.entwurf === true || (Object.keys(alt).length === 0 && bisher.status !== 'active' && bisher.status !== 'completed')
  if (!nochEntwurf) {
    return { fehler: 'Dieses Projekt ist kein Entwurf mehr. Öffne es über die Projektübersicht, dann wird jede Änderung dort gespeichert.', data: {} }
  }
  // Regel 2 und 3: Schritte zusammenführen, leere Browser-Schritte ignorieren
  const data: Record<string, unknown> = { entwurf: true }
  for (const k of ENTWURF_SCHRITTE) {
    const altSchritt = istObjekt(alt[k]) ? alt[k] : {}
    const neuSchritt = istObjekt(eingabe[k]) ? eingabe[k] : {}
    if (Object.keys(neuSchritt).length === 0) continue
    data[k] = { ...altSchritt, ...neuSchritt }
  }
  // Regel 4: Name und Adresse
  const out: EntwurfPruefung = { fehler: null, data }
  const altName = typeof bisher.name === 'string' ? bisher.name.trim() : ''
  const neuName = typeof neu.name === 'string' ? neu.name.trim() : ''
  if (neuName && neuName !== 'Unbenanntes Projekt' && neuName !== altName) out.name = neuName
  else if (!altName && neuName) out.name = neuName
  const altAdresse = typeof bisher.adresse === 'string' ? bisher.adresse.trim() : ''
  const neuAdresse = typeof neu.adresse === 'string' ? neu.adresse.trim() : ''
  if (neuAdresse && neuAdresse !== altAdresse) out.adresse = neuAdresse
  return out
}
