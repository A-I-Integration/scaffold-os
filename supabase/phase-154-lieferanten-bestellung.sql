-- Bestellung von Fremdgeräten (z. B. Bauaufzug) beim Lieferanten je Baustelle.
-- Der Lieferant bestätigt über einen Link ohne Konto und trägt Liefertermin, Gerätenummer und Preis selbst ein.
-- Rein additiv, mehrfach ausführbar. Zugriff nur über den Server (Service-Rolle), wie bei invoice_pruef_links.

create table if not exists public.lieferanten_bestellungen (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  token text not null unique default encode(gen_random_bytes(24), 'hex'),
  lieferant text not null,
  geraet text not null,
  menge integer not null default 1 check (menge > 0),
  wunsch_von date not null,
  wunsch_bis date,
  hinweis text,
  status text not null default 'angefragt' check (status in ('angefragt', 'bestaetigt', 'abgelehnt', 'storniert')),
  antwort_von text,
  antwort_am timestamptz,
  liefertermin date,
  geraete_nr text,
  preis_netto numeric(12,2),
  preis_einheit text check (preis_einheit is null or preis_einheit in ('woche', 'monat', 'tag', 'pauschal')),
  antwort_hinweis text,
  created_at timestamptz not null default now(),
  created_by uuid,
  expires_at timestamptz not null default (now() + interval '60 days')
);
create index if not exists idx_lieferanten_bestellungen_project on public.lieferanten_bestellungen (project_id, created_at desc);
alter table public.lieferanten_bestellungen enable row level security;

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-154-lieferanten-bestellung', 'Fremdgeräte beim Lieferanten bestellen, Bestätigung über Link ohne Konto')
on conflict (name) do nothing;

-- Prüfung: Tabelle vorhanden?
select table_name from information_schema.tables
where table_schema = 'public' and table_name = 'lieferanten_bestellungen';
