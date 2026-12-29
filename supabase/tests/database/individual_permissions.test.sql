begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(10);

insert into auth.users(id,email,aud,role,created_at,updated_at) values
  ('a1000000-0000-0000-0000-000000000001','permission-admin@coreflow.test','authenticated','authenticated',now(),now());
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
  ('a2000000-0000-0000-0000-000000000001','Permission Test','93000000000100','simples_nacional','CE','Fortaleza');
update public.licencas_empresas set status='ativo',vencimento=current_date+30
  where empresa_id='a2000000-0000-0000-0000-000000000001';
insert into public.usuarios_empresas(user_id,empresa_id,perfil) values
  ('a1000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','admin');
insert into public.produtos(id,empresa_id,codigo,descricao,preco_venda,estoque_atual) values
  ('a3000000-0000-0000-0000-000000000001','a2000000-0000-0000-0000-000000000001','PERM-1','Produto teste',10,10);

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000001',true);
select extensions.ok(private.usuario_acao_permitida('a2000000-0000-0000-0000-000000000001','sales'),
  'admin sem restricoes mantem permissao de vender');
reset role;
update public.usuarios_empresas set permissoes_negadas=array['sales','products','stock','customers','nfce','fiscal','users']
  where user_id='a1000000-0000-0000-0000-000000000001';

set local role authenticated;
select set_config('request.jwt.claim.sub','a1000000-0000-0000-0000-000000000001',true);
select extensions.ok(not private.usuario_acao_permitida('a2000000-0000-0000-0000-000000000001','sales'),
  'restricao individual bloqueia venda');
select extensions.throws_ok($$insert into public.produtos(empresa_id,codigo,descricao,preco_venda)
  values('a2000000-0000-0000-0000-000000000001','PERM-2','Produto bloqueado',10)$$,
  '42501','new row violates row-level security policy "produtos_insert_permissao_individual" for table "produtos"',
  'produto nao pode ser criado por usuario bloqueado');
select extensions.throws_ok($$insert into public.clientes(empresa_id,nome)
  values('a2000000-0000-0000-0000-000000000001','Cliente bloqueado')$$,
  '42501','new row violates row-level security policy "clientes_insert_permissao_individual" for table "clientes"',
  'cliente nao pode ser criado por usuario bloqueado');
select extensions.throws_ok($$update public.configuracoes_fiscais set serie_nfce='2'
  where empresa_id='a2000000-0000-0000-0000-000000000001'$$,
  '42501','permission denied for table configuracoes_fiscais',
  'configuracao fiscal nao pode ser alterada diretamente por usuario bloqueado');
select extensions.throws_ok($$select public.finalizar_venda(
  'a2000000-0000-0000-0000-000000000001',null,'PIX',0,
  '[{"produto_id":"a3000000-0000-0000-0000-000000000001","quantidade":1}]'::jsonb,
  'a4000000-0000-0000-0000-000000000001')$$,
  'P0001','Permissao individual para vendas bloqueada.',
  'RPC de venda respeita restricao individual');
select extensions.throws_ok($$select public.movimentar_estoque(
  'a2000000-0000-0000-0000-000000000001',
  'a3000000-0000-0000-0000-000000000001','ENTRADA_MANUAL',1,null,null,null,null)$$,
  'P0001','Permissao individual para estoque bloqueada.',
  'RPC de estoque respeita restricao individual');
select extensions.is((select count(*) from public.vendas),0::bigint,'venda bloqueada nao e salva');

reset role;
update public.usuarios_empresas set permissoes_negadas='{}'::text[]
  where user_id='a1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.lives_ok($$select public.movimentar_estoque(
  'a2000000-0000-0000-0000-000000000001',
  'a3000000-0000-0000-0000-000000000001','ENTRADA_MANUAL',1,null,null,null,null)$$,
  'remover restricao restabelece movimentacao de estoque');
select extensions.lives_ok($$select public.finalizar_venda(
  'a2000000-0000-0000-0000-000000000001',null,'PIX',0,
  '[{"produto_id":"a3000000-0000-0000-0000-000000000001","quantidade":1}]'::jsonb,
  'a4000000-0000-0000-0000-000000000002')$$,
  'remover restricao restabelece finalizacao de venda');

select * from extensions.finish();
rollback;
