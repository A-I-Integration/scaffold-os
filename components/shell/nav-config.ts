import {
  LayoutDashboard, Users, Ruler, Sparkles, Box, FileText, FolderOpen, Handshake, CreditCard, Euro, Mail, CalendarClock,
  Truck, Route, Timer, Navigation, ClipboardList, Warehouse, TrendingUp, BookOpen, KeyRound, Settings, Database,
  Upload, Inbox, Scale, HelpCircle, ShieldCheck, Triangle, Receipt, FilePlus2, BookOpenCheck, ListChecks,
} from 'lucide-react'

// ============================================================
// SCAFFOLD OS – eine einzige Menüstruktur für alle Rollen und alle Bildschirmgrößen.
// Auftragsweg 1–5: Anfrage → Aufmaß & Planung → Angebot → Ausführung → Abrechnung (Aufträge, Rechnungen, Buchhaltung).
// Daneben feste Bereiche: "Lager & Material" (Lager, Materialmanager, Gestell-Waage, Prognose), "Personal" und "Betrieb" (alles, was nicht an einem einzelnen Auftrag hängt).
// Jede Seite steht in genau einer Gruppe.
// ============================================================

export type Rolle = 'admin' | 'disponent' | 'bauleiter' | 'mitarbeiter' | 'lager'
export interface NavEintrag {
  href: string
  label: string
  icon: typeof LayoutDashboard
  roles?: Rolle[] // ohne Angabe: alle Rollen
  neuAufmass?: boolean // Link startet bewusst ein leeres Aufmaß
  stichwoerter?: string // zusätzliche Suchbegriffe für die Suche (Strg K)
}
export interface NavGruppe {
  key: string
  nummer?: number
  label: string
  eintraege: NavEintrag[]
}

const BUERO: Rolle[] = ['admin', 'disponent']
const BAU: Rolle[] = ['admin', 'disponent', 'bauleiter']

export const NAV_UEBERSICHT: NavEintrag = { href: '/dashboard', label: 'Übersicht', icon: LayoutDashboard, roles: BUERO, stichwoerter: 'dashboard projektmanager start' }

