begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(23);

insert into auth.users(id,email,aud,role,created_at,updated_at) values
 ('e1000000-0000-0000-0000-000000000001','accountant-core@coreflow.test','authenticated','authenticated',now(),now()),
 ('e1000000-0000-0000-0000-000000000002','accountant-user@coreflow.test','authenticated','authenticated',now(),now()),
 ('e1000000-0000-0000-0000-000000000003','accountant-employee@coreflow.test','authenticated','authenticated',now(),now());
insert into public.super_admins(user_id,nome,cargo,role) values
 ('e1000000-0000-0000-0000-000000000001','Core Test','Owner','owner');
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
 ('e2000000-0000-0000-0000-000000000001','Contador Empresa A','91000000000100','simples_nacional','CE','Fortaleza'),
 ('e2000000-0000-0000-0000-000000000002','Contador Empresa B','91000000000200','simples_nacional','MA','Sao Luis');
update public.licencas_empresas set status='ativo',vencimento=current_date+30
 where empresa_id in ('e2000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000002');
insert into public.usuarios_empresas(user_id,empresa_id,perfil) values
 ('e1000000-0000-0000-0000-000000000003','e2000000-0000-0000-0000-000000000001','admin');
insert into public.produtos(id,empresa_id,codigo,descricao,preco_custo,preco_venda,ncm,cfop,origem,csosn) values
 ('e3000000-0000-0000-0000-000000000001','e2000000-0000-0000-0000-000000000001','C-1','Camiseta A',6,10,'61091000','5405','0','500'),
 ('e3000000-0000-0000-0000-000000000002','e2000000-0000-0000-0000-000000000002','C-2','Camiseta B',6,10,'61091000','5405','0','500');

set local role service_role;
select extensions.lives_ok($$select public.core_admin_definir_empresas_contador(
 'e1000000-0000-0000-0000-000000000002',array['e2000000-0000-0000-0000-000000000001']::uuid[],
 'e1000000-0000-0000-0000-000000000001')$$,'Core Admin concede empresa A');
select extensions.throws_ok($$select public.core_admin_definir_empresas_contador(
 'e1000000-0000-0000-0000-000000000002',array['e2000000-0000-0000-0000-000000000002']::uuid[],
 'e1000000-0000-0000-0000-000000000002')$$,'P0001','Acesso restrito ao Core Admin.',
 'ator nao Core Admin nao pode alterar empresas');

set local role authenticated;
select set_config('request.jwt.claim.sub','e1000000-0000-0000-0000-000000000002',true);
select extensions.is((select count(*) from public.contador_empresas()),1::bigint,'contador lista somente empresa autorizada');
select extensions.is((select count(*) from public.contador_produtos_fiscais('e2000000-0000-0000-0000-000000000001')),1::bigint,
 'consulta fiscal retorna produto da empresa A');
select extensions.throws_ok($$select * from public.contador_produtos_fiscais('e2000000-0000-0000-0000-000000000002')$$,
 'P0001','Contador sem acesso a esta empresa.','produto da empresa B bloqueado');
select extensions.is((select count(*) from public.produtos),0::bigint,'consulta direta a produtos bloqueada');
select extensions.is((select count(*) from public.vendas),0::bigint,'vendas nao ficam visiveis');
select extensions.is((select count(*) from public.movimentacoes_estoque),0::bigint,'estoque nao fica visivel');
select extensions.throws_ok($$insert into public.produtos(empresa_id,codigo,descricao,preco_venda)
 values('e2000000-0000-0000-0000-000000000001','NOVO','Nao autorizado',10)$$,
 '42501','new row violates row-level security policy for table "produtos"',
 'contador nao cadastra produto comercial');
select extensions.lives_ok($$select public.criar_perfil_fiscal_saida(
 'e2000000-0000-0000-0000-000000000001','Vestuário contador','')$$,
 'contador cria perfil fiscal');
select extensions.lives_ok($$select public.vincular_perfil_fiscal_saida(
 'e2000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001',
 (select id from public.fiscal_saida_perfis where nome='Vestuário contador'))$$,
 'contador vincula perfil fiscal');
select extensions.lives_ok($$select public.criar_regra_fiscal_saida(
 'e2000000-0000-0000-0000-000000000001',
 (select id from public.fiscal_saida_perfis where nome='Vestuário contador'),
 'Venda contador',1,100,current_date-1,null,'simples_nacional','CE',null,'61',null,
 '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","pis_cst":"49","cofins_cst":"49"}'::jsonb,
 'Parecer do contador teste')$$,'contador cria regra com fonte');
select extensions.lives_ok($$select public.ativar_regra_fiscal_saida(
 (select id from public.fiscal_saida_regras where nome='Venda contador'))$$,'contador aprova regra');
select extensions.is((select aprovado_por from public.fiscal_saida_regras where nome='Venda contador'),
 'e1000000-0000-0000-0000-000000000002'::uuid,'aprovacao registra identidade do contador');
select extensions.lives_ok($$select public.aplicar_regra_fiscal_saida_lote(
 'e2000000-0000-0000-0000-000000000001',
 (select id from public.fiscal_saida_regras where nome='Venda contador'),
 (select jsonb_agg(jsonb_build_object('id',id,'updated_at',updated_at)) from public.contador_produtos_fiscais(
   'e2000000-0000-0000-0000-000000000001') where codigo='C-1'),
 'Parecer do contador teste')$$,'contador aplica lote fiscal revisado');
reset role;
select extensions.is((select count(*) from public.fiscal_saida_eventos where acao='aplicar_regra_lote'
 and usuario_id='e1000000-0000-0000-0000-000000000002'),1::bigint,
 'aplicacao em lote audita contador');
set local role authenticated;
select extensions.lives_ok($$select public.salvar_tributacao_saida(
 'e2000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001',
 '{"ncm":"61091000","cest":"","cfop":"5102","origem":"0","csosn":"102","cst":"",
 "unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb)$$,
 'contador salva tributacao de saida');
select extensions.is((public.salvar_tributacao_saida(
 'e2000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001',
 '{"ncm":"61091000","cest":"","cfop":"5102","origem":"0","csosn":"102","cst":"",
 "unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb)),
 null::public.produtos,'RPC de salvamento nao devolve preco e estoque ao contador');

reset role;
set local role service_role;
select extensions.lives_ok($$select public.core_admin_definir_empresas_contador(
 'e1000000-0000-0000-0000-000000000002','{}'::uuid[],
 'e1000000-0000-0000-0000-000000000001')$$,'Core Admin revoga acesso');
set local role authenticated;
select extensions.is((select count(*) from public.contador_empresas()),0::bigint,'revogacao remove empresa da lista imediatamente');
select extensions.ok(public.contador_acesso_estado(),'conta continua identificada como contador apos revogacao');
select extensions.throws_ok($$select public.simular_regra_fiscal_saida(
 'e2000000-0000-0000-0000-000000000001','e3000000-0000-0000-0000-000000000001',current_date,'CE')$$,
 'P0001','Usuario sem permissao fiscal nesta empresa.','revogacao bloqueia simulacao imediatamente');
select extensions.throws_ok($$insert into public.empresas(razao_social,cnpj,regime_tributario,uf,municipio)
 values('Empresa indevida','91000000000300','simples_nacional','CE','Fortaleza')$$,
 '42501','permission denied for table empresas',
 'contador revogado nao pode criar empresa');
select * from extensions.finish();
rollback;
