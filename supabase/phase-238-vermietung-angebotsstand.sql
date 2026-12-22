-- Paket BT: Mietangebot – Angebotsstand (angenommen / abgelehnt)
-- Der Status der Vermietung bleibt Entwurf (bearbeitbar); die Entscheidung des Kunden steht in diesen Spalten.
-- Auf BEIDEN Datenbanken ausführen (scaffold-os und spanier-bichler). Gefahrlos mehrfach ausführbar.
alter table material_rentals add column if not exists angebot_entscheidung text;
alter table material_rentals add column if not exists angebot_entschieden_am timestamptz;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'material_rentals_angebot_entscheidung_check') then
    alter table material_rentals add constraint material_rentals_angebot_entscheidung_check check (angebot_entscheidung is null or angebot_entscheidung in ('angenommen', 'abgelehnt'));
  end if;
end $$;
notify pgrst, 'reload schema';
