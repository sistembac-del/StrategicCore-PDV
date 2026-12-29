create table public.contadores_empresas (
  usuario_id uuid not null references auth.users(id) on delete cascade,
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  ativo boolean not null default true,
  concedido_por uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  primary key (usuario_id, empresa_id)
);
create index contadores_empresas_empresa_idx on public.contadores_empresas(empresa_id) where ativo;
alter table public.contadores_empresas enable row level security;
revoke all on public.contadores_empresas from public, anon, authenticated;

create table public.contador_acessos_eventos (
  id uuid primary key default gen_random_uuid(),
  contador_id uuid not null references auth.users(id),
  operador_id uuid not null references auth.users(id),
  empresas_anteriores uuid[] not null,
  empresas_atuais uuid[] not null,
  created_at timestamptz not null default now()
);
alter table public.contador_acessos_eventos enable row level security;
revoke all on public.contador_acessos_eventos from public, anon, authenticated;

create or replace function private.contador_autorizado(p_empresa_id uuid)
returns boolean language sql stable security definer set search_path = public, private as $$
  select auth.uid() is not null and exists (
    select 1 from public.contadores_empresas ce
    join public.empresas e on e.id = ce.empresa_id
    where ce.usuario_id = auth.uid() and ce.empresa_id = p_empresa_id
      and ce.ativo and e.ativo
  );
$$;
revoke all on function private.contador_autorizado(uuid) from public, anon;
grant execute on function private.contador_autorizado(uuid) to authenticated;

create or replace function public.core_admin_definir_empresas_contador(
  p_contador_id uuid, p_empresas uuid[], p_operador_id uuid
)
returns void language plpgsql security definer set search_path = public, private as $$
declare v_anteriores uuid[];
begin
  if not exists (select 1 from public.super_admins where user_id = p_operador_id and ativo
    and role in ('owner','admin')) then
    raise exception 'Acesso restrito ao Core Admin.';
  end if;
  if not exists (select 1 from auth.users where id = p_contador_id) then
    raise exception 'Conta do contador nao encontrada.';
  end if;
  if p_empresas is null or cardinality(p_empresas) > 100
    or exists (select 1 from unnest(p_empresas) item where item is null)
    or (select count(distinct item) from unnest(p_empresas) item) <> cardinality(p_empresas)
    or exists (select 1 from unnest(p_empresas) item
      where not exists (select 1 from public.empresas e where e.id = item and e.ativo)) then
    raise exception 'Lista de empresas invalida ou inativa.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_contador_id::text, 0));
  select coalesce(array_agg(empresa_id order by empresa_id),'{}'::uuid[]) into v_anteriores
    from public.contadores_empresas where usuario_id = p_contador_id and ativo;
  update public.contadores_empresas set ativo = false, concedido_por = p_operador_id, updated_at = now()
    where usuario_id = p_contador_id and ativo and not (empresa_id = any(p_empresas));
  insert into public.contadores_empresas(usuario_id,empresa_id,ativo,concedido_por)
    select p_contador_id,item,true,p_operador_id from unnest(p_empresas) item
    on conflict (usuario_id,empresa_id) do update set ativo=true,
      concedido_por=excluded.concedido_por, updated_at=now();
  insert into public.contador_acessos_eventos(contador_id,operador_id,empresas_anteriores,empresas_atuais)
    values(p_contador_id,p_operador_id,v_anteriores,p_empresas);
end;
$$;
revoke all on function public.core_admin_definir_empresas_contador(uuid,uuid[],uuid) from public, anon, authenticated;
grant execute on function public.core_admin_definir_empresas_contador(uuid,uuid[],uuid) to service_role;

create or replace function public.contador_empresas()
returns table (empresa_id uuid, nome text, cnpj text, uf char(2), regime_tributario text)
language sql stable security definer set search_path = public, private as $$
  select e.id,coalesce(e.nome_fantasia,e.razao_social),e.cnpj,e.uf,e.regime_tributario
  from public.contadores_empresas ce join public.empresas e on e.id=ce.empresa_id
  where ce.usuario_id=auth.uid() and ce.ativo and e.ativo order by 2;
$$;
revoke all on function public.contador_empresas() from public, anon;
grant execute on function public.contador_empresas() to authenticated;

