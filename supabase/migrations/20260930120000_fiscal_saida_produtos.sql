alter table public.produtos
  add column pis_situacao_tributaria text,
  add column cofins_situacao_tributaria text,
  add column pis_aliquota_porcentual numeric(7,4),
  add column cofins_aliquota_porcentual numeric(7,4),
  add column fiscal_saida_observacao text;

alter table public.produtos
  add constraint produtos_pis_cst_formato check (pis_situacao_tributaria is null or pis_situacao_tributaria ~ '^[0-9]{2}$'),
  add constraint produtos_cofins_cst_formato check (cofins_situacao_tributaria is null or cofins_situacao_tributaria ~ '^[0-9]{2}$'),
  add constraint produtos_pis_aliquota_faixa check (pis_aliquota_porcentual is null or pis_aliquota_porcentual between 0 and 100),
  add constraint produtos_cofins_aliquota_faixa check (cofins_aliquota_porcentual is null or cofins_aliquota_porcentual between 0 and 100);

alter table public.venda_itens
  add column origem text,
  add column cest text,
  add column unidade_comercial_fiscal text,
  add column aliquota_icms numeric(5,2),
  add column pis_situacao_tributaria text,
  add column cofins_situacao_tributaria text,
  add column pis_aliquota_porcentual numeric(7,4),
  add column cofins_aliquota_porcentual numeric(7,4);

create table public.produtos_fiscal_saida_auditoria (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references public.empresas(id) on delete restrict,
  produto_id uuid not null references public.produtos(id) on delete restrict,
  usuario_id uuid references auth.users(id),
  anterior jsonb not null,
  atual jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.produtos_fiscal_saida_auditoria enable row level security;
create policy "fiscal_saida_auditoria_select_admin" on public.produtos_fiscal_saida_auditoria
  for select to authenticated using (private.usuario_tem_perfil(empresa_id, array['admin'::public.perfil_usuario]));
grant select on public.produtos_fiscal_saida_auditoria to authenticated;
revoke insert, update, delete on public.produtos_fiscal_saida_auditoria from public, anon, authenticated;

create or replace function private.produto_fiscal_saida_json(p public.produtos)
returns jsonb language sql immutable set search_path = public as $$
  select jsonb_build_object(
    'ncm', p.ncm, 'cest', p.cest, 'cfop', p.cfop, 'origem', p.origem,
    'csosn', p.csosn, 'cst', p.cst, 'aliquota_icms', p.aliquota_icms,
    'unidade_comercial_fiscal', p.unidade_comercial_fiscal,
    'pis_situacao_tributaria', p.pis_situacao_tributaria,
    'cofins_situacao_tributaria', p.cofins_situacao_tributaria,
    'pis_aliquota_porcentual', p.pis_aliquota_porcentual,
    'cofins_aliquota_porcentual', p.cofins_aliquota_porcentual,
    'fiscal_saida_observacao', p.fiscal_saida_observacao
  );
$$;

create or replace function private.auditar_produto_fiscal_saida()
returns trigger language plpgsql security definer set search_path = public, private as $$
begin
  if private.produto_fiscal_saida_json(old) is not distinct from private.produto_fiscal_saida_json(new) then
    return new;
  end if;
  if auth.uid() is not null and (
    not private.usuario_tem_perfil(new.empresa_id, array['admin'::public.perfil_usuario])
    or not private.usuario_acao_permitida(new.empresa_id, 'fiscal')
  ) then
    raise exception 'Somente admin com permissao fiscal pode alterar tributacao de saida.';
  end if;
  if new.csosn is not null and new.cst is not null then
    raise exception 'Informe CST ou CSOSN, nunca ambos.';
  end if;
  insert into public.produtos_fiscal_saida_auditoria(empresa_id,produto_id,usuario_id,anterior,atual)
    values(new.empresa_id,new.id,auth.uid(),private.produto_fiscal_saida_json(old),private.produto_fiscal_saida_json(new));
  return new;
end;
$$;
create trigger produtos_auditar_fiscal_saida
  before update on public.produtos for each row execute function private.auditar_produto_fiscal_saida();

create or replace function private.snapshot_fiscal_saida_venda()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_produto public.produtos%rowtype;
begin
  select * into v_produto from public.produtos where id = new.produto_id and empresa_id = new.empresa_id;
  if not found then raise exception 'Produto fiscal nao pertence a empresa.'; end if;
  new.origem := v_produto.origem;
  new.cest := v_produto.cest;
  new.unidade_comercial_fiscal := v_produto.unidade_comercial_fiscal;
  new.aliquota_icms := v_produto.aliquota_icms;
  new.pis_situacao_tributaria := v_produto.pis_situacao_tributaria;
  new.cofins_situacao_tributaria := v_produto.cofins_situacao_tributaria;
  new.pis_aliquota_porcentual := v_produto.pis_aliquota_porcentual;
  new.cofins_aliquota_porcentual := v_produto.cofins_aliquota_porcentual;
  return new;
end;
$$;
create trigger venda_itens_snapshot_fiscal_saida
  before insert on public.venda_itens for each row execute function private.snapshot_fiscal_saida_venda();
