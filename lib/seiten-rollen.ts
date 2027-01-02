// ============================================================
// SCAFFOLD OS – Seitensperren nach Rolle (von proxy.ts verwendet, vom Test gegen das Menü abgeglichen)
// ============================================================

export // Welche Rolle darf welchen Bereich sehen? Die Prüfung nimmt den ERSTEN passenden Pfad (startsWith).
const ROLE_ACCESS: Record<string, string[]> = {
  '/dashboard':    ['admin', 'disponent'],
  // Schritt 6 (Angebot, Stückliste mit Preisen): Mitarbeiter sehen keine Preise. MUSS vor '/aufmass' stehen.
  // KI-Angebot (Anfrage erfassen, Kunde zuordnen): Büro. MUSS vor '/aufmass' stehen.
  '/aufmass/ki-angebot': ['admin', 'disponent'],
  // Aufmaß je Auftrag: auch die Bauleitung erfasst Maße (sie sieht Preise, wie in Schritt 6). Abrechnen bleibt Büro (/rechnungen).
  '/aufmass/massenermittlung': ['admin', 'disponent', 'bauleiter'],
  '/aufmass/schritt6': ['admin', 'bauleiter'],
  '/aufmass':      ['admin', 'bauleiter', 'mitarbeiter'],  // Mitarbeiter messen auf: wie im Menü und in /api/projects (AUFMASS_ROLES)
  '/stueckliste':  ['admin', 'bauleiter'],
  '/lager':        ['admin', 'disponent', 'bauleiter', 'lager'],
  '/prognose':     ['admin', 'disponent', 'lager'],
  '/mj-katalog':   ['admin', 'disponent', 'bauleiter', 'lager'],
  '/planung':      ['admin', 'disponent', 'bauleiter'],
  '/disposition':  ['admin', 'disponent', 'bauleiter', 'mitarbeiter'],  // Mitarbeiter sehen nur den Plan (lesen), siehe app/disposition/page.tsx
  '/zeiterfassung': ['admin', 'disponent', 'bauleiter'],  // NEU: Monatsübersicht (Nr. 6)
  '/touren':       ['admin', 'disponent'],
  '/materialmanager': ['admin', 'disponent', 'bauleiter', 'lager'],  // Verladeliste je Bauabschnitt (Lager nur lesen/exportieren)
  '/routenoptimierung': ['admin', 'disponent'],  // NEU: KI-Tourenplan (Nr. 7)
  '/mitarbeiter':  ['admin', 'disponent'],
  '/fahrzeuge':    ['admin', 'disponent'],
  '/unternehmensdokumente': ['admin', 'disponent'],
  '/datenpflege':  ['admin'],
  '/terminplan':   ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'],
  '/meine-touren': ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'],
  '/meine-dokumente': ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'],
  '/fahrer':       ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'],
  // Sicherheitscheck 13.10.: bisher NUR per Menü versteckt, per Adresse für jeden Eingeloggten offen.
  // Gleiche Rollen wie im Menü (components/SidebarLayout.tsx).
  // Feldtest (internes Messwerkzeug): nur Admin. MUSS vor '/cad' stehen: die Prüfung nimmt den ersten passenden Pfad.
  '/cad/feldtest':     ['admin'],
  // CAD (inkl. /cad/bruecke, /cad/traggeruest): Admin, Disposition, Bauleiter (Entscheidung 13.10.)
  '/cad':              ['admin', 'disponent', 'bauleiter'],
  '/kunden':           ['admin', 'disponent'],
  '/telefon':          ['admin', 'disponent'],  // Telefon (Anrufe); gleiche Rollen wie /api/telefon
  '/tickets':          ['admin', 'disponent'],  // Tickets & Störungen; gleiche Rollen wie /api/tickets
  '/newsletter':       ['admin', 'disponent'],  // Newsletter; gleiche Rollen wie /api/newsletter
  '/terminanfragen':   ['admin', 'disponent'],  // Terminanfragen; gleiche Rollen wie /api/lead-termine
  '/vertraege':        ['admin', 'disponent'],  // Verträge; gleiche Rollen wie /api/vertraege (Mitarbeiterverträge nur Admin)
  '/arbeitsschutz':    ['admin', 'disponent'],
  '/rechnungen':       ['admin', 'disponent'],
  '/zahlungsabgleich': ['admin', 'disponent'],
  '/buchhaltung':      ['admin', 'disponent'],
  '/mietabrechnung':   ['admin', 'disponent'],
  '/auftragsliste':    ['admin', 'disponent'],
  '/anfragen-angebote': ['admin', 'disponent'],
  '/rwe':          ['admin', 'disponent'],  // RWE-Modul (nur in freigeschalteten Instanzen sichtbar; API prüft zusätzlich)
  '/monatsabrechnung': ['admin', 'disponent'],  // Rechnungen zum Monatsende; das Umsatz-Cockpit darin liefert die API nur an Admin aus
  '/rechnung-erfassen': ['admin', 'disponent'],
  // Bisher nur im Menü versteckt, per Adresse für jeden Eingeloggten offen (Prüfung 4): gleiche Rollen wie im Menü
  // (components/shell/nav-config.ts); der Test __tests__/pruefung/seiten-rollen.test.ts hält beides in Einklang.
  '/wochenplanung':    ['admin', 'disponent', 'bauleiter'],
  '/kolonnen':         ['admin', 'disponent', 'bauleiter'],
  '/nachunternehmer':  ['admin', 'disponent'],
  '/dokumente':        ['admin', 'disponent'],
  '/datenimport':      ['admin', 'disponent'],
  '/gaeb':             ['admin', 'disponent', 'mitarbeiter'],
  '/herstellerverkauf': ['admin', 'disponent'],  // Herstellerverkauf (Angebot, Annahme, Rechnung); gleiche Rollen wie /api/materialverkauf
  '/freies-angebot':   ['admin', 'disponent'],  // Freies Angebot; gleiche Rollen wie /api/freie-angebote
  '/ausschreibungen':  ['admin', 'disponent'],  // Ausschreibungsmanagement; gleiche Rollen wie /api/ausschreibungen
  '/gestell-simulator': ['admin', 'disponent', 'lager'],
  '/externe-anfragen': ['admin', 'disponent'],  // Kundenportal: Eingang der Anfragen (Zugangslink ohne Konto, öffentlich unter /portal)
  '/regiebericht':     ['admin', 'disponent', 'bauleiter', 'mitarbeiter'],  // Regieberichte auf der Baustelle (Mitarbeiter ohne Preise)
  '/fotoarchiv':       ['admin', 'disponent', 'bauleiter', 'mitarbeiter'],  // Fotoarchiv über alle Baustellen; gleiche Rollen wie /api/fotoarchiv
  '/bautagebuch':      ['admin', 'disponent', 'bauleiter', 'mitarbeiter'],  // Bautagebuch je Baustelle und Tag; gleiche Rollen wie /api/bautagebuch (Löschen nur Admin, Disposition, Bauleiter)
  '/aufgaben':         ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'],  // interne Aufgabenlisten (eigene Aufgaben; Zuweisen nur Admin/Dispo/Bauleitung)
  '/genehmigungen':    ['admin', 'disponent', 'bauleiter'],  // Übersicht ablaufender Genehmigungen; gleiche Rollen wie /api/genehmigungen
  '/einstellungen':    ['admin'],
  '/datenexport':      ['admin'],  // Datenexport als ZIP (nur Admin)
  '/admin':            ['admin'],
  // Statiker (extern): nur die eigene Startseite. Alles andere sperrt der Statiker-Block unten.
  '/statiker':         ['statiker'],
  // Tagesplan (Monitor im Betrieb): der Login selbst wird im Proxy über das Flag erkannt; Admin/Dispo dürfen die Ansicht prüfen.
  '/tagesplan':        ['admin', 'disponent', 'tagesplan'],
};

