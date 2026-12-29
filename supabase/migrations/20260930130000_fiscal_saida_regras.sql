-- Rules are advisory until the sale/emission path explicitly adopts a reviewed version.
create table public.fiscal_saida_perfis (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  nome text not null check (length(trim(nome)) between 3 and 100),
  descricao text not null default '' check (length(descricao) <= 500),
  created_at timestamptz not null default now(),
  unique (empresa_id, id),
  unique (empresa_id, nome)
);

alter table public.produtos add column perfil_fiscal_saida_id uuid;
alter table public.produtos add constraint produtos_perfil_fiscal_mesma_empresa
  foreign key (empresa_id, perfil_fiscal_saida_id)
  references public.fiscal_saida_perfis(empresa_id, id) on delete restrict;

create table public.fiscal_saida_regras (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null,
  perfil_id uuid not null,
  nome text not null check (length(trim(nome)) between 3 and 100),
  versao integer not null check (versao > 0),
  prioridade integer not null check (prioridade between 1 and 9999),
  operacao text not null default 'VENDA_BALCAO_NFCE' check (operacao = 'VENDA_BALCAO_NFCE'),
  regime_tributario text,
  uf_origem char(2),
  uf_destino char(2),
  ncm_prefixo text check (ncm_prefixo is null or ncm_prefixo ~ '^([0-9]{2}|[0-9]{4}|[0-9]{6}|[0-9]{8})$'),
  cest text check (cest is null or cest ~ '^[0-9]{7}$'),
  vigente_de date not null,
  vigente_ate date,
  status text not null default 'rascunho' check (status in ('rascunho','ativa','aposentada')),
  resultado jsonb not null check (jsonb_typeof(resultado) = 'object'),
  fonte_referencia text not null default '' check (length(fonte_referencia) <= 500),
  aprovado_por uuid references auth.users(id),
  aprovado_em timestamptz,
  created_at timestamptz not null default now(),
  constraint fiscal_regra_vigencia check (vigente_ate is null or vigente_ate >= vigente_de),
  constraint fiscal_regra_uf_origem check (uf_origem is null or uf_origem ~ '^[A-Z]{2}$'),
  constraint fiscal_regra_uf_destino check (uf_destino is null or uf_destino ~ '^[A-Z]{2}$'),
  constraint fiscal_regra_perfil_empresa foreign key (empresa_id, perfil_id)
    references public.fiscal_saida_perfis(empresa_id, id) on delete restrict,
  unique (empresa_id, perfil_id, versao)
);
create index fiscal_saida_regras_busca on public.fiscal_saida_regras(empresa_id, perfil_id, status, vigente_de, prioridade);

create table public.fiscal_saida_eventos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  entidade text not null,
  entidade_id uuid not null,
  acao text not null,
  usuario_id uuid references auth.users(id),
  anterior jsonb,
  atual jsonb,
  created_at timestamptz not null default now()
);

alter table public.fiscal_saida_perfis enable row level security;
alter table public.fiscal_saida_regras enable row level security;
alter table public.fiscal_saida_eventos enable row level security;
create policy fiscal_perfis_admin on public.fiscal_saida_perfis for select to authenticated
  using (private.usuario_tem_perfil(empresa_id, array['admin'::public.perfil_usuario])
    and private.usuario_acao_permitida(empresa_id, 'fiscal'));
create policy fiscal_regras_admin on public.fiscal_saida_regras for select to authenticated
  using (private.usuario_tem_perfil(empresa_id, array['admin'::public.perfil_usuario])
    and private.usuario_acao_permitida(empresa_id, 'fiscal'));
create policy fiscal_eventos_admin on public.fiscal_saida_eventos for select to authenticated
  using (private.usuario_tem_perfil(empresa_id, array['admin'::public.perfil_usuario])
    and private.usuario_acao_permitida(empresa_id, 'fiscal'));
grant select on public.fiscal_saida_perfis, public.fiscal_saida_regras, public.fiscal_saida_eventos to authenticated;
revoke insert, update, delete on public.fiscal_saida_perfis, public.fiscal_saida_regras, public.fiscal_saida_eventos from public, anon, authenticated;

create or replace function private.exigir_admin_fiscal(p_empresa_id uuid, p_escrita boolean default true)
returns void language plpgsql security definer set search_path = public, private as $$
begin
  if auth.uid() is null or not private.usuario_tem_perfil(p_empresa_id, array['admin'::public.perfil_usuario])
    or not private.usuario_acao_permitida(p_empresa_id, 'fiscal') then
    raise exception 'Usuario sem permissao fiscal nesta empresa.';
  end if;
  if p_escrita and not private.empresa_licenca_operacional(p_empresa_id) then
    raise exception 'Licenca da empresa nao permite alterar regras fiscais.';
  end if;
end;
$$;
revoke all on function private.exigir_admin_fiscal(uuid,boolean) from public, anon;
grant execute on function private.exigir_admin_fiscal(uuid,boolean) to authenticated;

