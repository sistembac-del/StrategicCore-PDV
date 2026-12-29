-- Lotes fiscais são transações únicas: um produto inválido cancela todas as alterações.
create or replace function private.validar_lote_fiscal(p_empresa_id uuid, p_produtos jsonb)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform private.exigir_admin_fiscal(p_empresa_id);
  if not private.usuario_acao_permitida(p_empresa_id, 'products') then
    raise exception 'Usuario sem permissao de produtos.';
  end if;
  if p_produtos is null or jsonb_typeof(p_produtos) <> 'array'
    or jsonb_array_length(p_produtos) not between 1 and 50 then
    raise exception 'Selecione de 1 a 50 produtos.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_produtos) item
    where jsonb_typeof(item) <> 'object'
      or coalesce(item->>'id','') !~ '^[0-9a-fA-F-]{36}$'
      or coalesce(item->>'updated_at','') = '') then
    raise exception 'Identificacao ou versao de produto invalida. Atualize a pagina.';
  end if;
  if (select count(distinct item->>'id') from jsonb_array_elements(p_produtos) item)
    <> jsonb_array_length(p_produtos) then
    raise exception 'O lote contem produtos repetidos.';
  end if;
end;
$$;
revoke all on function private.validar_lote_fiscal(uuid,jsonb) from public, anon, authenticated;

create or replace function public.vincular_perfil_fiscal_saida_lote(
  p_empresa_id uuid, p_perfil_id uuid, p_produtos jsonb
)
returns integer language plpgsql security definer set search_path = public, private as $$
declare v_item jsonb; v_produto public.produtos%rowtype; v_total integer := 0;
begin
  perform private.validar_lote_fiscal(p_empresa_id, p_produtos);
  if not exists (select 1 from public.fiscal_saida_perfis
    where empresa_id = p_empresa_id and id = p_perfil_id) then
    raise exception 'Perfil nao pertence a esta empresa.';
  end if;
  for v_item in select value from jsonb_array_elements(p_produtos) order by value->>'id' loop
    select * into v_produto from public.produtos
      where id = (v_item->>'id')::uuid and empresa_id = p_empresa_id for update;
    if not found then raise exception 'Produto nao pertence a esta empresa.'; end if;
    if v_produto.updated_at is distinct from (v_item->>'updated_at')::timestamptz then
      raise exception 'Um produto mudou. Atualize a lista e revise o lote novamente.';
    end if;
    if v_produto.perfil_fiscal_saida_id is not null then
      raise exception 'Produto ja possui perfil fiscal. Revise o vinculo individualmente.';
    end if;
    update public.produtos set perfil_fiscal_saida_id = p_perfil_id where id = v_produto.id;
    insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,anterior,atual)
      values(p_empresa_id,'produto',v_produto.id,'vincular_perfil_lote',auth.uid(),
        jsonb_build_object('perfil_id',null),jsonb_build_object('perfil_id',p_perfil_id));
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

create or replace function public.aplicar_regra_fiscal_saida_lote(
  p_empresa_id uuid, p_regra_id uuid, p_produtos jsonb, p_referencia_contabil text
)
returns integer language plpgsql security definer set search_path = public, private as $$
declare
  v_regra public.fiscal_saida_regras%rowtype; v_empresa public.empresas%rowtype;
  v_produto public.produtos%rowtype; v_item jsonb; v_simulacao jsonb;
  v_dados jsonb; v_total integer := 0; v_lote_id uuid := gen_random_uuid();
