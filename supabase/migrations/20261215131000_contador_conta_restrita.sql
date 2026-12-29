create or replace function private.usuario_e_contador()
returns boolean language sql stable security definer set search_path = public, private as $$
  select auth.uid() is not null and exists (
    select 1 from public.contadores_empresas where usuario_id = auth.uid()
  );
$$;
revoke all on function private.usuario_e_contador() from public, anon;
grant execute on function private.usuario_e_contador() to authenticated;

create or replace function public.contador_acesso_estado()
returns boolean language sql stable security definer set search_path = public, private as $$
  select private.usuario_e_contador();
$$;
revoke all on function public.contador_acesso_estado() from public, anon;
grant execute on function public.contador_acesso_estado() to authenticated;

create policy empresas_insert_sem_contador on public.empresas
  as restrictive for insert to authenticated
  with check (not private.usuario_e_contador());
create policy usuarios_empresas_insert_sem_contador on public.usuarios_empresas
  as restrictive for insert to authenticated
  with check (not private.usuario_e_contador());
