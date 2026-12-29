begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(15);

insert into auth.users(id,email,aud,role,created_at,updated_at) values
  ('d1000000-0000-0000-0000-000000000001','batch-admin@coreflow.test','authenticated','authenticated',now(),now()),
  ('d1000000-0000-0000-0000-000000000002','batch-other@coreflow.test','authenticated','authenticated',now(),now());
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
  ('d2000000-0000-0000-0000-000000000001','Batch Test A','94000000000100','simples_nacional','CE','Fortaleza'),
  ('d2000000-0000-0000-0000-000000000002','Batch Test B','94000000000200','simples_nacional','MA','Sao Luis');
update public.licencas_empresas set status='ativo', vencimento=current_date+30
  where empresa_id in ('d2000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000002');
insert into public.usuarios_empresas(user_id,empresa_id,perfil) values
  ('d1000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','admin'),
  ('d1000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000002','admin');
insert into public.produtos(id,empresa_id,codigo,descricao,preco_venda,ncm,cest,cfop,origem,csosn,aliquota_icms,
  pis_situacao_tributaria,cofins_situacao_tributaria) values
  ('d3000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','BATCH-1','Produto 1',10,'61091000','1234567','5405','0','500',18,'49','49'),
  ('d3000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000001','BATCH-2','Produto 2',10,'61091000',null,'5405','0','500',18,'49','49'),
  ('d3000000-0000-0000-0000-000000000003','d2000000-0000-0000-0000-000000000001','BATCH-3','Produto 3',10,'61091000',null,'5405','0','500',18,'49','49'),
  ('d3000000-0000-0000-0000-000000000004','d2000000-0000-0000-0000-000000000002','BATCH-4','Produto B',10,'61091000',null,'5405','0','500',18,'49','49');

set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000001',true);
select extensions.lives_ok($$select public.criar_perfil_fiscal_saida('d2000000-0000-0000-0000-000000000001','Vestuário','')$$,
  'admin cria perfil');
select extensions.lives_ok($$select public.vincular_perfil_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',
  (select id from public.fiscal_saida_perfis where nome='Vestuário'),
  (select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) from public.produtos
    where codigo in ('BATCH-1','BATCH-2')))$$, 'vincula dois produtos atomicamente');
select extensions.is((select count(*) from public.produtos where perfil_fiscal_saida_id is not null and codigo in ('BATCH-1','BATCH-2')),2::bigint,
  'ambos os produtos vinculados');
select extensions.throws_ok($$select public.vincular_perfil_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',
  (select id from public.fiscal_saida_perfis where nome='Vestuário'),
  (select jsonb_build_array(jsonb_build_object('id',id,'updated_at',updated_at),jsonb_build_object('id',id,'updated_at',updated_at))
    from public.produtos where codigo='BATCH-3'))$$, 'P0001','O lote contem produtos repetidos.',
  'IDs repetidos bloqueados');
select extensions.lives_ok($$select public.criar_regra_fiscal_saida(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_perfis where nome='Vestuário'),
  'Venda revisada',1,100,current_date-1,null,'simples_nacional','CE',null,'61',null,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","pis_cst":"49","cofins_cst":"49"}'::jsonb,
  'Parecer contador teste')$$, 'cria regra com fonte');
select extensions.lives_ok($$select public.ativar_regra_fiscal_saida((select id from public.fiscal_saida_regras where nome='Venda revisada'))$$,
  'ativa regra');
select extensions.lives_ok($$select public.aplicar_regra_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_regras where nome='Venda revisada'),
  (select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) from public.produtos
    where codigo in ('BATCH-1','BATCH-2')),'Parecer contador teste')$$, 'aplica lote revisado');
select extensions.is((select count(*) from public.produtos where codigo in ('BATCH-1','BATCH-2')
  and cfop='5102' and csosn='102' and aliquota_icms is null),2::bigint,
  'ambos recebem codigos sem reaproveitar aliquota antiga');
select extensions.is((select cest from public.produtos where codigo='BATCH-1'),'1234567'::text,
  'CEST anterior preservado');
select extensions.lives_ok($$select public.vincular_perfil_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_perfis where nome='Vestuário'),
  (select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) from public.produtos where codigo='BATCH-3'))$$,
  'vincula terceiro produto');
select extensions.throws_ok($$select public.aplicar_regra_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_regras where nome='Venda revisada'),
  (select jsonb_agg(jsonb_build_object('id',id,'updated_at',case when codigo='BATCH-3'
    then '2020-01-01T00:00:00Z' else updated_at::text end) order by id)
    from public.produtos where codigo in ('BATCH-1','BATCH-3')),'Parecer contador teste')$$,
  'P0001','Um produto mudou. Atualize a lista e revise o lote novamente.',
  'versao obsoleta cancela lote inteiro');
select extensions.is((select cfop from public.produtos where codigo='BATCH-3'),'5405'::text,
  'produto pendente permanece intacto');
select extensions.throws_ok($$select public.vincular_perfil_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_perfis where nome='Vestuário'),
  '[{"id":"d3000000-0000-0000-0000-000000000004","updated_at":"2020-01-01T00:00:00Z"}]'::jsonb)$$,
  'P0001','Produto nao pertence a esta empresa.','outra empresa bloqueada');

reset role;
update public.usuarios_empresas set permissoes_negadas=array['fiscal']
  where user_id='d1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.aplicar_regra_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_regras where nome='Venda revisada'),
  (select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) from public.produtos where codigo='BATCH-3'),
  'Parecer contador teste')$$,'P0001','Usuario sem permissao fiscal nesta empresa.',
  'permissao fiscal negada bloqueia lote');
reset role;
update public.usuarios_empresas set permissoes_negadas=array['products']
  where user_id='d1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.aplicar_regra_fiscal_saida_lote(
  'd2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_regras where nome='Venda revisada'),
  (select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) from public.produtos where codigo='BATCH-3'),
  'Parecer contador teste')$$,'P0001','Usuario sem permissao de produtos.',
  'permissao de produtos negada bloqueia lote');

select * from extensions.finish();
rollback;
