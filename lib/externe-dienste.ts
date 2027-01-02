// ============================================================
// SCAFFOLD OS – Externe Dienste je Betrieb abschaltbar (reine Logik, ohne Datenbank)
//
// company_settings.externe_dienste = { google_karten?: boolean, osm_dienste?: boolean, autodesk?: boolean }
// Fehlt ein Eintrag (oder die ganze Spalte), ist der Dienst AN (bisheriges Verhalten). Nur ein ausdrückliches false schaltet aus.
// Aus = es geht keine Anfrage an diesen Dienst, die Funktion meldet „ausgeschaltet“ oder liefert wie bei einem nicht erreichbaren Dienst keinen Wert.
// Nicht hier: der Google-Ads-Tag (läuft nur auf der Website scaffoldos.de, in Kundeninstanzen nie) und die KI (eigener Schalter unter „KI“).
// ============================================================

export const EXTERNE_DIENSTE = [
  {
    id: 'google_karten',
    label: 'Google-Karten (Fahrstrecken)',
    anbieter: 'Google Maps Distance Matrix',
    daten: 'Baustellen- und Lageradressen werden an Google gesendet, um Fahrstrecken für die Disposition zu berechnen.',
    ohne: 'Die Disposition zeigt dann keine Entfernung an.',
  },
  {
    id: 'osm_dienste',
    label: 'OpenStreetMap-Dienste (Adresssuche, Karte und Routen)',
    anbieter: 'Nominatim (Adresssuche), OSRM (Routen) und OpenStreetMap (Kartenanzeige)',
    daten: 'Adressen und Koordinaten werden an öffentliche OpenStreetMap-Server gesendet: Adresssuche im CAD, Ort zur Postleitzahl, Tourenplanung, Fahrtgeld-Strecke; bei der Kartenanzeige einer Baustelle lädt Ihr Browser die Karte direkt von OpenStreetMap (dabei wird Ihre IP-Adresse übermittelt).',
    ohne: 'Adresssuche, Baustellenkarte, Ort-zu-PLZ, Touren-Fahrzeiten und Fahrtgeld-Strecke sind aus; Adressen lassen sich von Hand eintragen.',
  },
  {
    id: 'autodesk',
    label: 'Autodesk (NWD-Konvertierung)',
    anbieter: 'Autodesk Platform Services',
    daten: 'Hochgeladene NWD-Dateien gehen zur Umwandlung in die Autodesk-Cloud.',
    ohne: 'NWD-Dateien lassen sich nicht umwandeln; andere Formate (zum Beispiel IFC, OBJ, PLY) funktionieren weiter.',
  },
] as const

export type ExternerDienst = (typeof EXTERNE_DIENSTE)[number]['id']
export type ExterneDiensteEinstellung = Partial<Record<ExternerDienst, boolean>>

const IDS: readonly string[] = EXTERNE_DIENSTE.map((d) => d.id)

/** Ist der Dienst an? Nur ein ausdrückliches false aus der Datenbank schaltet aus. */
export function dienstAktivAusWert(wert: unknown, dienst: ExternerDienst): boolean {
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return true
  return (wert as Record<string, unknown>)[dienst] !== false
}

/** Prüfung der Eingabe beim Speichern: nur bekannte Dienste, nur ja/nein. Gibt eine Fehlermeldung oder null zurück. */
export function pruefeExterneDienste(wert: unknown): string | null {
  if (!wert || typeof wert !== 'object' || Array.isArray(wert)) return 'Externe Dienste: ungültige Eingabe.'
  for (const [k, v] of Object.entries(wert as Record<string, unknown>)) {
    if (!IDS.includes(k)) return `Externe Dienste: unbekannter Dienst „${k.slice(0, 40)}“.`
    if (typeof v !== 'boolean') return 'Externe Dienste: erlaubt sind an oder aus.'
  }
  return null
}

/** Gespeicherte Form: alle bekannten Dienste mit ja/nein. */
export function normalisiereExterneDienste(wert: unknown): Record<ExternerDienst, boolean> {
  return { google_karten: dienstAktivAusWert(wert, 'google_karten'), osm_dienste: dienstAktivAusWert(wert, 'osm_dienste'), autodesk: dienstAktivAusWert(wert, 'autodesk') }
}

export const dienstLabel = (d: ExternerDienst) => EXTERNE_DIENSTE.find((x) => x.id === d)!.label

/** Meldung, wenn ein ausgeschalteter Dienst gebraucht würde. */
export const dienstAusMeldung = (d: ExternerDienst) =>
  `Der Dienst „${dienstLabel(d)}“ ist in diesem Betrieb ausgeschaltet. Ein Administrator kann ihn unter Einstellungen → Sicherheit & Daten einschalten.`

/** Spalte fehlt in der Datenbank (SQL phase-243 noch nicht eingespielt). */
export const externeDiensteSpalteFehlt = (text: string): boolean => /externe_dienste/.test(text) && /(column|schema cache|PGRST204|PGRST200|42703)/i.test(text)