create or replace function public.contador_produtos_fiscais(
  p_empresa_id uuid, p_offset integer default 0, p_limit integer default 200
)
returns table (
  id uuid, codigo text, codigo_barras text, descricao text, categoria text, marca text,
  unidade text, ncm text, cest text, cfop text, origem text, csosn text, cst text,
  aliquota_icms numeric, unidade_comercial_fiscal text, pis_situacao_tributaria text,
  cofins_situacao_tributaria text, pis_aliquota_porcentual numeric,
  cofins_aliquota_porcentual numeric, fiscal_saida_observacao text,
  perfil_fiscal_saida_id uuid, ativo boolean, updated_at timestamptz
)
language plpgsql stable security definer set search_path = public, private as $$
begin
  if not private.contador_autorizado(p_empresa_id) then
    raise exception 'Contador sem acesso a esta empresa.';
  end if;
  if p_offset < 0 or p_limit not between 1 and 200 then
    raise exception 'Paginacao invalida.';
  end if;
  return query select p.id,p.codigo,p.codigo_barras,p.descricao,p.categoria,p.marca,
    p.unidade,p.ncm,p.cest,p.cfop,p.origem,p.csosn,p.cst,p.aliquota_icms,
    p.unidade_comercial_fiscal,p.pis_situacao_tributaria,p.cofins_situacao_tributaria,
    p.pis_aliquota_porcentual,p.cofins_aliquota_porcentual,p.fiscal_saida_observacao,
    p.perfil_fiscal_saida_id,p.ativo,p.updated_at
  from public.produtos p where p.empresa_id=p_empresa_id order by p.codigo,p.id
  limit p_limit offset p_offset;
end;
$$;
revoke all on function public.contador_produtos_fiscais(uuid,integer,integer) from public, anon;
grant execute on function public.contador_produtos_fiscais(uuid,integer,integer) to authenticated;

create policy fiscal_perfis_contador on public.fiscal_saida_perfis for select to authenticated
  using (private.contador_autorizado(empresa_id));
create policy fiscal_regras_contador on public.fiscal_saida_regras for select to authenticated
  using (private.contador_autorizado(empresa_id));

create or replace function private.exigir_admin_fiscal(p_empresa_id uuid, p_escrita boolean default true)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null or not (
    (private.usuario_tem_perfil(p_empresa_id, array['admin'::public.perfil_usuario])
      and private.usuario_acao_permitida(p_empresa_id, 'fiscal'))
    or private.contador_autorizado(p_empresa_id)) then
    raise exception 'Usuario sem permissao fiscal nesta empresa.';
  end if;
  if p_escrita and not private.empresa_licenca_operacional(p_empresa_id) then
    raise exception 'Licenca da empresa nao permite alterar regras fiscais.';
  end if;
end;
$$;

create or replace function public.vincular_perfil_fiscal_saida(p_empresa_id uuid, p_produto_id uuid, p_perfil_id uuid)
returns public.produtos language plpgsql security definer set search_path = public, private as $$
declare v public.produtos%rowtype; v_anterior uuid;
begin
  perform private.exigir_admin_fiscal(p_empresa_id);
  if not (private.contador_autorizado(p_empresa_id) or private.usuario_acao_permitida(p_empresa_id, 'products')) then
    raise exception 'Usuario sem permissao de produtos.';
  end if;
  if p_perfil_id is not null and not exists (
    select 1 from public.fiscal_saida_perfis where empresa_id=p_empresa_id and id=p_perfil_id
  ) then raise exception 'Perfil nao pertence a esta empresa.'; end if;
  select perfil_fiscal_saida_id into v_anterior from public.produtos
    where id=p_produto_id and empresa_id=p_empresa_id for update;
  if not found then raise exception 'Produto nao pertence a esta empresa.'; end if;
  update public.produtos set perfil_fiscal_saida_id=p_perfil_id
    where id=p_produto_id and empresa_id=p_empresa_id returning * into v;
  if v_anterior is distinct from p_perfil_id then
    insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,anterior,atual)
      values(p_empresa_id,'produto',p_produto_id,'vincular_perfil',auth.uid(),
        jsonb_build_object('perfil_id',v_anterior),jsonb_build_object('perfil_id',p_perfil_id));
  end if;
  if private.contador_autorizado(p_empresa_id) and not private.usuario_tem_perfil(p_empresa_id,array['admin'::public.perfil_usuario]) then
    return null;
  end if;
  return v;
end;
$$;