create or replace function public.criar_perfil_fiscal_saida(p_empresa_id uuid, p_nome text, p_descricao text default '')
returns public.fiscal_saida_perfis language plpgsql security definer set search_path = public, private as $$
declare v public.fiscal_saida_perfis%rowtype;
begin
  perform private.exigir_admin_fiscal(p_empresa_id);
  if length(trim(coalesce(p_nome,''))) not between 3 and 100 or length(coalesce(p_descricao,'')) > 500 then
    raise exception 'Nome ou descricao do perfil invalido.';
  end if;
  insert into public.fiscal_saida_perfis(empresa_id,nome,descricao)
    values(p_empresa_id,trim(p_nome),coalesce(p_descricao,'')) returning * into v;
  insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,atual)
    values(p_empresa_id,'perfil',v.id,'criar',auth.uid(),to_jsonb(v));
  return v;
end;
$$;

create or replace function public.vincular_perfil_fiscal_saida(p_empresa_id uuid, p_produto_id uuid, p_perfil_id uuid)
returns public.produtos language plpgsql security definer set search_path = public, private as $$
declare v public.produtos%rowtype; v_anterior uuid;
begin
  perform private.exigir_admin_fiscal(p_empresa_id);
  if not private.usuario_acao_permitida(p_empresa_id, 'products') then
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
  return v;
end;
$$;

create or replace function public.criar_regra_fiscal_saida(
  p_empresa_id uuid, p_perfil_id uuid, p_nome text, p_versao integer, p_prioridade integer,
  p_vigente_de date, p_vigente_ate date, p_regime text, p_uf_origem text,
  p_uf_destino text, p_ncm_prefixo text, p_cest text, p_resultado jsonb, p_fonte text
)
returns public.fiscal_saida_regras language plpgsql security definer set search_path = public, private as $$
declare v public.fiscal_saida_regras%rowtype;
begin
  perform private.exigir_admin_fiscal(p_empresa_id);
  if not exists (select 1 from public.fiscal_saida_perfis where id=p_perfil_id and empresa_id=p_empresa_id) then
    raise exception 'Perfil nao pertence a esta empresa.';
  end if;
  if p_resultado is null or jsonb_typeof(p_resultado) <> 'object'
    or length(p_resultado::text) > 4000 then raise exception 'Resultado da regra invalido.'; end if;
  insert into public.fiscal_saida_regras(
    empresa_id,perfil_id,nome,versao,prioridade,vigente_de,vigente_ate,regime_tributario,
    uf_origem,uf_destino,ncm_prefixo,cest,resultado,fonte_referencia
  ) values (
    p_empresa_id,p_perfil_id,trim(p_nome),p_versao,p_prioridade,p_vigente_de,p_vigente_ate,
    nullif(trim(p_regime),''),nullif(upper(trim(p_uf_origem)),''),nullif(upper(trim(p_uf_destino)),''),
    nullif(trim(p_ncm_prefixo),''),nullif(trim(p_cest),''),p_resultado,coalesce(p_fonte,'')
  ) returning * into v;
  insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,atual)
    values(p_empresa_id,'regra',v.id,'rascunho',auth.uid(),to_jsonb(v));
  return v;
end;
$$;

create or replace function public.ativar_regra_fiscal_saida(p_regra_id uuid)
returns public.fiscal_saida_regras language plpgsql security definer set search_path = public, private as $$
declare v public.fiscal_saida_regras%rowtype;
begin
  select * into v from public.fiscal_saida_regras where id=p_regra_id;
  if not found then raise exception 'Regra nao encontrada.'; end if;
  perform private.exigir_admin_fiscal(v.empresa_id);
  perform pg_advisory_xact_lock(hashtextextended(v.perfil_id::text, 0));
  select * into v from public.fiscal_saida_regras where id=p_regra_id for update;
  if v.status <> 'rascunho' then raise exception 'Somente rascunho pode ser ativado.'; end if;
  if length(trim(v.fonte_referencia)) < 3
    or coalesce(v.resultado->>'ncm','') !~ '^[0-9]{8}$'
    or coalesce(v.resultado->>'cfop','') !~ '^5[0-9]{3}$'
    or coalesce(v.resultado->>'origem','') !~ '^[0-8]$'
    or (nullif(v.resultado->>'csosn','') is null) = (nullif(v.resultado->>'cst','') is null)
    or coalesce(v.resultado->>'pis_cst','') !~ '^[0-9]{2}$'
    or coalesce(v.resultado->>'cofins_cst','') !~ '^[0-9]{2}$' then
    raise exception 'Resultado fiscal incompleto; informe fonte, NCM, CFOP, origem, CST/CSOSN, PIS e COFINS.';
  end if;
  if exists (select 1 from public.fiscal_saida_regras other
    where other.empresa_id=v.empresa_id and other.perfil_id=v.perfil_id and other.status='ativa'
      and other.prioridade=v.prioridade
      and other.vigente_de <= coalesce(v.vigente_ate,'infinity'::date)
      and v.vigente_de <= coalesce(other.vigente_ate,'infinity'::date)) then
    raise exception 'Ja existe regra ativa com mesma prioridade e vigencia neste perfil.';
  end if;
  update public.fiscal_saida_regras set status='ativa', aprovado_por=auth.uid(), aprovado_em=now()
    where id=v.id returning * into v;
  insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,atual)
    values(v.empresa_id,'regra',v.id,'ativar',auth.uid(),to_jsonb(v));
  return v;
