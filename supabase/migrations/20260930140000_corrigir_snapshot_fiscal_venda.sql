-- Corrections apply only to a not-yet-authorized sale item, never to its amounts or stock.
alter table public.venda_itens add column revisao_fiscal integer not null default 0;

create table public.venda_itens_fiscal_auditoria (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  venda_id uuid not null references public.vendas(id) on delete restrict,
  item_id uuid not null references public.venda_itens(id) on delete restrict,
  usuario_id uuid not null references auth.users(id),
  justificativa text not null check (length(trim(justificativa)) between 15 and 500),
  anterior jsonb not null,
  atual jsonb not null,
  created_at timestamptz not null default now()
);
create index venda_itens_fiscal_auditoria_venda_idx
  on public.venda_itens_fiscal_auditoria(empresa_id, venda_id, created_at desc);
alter table public.venda_itens_fiscal_auditoria enable row level security;
create policy venda_itens_fiscal_auditoria_admin on public.venda_itens_fiscal_auditoria
  for select to authenticated using (
    private.usuario_tem_perfil(empresa_id, array['admin'::public.perfil_usuario])
    and private.usuario_acao_permitida(empresa_id, 'fiscal')
  );
grant select on public.venda_itens_fiscal_auditoria to authenticated;
revoke insert, update, delete on public.venda_itens_fiscal_auditoria from public, anon, authenticated;

create or replace function private.item_snapshot_fiscal_json(p public.venda_itens)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'revisao_fiscal', p.revisao_fiscal,
    'ncm', p.ncm, 'cest', p.cest, 'cfop', p.cfop, 'origem', p.origem,
    'csosn', p.csosn, 'cst', p.cst, 'aliquota_icms', p.aliquota_icms,
    'unidade_comercial_fiscal', p.unidade_comercial_fiscal,
    'pis_situacao_tributaria', p.pis_situacao_tributaria,
    'cofins_situacao_tributaria', p.cofins_situacao_tributaria,
    'pis_aliquota_porcentual', p.pis_aliquota_porcentual,
    'cofins_aliquota_porcentual', p.cofins_aliquota_porcentual
  );
$$;

create or replace function public.corrigir_item_fiscal_venda(
  p_empresa_id uuid, p_venda_id uuid, p_item_id uuid,
  p_revisao_esperada integer, p_dados jsonb, p_justificativa text
)
returns public.venda_itens language plpgsql security definer set search_path = public, private
as $$
declare
  v_venda public.vendas%rowtype;
  v_documento public.documentos_fiscais%rowtype;
  v_item public.venda_itens%rowtype;
  v_anterior jsonb;
  v_csosn text := nullif(trim(p_dados->>'csosn'), '');
  v_cst text := nullif(trim(p_dados->>'cst'), '');
  v_pis text := nullif(trim(p_dados->>'pis_situacao_tributaria'), '');
  v_cofins text := nullif(trim(p_dados->>'cofins_situacao_tributaria'), '');