create or replace function private.validar_lote_fiscal(p_empresa_id uuid, p_produtos jsonb)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  perform private.exigir_admin_fiscal(p_empresa_id);
  if not (private.contador_autorizado(p_empresa_id) or private.usuario_acao_permitida(p_empresa_id, 'products')) then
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

create or replace function private.auditar_produto_fiscal_saida()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if private.produto_fiscal_saida_json(old) is not distinct from private.produto_fiscal_saida_json(new) then
    return new;
  end if;
  if auth.uid() is not null and not (
    (private.usuario_tem_perfil(new.empresa_id, array['admin'::public.perfil_usuario])
      and private.usuario_acao_permitida(new.empresa_id, 'fiscal'))
    or private.contador_autorizado(new.empresa_id)) then
    raise exception 'Somente admin ou contador autorizado pode alterar tributacao de saida.';
  end if;
  if new.csosn is not null and new.cst is not null then
    raise exception 'Informe CST ou CSOSN, nunca ambos.';
  end if;
  insert into public.produtos_fiscal_saida_auditoria(empresa_id,produto_id,usuario_id,anterior,atual)
    values(new.empresa_id,new.id,auth.uid(),private.produto_fiscal_saida_json(old),private.produto_fiscal_saida_json(new));
  return new;
end;
$$;

create or replace function public.salvar_tributacao_saida(
  p_empresa_id uuid, p_produto_id uuid, p_dados jsonb
)
returns public.produtos language plpgsql security definer set search_path = public, private as $$
declare
  v_produto public.produtos%rowtype;
  v_pis text := nullif(trim(p_dados->>'pis_situacao_tributaria'), '');
  v_cofins text := nullif(trim(p_dados->>'cofins_situacao_tributaria'), '');
  v_csosn text := nullif(trim(p_dados->>'csosn'), '');
  v_cst text := nullif(trim(p_dados->>'cst'), '');
  v_contador boolean;
begin
  v_contador := private.contador_autorizado(p_empresa_id);
  if auth.uid() is null or not (v_contador or (
    private.usuario_tem_perfil(p_empresa_id, array['admin'::public.perfil_usuario])
    and private.usuario_acao_permitida(p_empresa_id, 'fiscal')
    and private.usuario_acao_permitida(p_empresa_id, 'products'))) then
    raise exception 'Usuario sem permissao para tributacao de saida.';
  end if;
  if not private.empresa_licenca_operacional(p_empresa_id) then
    raise exception 'Licenca da empresa nao permite alterar produtos.';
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
    or v_cofins is null or v_cofins !~ '^[0-9]{2}$'
    or length(coalesce(p_dados->>'fiscal_saida_observacao','')) > 500 then
    raise exception 'Dados fiscais de saida invalidos ou incompletos.';
  end if;
  if exists (select 1 from jsonb_each_text(p_dados) e
    where e.key in ('aliquota_icms','pis_aliquota_porcentual','cofins_aliquota_porcentual')
      and e.value <> '' and (e.value !~ '^[0-9]+(\.[0-9]{1,4})?$' or
        (case when e.value ~ '^[0-9]+(\.[0-9]{1,4})?$' then e.value::numeric > 100 else true end))) then
    raise exception 'Aliquota fiscal fora da faixa 0 a 100.';
  end if;
  update public.produtos set
    ncm = p_dados->>'ncm', cest = nullif(p_dados->>'cest',''), cfop = p_dados->>'cfop',
    origem = p_dados->>'origem', csosn = v_csosn, cst = v_cst,
    aliquota_icms = nullif(p_dados->>'aliquota_icms','')::numeric,
    unidade_comercial_fiscal = p_dados->>'unidade_comercial_fiscal',
    pis_situacao_tributaria = v_pis, cofins_situacao_tributaria = v_cofins,
    pis_aliquota_porcentual = nullif(p_dados->>'pis_aliquota_porcentual','')::numeric,
    cofins_aliquota_porcentual = nullif(p_dados->>'cofins_aliquota_porcentual','')::numeric,
    fiscal_saida_observacao = nullif(p_dados->>'fiscal_saida_observacao','')
  where id = p_produto_id and empresa_id = p_empresa_id
  returning * into v_produto;
  if not found then raise exception 'Produto nao encontrado nesta empresa.'; end if;
  if v_contador and not private.usuario_tem_perfil(p_empresa_id,array['admin'::public.perfil_usuario]) then
    return null;
  end if;
  return v_produto;
end;
$$;
