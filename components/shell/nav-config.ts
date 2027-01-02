import {
  Phone,
  LayoutDashboard, Users, Ruler, Sparkles, Box, FileText, Handshake, Euro, Mail, CalendarClock, CalendarDays, CalendarCheck,
  Truck, Timer, Navigation, ClipboardList, ClipboardCheck, Warehouse, TrendingUp, BookOpen, Images, KeyRound, Settings, Database,
  Upload, Inbox, Scale, HelpCircle, ShieldCheck, Triangle, Receipt, FilePlus2, BookOpenCheck, ListChecks, HardHat,
  PackageCheck, ShoppingCart, FileCheck, BarChart3, Factory, LifeBuoy, Megaphone, FileSignature,
} from 'lucide-react'

// ============================================================
// SCAFFOLD OS – eine einzige Menüstruktur für alle Rollen und alle Bildschirmgrößen.
// Aufbau nach dem Arbeitsablauf im Betrieb: Arbeitsplatz (Tagesgeschäft, immer sichtbar), dann
// 1 Geschäft & Kunden → 2 Technik & Planung → 3 Baustellen & Betrieb → 4 Lager & Material →
// 5 Personal & Zeiterfassung → 6 Kaufmännisch → 7 Unternehmen.
// Jede Seite steht in genau einer Gruppe. Einträge mit "?" öffnen einen Reiter einer Seite, die selbst
// schon im Menü steht (z. B. Fahrzeugplanung = Disposition, Reiter Ressourcen): Sie sind Abkürzungen, keine eigenen Seiten.
// ============================================================

