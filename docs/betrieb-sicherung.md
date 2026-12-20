# Betrieb: Sicherung und Wiederherstellungstest (Phase 223)

Skripte: `scripts/betrieb/sicherung.sh`, `scripts/betrieb/wiederherstellungstest.sh`, Prüfung des Zeilenschutzes: `scripts/betrieb/rls-pruefung.sql`.
Stand: getestet nur mit Ersatzprogrammen für `pg_dump`, `psql` und `pg_restore` (Ablauf, Verschlüsselung, Aufbewahrung). Noch NICHT gegen eine echte Datenbank gelaufen.

## Einrichten auf dem Server (einmalig)

    sudo apt-get install -y postgresql-client age rsync
    sudo mkdir -p /etc/scaffold-os /var/backups/scaffold-os
    age-keygen -o /root/scaffold-os-sicherung.schluessel
    sudo cp ~/scaffold-os/scripts/betrieb/sicherung.sh /usr/local/bin/scaffold-os-sicherung
    sudo cp ~/scaffold-os/scripts/betrieb/wiederherstellungstest.sh /usr/local/bin/scaffold-os-wiederherstellungstest
    sudo chmod +x /usr/local/bin/scaffold-os-sicherung /usr/local/bin/scaffold-os-wiederherstellungstest

`age-keygen` zeigt eine Zeile `Public key: age1...`. Diesen öffentlichen Schlüssel in `/etc/scaffold-os/sicherung.env` eintragen.
Die Schlüsseldatei `/root/scaffold-os-sicherung.schluessel` ist der private Schlüssel: Kopie an einen sicheren Ort außerhalb des Servers legen. Ohne sie sind die Sicherungen nicht lesbar.

`/etc/scaffold-os/sicherung.env` (Rechte `chmod 600`):

    DATABASE_URL=postgresql://BENUTZER:PASSWORT@localhost:5432/scaffold
    SICHERUNG_ZIEL=/var/backups/scaffold-os
    AGE_EMPFAENGER=age1... (öffentlicher Schlüssel)
    AGE_IDENTITAET=/root/scaffold-os-sicherung.schluessel
    TEST_ADMIN_URL=postgresql://BENUTZER:PASSWORT@localhost:5432/postgres
    RSYNC_ZIEL=(optional) Storage Box

Hinweis: `SICHERUNG_ZIEL` soll auf einem von Haupt- und Zweitserver unabhängigen Speicher liegen (zugesagt in § 8 Hauptvertrag). `RSYNC_ZIEL` auf eine Hetzner Storage Box setzen.

## Täglich sichern (Cron)

    echo '30 2 * * * root /usr/local/bin/scaffold-os-sicherung >> /var/log/scaffold-os-sicherung.log 2>&1' | sudo tee /etc/cron.d/scaffold-os-sicherung

## Wiederherstellungstest (vor der Inbetriebnahme und danach regelmäßig, z. B. monatlich)

    sudo /usr/local/bin/scaffold-os-wiederherstellungstest

Das Ergebnis (Ausgabe mit Datum) ist der Nachweis „ein Wiederherstellungstest vor der Inbetriebnahme“ aus Anlage 1 zum AVV.

## Offen (nicht Teil dieser Skripte)

- Spiegelung auf den Zweitserver (Datenbank-Replikation) und die Umschaltung nach § 8 Abs. 3 Hauptvertrag.
- Überwachung (Meldung, wenn die Sicherung ausbleibt).
