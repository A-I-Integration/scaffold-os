// ============================================================
// SCAFFOLD OS – Handbuch (Bedienung Schritt für Schritt)
// Themen für die Seite /handbuch. Bilder liegen in public/handbuch/.
// Keine Namen oder Kundendaten in Texten und Bildern.
// ============================================================

export interface HandbuchBild { datei: string; alt: string; text: string }
export interface HandbuchThema {
  id: string
  titel: string
  kurz: string
  schritte: string[]
  hinweis?: string
  bilder?: HandbuchBild[]
}

export const HANDBUCH_THEMEN: HandbuchThema[] = [
  {
    id: 'anmelden', titel: 'Anmelden und Passwort vergessen', kurz: 'So kommst du in die App.',
    schritte: [
      'Öffne die Adresse deines Betriebs im Browser oder auf dem Handy.',
      'Schreibe bei „E-Mail oder Benutzername“ deinen Benutzernamen oder deine E-Mail-Adresse.',
      'Schreibe bei „Passwort“ dein Passwort.',
      'Tippe auf „Anmelden“. Danach siehst du „Mein Bereich“.',
    ],
    hinweis: 'Passwort vergessen? Sag es im Büro. Das Büro vergibt dir ein neues Passwort. Das alte kann niemand ansehen. Noch kein Zugang? Das Büro legt ihn für dich an.',
  },
  {
    id: 'mein-bereich', titel: 'Mein Bereich: die fünf Reiter', kurz: 'Deine Startseite mit Werkzeuge, Baustellenmappe, Stundenzettel, Meine Dokumente und Mitarbeiter.',
    schritte: [
      'Oben steht dein Name und dass dein Login mit dir verknüpft ist. Steht dort stattdessen „Wer bist du?“, wähle deinen Namen aus der Liste.',
      'Darunter sind fünf Reiter. Tippe auf einen Reiter, um ihn zu öffnen.',
      'Werkzeuge: Regiebericht, GAEB und die Baustellen-Dokumentation.',
      'Baustellenmappe: Pläne, Lieferscheine und Fotos einer Baustelle.',
      'Stundenzettel: deine Stunden im Monat und deine Lohnabrechnungen.',
      'Meine Dokumente: Dokumente, die das Büro für dich abgelegt hat.',
      'Mitarbeiter: Stunden buchen (Kommen und Gehen), Mein Tag, Tour, Packliste und Krank, Urlaub oder Gleitzeit melden.',
    ],
    bilder: [{ datei: 'mein-bereich-reiter-mitarbeiter.jpg', alt: 'Mein Bereich mit den fünf Reitern', text: 'Mein Bereich. Der Reiter „Mitarbeiter“ ist geöffnet.' }],
  },
  {
    id: 'stunden', titel: 'Stunden buchen: Kommen und Gehen', kurz: 'Deine Arbeitszeit buchst du mit zwei Knöpfen.',
    schritte: [
      'Tippe auf den Reiter „Mitarbeiter“.',
      'Suche die Karte „Zeiterfassung“.',
      'Morgens: tippe auf den blauen Knopf „Kommen“. Danach läuft deine Zeit.',
      'Abends: tippe in derselben Karte auf den roten Knopf „Gehen“. Darunter steht, wie viele Stunden du heute gearbeitet hast.',
      'Die Stunden kommen auf die Baustelle, auf die dich das Büro für heute eingeplant hat. Du wählst sie beim Stempeln nicht selbst.',
      'Karte „Mein Tag“ (ganz oben im Reiter „Mitarbeiter“): Hier hältst du den Ablauf deines Tages fest, zum Beispiel „Vom Hof gefahren“, „Auf der Baustelle angekommen“ oder „Pause beginnen“. Diese Knöpfe ändern deine gebuchten Stunden nicht.',
      'Hast du einen Knopf zu spät gedrückt, setze vorher das Häkchen bei „Zeit einstellen“ und wähle die richtige Uhrzeit.',
      'Hast du einen Abschnitt vergessen, tippe auf „+ Abschnitt nachtragen“. Das geht für die letzten 7 Tage.',
    ],
    hinweis: 'Vergessen zu stempeln? Sag dem Büro, welche Uhrzeit stimmt. Das Büro korrigiert die Zeit.',
    bilder: [{ datei: 'mein-tag.jpg', alt: 'Karte Mein Tag und Zeiterfassung', text: 'Oben „Mein Tag“, darunter „Zeiterfassung“ mit „Kommen“ und „Gehen“.' }],
  },
  {
    id: 'krank-urlaub', titel: 'Krank, Urlaub, Schlechtwetter oder Gleitzeit melden', kurz: 'Damit das Büro rechtzeitig umplanen kann.',
    schritte: [
      'Tippe auf den Reiter „Mitarbeiter“ und scrolle nach unten zur Karte „Krank / Urlaub / Gleitzeit melden“.',
      'Tippe auf den passenden Knopf: Krank, Urlaub, Schlechtwetter oder Gleitzeit.',
      'Wähle bei „Von“ den ersten und bei „Bis“ den letzten Tag. Bist du nur einen Tag weg, nimm zweimal dasselbe Datum.',
      'Bei Urlaub siehst du darunter dein Urlaubskonto.',
      'Wenn du magst, schreibe im Feld „Grund (optional)“ ein paar Worte.',
      'Tippe auf „Meldung absenden“. Die Meldung steht sofort in der Planung des Büros.',
    ],
    hinweis: 'Bist du morgens krank und hast noch niemanden erreicht, ruf zusätzlich im Büro an.',
    bilder: [{ datei: 'mein-bereich-reiter-mitarbeiter.jpg', alt: 'Reiter Mitarbeiter mit Krankmeldung', text: 'Unten im Reiter „Mitarbeiter“ steht die Karte zum Melden.' }],
  },
  {
    id: 'tour', titel: 'Meine Tour und Packliste', kurz: 'Wohin die Tour geht und was mitgenommen wird.',
    schritte: [
      'Tippe auf den Reiter „Mitarbeiter“.',
      'Suche die Karte „Deine Tour heute“ oder „Deine nächste Tour“. Daneben steht, ob die Tour „Geplant“ oder „Unterwegs“ ist.',
      'In der Karte siehst du die Stopps mit den Adressen in der Reihenfolge, in der sie angefahren werden.',
      'Wenn ihr vom Hof losfahrt, tippe auf „Vom Hof gefahren“. Kommt ihr zurück, tippe auf „Zurück auf dem Hof“.',
      'In der Karte „Packliste“ steht, was zur Baustelle mitgenommen wird. Unter „Aus dem Lager mitnehmen“ stehen die Teile, die du aus dem Lager einpackst.',
    ],
    hinweis: 'Steht dort „Keine Tour geplant“, bist du für keine Tour eingeplant. Frag bei der Disposition nach.',
  },
  {
    id: 'disposition', titel: 'Disposition: Wo bin ich eingeteilt?', kurz: 'Der Wochenplan: wer ist wann auf welcher Baustelle. Nur ansehen.',
    schritte: [
      'Klappe im Menü links „3 Baustellen & Betrieb“ auf.',
      'Tippe auf „Disposition“.',
      'Du siehst den Reiter „Plan“: sieben Kästchen, eins für jeden Tag von Mo bis So.',
      'In jedem Kästchen stehen die Einsätze des Tages: Art, Uhrzeit, Baustelle mit Adresse, eingeteilte Kollegen und Status.',
      'Steht im Kästchen „Kein Einsatz“, bist du an dem Tag nicht eingeplant.',
      'Mit „← Vorherige Woche“ und „Nächste Woche →“ blätterst du. Mit „Diese Woche“ springst du zu heute.',
    ],
    hinweis: 'Den Plan ändert nur das Büro. Stimmt etwas nicht, sag es im Büro.',
  },
  {
    id: 'stundenzettel', titel: 'Stundenzettel und Lohnabrechnung', kurz: 'Deine Stunden im Monat ansehen.',
    schritte: [
      'Tippe auf den Reiter „Stundenzettel“.',
      'Oben steht der Monat. Mit den Pfeilen wechselst du zum vorigen oder nächsten Monat.',
      'Die Kacheln zeigen „Gearbeitet“ (deine Stunden) und „Soll“ (so viele Stunden wären es nach deinem Vertrag).',
      'Darunter steht jeder Tag mit deinen Buchungen. Steht dort „Nichts gebucht“, wurde an dem Tag nichts gestempelt.',
      'Unter „Lohnabrechnungen“ siehst du deine Abrechnungen, sobald dein Betrieb sie abgelegt hat.',
      'Im Menü gibt es außerdem die Seite „Stundenzettel“ unter „5 Personal & Zeiterfassung“: Monat wählen, dann „PDF“.',
    ],
    hinweis: 'Stimmt eine Zeit nicht, sag es dem Büro. Du kannst die gebuchten Stunden hier nur ansehen.',
    bilder: [
      { datei: 'stundenzettel-reiter.jpg', alt: 'Reiter Stundenzettel', text: 'Reiter „Stundenzettel“ in Mein Bereich.' },
      { datei: 'stundenzettel-seite.jpg', alt: 'Seite Stundenzettel', text: 'Die Seite „Stundenzettel“ im Menü.' },
    ],
  },
  {
    id: 'baustellenmappe', titel: 'Baustellenmappe', kurz: 'Pläne, Lieferscheine und Fotos einer Baustelle.',
    schritte: [
      'Tippe auf den Reiter „Baustellenmappe“.',
      'Wähle im Feld „Baustelle“ deine Baustelle aus.',
      'Du siehst, was für diese Baustelle vorliegt: Aufbauplan, Lieferscheine, Fotos der Baustelle und, wenn vorhanden, Vorgaben des Auftraggebers und weitere Unterlagen.',
      'Fotos fügst du mit „Foto aufnehmen oder auswählen“ hinzu.',
    ],
    hinweis: 'Steht dort, dass kein Aufbauplan oder Lieferschein vorliegt, hat das Büro ihn noch nicht erstellt.',
    bilder: [{ datei: 'baustellenmappe.jpg', alt: 'Reiter Baustellenmappe', text: 'Reiter „Baustellenmappe“.' }],
  },
  {
    id: 'dokumentation', titel: 'Baustellen-Dokumentation (Foto und Text)', kurz: 'Etwas auf der Baustelle festhalten, auch Prüfprotokolle.',
    schritte: [
      'Tippe auf den Reiter „Werkzeuge“ und scrolle zur Karte „Baustellen-Dokumentation“. Oder öffne im Menü „Baustellendokumentation“.',
      'Wähle bei „Projekt / Baustelle“ die Baustelle.',
      'Unter „Neuen Eintrag dokumentieren“ wählst du eine „Kategorie“.',
      'Schreibe im Feld „Text“, was passiert ist oder was du festgestellt hast.',
      'Tippe auf „Foto hinzufügen“ und mache ein Foto oder wähle eines aus.',
      'Tippe auf „Eintrag speichern“. Deine früheren Einträge stehen weiter unten im „Verlauf“.',
      'Bei der Kategorie „Prüfung / Freigabe“ kommen Prüfpunkte dazu: je Punkt „in Ordnung“, „Mangel“ oder „entfällt“. Für die Freigabe braucht die App den Namen der prüfenden, befähigten Person und eine Unterschrift („Unterschreiben“).',
    ],
    hinweis: 'Ein Prüfprotokoll füllst du nur aus, wenn du diese Aufgabe hast.',
    bilder: [
      { datei: 'werkzeuge-dokumentation.jpg', alt: 'Reiter Werkzeuge mit Baustellen-Dokumentation', text: 'Reiter „Werkzeuge“ mit der Baustellen-Dokumentation.' },
      { datei: 'dokumentation-pruefpunkte.jpg', alt: 'Prüfpunkte, Unterschrift und Speichern', text: 'Prüfpunkte, Unterschrift und „Eintrag speichern“.' },
    ],
  },
  {
    id: 'dokumente', titel: 'Meine Dokumente', kurz: 'Dokumente, die das Büro für dich abgelegt hat.',
    schritte: [
      'Tippe auf den Reiter „Meine Dokumente“.',
      'Hier liegen Dokumente für dich. Manchmal auch eine Überraschung vom Betrieb, zum Beispiel ein Geburtstagsgutschein. Mit „Code kopieren“ übernimmst du den Gutscheincode.',
    ],
    hinweis: 'Steht dort, dass dein Zugang keinem Mitarbeiter zugeordnet ist, melde dich im Büro. Steht dort, dass nichts hinterlegt ist, hat das Büro noch nichts eingestellt.',
    bilder: [{ datei: 'meine-dokumente.jpg', alt: 'Reiter Meine Dokumente', text: 'Reiter „Meine Dokumente“.' }],
  },
  {
    id: 'regiebericht', titel: 'Regiebericht schreiben und unterschreiben lassen', kurz: 'Für Arbeit nach Aufwand, die nicht im Auftrag steht.',
    schritte: [
      'Öffne im Menü „Regieberichte“ (unter „3 Baustellen & Betrieb“) oder im Reiter „Werkzeuge“ die Karte „Regiebericht“.',
      'Wähle im Feld „Baustelle“ die richtige Baustelle. Mit „Baustelle suchen“ findest du sie schneller.',
      'Tippe auf „+ Neuer Regiebericht“.',
      'Prüfe das „Datum“. Schreibe bei „Anlass“, warum die Arbeit nötig war, und bei „Beschreibung der Leistung“, was du gemacht hast.',
      'Trage bei „Stunden je Mitarbeiter“ Namen und Stunden ein. Für weitere Personen tippe auf „+ Mitarbeiter“.',
      'Trage bei „Material / Gerüstteile“ Bezeichnung, Menge und Einheit ein. Für mehr Zeilen tippe auf „+ Material“.',
      'Füge Fotos hinzu, wenn du welche hast, und tippe auf „Speichern“.',
      'Zum Unterschreiben: tippe beim gespeicherten Bericht auf „Unterschrift vor Ort“, gib den Namen des Unterzeichnenden ein und lass auf dem Bildschirm unterschreiben.',
    ],
    hinweis: 'Nach der Unterschrift lässt sich der Bericht nicht mehr ändern. Prüfe vorher alles. Preise siehst du als Mitarbeiter nicht.',
    bilder: [{ datei: 'regieberichte.jpg', alt: 'Seite Regieberichte', text: 'Seite „Regieberichte“: erst die Baustelle suchen und wählen.' }],
  },
  {
    id: 'bautagebuch', titel: 'Bautagebuch: den Tag eintragen', kurz: 'Wetter, Anwesende und Arbeiten des Tages festhalten.',
    schritte: [
      'Öffne im Menü „Bautagebuch“ (unter „3 Baustellen & Betrieb“).',
      'Wähle im Feld „Baustelle“ die richtige Baustelle. Mit „Baustelle suchen“ findest du sie schneller.',
      'Tippe auf „Heute eintragen“. Für einen anderen Tag wähle bei „Anderer Tag“ das Datum oder tippe in der Liste auf den Tag.',
      'Wähle das „Wetter“ und trage die „Temperatur“ ein.',
      'Trage bei „Anwesende“ die Namen ein und tippe auf „Dazu“. Mit „Vom letzten Eintrag“ übernimmst du die Namen vom letzten Tag.',
      'Schreibe bei „Ausgeführte Arbeiten“, was heute gemacht wurde.',
      'Unter „Weitere Angaben“ stehen Besonderheiten, Behinderungen und Fotos. Tippe dann auf „Speichern“.',
      'Mit „PDF“ oben druckst du das Bautagebuch der Baustelle aus. Mit dem Haken „mit Fotos“ kommen die Bilder der letzten 25 Tage dazu.',
    ],
    hinweis: 'Es gibt einen Eintrag je Baustelle und Tag. Öffnest du einen Tag noch einmal, änderst du den vorhandenen Eintrag. Löschen dürfen nur Administrator, Disposition und Bauleitung.',
  },
  {
    id: 'fotoarchiv', titel: 'Fotoarchiv: Fotos wiederfinden', kurz: 'Alle Baustellenfotos an einem Ort suchen.',
    schritte: [
      'Öffne im Menü „Fotoarchiv“ (unter „3 Baustellen & Betrieb“).',
      'Wähle bei „Alle Baustellen“ eine Baustelle, wenn du nur deren Fotos sehen willst.',
      'Mit „Von“ und „Bis“ grenzt du die Zeit ein. Bei „Alle Herkünfte“ wählst du, woher die Fotos kommen: Baustellendateien, Baustellendokumentation oder Bautagebuch.',
      'Tippe auf ein Foto, um es groß in einem neuen Fenster zu öffnen.',
    ],
    hinweis: 'Es werden die neuesten Fotos gezeigt. Sind es mehr, grenze die Auswahl ein, um ältere zu sehen. Fotos in Regieberichten sind hier noch nicht dabei.',
  },
  {
    id: 'aufmass', titel: 'Aufmaß: die sechs Schritte', kurz: 'Ein Gebäude erfassen, damit das Büro ein Angebot machen kann.',
    schritte: [
      'Öffne im Menü „2 Technik & Planung“ und tippe auf „Aufmaß“.',
      'Oben siehst du die sechs Schritte: 1 Projekt, 2 Gebäude, 3 Gerüst, 4 Sicherheit, 5 Material, 6 Planung.',
      'Schritt 1 „Projekt“: wähle die Projektart (Gebäude oder Brücke), trage „Kunde / Projektname“ und „Baustellen-Adresse“ ein (beides Pflicht), dazu Ansprechpartner, Bauleiter, Termine, Gewerke und Lastklasse.',
      'Felder mit einem Stern (*) musst du ausfüllen, sonst kommst du nicht weiter.',
      'Unten links zeigt eine Leiste, was schon eingetragen ist: Kunde, Adresse, Gewerke und Standzeit. Steht dort „fehlt“, fehlt noch eine Angabe.',
      'Unten rechts steht der Knopf für den nächsten Schritt, zum Beispiel „Weiter: 2. Gebäude“.',
      'Schritt 2 „Gebäude“: Fassaden mit Länge und Höhe eintragen, bei Bedarf Breite und Traufhöhe.',
    ],
    hinweis: 'Die genauen Felder der Schritte 3 bis 5 sind hier noch nicht beschrieben.',
    bilder: [{ datei: 'aufmass-schritt1.jpg', alt: 'Aufmaß Schritt 1 Projekt', text: 'Aufmaß, Schritt 1 von 6: Projekt.' }],
  },
  {
    id: 'aufgaben', titel: 'Meine Aufgaben und Tagesplanung', kurz: 'Aufgaben abhaken und Termine ansehen.',
    schritte: [
      'Öffne im Menü „Meine Aufgaben“.',
      'Du siehst die Aufgaben, die dir zugeteilt wurden. Mit dem Häkchen bei „Nur offene“ blendest du erledigte Aufgaben aus.',
      'Ist eine Aufgabe fertig, tippe auf das Kästchen neben der Aufgabe. Aus Versehen angetippt? Tippe noch einmal darauf.',
      'Neue Aufgabe: Titel eintragen, dann „Aufgabe anlegen“.',
      'Für die Termine öffne im Menü „Tagesplanung“. Mit „Heute“ springst du zum heutigen Tag.',
    ],
    hinweis: 'Aufgaben für andere verteilen können nur Büro und Bauleitung.',
    bilder: [{ datei: 'meine-aufgaben.jpg', alt: 'Seite Meine Aufgaben', text: 'Seite „Meine Aufgaben“.' }],
  },
  {
    id: 'hilfe', titel: 'Hilfe-Chat und wenn etwas nicht klappt', kurz: 'Fragen stellen und Probleme lösen.',
    schritte: [
      'Unten rechts auf jeder Seite ist ein orangefarbener Kreis mit Fragezeichen. Tippe darauf, schreibe deine Frage ins Feld und tippe auf „Fragen“.',
      'Du schreibst dort mit einer KI, nicht mit einer Person. Sie kann sich irren und antwortet nur aus der Programm-Hilfe. Gib keine Namen oder persönlichen Daten ein.',
      'Anmelden geht nicht: prüfe Benutzername und Passwort (Groß- und Kleinschreibung). Klappt es weiter nicht, melde dich im Büro für ein neues Passwort.',
      'Stunden vergessen oder falsch: sag dem Büro, welche Uhrzeit stimmt.',
      'Keine Tour oder Baustelle zu sehen: das Büro hat dich noch nicht eingeplant. Frag dort nach.',
      'Foto lässt sich nicht hochladen: warte kurz und versuche es noch einmal.',
    ],
    hinweis: 'Wenn du nicht weiterweißt: frag im Büro, bevor du etwas Falsches einträgst.',
    bilder: [{ datei: 'hilfe-chat.jpg', alt: 'Hilfe-Chat rechts', text: 'Der Hilfe-Chat öffnet sich rechts.' }],
  },
]
