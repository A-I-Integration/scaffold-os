-- Befähigte Person: Merkmal am Mitarbeiter. Nur so markierte Mitarbeiter stehen bei der Freigabe eines Gerüstabschnitts zur Wahl.
-- Rein additiv. Einmalig im Supabase Dashboard -> SQL Editor ausführen.
alter table employees add column if not exists befaehigte_person boolean not null default false;
