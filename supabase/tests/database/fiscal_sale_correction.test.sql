begin;
create extension if not exists pgtap with schema extensions;
select extensions.plan(13);

insert into auth.users(id,email,aud,role,created_at,updated_at) values
  ('d1000000-0000-0000-0000-000000000001','correction-admin-a@coreflow.test','authenticated','authenticated',now(),now()),
  ('d1000000-0000-0000-0000-000000000002','correction-admin-b@coreflow.test','authenticated','authenticated',now(),now());
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
  ('d2000000-0000-0000-0000-000000000001','Correction A','96000000000100','simples_nacional','CE','Fortaleza'),
  ('d2000000-0000-0000-0000-000000000002','Correction B','96000000000200','simples_nacional','MA','Sao Luis');
update public.licencas_empresas set status='ativo',vencimento=current_date+30
  where empresa_id in ('d2000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000002');
insert into public.usuarios_empresas(user_id,empresa_id,perfil) values
  ('d1000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','admin'),
  ('d1000000-0000-0000-0000-000000000002','d2000000-0000-0000-0000-000000000002','admin');
insert into public.produtos(id,empresa_id,codigo,descricao,preco_venda,estoque_atual,ncm,cfop,origem,csosn) values
  ('d3000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001','CORR-1','Item de teste',10,5,'61091000','5102','0','102');
insert into public.vendas(id,empresa_id,usuario_id,subtotal,total,forma_pagamento,status_venda,status_fiscal) values
  ('d4000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',
   'd1000000-0000-0000-0000-000000000001',10,10,'PIX','FINALIZADA','NAO_EMITIDA');
insert into public.venda_itens(venda_id,empresa_id,produto_id,codigo,descricao,quantidade,valor_unitario,total,ncm,cfop,csosn) values
  ('d4000000-0000-0000-0000-000000000001','d2000000-0000-0000-0000-000000000001',
   'd3000000-0000-0000-0000-000000000001','CORR-1','Item de teste',1,10,10,'61091000','5102','102');

set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000001',true);
select extensions.is((select count(*) from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),1::bigint,
  'venda e item preparados sem documento fiscal');
select extensions.lives_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),0,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Correcao revisada pelo responsavel fiscal')$$, 'admin corrige somente snapshot fiscal');
select extensions.is((select revisao_fiscal from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),1,
  'revisao fiscal incrementada');
select extensions.is((select count(*) from public.venda_itens_fiscal_auditoria where venda_id='d4000000-0000-0000-0000-000000000001'),1::bigint,
  'correcao cria auditoria');
select extensions.is((select total from public.vendas where id='d4000000-0000-0000-0000-000000000001'),10::numeric,
  'valor da venda nao muda');
select extensions.is((select estoque_atual from public.produtos where id='d3000000-0000-0000-0000-000000000001'),5::numeric,
  'correcao nao mexe no estoque');
select extensions.throws_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),0,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Correcao revisada pelo responsavel fiscal')$$,
  'P0001','Item fiscal foi alterado por outra sessao; recarregue a venda.','revisao obsoleta recusada');
reset role;
update public.usuarios_empresas set permissoes_negadas=array['fiscal']
  where user_id='d1000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),1,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Correcao revisada pelo responsavel fiscal')$$,
  'P0001','Usuario sem permissao para corrigir dados fiscais da venda.','permissao individual fiscal negada');
select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000002',true);
select extensions.throws_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),1,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Correcao revisada pelo responsavel fiscal')$$,
  'P0001','Usuario sem permissao para corrigir dados fiscais da venda.','outra empresa nao corrige venda');
reset role;
select set_config('request.jwt.claim.sub','',true);
update public.usuarios_empresas set permissoes_negadas='{}'::text[]
  where user_id='d1000000-0000-0000-0000-000000000001';
update public.vendas set status_fiscal='REJEITADA' where id='d4000000-0000-0000-0000-000000000001';
insert into public.documentos_fiscais(empresa_id,venda_id,status) values
  ('d2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001','REJEITADA');
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000001',true);
select extensions.lives_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),1,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Retificacao de item rejeitado pela SEFAZ')$$, 'venda rejeitada sem chave permite corrigir');
reset role;
update public.documentos_fiscais set status='ENVIANDO'
  where venda_id='d4000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),2,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Correcao revisada pelo responsavel fiscal')$$,
  'P0001','Documento fiscal ja transmitido ou com retorno incerto; correcao bloqueada.',
  'documento em processamento nunca pode ser corrigido');
select extensions.is((select count(*) from public.venda_itens_fiscal_auditoria where venda_id='d4000000-0000-0000-0000-000000000001'),2::bigint,
  'tentativa bloqueada nao cria auditoria');
reset role;
select set_config('request.jwt.claim.sub','',true);
update public.documentos_fiscais set status='AUTORIZADA',chave_acesso=repeat('1',44)
  where venda_id='d4000000-0000-0000-0000-000000000001';
set local role authenticated;
select set_config('request.jwt.claim.sub','d1000000-0000-0000-0000-000000000001',true);
select extensions.throws_ok($$select public.corrigir_item_fiscal_venda(
  'd2000000-0000-0000-0000-000000000001','d4000000-0000-0000-0000-000000000001',
  (select id from public.venda_itens where venda_id='d4000000-0000-0000-0000-000000000001'),2,
  '{"ncm":"61091000","cfop":"5102","origem":"0","csosn":"102","unidade_comercial_fiscal":"UN","pis_situacao_tributaria":"49","cofins_situacao_tributaria":"49"}'::jsonb,
  'Correcao revisada pelo responsavel fiscal')$$,
  'P0001','Documento fiscal ja transmitido ou com retorno incerto; correcao bloqueada.',
  'documento autorizado com venda defasada nunca pode ser corrigido');
select * from extensions.finish();
rollback;
