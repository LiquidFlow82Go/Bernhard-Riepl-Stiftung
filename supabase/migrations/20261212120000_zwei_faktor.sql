-- =====================================================================
-- Zwei-Faktor-Anmeldung für Stiftungsvorstand und Admin
-- (Sicherheitskonzept, Befund B3)
--
-- Alle Zugriffsregeln für den Stiftungsvorstand nutzen ist_stiftungsrat()
-- bzw. ist_admin(). Beide Funktionen verlangen jetzt zusätzlich eine
-- Sitzung mit zweitem Faktor (aal2 im Sitzungsschlüssel von Supabase Auth).
-- Ohne Code aus der Authenticator-App sieht ein Vorstandskonto damit in der
-- Datenbank nichts mehr außer dem eigenen Profil – auch wenn jemand die
-- Webseite umgeht und die Datenbank direkt anspricht.
--
-- Antragsteller sind nicht betroffen (ihre Regeln prüfen nur die eigene ID).
-- Kann mehrfach ausgeführt werden; Daten werden nicht verändert.
-- =====================================================================

create or replace function public.ist_stiftungsrat()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from public.profiles
       where id = (select auth.uid()) and rolle in ('stiftungsrat', 'admin')
     );
$$;

create or replace function public.ist_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
     and exists (
       select 1 from public.profiles
       where id = (select auth.uid()) and rolle = 'admin'
     );
$$;

revoke all on function public.ist_stiftungsrat() from public, anon;
revoke all on function public.ist_admin() from public, anon;
grant execute on function public.ist_stiftungsrat() to authenticated;
grant execute on function public.ist_admin() to authenticated;
