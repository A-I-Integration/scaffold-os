// Gemeinsame Inhalte der öffentlichen Seiten (Pakete, FAQ, Termin-Link)
// Terminbuchung über Google Kalender: Link per Env-Var NEXT_PUBLIC_TERMIN_URL, Fallback Demo-Anfrage-Formular.
export const TERMIN_URL = process.env.NEXT_PUBLIC_TERMIN_URL || '/anfrage?art=demo'

export const PAKETE = [
  {
    id: 'starter',
    name: 'Starter',
    preis: 'Auf Anfrage',
    zielgruppe: 'Für kleine Betriebe, die digital starten wollen.',
    features: [
      '1 Admin-/CEO-Zugang',
      '2 Dispo-Zugänge',
      'Bis zu 5 Mitarbeiter',
      'Lager bis 10.000 Teile',
      'Aufmaß mit KI-Angebot & PDF',
      'Zeiterfassung & Touren',
    ],
    hervorgehoben: false,
  },
  {
    id: 'priority',
    name: 'Priority',
    preis: 'Auf Anfrage',
    zielgruppe: 'Für wachsende Betriebe mit mehreren Kolonnen.',
    features: [
      'CEO-, Dispo-, Bauleiter- & Lager-Zugänge',
      'Bis zu 20 Mitarbeiter',
      'Lager bis 20.000 Teile',
      'Alle Starter-Funktionen',
      'Routen-KI & GPS-Tracking',
      'Lager-Prognose & Reservierung',
    ],
    hervorgehoben: true,
  },
  {
    id: 'enterprise',
    name: 'Enterprise',
    preis: 'Auf Anfrage',
    zielgruppe: 'Für große Betriebe – alles ohne Limits.',
    features: [
      'Alle Rollen & Zugänge unbegrenzt',
      'Mitarbeiter unbegrenzt',
      'Lager unbegrenzt',
      'Alle Priority-Funktionen',
      'Punktwolken-Großscans bis 500 MB',
      'Persönlicher Ansprechpartner',
    ],
    hervorgehoben: false,
  },
];

export const FAQ = [
  {
    frage: 'Was ist SCAFFOLD OS?',
    antwort:
      'SCAFFOLD OS ist die Software für Gerüstbau-Betriebe. Sie bildet den kompletten Ablauf ab: Aufmaß, Angebot, Disposition, Lager, Touren, Zeiterfassung und Rechnung. Ohne Installation. Die App läuft im Browser – auf Handy, Tablet und PC.',
  },
  {
    frage: 'Wie funktioniert das Aufmaß mit SCAFFOLD OS?',
    antwort:
      'Der Bauleiter erfasst die Baustelle direkt am Handy. Sechs geführte Schritte: Fotos hochladen, Maße eingeben, Gerüsttyp wählen. Fertig. Die KI rechnet daraus Material und Preis. Am Ende steht ein fertiges Angebots-PDF – mit QR-Code und Unterschrift auf dem Handy.',
  },
  {
    frage: 'Kann SCAFFOLD OS CAD-Grundrisse einlesen?',
    antwort:
      'Ja. Grundrisse und Fassadenmessung funktionieren per Foto, Drohnen-Upload oder Punktwolke – die CAD-Auswertung prüft Regelausführungs-Grenzen für ausgewählte Systeme (derzeit Layher Allround und PERI UP Flex) und erzeugt daraus automatisch die Materialliste.',
  },
  {
    frage: 'Was kostet SCAFFOLD OS?',
    antwort:
      'Drei Pakete: Starter, Priority und Enterprise. Die Preise nennen wir Ihnen auf Anfrage und erstellen Ihnen gerne ein individuelles Angebot passend zu Betriebsgröße und Modulen (Mindestvertragslaufzeit 36 Monate). Optional buchbar: Onboarding, erweitert mit Lagereinrichtung und Schulung der Mitarbeiter. Auf Anfrage richten wir Ihnen vorab einen persönlichen Demo-Zugang ein.',
  },
  {
    frage: 'Kann ich SCAFFOLD OS kostenlos testen?',
    antwort:
      'Ja, über einen kostenlosen und unverbindlichen Demo-Zugang. Fordern Sie ihn über den Button „Jetzt Demo anfordern" an – kurz Ihre Daten eintragen, wir richten Ihnen persönlich einen Zugang ein und schicken Ihnen die Zugangsdaten zu. Eine kostenlose Testphase nach Vertragsabschluss gibt es nicht.',
  },
  {
    frage: 'Wie viel Zeit spare ich mit SCAFFOLD OS?',
    antwort:
      'Das hängt vom Betrieb ab. Als Richtwert nach unserer eigenen Einschätzung (keine Kundenstudie): Ein Aufmaß mit Angebot dauert etwa 15 Minuten statt oft 2 bis 3 Stunden. Auch Zettel, Abstimmungs-Anrufe und handschriftliche Zeiterfassung fallen weg.',
  },
  {
    frage: 'Brauche ich IT-Kenntnisse oder eine Installation?',
    antwort:
      'Nein. SCAFFOLD OS läuft komplett im Browser – auf dem Handy des Monteurs genauso wie am PC im Büro. Es gibt nichts zu installieren und nichts zu warten. Wer ein Foto per WhatsApp verschicken kann, kann SCAFFOLD OS bedienen. Ein Onboarding-Assistent führt dich in 3 Schritten durch die Einrichtung.',
  },
  {
    frage: 'Wo werden meine Daten gespeichert?',
    antwort:
      'Jeder Betrieb bekommt eine eigene Datenbank in Frankfurt am Main. Komplett getrennt von anderen. DSGVO-konform. Deine Daten gehören dir.',
  },
  {
    frage: 'Wie kann ich kündigen?',
    antwort:
      'Die Mindestvertragslaufzeit beträgt 36 Monate, danach ist das Abo monatlich kündbar. Bei einer Kündigung wird deine Instanz pausiert – deine Daten bleiben erhalten und gehen nicht verloren.',
  },
];

