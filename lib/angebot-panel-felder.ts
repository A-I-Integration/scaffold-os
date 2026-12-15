// ============================================================
// SCAFFOLD OS – Angebot per E-Mail (Materialverkauf / Herstellerverkauf): Felder folgen dem Kunden und dem Verkauf
//
// Wechselt der Kunde oder der Verkauf in der Maske, müssen Empfänger-Adresse und Betreff mitwechseln.
// Sonst steht nach dem Wechsel noch die Adresse des vorigen Kunden im Feld und das Angebot ginge an den Falschen.
// Gleich bleibende Angaben (z. B. ein von Hand geänderter Betreff beim selben Verkauf) werden nicht überschrieben.
// ============================================================

export interface PanelQuelle { kundeId: string; kundeEmail: string | null; nummer: string }
export interface PanelFelder { empfaenger: string; betreff: string }

/** Neue Vorgabe für Empfänger und Betreff; null, wenn sich nichts geändert hat. Felder ohne Änderung bleiben bei `aktuell`. */
export function felderNachWechsel(vorher: PanelQuelle, jetzt: PanelQuelle, aktuell: PanelFelder): PanelFelder | null {
  const kundeNeu = vorher.kundeId !== jetzt.kundeId || (vorher.kundeEmail ?? '') !== (jetzt.kundeEmail ?? '')
  const nummerNeu = vorher.nummer !== jetzt.nummer
  if (!kundeNeu && !nummerNeu) return null
  return {
    empfaenger: kundeNeu ? (jetzt.kundeEmail ?? '') : aktuell.empfaenger,
    betreff: nummerNeu ? `Angebot ${jetzt.nummer}` : aktuell.betreff,
  }
}