begin
  perform private.validar_lote_fiscal(p_empresa_id, p_produtos);
  if length(trim(coalesce(p_referencia_contabil,''))) not between 3 and 500 then
    raise exception 'Informe a referencia da orientacao do contador.';
  end if;
  select * into v_regra from public.fiscal_saida_regras
    where id = p_regra_id and empresa_id = p_empresa_id;
  if not found then raise exception 'Regra nao pertence a esta empresa.'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_regra.perfil_id::text, 0));
  select * into v_regra from public.fiscal_saida_regras
    where id = p_regra_id and empresa_id = p_empresa_id for share;
  if v_regra.status <> 'ativa' or length(trim(v_regra.fonte_referencia)) < 3 then
    raise exception 'A regra precisa estar ativa e ter fonte contabil registrada.';
  end if;
  if coalesce(v_regra.resultado->>'ncm','') !~ '^[0-9]{8}$'
    or coalesce(v_regra.resultado->>'cfop','') !~ '^5[0-9]{3}$'
    or coalesce(v_regra.resultado->>'origem','') !~ '^[0-8]$'
    or (nullif(v_regra.resultado->>'csosn','') is null) = (nullif(v_regra.resultado->>'cst','') is null)
    or coalesce(v_regra.resultado->>'pis_cst','') !~ '^[0-9]{2}$'
    or coalesce(v_regra.resultado->>'cofins_cst','') !~ '^[0-9]{2}$'
    or v_regra.resultado->>'pis_cst' in ('01','02','03')
    or v_regra.resultado->>'cofins_cst' in ('01','02','03') then
    raise exception 'Regra incompleta ou dependente de calculo federal indisponivel.';
  end if;
  select * into v_empresa from public.empresas where id = p_empresa_id;
  for v_item in select value from jsonb_array_elements(p_produtos) order by value->>'id' loop
    select * into v_produto from public.produtos
      where id = (v_item->>'id')::uuid and empresa_id = p_empresa_id for update;
    if not found then raise exception 'Produto nao pertence a esta empresa.'; end if;
    if v_produto.updated_at is distinct from (v_item->>'updated_at')::timestamptz then
      raise exception 'Um produto mudou. Atualize a lista e revise o lote novamente.';
    end if;
    if v_produto.perfil_fiscal_saida_id is distinct from v_regra.perfil_id
      or v_produto.ncm is distinct from v_regra.resultado->>'ncm' then
      raise exception 'Perfil ou NCM do produto nao corresponde a regra.';
    end if;
    v_simulacao := public.simular_regra_fiscal_saida(p_empresa_id,v_produto.id,current_date,v_empresa.uf);
    if v_simulacao->>'status' <> 'REGRA' or (v_simulacao->>'regra_id')::uuid <> p_regra_id then
      raise exception 'Outra regra tem prioridade para um produto. Revise o lote.';
    end if;
    v_dados := jsonb_build_object(
      'ncm',v_produto.ncm,'cest',coalesce(v_produto.cest,''),
      'cfop',v_regra.resultado->>'cfop','origem',v_regra.resultado->>'origem',
      'csosn',coalesce(v_regra.resultado->>'csosn',''),'cst',coalesce(v_regra.resultado->>'cst',''),
      'unidade_comercial_fiscal',coalesce(nullif(v_produto.unidade_comercial_fiscal,''),v_produto.unidade,'UN'),
      'pis_situacao_tributaria',v_regra.resultado->>'pis_cst',
      'cofins_situacao_tributaria',v_regra.resultado->>'cofins_cst',
      'aliquota_icms',case when v_produto.cfop is distinct from v_regra.resultado->>'cfop'
        or v_produto.origem is distinct from v_regra.resultado->>'origem'
        or coalesce(v_produto.csosn,'') is distinct from coalesce(v_regra.resultado->>'csosn','')
        or coalesce(v_produto.cst,'') is distinct from coalesce(v_regra.resultado->>'cst','')
        then '' else coalesce(v_produto.aliquota_icms::text,'') end,
      'pis_aliquota_porcentual',case when v_produto.cfop is distinct from v_regra.resultado->>'cfop'
        or v_produto.pis_situacao_tributaria is distinct from v_regra.resultado->>'pis_cst'
        then '' else coalesce(v_produto.pis_aliquota_porcentual::text,'') end,
      'cofins_aliquota_porcentual',case when v_produto.cfop is distinct from v_regra.resultado->>'cfop'
        or v_produto.cofins_situacao_tributaria is distinct from v_regra.resultado->>'cofins_cst'
        then '' else coalesce(v_produto.cofins_aliquota_porcentual::text,'') end,
      'fiscal_saida_observacao',coalesce(v_produto.fiscal_saida_observacao,''));
    perform public.salvar_tributacao_saida(p_empresa_id,v_produto.id,v_dados);
    insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,anterior,atual)
      values(p_empresa_id,'produto',v_produto.id,'aplicar_regra_lote',auth.uid(),
        jsonb_build_object('regra_id',p_regra_id,'versao',v_regra.versao,'updated_at',v_produto.updated_at),
        jsonb_build_object('lote_id',v_lote_id,'referencia_contabil',trim(p_referencia_contabil),
          'fonte_regra',v_regra.fonte_referencia,'dados',v_dados));
    v_total := v_total + 1;
  end loop;
  return v_total;
end;
$$;

revoke all on function public.vincular_perfil_fiscal_saida_lote(uuid,uuid,jsonb),
  public.aplicar_regra_fiscal_saida_lote(uuid,uuid,jsonb,text) from public, anon;
grant execute on function public.vincular_perfil_fiscal_saida_lote(uuid,uuid,jsonb),
  public.aplicar_regra_fiscal_saida_lote(uuid,uuid,jsonb,text) to authenticated;
