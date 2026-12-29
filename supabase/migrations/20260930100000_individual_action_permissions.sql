-- Individual restrictions only remove actions already granted by a user's role.
alter table public.usuarios_empresas
  add column permissoes_negadas text[] not null default '{}'::text[];

alter table public.usuarios_empresas
  add constraint usuarios_empresas_permissoes_negadas_validas
  check (permissoes_negadas <@ array[
    'sales', 'products', 'stock', 'customers', 'nfce', 'fiscal', 'users'
  ]::text[]);

create or replace function private.usuario_acao_permitida(target_empresa_id uuid, action_name text)
returns boolean language sql stable security definer set search_path = public, private
as $$
  select exists (
    select 1 from public.usuarios_empresas ue
    where ue.empresa_id = target_empresa_id
      and ue.user_id = auth.uid()
      and ue.ativo
      and not (action_name = any(ue.permissoes_negadas))
  );
$$;

revoke all on function private.usuario_acao_permitida(uuid, text) from public, anon;
grant execute on function private.usuario_acao_permitida(uuid, text) to authenticated;

create policy produtos_insert_permissao_individual on public.produtos
  as restrictive for insert to authenticated
  with check (private.usuario_acao_permitida(empresa_id, 'products'));
create policy produtos_update_permissao_individual on public.produtos
  as restrictive for update to authenticated
  using (private.usuario_acao_permitida(empresa_id, 'products'))
  with check (private.usuario_acao_permitida(empresa_id, 'products'));

create policy clientes_insert_permissao_individual on public.clientes
  as restrictive for insert to authenticated
  with check (private.usuario_acao_permitida(empresa_id, 'customers'));
create policy clientes_update_permissao_individual on public.clientes
  as restrictive for update to authenticated
  using (private.usuario_acao_permitida(empresa_id, 'customers'))
  with check (private.usuario_acao_permitida(empresa_id, 'customers'));

-- Sales and manual stock RPCs run as SECURITY DEFINER, so RLS alone cannot
-- enforce an individual restriction. These triggers inspect the caller JWT.
create or replace function private.enforce_sale_action_permission()
returns trigger language plpgsql security definer set search_path = public, private
as $$
begin
  if auth.uid() is not null and not private.usuario_acao_permitida(new.empresa_id, 'sales') then
    raise exception 'Permissao individual para vendas bloqueada.';
  end if;
  return new;
end;
$$;

create trigger vendas_permissao_individual
before insert or update on public.vendas
for each row execute function private.enforce_sale_action_permission();

create or replace function private.enforce_manual_stock_action_permission()
returns trigger language plpgsql security definer set search_path = public, private
as $$
begin
  if auth.uid() is not null
    and new.tipo not in ('VENDA', 'CANCELAMENTO_VENDA')
    and not private.usuario_acao_permitida(new.empresa_id, 'stock') then
    raise exception 'Permissao individual para estoque bloqueada.';
  end if;
  return new;
end;
$$;

create trigger movimentacoes_permissao_individual
before insert on public.movimentacoes_estoque
for each row execute function private.enforce_manual_stock_action_permission();
