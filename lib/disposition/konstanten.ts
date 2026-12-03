// Gemeinsame Bezeichnungen der Disposition (API und Oberfläche)
export const PHASEN = ['anfrage', 'angebot', 'beauftragt', 'aufmass', 'planung', 'aufbau', 'standzeit', 'umbau', 'abbau', 'abgeschlossen', 'abgerechnet'] as const;
export const PHASEN_LABEL: Record<string, string> = {
  anfrage: 'Anfrage', angebot: 'Angebot', beauftragt: 'Beauftragt', aufmass: 'Aufmaß', planung: 'Planung', aufbau: 'Aufbau',
  standzeit: 'Standzeit', umbau: 'Umbau', abbau: 'Abbau', abgeschlossen: 'Abgeschlossen', abgerechnet: 'Abgerechnet',
};
export const SONDERZUSTAENDE = ['pausiert', 'behindert', 'gesperrt'] as const;
export const EINSATZ_ARTEN = ['aufbau', 'abbau', 'umbau', 'lieferung', 'abholung', 'service', 'aufmass', 'sonstiges'] as const;
export const ART_LABEL: Record<string, string> = {
  aufbau: 'Aufbau', abbau: 'Abbau', umbau: 'Umbau', lieferung: 'Lieferung', abholung: 'Abholung', service: 'Service', aufmass: 'Aufmaß', sonstiges: 'Sonstiges',
};
export const STATUS_LABEL: Record<string, string> = {
  geplant: 'Geplant', bestaetigt: 'Bestätigt', unterwegs: 'Unterwegs', vor_ort: 'Vor Ort', erledigt: 'Erledigt', verschoben: 'Verschoben', abgesagt: 'Abgesagt',
};