begin
  if auth.uid() is null
    or not private.usuario_tem_perfil(p_empresa_id, array['admin'::public.perfil_usuario])
    or not private.usuario_acao_permitida(p_empresa_id, 'fiscal')
    or not private.usuario_acao_permitida(p_empresa_id, 'nfce') then
    raise exception 'Usuario sem permissao para corrigir dados fiscais da venda.';
  end if;
  if not private.empresa_licenca_operacional(p_empresa_id) then
    raise exception 'Licenca da empresa nao permite corrigir dados fiscais.';
  end if;
  if length(trim(coalesce(p_justificativa,''))) not between 15 and 500 then
    raise exception 'Justificativa deve ter entre 15 e 500 caracteres.';
  end if;
  if p_dados is null or jsonb_typeof(p_dados) <> 'object'
    or coalesce(p_dados->>'ncm','') !~ '^[0-9]{8}$'
    or coalesce(p_dados->>'cfop','') !~ '^5[0-9]{3}$'
    or coalesce(p_dados->>'origem','') !~ '^[0-8]$'
    or coalesce(p_dados->>'unidade_comercial_fiscal','') !~ '^[A-Z0-9]{1,6}$'
    or (nullif(p_dados->>'cest','') is not null and (p_dados->>'cest') !~ '^[0-9]{7}$')
    or (v_csosn is null) = (v_cst is null)
    or (v_csosn is not null and v_csosn !~ '^[0-9]{3}$')
    or (v_cst is not null and v_cst !~ '^[0-9]{2}$')
    or v_pis is null or v_pis !~ '^[0-9]{2}$'
    or v_cofins is null or v_cofins !~ '^[0-9]{2}$' then
    raise exception 'Dados fiscais de saida invalidos ou incompletos.';
  end if;
  if exists (
    select 1 from jsonb_each_text(p_dados) as e
    where e.key in ('aliquota_icms','pis_aliquota_porcentual','cofins_aliquota_porcentual')
      and e.value <> ''
      and (e.value !~ '^[0-9]+(\.[0-9]{1,4})?$'
        or (case when e.value ~ '^[0-9]+(\.[0-9]{1,4})?$' then e.value::numeric > 100 else true end))
  ) then raise exception 'Aliquota fiscal fora da faixa 0 a 100.'; end if;

  select * into v_venda from public.vendas
    where id=p_venda_id and empresa_id=p_empresa_id for update;
  if not found then raise exception 'Venda nao encontrada nesta empresa.'; end if;
  if v_venda.status_venda <> 'FINALIZADA'
    or v_venda.status_fiscal not in ('NAO_EMITIDA','REJEITADA') then
    raise exception 'Venda ja transmitida, cancelada ou em processamento; correcao fiscal bloqueada.';
  end if;
  select * into v_documento from public.documentos_fiscais
    where empresa_id=p_empresa_id and venda_id=p_venda_id and modelo='65' for update;
  if found and (
    v_documento.status not in ('NAO_EMITIDA','REJEITADA')
    or v_documento.chave_acesso is not null or v_documento.protocolo is not null
    or v_documento.autorizado_em is not null or v_documento.xml_path is not null
    or v_documento.danfe_path is not null
  ) then raise exception 'Documento fiscal ja transmitido ou com retorno incerto; correcao bloqueada.'; end if;

  select * into v_item from public.venda_itens
    where id=p_item_id and venda_id=p_venda_id and empresa_id=p_empresa_id for update;
  if not found then raise exception 'Item nao pertence a venda e empresa informadas.'; end if;
  if p_revisao_esperada is distinct from v_item.revisao_fiscal then
    raise exception 'Item fiscal foi alterado por outra sessao; recarregue a venda.';
  end if;
  v_anterior := private.item_snapshot_fiscal_json(v_item);
  update public.venda_itens set
    ncm=p_dados->>'ncm', cest=nullif(p_dados->>'cest',''), cfop=p_dados->>'cfop',
    origem=p_dados->>'origem', csosn=v_csosn, cst=v_cst,
    aliquota_icms=nullif(p_dados->>'aliquota_icms','')::numeric,
    unidade_comercial_fiscal=p_dados->>'unidade_comercial_fiscal',
    pis_situacao_tributaria=v_pis, cofins_situacao_tributaria=v_cofins,
    pis_aliquota_porcentual=nullif(p_dados->>'pis_aliquota_porcentual','')::numeric,
    cofins_aliquota_porcentual=nullif(p_dados->>'cofins_aliquota_porcentual','')::numeric,
    revisao_fiscal=revisao_fiscal+1
    where id=p_item_id and venda_id=p_venda_id and empresa_id=p_empresa_id
    returning * into v_item;
  insert into public.venda_itens_fiscal_auditoria(
    empresa_id,venda_id,item_id,usuario_id,justificativa,anterior,atual
  ) values (
    p_empresa_id,p_venda_id,p_item_id,auth.uid(),trim(p_justificativa),
    v_anterior,private.item_snapshot_fiscal_json(v_item)
  );
  return v_item;
end;
$$;

revoke all on function public.corrigir_item_fiscal_venda(uuid,uuid,uuid,integer,jsonb,text) from public, anon;
grant execute on function public.corrigir_item_fiscal_venda(uuid,uuid,uuid,integer,jsonb,text) to authenticated;
