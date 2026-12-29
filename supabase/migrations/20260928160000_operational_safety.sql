-- Retain the legacy implementation privately through grants, but require a
-- request key on the public checkout API so transport retries are idempotent.
create table private.venda_operacoes (
  empresa_id uuid not null references public.empresas(id),
  operacao_id uuid not null,
  usuario_id uuid not null references auth.users(id),
  requisicao jsonb not null,
  venda_id uuid not null references public.vendas(id),
  created_at timestamptz not null default now(),
  primary key (empresa_id, operacao_id)
);
alter table private.venda_operacoes enable row level security;
revoke all on private.venda_operacoes from public, anon, authenticated;

create or replace function public.finalizar_venda(
  p_empresa_id uuid, p_cliente_cpf text, p_forma_pagamento public.forma_pagamento,
  p_desconto_total numeric, p_itens jsonb, p_operacao_id uuid
)
returns uuid
language plpgsql security definer set search_path = public, private
as $$
declare
  v_user uuid := auth.uid();
  v_request jsonb;
  v_existing private.venda_operacoes%rowtype;
  v_item jsonb;
  v_items jsonb;
  v_sale uuid;
  v_cpf_limit numeric;
begin
  if v_user is null or not private.usuario_tem_perfil(p_empresa_id,
    array['admin','gerente','operador']::public.perfil_usuario[]) then
    raise exception 'Usuario sem permissao para vender nesta empresa.';
  end if;
  if not exists (select 1 from public.empresas where id = p_empresa_id and ativo) then
    raise exception 'Empresa inativa.';
  end if;
  if p_operacao_id is null then raise exception 'Identificador da operacao obrigatorio.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Venda sem itens.'; end if;
  if jsonb_array_length(p_itens) = 0 then raise exception 'Venda sem itens.'; end if;
  if p_forma_pagamento is null then raise exception 'Forma de pagamento obrigatoria.'; end if;
  if p_desconto_total is null or not (p_desconto_total between 0 and 9999999999.99)
    or p_desconto_total <> round(p_desconto_total, 2) then
    raise exception 'Desconto total invalido.';
  end if;
  for v_item in select * from jsonb_array_elements(p_itens) loop
    if jsonb_typeof(v_item) <> 'object' or nullif(v_item->>'produto_id', '') is null then
      raise exception 'Produto obrigatorio.';
    end if;
    if jsonb_typeof(v_item->'quantidade') is distinct from 'number'
      or not ((v_item->>'quantidade')::numeric between 0.001 and 999999999.999)
      or (v_item->>'quantidade')::numeric <> round((v_item->>'quantidade')::numeric, 3) then
      raise exception 'Quantidade invalida.';
    end if;
    if v_item ? 'desconto' and (jsonb_typeof(v_item->'desconto') is distinct from 'number'
      or not ((v_item->>'desconto')::numeric between 0 and 9999999999.99)
      or (v_item->>'desconto')::numeric <> round((v_item->>'desconto')::numeric, 2)) then
      raise exception 'Desconto do item invalido.';
    end if;
  end loop;
  if exists (select 1 from jsonb_array_elements(p_itens) i
    group by (i->>'produto_id')::uuid having count(*) > 1) then
    raise exception 'Produto repetido: agrupe a quantidade em um unico item.';
  end if;
  -- Stable product ordering avoids opposite lock order between checkout calls.
  select jsonb_agg(jsonb_build_object('produto_id', (i->>'produto_id')::uuid,
    'quantidade', (i->>'quantidade')::numeric, 'desconto', coalesce((i->>'desconto')::numeric, 0))
    order by (i->>'produto_id')::uuid) into v_items from jsonb_array_elements(p_itens) i;
  v_request := jsonb_build_object('cpf', nullif(trim(p_cliente_cpf), ''),
    'pagamento', p_forma_pagamento, 'desconto', p_desconto_total, 'itens', v_items);
  perform pg_advisory_xact_lock(hashtextextended(p_empresa_id::text || ':' || p_operacao_id::text, 0));
  select * into v_existing from private.venda_operacoes
    where empresa_id = p_empresa_id and operacao_id = p_operacao_id;
  if found then
    if v_existing.usuario_id <> v_user or v_existing.requisicao <> v_request then
      raise exception 'Operacao ja utilizada com outros dados.';
    end if;
    return v_existing.venda_id;
  end if;
  v_sale := public.finalizar_venda(p_empresa_id, nullif(trim(p_cliente_cpf), ''),
    p_forma_pagamento, p_desconto_total, v_items);
  select exigir_cpf_acima_de into v_cpf_limit from public.configuracoes_gerais where empresa_id = p_empresa_id;
  if v_cpf_limit is not null and nullif(trim(p_cliente_cpf), '') is null
    and (select total >= v_cpf_limit from public.vendas where id = v_sale) then
    raise exception 'CPF obrigatorio para o valor desta venda.';
  end if;
  insert into private.venda_operacoes (empresa_id, operacao_id, usuario_id, requisicao, venda_id)
    values (p_empresa_id, p_operacao_id, v_user, v_request, v_sale);
  return v_sale;
