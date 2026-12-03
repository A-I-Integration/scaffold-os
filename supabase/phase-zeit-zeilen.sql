-- ============================================================
-- SCAFFOLD OS – Neue Zeitzeilen: Arbeitszeit, Arbeitszeit Lager, Weiterfahrt zur nächsten Baustelle
-- („Beginn Baustelle“ nutzt die vorhandene Art „baustelle“, „Feierabend Baustelle/Lager“ beendet den Abschnitt und vermerkt den Ort.)
-- Einmalig im Supabase SQL-Editor ausführen. Mehrfach ausführbar. Voraussetzung: phase-145-zeit-knoepfe.sql
-- ============================================================
alter table zeit_abschnitte drop constraint if exists zeit_abschnitte_art_check;
alter table zeit_abschnitte add constraint zeit_abschnitte_art_check
  check (art in ('baustelle','fahrt_hof','fahrt_zum_hof','pause','schlechtwetter','fortbildung','weiterfahrt','arbeitszeit','arbeitszeit_lager'));

alter table zeit_lauf drop constraint if exists zeit_lauf_art_check;
alter table zeit_lauf add constraint zeit_lauf_art_check
  check (art in ('baustelle','fahrt_hof','fahrt_zum_hof','pause','schlechtwetter','fortbildung','weiterfahrt','arbeitszeit','arbeitszeit_lager'));

alter table zeit_lauf drop constraint if exists zeit_lauf_davor_art_check;
alter table zeit_lauf add constraint zeit_lauf_davor_art_check
  check (davor_art is null or davor_art in ('baustelle','fahrt_hof','fahrt_zum_hof','weiterfahrt','arbeitszeit','arbeitszeit_lager'));
