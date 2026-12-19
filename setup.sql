-- Nur für ein neues separates Projekt. Auth-Benutzer vorher anlegen.
begin;
create table public.kontor (
 id integer primary key check (id=1),
 owner_id uuid not null references auth.users(id),
 version bigint not null default 0,
 items jsonb not null default '[]'::jsonb
);
insert into public.kontor (id,owner_id) values (1,'DEINE-USER-UUID'::uuid);
alter table public.kontor enable row level security;
revoke all on public.kontor from public, anon, authenticated;
grant select, update(items,version) on public.kontor to authenticated;
create policy eigene_daten on public.kontor for select to authenticated
 using (owner_id=(select auth.uid()));
create policy eigene_aenderungen on public.kontor for update to authenticated
 using (owner_id=(select auth.uid())) with check (owner_id=(select auth.uid()));
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
 values ('dateien','dateien',false,15000000,array['image/jpeg','image/webp','image/png','application/pdf']);
create policy eigene_dateien on storage.objects for select to authenticated
 using (bucket_id='dateien' and exists(select 1 from public.kontor where owner_id=(select auth.uid())));
create policy neue_dateien on storage.objects for insert to authenticated
 with check (bucket_id='dateien' and exists(select 1 from public.kontor where owner_id=(select auth.uid())));
commit;
