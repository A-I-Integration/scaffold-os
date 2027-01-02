// ============================================================
// SCAFFOLD OS – Angebot zu einer Anfrage erstellen: die vier Wege zur Auswahl (reine Logik)
// Von einer Anfrage in „Anfragen & Angebote“ aus: Freies Angebot (ohne Aufmaß), Angebot aus LV (PDF einlesen), Angebot mit Aufmaß (Projekt-Cockpit)
// oder KI-Angebot (Chat). Die Menüpunkte unter „Technik & Planung“ bleiben als zweiter Weg bestehen.
// ============================================================
export type AngebotWegArt = 'frei' | 'lv' | 'aufmass' | 'ki'
export interface AngebotWeg { art: AngebotWegArt; titel: string; text: string; href: string }

export function angebotWege(zeile: { id: string; kundeId?: string | null; freiesAngebot?: { id: string } | null }): AngebotWeg[] {
  const id = encodeURIComponent(zeile.id)
  const kunde = (zeile.kundeId || '').trim()
  const vorhanden = zeile.freiesAngebot?.id
  // Angebot aus LV: dasselbe Freie Angebot, nur öffnet sich gleich das Fenster „LV aus PDF einlesen“ (?lv=1)
  const lvHref = vorhanden ? `/freies-angebot/${encodeURIComponent(vorhanden)}?lv=1` : kunde ? `/freies-angebot/neu?projekt=${id}&kunde=${encodeURIComponent(kunde)}&lv=1` : '/freies-angebot/neu?lv=1'
  return [
    // Ohne Kunden kann das Freie Angebot die Baustelle nicht vorbelegen: dann bleibt nur der Weg über das neue Angebot
    { art: 'frei', titel: vorhanden ? 'Freies Angebot öffnen' : 'Freies Angebot', text: vorhanden ? 'Zu dieser Anfrage gibt es schon ein Freies Angebot.' : 'Ohne Aufmaß schreiben, z. B. 1 psch. oder Positionen frei eintragen.', href: vorhanden ? `/freies-angebot/${encodeURIComponent(vorhanden)}` : kunde ? `/freies-angebot/neu?projekt=${id}&kunde=${encodeURIComponent(kunde)}` : '/freies-angebot/neu' },
    { art: 'lv', titel: 'Angebot aus LV', text: 'Leistungsverzeichnis (PDF, z. B. vom Architekten) einlesen, Positionen übernehmen und Preise eintragen.', href: lvHref },
    { art: 'aufmass', titel: 'Angebot mit Aufmaß', text: 'Aufmaß erfassen, Gerüst berechnen und das Angebot daraus erstellen.', href: `/aufmass/cockpit/${id}` },
    { art: 'ki', titel: 'KI-Angebot', text: 'Anfrage im Chat beschreiben, die KI rechnet. Legt eine neue Baustelle an.', href: '/aufmass/ki-angebot' },
  ]
}