export type Rolle = 'admin' | 'disponent' | 'bauleiter' | 'mitarbeiter' | 'lager'
export interface NavEintrag {
  href: string
  label: string
  icon: typeof LayoutDashboard
  roles?: Rolle[] // ohne Angabe: alle Rollen
  neuAufmass?: boolean // Link startet bewusst ein leeres Aufmaß
  nurMit?: 'cockpit' | 'rwe' // Punkt erscheint nur, wenn die Person diese Freigabe hat (z. B. Umsatz-Cockpit)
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
    key: 'arbeitsplatz', label: 'Arbeitsplatz',
    eintraege: [
      { href: '/aufgaben', label: 'Meine Aufgaben', icon: ListChecks, roles: ['admin', 'disponent', 'bauleiter', 'mitarbeiter', 'lager'], stichwoerter: 'aufgabe to-do todo zuweisen erledigen abhaken liste' },
      { href: '/terminplan', label: 'Tagesplanung', icon: CalendarDays, stichwoerter: 'tagesplan terminplan kalender termine heute woche einsatz baustelle aufgaben fahrzeug besprechung outlook teilnehmer' },
    ],
  },
  {
    key: 'kunden', nummer: 1, label: 'Geschäft & Kunden',
    eintraege: [
      { href: '/kunden', label: 'Kunden & Adressen', icon: Users, roles: BUERO },
      { href: '/anfragen-angebote', label: 'Anfragen & Angebote', icon: FileText, roles: BUERO, stichwoerter: 'anfragen angebote interne anfrage angebot noch nicht beauftragt auftrag erteilt' },
      { href: '/externe-anfragen', label: 'Portal-Anfragen', icon: Inbox, roles: BUERO, stichwoerter: 'externe anfragen kundenportal anfrage link upload plan eingang' },
      { href: '/ausschreibungen', label: 'Ausschreibungsmanagement', icon: FileText, roles: ['admin', 'disponent'], stichwoerter: 'ausschreibung vergabe elvis öffentliche ausschreibung formblatt gaeb lv leistungsverzeichnis x83 x84 angebotsfrist submission' },
      { href: '/auftragsliste', label: 'Projekte', icon: ClipboardList, roles: BUERO, stichwoerter: 'auftragsliste aufträge anfragen angebote projekte liste faktura vorhaltung status offen' },
      { href: '/telefon', label: 'Telefon', icon: Phone, roles: BUERO, stichwoerter: 'anruf anrufe rückruf telefonassistent anrufer' },
      { href: '/meine-email', label: 'E-Mail', icon: Mail, stichwoerter: 'meine e-mail mail postfach nachrichten' },
      { href: '/tickets', label: 'Tickets & Störungen', icon: LifeBuoy, roles: BUERO, stichwoerter: 'ticket tickets störung stoerung reklamation schaden beschwerde meldung helpdesk' },
      { href: '/newsletter', label: 'Newsletter', icon: Megaphone, roles: BUERO, stichwoerter: 'newsletter rundmail marketing kunden mail abmelden einwilligung' },
      { href: '/terminanfragen', label: 'Terminanfragen', icon: CalendarCheck, roles: BUERO, stichwoerter: 'terminanfragen terminbuchung lead leads interessent interessenten beratung termin übernehmen' },
    ],
  },
  {
    key: 'planung', nummer: 2, label: 'Technik & Planung',
    eintraege: [
      { href: '/aufmass/schritt1', label: 'Aufmaß', icon: Ruler, roles: ['admin', 'bauleiter', 'mitarbeiter'], neuAufmass: true, stichwoerter: 'aufmass messen gebäude' },
      { href: '/aufmass/massenermittlung', label: 'Massenermittlung', icon: Ruler, roles: BAU, stichwoerter: 'massenermittlung aufmass tabelle masse miete wochen vorhaltung kalkulation' },
      { href: '/cad', label: 'CAD & 3D-Konstruktion', icon: Box, roles: BAU, stichwoerter: 'cad gerüstplanung 3d plan gerüst dxf' },
      { href: '/cad/maker', label: 'Gerüst-Maker', icon: Box, roles: BAU, stichwoerter: 'maker einfach schnell gerüst 3d anleitung aufbau' },
      { href: '/cad/bruecke', label: 'Brücke', icon: Box, roles: BAU },
      { href: '/cad/traggeruest', label: 'Traggerüst-Anfrage', icon: Box, roles: BAU },
      { href: '/cad/pylon', label: 'Geneigter Körper', icon: Triangle, roles: BAU, stichwoerter: 'pylon schräg' },
    ],
  },
  {
    key: 'baustellen', nummer: 3, label: 'Baustellen & Betrieb',
    eintraege: [
      { href: '/disposition?bereich=baustellen', label: 'Baustellen', icon: HardHat, roles: BAU, stichwoerter: 'baustelle laufend übersicht' },
      { href: '/disposition', label: 'Disposition', icon: CalendarClock, roles: [...BAU, 'mitarbeiter'], stichwoerter: 'planung wochenplanung touren einsatz fuhrpark lkw mitarbeiter urlaub krank abwesenheit' },
      { href: '/kolonnen', label: 'Kolonnenplanung', icon: Users, roles: BAU, stichwoerter: 'kolonnen team einsatz' },
      { href: '/disposition?bereich=ressourcen', label: 'Fahrzeugplanung', icon: Truck, roles: BAU, stichwoerter: 'fahrzeug lkw fuhrpark ressourcen fahrten' },
      { href: '/regiebericht', label: 'Regieberichte', icon: ClipboardList, roles: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'], stichwoerter: 'regie rapport stunden material unterschrift bauherr' },
      { href: '/bautagebuch', label: 'Bautagebuch', icon: BookOpen, roles: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'], stichwoerter: 'bautagebuch tagesbericht wetter anwesend tagesrapport baustelle täglich' },
      { href: '/fotoarchiv', label: 'Fotoarchiv', icon: Images, roles: ['admin', 'disponent', 'bauleiter', 'mitarbeiter'], stichwoerter: 'foto fotos bilder archiv baustelle dokumentation bautagebuch' },
      { href: '/genehmigungen', label: 'Genehmigungen', icon: FileCheck, roles: BAU, stichwoerter: 'genehmigung straßenbehörde sondernutzung verkehrsrechtliche anordnung läuft ab verlängern' },
      { href: '/dokumentation', label: 'Baustellendokumentation', icon: ClipboardCheck },
      { href: '/nachunternehmer', label: 'Nachunternehmer', icon: Handshake, roles: BUERO },
      { href: '/fahrzeuge', label: 'Prüfungen & Fristen', icon: CalendarCheck, roles: BUERO, stichwoerter: 'fahrzeuge tüv uvv frist prüfung' },
      { href: '/arbeitsschutz', label: 'Arbeitsschutz', icon: ShieldCheck, roles: BUERO, stichwoerter: 'unterweisung gefährdungsbeurteilung' },
    ],
  },
  {
    key: 'lager', nummer: 4, label: 'Lager & Material',
    eintraege: [
      { href: '/lager', label: 'Lager', icon: Warehouse, roles: ['admin', 'disponent', 'bauleiter', 'lager'] },
      { href: '/materialmanager', label: 'Materialmanager', icon: PackageCheck, roles: ['admin', 'disponent', 'bauleiter', 'lager'], stichwoerter: 'verladeliste materialliste bauabschnitt stückliste verladen' },
      { href: '/lager?reiter=verkauf', label: 'Materialverkauf', icon: ShoppingCart, roles: BUERO, stichwoerter: 'material verkaufen verkauf angebot' },
      { href: '/prognose', label: 'Materialprognose', icon: TrendingUp, roles: ['admin', 'disponent', 'lager'], stichwoerter: 'prognose bedarf' },
      { href: '/mj-katalog', label: 'Herstellerkatalog', icon: BookOpen, roles: ['admin', 'disponent', 'bauleiter', 'lager'] },
      { href: '/gestell-simulator', label: 'Gestell-Waage (Test)', icon: Scale, roles: ['admin', 'disponent', 'lager'] },
    ],
  },
  {
    key: 'personal', nummer: 5, label: 'Personal & Zeiterfassung',
    eintraege: [
      { href: '/mitarbeiter', label: 'Mitarbeiter', icon: KeyRound, roles: BUERO, stichwoerter: 'personal lohn stundenlohn zugang zugänge login' },
      { href: '/zeiterfassung', label: 'Zeiterfassung', icon: Timer, roles: BAU, stichwoerter: 'stunden arbeitszeit pause' },
      { href: '/stundenzettel', label: 'Stundenzettel', icon: FileText, stichwoerter: 'stunden monat arbeitszeit lohnkosten' },
      { href: '/meine-touren', label: 'Meine Touren', icon: Navigation, stichwoerter: 'touren stempeln fahrten ortung' },
    ],
  },
  {
    key: 'abrechnung', nummer: 6, label: 'Kaufmännisch',
    eintraege: [
      { href: '/rechnungen', label: 'Rechnungen', icon: Euro, roles: BUERO, stichwoerter: 'rechnung liste faktura offen bezahlt' },
      { href: '/rechnung-erfassen', label: 'Rechnung erfassen', icon: FilePlus2, roles: BUERO, stichwoerter: 'rechnung erfassen neu faktura positionen basispreis' },
      { href: '/monatsabrechnung', label: 'Monatsabrechnung', icon: Receipt, roles: BUERO, stichwoerter: 'monatsende monatsrechnung miete abschlag controlling umsatz cockpit' },
      { href: '/monatsabrechnung?bereich=cockpit#cockpit', label: 'Umsatz-Cockpit', icon: BarChart3, roles: BUERO, nurMit: 'cockpit', stichwoerter: 'umsatz cockpit monatsumsatz fakturiert controlling' },
      { href: '/rwe', label: 'RWE', icon: Factory, roles: BUERO, nurMit: 'rwe', stichwoerter: 'rwe ises ses lab regiezettel rahmenvertrag erfassungsblatt optimus lmra' },
      { href: '/buchhaltung', label: 'Buchhaltung', icon: BookOpenCheck, roles: BUERO, stichwoerter: 'buchungen konten journal saldenliste kontenplan soll haben storno' },
      { href: '/herstellerverkauf', label: 'Herstellerverkauf', icon: ShoppingCart, roles: BUERO, stichwoerter: 'hersteller verkauf material angebot layher mj nachlass listenpreis annahme' },
    ],
  },
  {
    key: 'verwaltung', nummer: 7, label: 'Unternehmen',
    eintraege: [
      { href: '/vertraege', label: 'Verträge', icon: FileSignature, roles: BUERO, stichwoerter: 'vertrag verträge vertragsverwaltung kündigung kündigungsfrist laufzeit verlängerung wartungsvertrag rahmenvertrag leasing versicherung' },
      { href: '/datenimport', label: 'Datenimport', icon: Upload, roles: BUERO },
      { href: '/einstellungen/dokumente', label: 'Dokumente', icon: FileText, roles: ['admin'], stichwoerter: 'dokumenten-maker briefpapier logo fußzeile agb rechnung angebot layout vorlage briefkopf rückseite belegvorlage auftragsbestätigung pdf hochladen zahlungsbedingungen zahlungsziel skonto' },
      { href: '/datenpflege', label: 'Datenpflege', icon: Database, roles: ['admin'] },
      { href: '/einstellungen', label: 'Einstellungen', icon: Settings, roles: ['admin'] },
      { href: '/handbuch', label: 'Handbuch', icon: BookOpen, stichwoerter: 'handbuch anleitung erklärung schritt für schritt login mein bereich disposition stundenzettel' },
      { href: '/hilfe', label: 'Hilfe', icon: HelpCircle },
    ],
  },
]

export const erlaubt = (e: NavEintrag, rolle: Rolle) => !e.roles || e.roles.includes(rolle)

/** freigaben: persönliche Freigaben der Person (z. B. 'cockpit'); ohne Angabe bleiben Punkte mit nurMit verborgen. */
export function sichtbareGruppen(rolle: Rolle, freigaben: readonly string[] = []): NavGruppe[] {
  return NAV_GRUPPEN.map((g) => ({ ...g, eintraege: g.eintraege.filter((e) => erlaubt(e, rolle) && (!e.nurMit || freigaben.includes(e.nurMit))) })).filter((g) => g.eintraege.length)
}

export function istAktiverPfad(href: string, pathname: string): boolean {
  if (href.includes('?')) return false // Abkürzung auf einen Reiter: markiert wird die Seite selbst
  const p = href
  if (p === '/aufmass/schritt1') return pathname.startsWith('/aufmass')
  // /cad hat Unterseiten mit eigenem Menüpunkt – dort zählt nur der genaue Treffer
  if (p === '/cad') return pathname === '/cad'
  // Einstellungen: der Dokumenten-Maker darunter hat einen eigenen Menüpunkt (findeAktuell nimmt ohnehin den längsten Treffer)
  return pathname === p || pathname.startsWith(p + '/')
}

export function findeAktuell(rolle: Rolle, pathname: string, freigaben: readonly string[] = []): { gruppe: NavGruppe; eintrag: NavEintrag } | null {
  for (const g of sichtbareGruppen(rolle, freigaben)) {
    // genauere Treffer zuerst (längster Pfad gewinnt)
    const treffer = g.eintraege.filter((e) => istAktiverPfad(e.href, pathname)).sort((a, b) => b.href.length - a.href.length)[0]
    if (treffer) return { gruppe: g, eintrag: treffer }
  }
  return null
}

export const ROLLEN_NAME: Record<Rolle, string> = {
  admin: 'Chef', disponent: 'Disposition', bauleiter: 'Bauleitung', mitarbeiter: 'Mitarbeiter', lager: 'Lager',
}

// Abkürzung auf einen Reiter (href mit "?"): Pfad der Seite, zu der sie gehört
export const seitenPfad = (href: string) => href.split(/[?#]/)[0]