end;
$$;
revoke all on function public.finalizar_venda(uuid,text,public.forma_pagamento,numeric,jsonb) from public, anon, authenticated;
revoke all on function public.finalizar_venda(uuid,text,public.forma_pagamento,numeric,jsonb,uuid) from public, anon;
grant execute on function public.finalizar_venda(uuid,text,public.forma_pagamento,numeric,jsonb,uuid) to authenticated;

create or replace function private.usuario_pode_ver_venda(p_empresa uuid, p_operador uuid)
returns boolean language sql stable security definer set search_path = public, private
as $$
  select exists (select 1 from public.usuarios_empresas ue join public.empresas e on e.id = ue.empresa_id
    where ue.user_id = auth.uid() and ue.empresa_id = p_empresa and ue.ativo and e.ativo
      and (ue.perfil in ('admin','gerente','visualizador') or (ue.perfil = 'operador' and p_operador = auth.uid())));
$$;
revoke all on function private.usuario_pode_ver_venda(uuid,uuid) from public, anon;
grant execute on function private.usuario_pode_ver_venda(uuid,uuid) to authenticated;

drop policy "vendas_select_empresa" on public.vendas;
create policy "vendas_select_perfil" on public.vendas for select to authenticated
  using (private.usuario_pode_ver_venda(empresa_id, usuario_id));
drop policy "venda_itens_select_empresa" on public.venda_itens;
create policy "venda_itens_select_venda" on public.venda_itens for select to authenticated
  using (exists (select 1 from public.vendas v where v.id = venda_id and v.empresa_id = venda_itens.empresa_id));
drop policy "documentos_select_empresa" on public.documentos_fiscais;
create policy "documentos_select_venda" on public.documentos_fiscais for select to authenticated
  using (exists (select 1 from public.vendas v where v.id = venda_id and v.empresa_id = documentos_fiscais.empresa_id));

-- Files are written only by the backend. Reads must match a visible document,
-- not just a folder name controlled by the caller.
drop policy "storage_documentos_insert_empresa" on storage.objects;
drop policy "storage_documentos_read_empresa" on storage.objects;
create policy "storage_documentos_read_documento" on storage.objects for select to authenticated
  using (bucket_id = 'documentos-fiscais' and exists (
    select 1 from public.documentos_fiscais d where name = d.xml_path or name = d.danfe_path));

create or replace function public.cancelar_venda(p_venda_id uuid, p_motivo text, p_estornar_estoque boolean default true)
returns jsonb language plpgsql security definer set search_path = public, private
as $$
declare v_sale public.vendas%rowtype;
begin
  select * into v_sale from public.vendas where id = p_venda_id for update;
  if not found or not private.usuario_pode_ver_venda(v_sale.empresa_id, v_sale.usuario_id)
    or not private.usuario_tem_perfil(v_sale.empresa_id, array['admin','gerente','operador']::public.perfil_usuario[]) then
    raise exception 'Usuario sem permissao para cancelar esta venda.';
  end if;
  return private.cancelar_venda_com_estorno(p_venda_id, p_motivo, p_estornar_estoque);