export const NAV_GRUPPEN: NavGruppe[] = [
  {
    key: 'anfrage', nummer: 1, label: 'Anfrage & Kunden',
    eintraege: [
      { href: '/aufgaben', label: 'Aufgaben', icon: ListChecks, roles: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'], stichwoerter: 'aufgabe to-do todo zuweisen erledigen abhaken liste' },
      { href: '/externe-anfragen', label: 'Externe Anfragen', icon: Inbox, roles: BUERO, stichwoerter: 'kundenportal anfrage link upload plan eingang' },
      { href: '/kunden', label: 'Kunden & Adressen', icon: Users, roles: BUERO },
      { href: '/meine-email', label: 'Meine E-Mail', icon: Mail, stichwoerter: 'mail postfach nachrichten' },
    ],
  },
  {
    key: 'planung', nummer: 2, label: 'Aufmaß & Planung',
    eintraege: [
      { href: '/aufmass/schritt1', label: 'Aufmaß', icon: Ruler, roles: ['admin', 'bauleiter', 'mitarbeiter'], neuAufmass: true, stichwoerter: 'aufmass messen gebäude' },
      { href: '/aufmass/massenermittlung', label: 'Massenermittlung', icon: Ruler, roles: BUERO, stichwoerter: 'massenermittlung aufmass tabelle masse miete wochen vorhaltung' },
      { href: '/aufmass/ki-angebot', label: 'KI-Angebot', icon: Sparkles, roles: BUERO, stichwoerter: 'ki angebot anfrage sprache chat' },
      { href: '/cad', label: 'CAD Gerüstplanung', icon: Box, roles: BAU, stichwoerter: '3d plan gerüst dxf' },
      { href: '/cad/maker', label: 'Gerüst-Maker', icon: Box, roles: BAU, stichwoerter: 'maker einfach schnell gerüst 3d anleitung aufbau' },
      { href: '/cad/bruecke', label: 'Brücke', icon: Box, roles: BAU },
      { href: '/cad/traggeruest', label: 'Traggerüst-Anfrage', icon: Box, roles: BAU },
      { href: '/cad/pylon', label: 'Geneigter Körper', icon: Triangle, roles: BAU, stichwoerter: 'pylon schräg' },
      { href: '/mj-katalog', label: 'Herstellerkatalog', icon: BookOpen, roles: ['admin', 'disponent', 'bauleiter', 'lager'] },
    ],
  },
  {
    key: 'angebot', nummer: 3, label: 'Angebot & LV',
    eintraege: [
      { href: '/gaeb', label: 'GAEB / Leistungsverzeichnis', icon: FileText, roles: ['admin', 'disponent', 'mitarbeiter'], stichwoerter: 'lv ausschreibung angebot' },
    ],
  },
  {
    key: 'ausfuehrung', nummer: 4, label: 'Ausführung',
    eintraege: [
      { href: '/disposition', label: 'Disposition', icon: CalendarClock, roles: BAU, stichwoerter: 'planung wochenplanung touren einsatz fuhrpark lkw mitarbeiter urlaub krank abwesenheit' },
      { href: '/kolonnen', label: 'Kolonnen', icon: Users, roles: BAU, stichwoerter: 'team einsatz' },
      { href: '/nachunternehmer', label: 'Nachunternehmer', icon: Handshake, roles: BUERO },
      { href: '/dokumentation', label: 'Baustellendokumentation', icon: ClipboardList },
      { href: '/regiebericht', label: 'Regieberichte', icon: ClipboardList, roles: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'], stichwoerter: 'regie rapport stunden material unterschrift bauherr' },
    ],
  },
  {
    key: 'abrechnung', nummer: 5, label: 'Abrechnung',
    eintraege: [
      { href: '/monatsabrechnung', label: 'Monatsabrechnung', icon: Receipt, roles: BUERO, stichwoerter: 'monatsende monatsrechnung miete abschlag controlling umsatz cockpit' },
      { href: '/auftragsliste', label: 'Auftragsliste', icon: ClipboardList, roles: BUERO, stichwoerter: 'aufträge projekte liste faktura vorhaltung status offen' },
      { href: '/rechnung-erfassen', label: 'Rechnung erfassen', icon: FileText, roles: BUERO, stichwoerter: 'rechnung erfassen neu faktura positionen basispreis' },
      { href: '/buchhaltung', label: 'Buchhaltung', icon: BookOpenCheck, roles: BUERO, stichwoerter: 'buchungen konten journal saldenliste kontenplan soll haben storno' },
    ],
  },
  {
    key: 'lager', label: 'Lager & Material',
    eintraege: [
      { href: '/lager', label: 'Lager', icon: Warehouse, roles: ['admin', 'disponent', 'bauleiter', 'lager'] },
      { href: '/materialmanager', label: 'Materialmanager', icon: ClipboardList, roles: ['admin', 'disponent', 'bauleiter', 'lager'], stichwoerter: 'verladeliste materialliste bauabschnitt stückliste verladen' },
      { href: '/gestell-simulator', label: 'Gestell-Waage (Test)', icon: Scale, roles: ['admin', 'disponent', 'lager'] },
      { href: '/prognose', label: 'Prognose', icon: TrendingUp, roles: ['admin', 'disponent', 'lager'] },
    ],
  },
  {
    key: 'personal', label: 'Personal',
    eintraege: [
      { href: '/mitarbeiter', label: 'Mitarbeiter & Zugänge', icon: KeyRound, roles: BUERO, stichwoerter: 'personal lohn stundenlohn zugang login' },
      { href: '/meine-touren', label: 'Meine Touren', icon: Navigation, stichwoerter: 'stundenzettel stempeln fahrten' },
      { href: '/zeiterfassung', label: 'Zeiterfassung', icon: Timer, roles: BAU, stichwoerter: 'stunden arbeitszeit pause' },
      { href: '/stundenzettel', label: 'Stundenzettel', icon: FileText, stichwoerter: 'stunden monat arbeitszeit lohnkosten' },
      { href: '/arbeitsschutz', label: 'Arbeitsschutz', icon: ShieldCheck, roles: BUERO, stichwoerter: 'unterweisung gefährdungsbeurteilung' },
    ],
  },
  {
    key: 'betrieb', label: 'Betrieb',
    eintraege: [
      { href: '/fahrzeuge', label: 'Prüfungen & Fristen', icon: Truck, roles: BUERO },
      { href: '/datenimport', label: 'Datenimport', icon: Upload, roles: BUERO },
      { href: '/datenpflege', label: 'Datenpflege', icon: Database, roles: ['admin'] },
      { href: '/einstellungen/dokumente', label: 'Dokumenten-Maker', icon: FileText, roles: ['admin'], stichwoerter: 'briefpapier logo fußzeile agb rechnung angebot layout vorlage briefkopf rückseite' },
      { href: '/einstellungen', label: 'Einstellungen', icon: Settings, roles: ['admin'] },
      { href: '/hilfe', label: 'Hilfe', icon: HelpCircle },
    ],
  },
]

export const erlaubt = (e: NavEintrag, rolle: Rolle) => !e.roles || e.roles.includes(rolle)

export function sichtbareGruppen(rolle: Rolle): NavGruppe[] {
  return NAV_GRUPPEN.map((g) => ({ ...g, eintraege: g.eintraege.filter((e) => erlaubt(e, rolle)) })).filter((g) => g.eintraege.length)
}

export function istAktiverPfad(href: string, pathname: string): boolean {
  if (href.includes('?')) return false // Schnellaktionen (z. B. Neue Rechnung) markieren nie die Seite
  const p = href
  if (p === '/aufmass/schritt1') return pathname.startsWith('/aufmass')
  // /cad hat Unterseiten mit eigenem Menüpunkt – dort zählt nur der genaue Treffer
  if (p === '/cad') return pathname === '/cad'
  return pathname === p || pathname.startsWith(p + '/')
}

export function findeAktuell(rolle: Rolle, pathname: string): { gruppe: NavGruppe; eintrag: NavEintrag } | null {
  for (const g of sichtbareGruppen(rolle)) {
    // genauere Treffer zuerst (längster Pfad gewinnt)
    const treffer = g.eintraege.filter((e) => istAktiverPfad(e.href, pathname)).sort((a, b) => b.href.length - a.href.length)[0]
    if (treffer) return { gruppe: g, eintrag: treffer }
  }
  return null
}

export const ROLLEN_NAME: Record<Rolle, string> = {
  admin: 'Chef', disponent: 'Disposition', bauleiter: 'Bauleitung', mitarbeiter: 'Mitarbeiter', lager: 'Lager',
}
