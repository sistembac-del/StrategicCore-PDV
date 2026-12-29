begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(14);

insert into auth.users(id,email,aud,role,created_at,updated_at) values
  ('c1000000-0000-0000-0000-000000000001','rules-admin@coreflow.test','authenticated','authenticated',now(),now()),
  ('c1000000-0000-0000-0000-000000000002','rules-other@coreflow.test','authenticated','authenticated',now(),now());
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
  ('c2000000-0000-0000-0000-000000000001','Rules Test A','95000000000100','simples_nacional','CE','Fortaleza'),
  ('c2000000-0000-0000-0000-000000000002','Rules Test B','95000000000200','simples_nacional','MA','Sao Luis');
update public.licencas_empresas set status='ativo', vencimento=current_date+30
  where empresa_id in ('c2000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000002');
insert into public.usuarios_empresas(user_id,empresa_id,perfil) values
  ('c1000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','admin'),
  ('c1000000-0000-0000-0000-000000000002','c2000000-0000-0000-0000-000000000002','admin');
insert into public.produtos(id,empresa_id,codigo,descricao,preco_venda,ncm,cfop,origem,csosn) values
  ('c3000000-0000-0000-0000-000000000001','c2000000-0000-0000-0000-000000000001','RULE-1','Produto regra',10,'61091000','5102','0','102');

set local role authenticated;
select set_config('request.jwt.claim.sub','c1000000-0000-0000-0000-000000000001',true);
select extensions.lives_ok($$select public.criar_perfil_fiscal_saida('c2000000-0000-0000-0000-000000000001','Vestuario','')$$,
  'admin cria perfil da sua empresa');
select extensions.is((select count(*) from public.fiscal_saida_perfis where empresa_id='c2000000-0000-0000-0000-000000000001'),1::bigint,
  'perfil visivel para admin');
select extensions.lives_ok($$select public.vincular_perfil_fiscal_saida('c2000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000001',
  (select id from public.fiscal_saida_perfis where nome='Vestuario'))$$, 'vincula produto ao perfil');
select extensions.is((public.simular_regra_fiscal_saida('c2000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000001',current_date,'CE')->>'status'),'SEM_REGRA',
  'sem regra ativa a simulacao nao inventa tributacao');

select extensions.lives_ok($$select public.criar_regra_fiscal_saida(
  'c2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_perfis where nome='Vestuario'),
  'Regra nacional',1,100,current_date-1,null,'simples_nacional','CE',null,'61',null,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","pis_cst":"49","cofins_cst":"49"}'::jsonb,
  'Orientacao contabil de teste')$$, 'cria rascunho de regra');
select extensions.is((public.simular_regra_fiscal_saida('c2000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000001',current_date,'CE')->>'status'),'SEM_REGRA',
  'rascunho nunca aparece na simulacao');
select extensions.lives_ok($$select public.ativar_regra_fiscal_saida((select id from public.fiscal_saida_regras where nome='Regra nacional'))$$,
  'ativa versao validada');
select extensions.is((public.simular_regra_fiscal_saida('c2000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000001',current_date,'CE')->>'nome'),'Regra nacional',
  'simulacao escolhe regra ativa compativel');
select extensions.lives_ok($$select public.criar_regra_fiscal_saida(
  'c2000000-0000-0000-0000-000000000001',(select id from public.fiscal_saida_perfis where nome='Vestuario'),
  'Regra alternativa',2,100,current_date-1,null,null,null,null,null,null,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","pis_cst":"49","cofins_cst":"49"}'::jsonb,
  'Orientacao contabil de teste')$$, 'nova versao permanece rascunho');
select extensions.throws_ok($$select public.ativar_regra_fiscal_saida((select id from public.fiscal_saida_regras where nome='Regra alternativa'))$$,
  'P0001','Ja existe regra ativa com mesma prioridade e vigencia neste perfil.',
  'conflito de prioridade e periodo bloqueado');
select extensions.throws_ok($$select public.criar_perfil_fiscal_saida('c2000000-0000-0000-0000-000000000002','Outro','')$$,
  'P0001','Usuario sem permissao fiscal nesta empresa.','admin nao cria perfil em outra empresa');
select extensions.is((select count(*) from public.fiscal_saida_eventos where empresa_id='c2000000-0000-0000-0000-000000000001'),5::bigint,
  'criacao, vinculo, versoes e ativacao auditados');

reset role;
update public.usuarios_empresas set permissoes_negadas=array['fiscal']
  where user_id='c1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.simular_regra_fiscal_saida('c2000000-0000-0000-0000-000000000001',
  'c3000000-0000-0000-0000-000000000001',current_date,'CE')$$,
  'P0001','Usuario sem permissao fiscal nesta empresa.','negacao individual bloqueia simulacao');
select extensions.is((select count(*) from public.fiscal_saida_regras),0::bigint,
  'RLS oculta regras do admin com permissao fiscal negada');

select * from extensions.finish();
rollback;
