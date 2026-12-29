begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(7);

insert into auth.users(id,email,aud,role,created_at,updated_at) values
  ('b1000000-0000-0000-0000-000000000001','fiscal-output-admin@coreflow.test','authenticated','authenticated',now(),now());
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
  ('b2000000-0000-0000-0000-000000000001','Fiscal Output Test','94000000000100','simples_nacional','CE','Fortaleza');
update public.licencas_empresas set status='ativo',vencimento=current_date+30
  where empresa_id='b2000000-0000-0000-0000-000000000001';
insert into public.usuarios_empresas(user_id,empresa_id,perfil) values
  ('b1000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001','admin');
insert into public.produtos(id,empresa_id,codigo,descricao,preco_venda,estoque_atual,ncm,cfop,origem,csosn) values
  ('b3000000-0000-0000-0000-000000000001','b2000000-0000-0000-0000-000000000001','FISC-1','Produto fiscal teste',10,10,'61091000','5102','0','102');

set local role authenticated;
select set_config('request.jwt.claim.sub','b1000000-0000-0000-0000-000000000001',true);
select extensions.lives_ok($$select public.salvar_tributacao_saida(
  'b2000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001',
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb)$$,
  'admin autorizado configura PIS e COFINS');
select extensions.is((select count(*) from public.produtos_fiscal_saida_auditoria where produto_id='b3000000-0000-0000-0000-000000000001'),1::bigint,
  'alteracao fiscal cria trilha de auditoria');
select extensions.lives_ok($$select public.finalizar_venda(
  'b2000000-0000-0000-0000-000000000001',null,'PIX',0,
  '[{"produto_id":"b3000000-0000-0000-0000-000000000001","quantidade":1}]'::jsonb,
  'b4000000-0000-0000-0000-000000000001')$$, 'venda copia tributacao do produto');
select extensions.is((select pis_situacao_tributaria from public.venda_itens where empresa_id='b2000000-0000-0000-0000-000000000001'),
  '49', 'snapshot fiscal guarda CST PIS da venda');

reset role;
update public.usuarios_empresas set permissoes_negadas=array['fiscal']
  where user_id='b1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.salvar_tributacao_saida(
  'b2000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001',
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"99","cofins_situacao_tributaria":"49"}'::jsonb)$$,
  'P0001','Usuario sem permissao para tributacao de saida.',
  'restricao individual fiscal bloqueia update mesmo com cargo admin');
reset role;
update public.usuarios_empresas set permissoes_negadas='{}'::text[]
  where user_id='b1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.lives_ok($$select public.salvar_tributacao_saida(
  'b2000000-0000-0000-0000-000000000001','b3000000-0000-0000-0000-000000000001',
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"99","cofins_situacao_tributaria":"49"}'::jsonb)$$,
  'admin pode alterar regra para vendas futuras');
select extensions.is((select pis_situacao_tributaria from public.venda_itens where empresa_id='b2000000-0000-0000-0000-000000000001'),
  '49', 'mudar produto nao altera snapshot da venda anterior');
select * from extensions.finish();
rollback;