end;
$$;
revoke all on function private.cancelar_venda_com_estorno(uuid,text,boolean) from public, anon, authenticated;
revoke all on function private.baixar_estoque_venda(uuid) from public, anon, authenticated;

-- Product edits cannot bypass movement history or move records between tenants.
revoke update, delete on public.produtos from authenticated;
grant update (codigo,codigo_barras,descricao,categoria,marca,preco_custo,preco_venda,
  estoque_minimo,unidade,ncm,cest,cfop,origem,csosn,cst,aliquota_icms,unidade_comercial_fiscal,ativo)
  on public.produtos to authenticated;

create or replace function private.preservar_empresa_registro()
returns trigger language plpgsql set search_path = public, private
as $$
begin
  if new.empresa_id is distinct from old.empresa_id then
    raise exception 'Nao e permitido transferir registros entre empresas.';
  end if;
  return new;
end;
$$;
create trigger clientes_preservar_empresa before update of empresa_id on public.clientes
  for each row execute function private.preservar_empresa_registro();
create trigger configuracoes_preservar_empresa before update of empresa_id on public.configuracoes_gerais
  for each row execute function private.preservar_empresa_registro();

-- Remove the obsolete overload; keep the richer implementation as a private
-- helper and expose a validated manual-movement wrapper.
revoke all on function public.movimentar_estoque(uuid,uuid,public.tipo_movimentacao_estoque,numeric,text) from public, anon, authenticated;
alter function public.movimentar_estoque(uuid,uuid,public.tipo_movimentacao_estoque,numeric,text,numeric,numeric,text) set schema private;
revoke all on function private.movimentar_estoque(uuid,uuid,public.tipo_movimentacao_estoque,numeric,text,numeric,numeric,text) from public, anon, authenticated;
create function public.movimentar_estoque(
  p_empresa_id uuid, p_produto_id uuid, p_tipo public.tipo_movimentacao_estoque,
  p_quantidade numeric, p_observacao text default null, p_valor_unitario numeric default null,
  p_valor_total numeric default null, p_documento_origem text default null
)
returns public.movimentacoes_estoque language plpgsql security definer set search_path = public, private
as $$
begin
  if auth.uid() is null or not private.usuario_tem_perfil(p_empresa_id,
    array['admin','gerente','estoquista']::public.perfil_usuario[]) then
    raise exception 'Usuario sem permissao para movimentar estoque.';
  end if;
  if not exists (select 1 from public.empresas where id = p_empresa_id and ativo)
    or not private.empresa_licenca_operacional(p_empresa_id) then
    raise exception 'Movimentacao bloqueada para esta empresa.';
  end if;
  if p_tipo is null or p_tipo not in ('ENTRADA_MANUAL','SAIDA_MANUAL','AJUSTE_POSITIVO','AJUSTE_NEGATIVO') then
    raise exception 'Tipo reservado ao fluxo de vendas.';
  end if;
  if p_quantidade is null or not (p_quantidade between 0.001 and 999999999.999)
    or p_quantidade <> round(p_quantidade, 3) then raise exception 'Quantidade invalida.'; end if;
  if (p_valor_unitario is not null and not (p_valor_unitario between 0 and 9999999999.99))
    or (p_valor_total is not null and not (p_valor_total between 0 and 9999999999.99)) then
    raise exception 'Valor invalido.';
  end if;
  return private.movimentar_estoque(p_empresa_id,p_produto_id,p_tipo,p_quantidade,p_observacao,
    p_valor_unitario,p_valor_total,p_documento_origem);
end;
$$;
revoke all on function public.movimentar_estoque(uuid,uuid,public.tipo_movimentacao_estoque,numeric,text,numeric,numeric,text) from public, anon;
grant execute on function public.movimentar_estoque(uuid,uuid,public.tipo_movimentacao_estoque,numeric,text,numeric,numeric,text) to authenticated;
