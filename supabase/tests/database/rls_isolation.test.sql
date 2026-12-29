begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(10);

insert into auth.users (id, email, aud, role, created_at, updated_at)
values
  ('10000000-0000-0000-0000-000000000001', 'admin-a@coreflow.test', 'authenticated', 'authenticated', now(), now()),
  ('10000000-0000-0000-0000-000000000002', 'admin-b@coreflow.test', 'authenticated', 'authenticated', now(), now()),
  ('10000000-0000-0000-0000-000000000003', 'viewer-a@coreflow.test', 'authenticated', 'authenticated', now(), now());

insert into public.empresas (id, razao_social, nome_fantasia, cnpj, regime_tributario, uf, municipio)
values
  ('20000000-0000-0000-0000-000000000001', 'Empresa A Ltda', 'Empresa A', '10000000000100', 'simples_nacional', 'CE', 'Fortaleza'),
  ('20000000-0000-0000-0000-000000000002', 'Empresa B Ltda', 'Empresa B', '20000000000100', 'simples_nacional', 'CE', 'Fortaleza');

update public.licencas_empresas
set status = 'ativo', vencimento = current_date + 30
where empresa_id in (
  '20000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-000000000002'
);

insert into public.usuarios_empresas (user_id, empresa_id, perfil, ativo)
values
  ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'admin', true),
  ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'admin', true),
  ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 'visualizador', true);

insert into public.produtos (
  id, empresa_id, codigo, descricao, preco_venda, estoque_atual, estoque_minimo, unidade, unidade_comercial_fiscal
)
values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'A-1', 'Produto A', 10, 5, 1, 'UN', 'UN'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000002', 'B-1', 'Produto B', 20, 8, 1, 'UN', 'UN');

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);

select extensions.results_eq(
  'select count(*)::bigint from public.empresas',
  array[1::bigint],
  'admin da empresa A enxerga somente sua empresa'
);

select extensions.results_eq(
  'select codigo from public.produtos order by codigo',
  array['A-1'::text],
  'admin da empresa A enxerga somente produtos da empresa A'
);

select extensions.throws_ok(
  $$insert into public.produtos (empresa_id, codigo, descricao, preco_venda, unidade, unidade_comercial_fiscal)
    values ('20000000-0000-0000-0000-000000000002', 'B-X', 'Invasao', 1, 'UN', 'UN')$$,
  '42501',
  'new row violates row-level security policy for table "produtos"',
  'admin da empresa A nao grava produto na empresa B'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.empresas', 'INSERT'),
  'usuarios autenticados nao criam empresas diretamente'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.usuarios_empresas', 'UPDATE'),
  'vinculos e cargos nao sao alterados diretamente pelo frontend'
);

select extensions.lives_ok(
  $$insert into public.clientes (empresa_id, nome)
    values ('20000000-0000-0000-0000-000000000001', 'Cliente da empresa A')$$,
  'admin pode cadastrar cliente na propria empresa'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000003', true);

select extensions.throws_ok(
  $$insert into public.clientes (empresa_id, nome)
    values ('20000000-0000-0000-0000-000000000001', 'Cliente indevido')$$,
  '42501',
  'new row violates row-level security policy for table "clientes"',
  'visualizador permanece somente leitura'
);

reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000002', true);

select extensions.results_eq(
  'select codigo from public.produtos order by codigo',
  array['B-1'::text],
  'usuario da empresa B enxerga somente produtos da empresa B'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.vendas', 'INSERT'),
  'vendas so podem ser criadas pela RPC validada'
);

select extensions.ok(
  not has_table_privilege('authenticated', 'public.venda_itens', 'INSERT'),
  'itens de venda nao podem ser adulterados diretamente'
);

select * from extensions.finish();
rollback;