end;
$$;

create or replace function public.aposentar_regra_fiscal_saida(p_regra_id uuid)
returns public.fiscal_saida_regras language plpgsql security definer set search_path = public, private as $$
declare v public.fiscal_saida_regras%rowtype;
begin
  select * into v from public.fiscal_saida_regras where id=p_regra_id;
  if not found then raise exception 'Regra nao encontrada.'; end if;
  perform private.exigir_admin_fiscal(v.empresa_id);
  if v.status <> 'ativa' then raise exception 'Somente regra ativa pode ser aposentada.'; end if;
  update public.fiscal_saida_regras set status='aposentada' where id=v.id returning * into v;
  insert into public.fiscal_saida_eventos(empresa_id,entidade,entidade_id,acao,usuario_id,atual)
    values(v.empresa_id,'regra',v.id,'aposentar',auth.uid(),to_jsonb(v));
  return v;
end;
$$;

create or replace function public.simular_regra_fiscal_saida(
  p_empresa_id uuid, p_produto_id uuid, p_data date, p_uf_destino text
)
returns jsonb language plpgsql security definer set search_path = public, private as $$
declare v_produto public.produtos%rowtype; v_empresa public.empresas%rowtype;
  v_regra public.fiscal_saida_regras%rowtype; v_total integer; v_trace jsonb;
begin
  perform private.exigir_admin_fiscal(p_empresa_id, false);
  if p_data is null or coalesce(p_uf_destino,'') !~ '^[A-Z]{2}$' then
    raise exception 'Data ou UF de destino invalida.';
  end if;
  select * into v_produto from public.produtos where id=p_produto_id and empresa_id=p_empresa_id;
  if not found then raise exception 'Produto nao pertence a esta empresa.'; end if;
  if v_produto.perfil_fiscal_saida_id is null then
    return jsonb_build_object('status','SEM_PERFIL','trace','[]'::jsonb);
  end if;
  select * into v_empresa from public.empresas where id=p_empresa_id;
  select count(*),coalesce(jsonb_agg(jsonb_build_object('id',id,'versao',versao,'prioridade',prioridade)
    order by prioridade,versao desc),'[]'::jsonb)
    into v_total,v_trace from public.fiscal_saida_regras
    where empresa_id=p_empresa_id and perfil_id=v_produto.perfil_fiscal_saida_id
      and status='ativa' and vigente_de<=p_data and (vigente_ate is null or vigente_ate>=p_data)
      and (regime_tributario is null or regime_tributario=v_empresa.regime_tributario)
      and (uf_origem is null or uf_origem=v_empresa.uf)
      and (uf_destino is null or uf_destino=p_uf_destino)
      and (ncm_prefixo is null or v_produto.ncm like ncm_prefixo || '%')
      and (cest is null or cest=v_produto.cest);
  if v_total=0 then return jsonb_build_object('status','SEM_REGRA','trace',v_trace); end if;
  select * into v_regra from public.fiscal_saida_regras
    where empresa_id=p_empresa_id and perfil_id=v_produto.perfil_fiscal_saida_id
      and status='ativa' and vigente_de<=p_data and (vigente_ate is null or vigente_ate>=p_data)
      and (regime_tributario is null or regime_tributario=v_empresa.regime_tributario)
      and (uf_origem is null or uf_origem=v_empresa.uf)
      and (uf_destino is null or uf_destino=p_uf_destino)
      and (ncm_prefixo is null or v_produto.ncm like ncm_prefixo || '%')
      and (cest is null or cest=v_produto.cest)
    order by prioridade,versao desc limit 1;
  return jsonb_build_object('status','REGRA','regra_id',v_regra.id,'nome',v_regra.nome,
    'versao',v_regra.versao,'resultado',v_regra.resultado,'fonte',v_regra.fonte_referencia,
    'trace',v_trace,'somente_simulacao',true);
end;
$$;

revoke all on function public.criar_perfil_fiscal_saida(uuid,text,text), public.vincular_perfil_fiscal_saida(uuid,uuid,uuid),
  public.criar_regra_fiscal_saida(uuid,uuid,text,integer,integer,date,date,text,text,text,text,text,jsonb,text),
  public.ativar_regra_fiscal_saida(uuid), public.aposentar_regra_fiscal_saida(uuid),
  public.simular_regra_fiscal_saida(uuid,uuid,date,text) from public, anon;
grant execute on function public.criar_perfil_fiscal_saida(uuid,text,text), public.vincular_perfil_fiscal_saida(uuid,uuid,uuid),
  public.criar_regra_fiscal_saida(uuid,uuid,text,integer,integer,date,date,text,text,text,text,text,jsonb,text),
  public.ativar_regra_fiscal_saida(uuid), public.aposentar_regra_fiscal_saida(uuid),
  public.simular_regra_fiscal_saida(uuid,uuid,date,text) to authenticated;
