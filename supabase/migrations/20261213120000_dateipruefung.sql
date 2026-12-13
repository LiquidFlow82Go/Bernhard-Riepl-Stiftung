-- =====================================================================
-- Prüfung hochgeladener Dateien (Sicherheitskonzept, Befund B11)
--
-- Jede hochgeladene Datei wird direkt danach auf dem Server geprüft
-- (echter Dateityp, aktive Inhalte in PDFs, Bilder neu gespeichert ohne
-- Metadaten). Das Ergebnis steht in den neuen Spalten:
--   pruefung      'offen' | 'geprueft'
--   pruef_hinweis z. B. „Verschlüsselte PDF – Inhalt nur eingeschränkt prüfbar“
--   geprueft_am   Zeitpunkt der Prüfung
-- Abgelehnte Dateien werden vom Server samt Eintrag gelöscht.
--
-- Nur der Server (service_role) darf den Prüfstatus setzen: Beim Anlegen
-- durch Antragsteller oder Vorstand steht er immer auf 'offen'.
-- Bestehende Dokumente bleiben erhalten und stehen auf 'offen'; sie werden
-- geprüft, sobald der Stiftungsvorstand den Antrag bzw. die Initiative öffnet.
-- Kann mehrfach ausgeführt werden.
-- =====================================================================

alter table public.dokumente
  add column if not exists pruefung text not null default 'offen',
  add column if not exists pruef_hinweis text,
  add column if not exists geprueft_am timestamptz;
alter table public.dokumente drop constraint if exists dokumente_pruefung_check;
alter table public.dokumente add constraint dokumente_pruefung_check check (pruefung in ('offen', 'geprueft'));

alter table public.initiativ_dokumente
  add column if not exists pruefung text not null default 'offen',
  add column if not exists pruef_hinweis text,
  add column if not exists geprueft_am timestamptz;
alter table public.initiativ_dokumente drop constraint if exists initiativ_dokumente_pruefung_check;
alter table public.initiativ_dokumente add constraint initiativ_dokumente_pruefung_check check (pruefung in ('offen', 'geprueft'));

-- Beim Anlegen durch Nutzer immer 'offen'; nur der Server darf etwas anderes setzen
create or replace function public.dokument_pruefung_offen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('service_role', 'postgres', 'supabase_admin') then
    new.pruefung := 'offen';
    new.pruef_hinweis := null;
    new.geprueft_am := null;
  end if;
  return new;
end;
$$;

drop trigger if exists dokumente_pruefung_offen on public.dokumente;
create trigger dokumente_pruefung_offen
  before insert on public.dokumente
  for each row execute function public.dokument_pruefung_offen();

drop trigger if exists initiativ_dokumente_pruefung_offen on public.initiativ_dokumente;
create trigger initiativ_dokumente_pruefung_offen
  before insert on public.initiativ_dokumente
  for each row execute function public.dokument_pruefung_offen();
