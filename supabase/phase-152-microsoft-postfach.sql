-- Microsoft-Postfach (Outlook / Microsoft 365) per Anmeldung statt Passwort. Rein additiv, mehrfach ausführbar.
-- Voraussetzung: email_accounts (Phase 48) ist eingespielt.

alter table public.email_accounts add column if not exists provider text not null default 'imap';
alter table public.email_accounts add column if not exists ms_refresh_token text;

-- Für Microsoft-Konten gibt es keine IMAP-/SMTP-Daten und kein Passwort
alter table public.email_accounts alter column imap_host drop not null;
alter table public.email_accounts alter column imap_port drop not null;
alter table public.email_accounts alter column smtp_host drop not null;
alter table public.email_accounts alter column smtp_port drop not null;
alter table public.email_accounts alter column encrypted_password drop not null;

alter table public.email_accounts drop constraint if exists email_accounts_provider_check;
alter table public.email_accounts add constraint email_accounts_provider_check check (provider in ('imap', 'microsoft'));

notify pgrst, 'reload schema';

insert into public.schema_migrationen (name, bemerkung)
values ('phase-152-microsoft-postfach', 'email_accounts: provider + ms_refresh_token (Microsoft-Anmeldung), IMAP-Felder optional')
on conflict (name) do nothing;

-- Prüfung: Spalten vorhanden?
select column_name from information_schema.columns
where table_schema = 'public' and table_name = 'email_accounts' and column_name in ('provider', 'ms_refresh_token');
