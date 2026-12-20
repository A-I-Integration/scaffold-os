#!/usr/bin/env bash
# SCAFFOLD OS – tägliche verschlüsselte Datenbanksicherung (Phase 223)
#
# Läuft auf dem Hetzner-Server (Cron, siehe README-betrieb.md).
# Liest die Einstellungen aus /etc/scaffold-os/sicherung.env:
#   DATABASE_URL      Verbindung zur Datenbank (postgresql://...)
#   SICHERUNG_ZIEL    Ordner für die Sicherungen (am besten ein getrennter Datenträger)
#   AGE_EMPFAENGER    öffentlicher age-Schlüssel (beginnt mit age1...), nur damit wird verschlüsselt
#   AUFBEWAHREN_TAGE  optional, Standard 30
#   RSYNC_ZIEL        optional, z. B. eine Hetzner Storage Box: u123456@u123456.your-storagebox.de:scaffold-os/
set -euo pipefail

ENV_DATEI="${SICHERUNG_ENV:-/etc/scaffold-os/sicherung.env}"
[ -r "$ENV_DATEI" ] || { echo "Einstellungen fehlen: $ENV_DATEI" >&2; exit 2; }
# shellcheck disable=SC1090
. "$ENV_DATEI"

: "${DATABASE_URL:?DATABASE_URL fehlt}"
: "${SICHERUNG_ZIEL:?SICHERUNG_ZIEL fehlt}"
: "${AGE_EMPFAENGER:?AGE_EMPFAENGER fehlt}"
AUFBEWAHREN_TAGE="${AUFBEWAHREN_TAGE:-30}"

mkdir -p "$SICHERUNG_ZIEL"
STAMP="$(date +%Y-%m-%d_%H%M%S)"
ZIEL="$SICHERUNG_ZIEL/scaffold-os_${STAMP}.dump.age"
TEMP="$ZIEL.teil"

# Dump im Custom-Format, direkt verschlüsselt: es liegt nie eine unverschlüsselte Datei auf dem Datenträger.
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" | age -r "$AGE_EMPFAENGER" > "$TEMP"

# Leere oder winzige Dateien sind ein Fehler, nicht eine Sicherung.
GROESSE="$(wc -c < "$TEMP")"
if [ "$GROESSE" -lt 1024 ]; then
  rm -f "$TEMP"
  echo "Sicherung zu klein ($GROESSE Byte), abgebrochen." >&2
  exit 3
fi
mv "$TEMP" "$ZIEL"
echo "Sicherung geschrieben: $ZIEL ($GROESSE Byte)"

# Alte Sicherungen entfernen
find "$SICHERUNG_ZIEL" -name 'scaffold-os_*.dump.age' -type f -mtime +"$AUFBEWAHREN_TAGE" -print -delete

# Optional: Kopie auf getrennten Speicher
if [ -n "${RSYNC_ZIEL:-}" ]; then
  rsync -a --delete-after --include='scaffold-os_*.dump.age' --exclude='*' "$SICHERUNG_ZIEL/" "$RSYNC_ZIEL"
  echo "Kopie übertragen nach $RSYNC_ZIEL"
fi
