-- Production hardening: company creation and membership management happen only
-- through authenticated Edge Functions using the service role.

drop policy if exists "empresas_insert_onboarding" on public.empresas;
drop policy if exists "usuarios_empresas_insert_primeiro_admin" on public.usuarios_empresas;
drop policy if exists "usuarios_empresas_admin_write" on public.usuarios_empresas;

revoke insert on public.empresas from authenticated;
revoke insert, update, delete on public.usuarios_empresas from authenticated;

-- Customers remain visible to every active company member, but only management
-- profiles can create or edit records.
drop policy if exists "clientes_write_empresa_licenca" on public.clientes;

create policy "clientes_insert_gestao_licenca" on public.clientes
for insert to authenticated
with check (
  private.usuario_tem_perfil(
    empresa_id,
    array['admin'::public.perfil_usuario, 'gerente'::public.perfil_usuario]
  )
  and private.empresa_licenca_operacional(empresa_id)
);

create policy "clientes_update_gestao_licenca" on public.clientes
for update to authenticated
using (
  private.usuario_tem_perfil(
    empresa_id,
    array['admin'::public.perfil_usuario, 'gerente'::public.perfil_usuario]
  )
  and private.empresa_licenca_operacional(empresa_id)
)
with check (
  private.usuario_tem_perfil(
    empresa_id,
    array['admin'::public.perfil_usuario, 'gerente'::public.perfil_usuario]
  )
  and private.empresa_licenca_operacional(empresa_id)
);

-- Sales, items and stock movements are written only by validated RPCs. This
-- prevents clients from bypassing totals, stock validation or audit history.
alter function public.finalizar_venda(uuid, text, public.forma_pagamento, numeric, jsonb) security definer;
alter function public.movimentar_estoque(uuid, uuid, public.tipo_movimentacao_estoque, numeric, text, numeric, numeric, text) security definer;
alter function public.cancelar_venda(uuid, text, boolean) security definer;
alter function public.baixar_estoque_venda(uuid) security definer;

drop policy if exists "vendas_insert_operacao" on public.vendas;
drop policy if exists "vendas_update_gestao" on public.vendas;
drop policy if exists "venda_itens_empresa" on public.venda_itens;
drop policy if exists "documentos_update_fiscal" on public.documentos_fiscais;
drop policy if exists "movimentacoes_insert_perfis" on public.movimentacoes_estoque;

create policy "venda_itens_select_empresa" on public.venda_itens
for select to authenticated
using (private.usuario_tem_empresa(empresa_id));

revoke insert, update, delete on public.vendas from authenticated;
revoke insert, update, delete on public.venda_itens from authenticated;
revoke insert, update, delete on public.documentos_fiscais from authenticated;
revoke insert, update, delete on public.movimentacoes_estoque from authenticated;

-- Keep the public RPC surface explicit and remove direct access to helpers.
revoke all on function public.finalizar_venda(uuid, text, public.forma_pagamento, numeric, jsonb) from public, anon;
revoke all on function public.movimentar_estoque(uuid, uuid, public.tipo_movimentacao_estoque, numeric, text, numeric, numeric, text) from public, anon;
revoke all on function public.cancelar_venda(uuid, text, boolean) from public, anon;
revoke all on function public.baixar_estoque_venda(uuid) from public, anon;

grant execute on function public.finalizar_venda(uuid, text, public.forma_pagamento, numeric, jsonb) to authenticated;
grant execute on function public.movimentar_estoque(uuid, uuid, public.tipo_movimentacao_estoque, numeric, text, numeric, numeric, text) to authenticated;
grant execute on function public.cancelar_venda(uuid, text, boolean) to authenticated;
grant execute on function public.baixar_estoque_venda(uuid) to authenticated;

revoke execute on function private.cancelar_venda_com_estorno(uuid, text, boolean) from authenticated;
revoke execute on function private.baixar_estoque_venda(uuid) from authenticated;
