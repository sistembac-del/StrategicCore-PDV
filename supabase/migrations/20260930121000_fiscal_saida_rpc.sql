create or replace function public.salvar_tributacao_saida(
  p_empresa_id uuid, p_produto_id uuid, p_dados jsonb
)
returns public.produtos language plpgsql security definer set search_path = public, private
as $$
declare
  v_produto public.produtos%rowtype;
  v_pis text := nullif(trim(p_dados->>'pis_situacao_tributaria'), '');
  v_cofins text := nullif(trim(p_dados->>'cofins_situacao_tributaria'), '');
  v_csosn text := nullif(trim(p_dados->>'csosn'), '');
  v_cst text := nullif(trim(p_dados->>'cst'), '');
begin
  if auth.uid() is null or not private.usuario_tem_perfil(p_empresa_id, array['admin'::public.perfil_usuario])
    or not private.usuario_acao_permitida(p_empresa_id, 'fiscal')
    or not private.usuario_acao_permitida(p_empresa_id, 'products') then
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
  return v_produto;
end;
$$;
revoke all on function public.salvar_tributacao_saida(uuid,uuid,jsonb) from public, anon;
grant execute on function public.salvar_tributacao_saida(uuid,uuid,jsonb) to authenticated;
