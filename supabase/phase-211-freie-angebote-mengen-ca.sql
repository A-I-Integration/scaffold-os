-- Freies Angebot: Mengen sind ca.-Angaben, genaues Aufmaß folgt vor Ort. Je Mandant ausführen.
alter table public.freie_angebote add column if not exists mengen_ca boolean not null default false;
