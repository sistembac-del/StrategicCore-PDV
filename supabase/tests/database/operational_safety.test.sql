begin;
create extension if not exists pgtap with schema extensions;
select extensions.no_plan();

insert into auth.users(id,email,aud,role,created_at,updated_at)
select ('91000000-0000-0000-0000-' || lpad(i::text,12,'0'))::uuid,
  'safety-' || i || '@coreflow.test','authenticated','authenticated',now(),now()
from generate_series(1,7) i;
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio) values
  ('92000000-0000-0000-0000-000000000001','Safety A','91000000000100','simples_nacional','CE','Fortaleza'),
  ('92000000-0000-0000-0000-000000000002','Safety B','92000000000100','simples_nacional','CE','Fortaleza');
update public.licencas_empresas set status='ativo',vencimento=current_date+30
  where empresa_id::text like '92000000%';
insert into public.usuarios_empresas(user_id,empresa_id,perfil,ativo)
select ('91000000-0000-0000-0000-' || lpad(i::text,12,'0'))::uuid,
  case when i=2 then '92000000-0000-0000-0000-000000000002'::uuid else '92000000-0000-0000-0000-000000000001'::uuid end,
  (case when i in (1,2,7) then 'admin' when i in (3,4) then 'operador' when i=5 then 'visualizador' else 'estoquista' end)::public.perfil_usuario,
  i<>7 from generate_series(1,7) i;
insert into public.produtos(id,empresa_id,codigo,descricao,preco_venda,estoque_atual) values
  ('93000000-0000-0000-0000-000000000001','92000000-0000-0000-0000-000000000001','SAFETY-A','Produto teste A',10,10),
  ('93000000-0000-0000-0000-000000000002','92000000-0000-0000-0000-000000000002','SAFETY-B','Produto teste B',20,10);
select extensions.is((select count(*) from public.movimentacoes_estoque where produto_id='93000000-0000-0000-0000-000000000001'),1::bigint,'cadastro com estoque inicial gera movimento auditavel');

create function pg_temp.checkout(
  p_key int default 1,
  p_items jsonb default '[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":2,"desconto":1}]',
  p_discount numeric default 2,
  p_company uuid default '92000000-0000-0000-0000-000000000001',
  p_cpf text default null
) returns uuid language sql security invoker as $$
  select public.finalizar_venda(p_company,p_cpf,'PIX',p_discount,p_items,
    ('94000000-0000-0000-0000-' || lpad(p_key::text,12,'0'))::uuid);
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000003',true);
select set_config('test.sale_a',pg_temp.checkout()::text,true);
select extensions.is((select total from public.vendas where id=current_setting('test.sale_a')::uuid),17::numeric,'total calculado no banco com descontos');
select extensions.is((select estoque_atual from public.produtos where codigo='SAFETY-A'),8::numeric,'venda baixa estoque');
select extensions.is(pg_temp.checkout()::text,current_setting('test.sale_a'),'reenvio retorna a mesma venda');
select extensions.is((select count(*) from public.movimentacoes_estoque where venda_id=current_setting('test.sale_a')::uuid),1::bigint,'reenvio nao duplica movimento');
select extensions.is((select estoque_atual from public.produtos where codigo='SAFETY-A'),8::numeric,'reenvio nao duplica baixa');
select extensions.throws_ok($$select pg_temp.checkout(p_discount=>1)$$,'P0001','Operacao ja utilizada com outros dados.','chave nao aceita outro payload');
select extensions.throws_ok($$select pg_temp.checkout(2,'[]')$$,'P0001','Venda sem itens.','carrinho vazio bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(2,null)$$,'P0001','Venda sem itens.','carrinho nulo bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":null}]')$$,'P0001','Quantidade invalida.','quantidade nula bloqueada');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":-1}]')$$,'P0001','Quantidade invalida.','quantidade negativa bloqueada');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":"NaN"}]')$$,'P0001','Quantidade invalida.','NaN como string bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":0.0001}]')$$,'P0001','Quantidade invalida.','quantidade abaixo da precisao bloqueada');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":1,"desconto":null}]')$$,'P0001','Desconto do item invalido.','desconto de item nulo bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(p_key=>2,p_discount=>'NaN')$$,'P0001','Desconto total invalido.','desconto NaN bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":9}]')$$,'P0001','Estoque insuficiente para Produto teste A.','estoque insuficiente bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":5},{"produto_id":"93000000-0000-0000-0000-000000000001","quantidade":5}]')$$,'P0001','Produto repetido: agrupe a quantidade em um unico item.','itens repetidos nao burlam estoque');
select extensions.throws_ok($$select pg_temp.checkout(2,'[{"produto_id":"93000000-0000-0000-0000-000000000002","quantidade":1}]')$$,'P0001','Produto nao encontrado ou inativo.','produto de outra empresa bloqueado');
select extensions.throws_ok($$select pg_temp.checkout(p_key=>2,p_company=>'92000000-0000-0000-0000-000000000002')$$,'P0001','Usuario sem permissao para vender nesta empresa.','empresa estrangeira bloqueada na RPC');
select extensions.is((select count(*) from public.vendas),1::bigint,'falhas nao deixam vendas parciais');
select extensions.is((select estoque_atual from public.produtos where codigo='SAFETY-A'),8::numeric,'falhas nao deixam baixas parciais');

select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000004',true);
select extensions.is((select count(*) from public.vendas),0::bigint,'outro operador nao ve a venda');
select extensions.is((select count(*) from public.venda_itens),0::bigint,'outro operador nao ve os itens');
select extensions.throws_ok($$select pg_temp.checkout()$$,'P0001','Operacao ja utilizada com outros dados.','outro operador nao reutiliza chave');
select extensions.throws_ok($$select public.cancelar_venda(current_setting('test.sale_a')::uuid,'Cancelamento de teste',true)$$,'P0001','Usuario sem permissao para cancelar esta venda.','outro operador nao cancela venda alheia');
select set_config('test.sale_b',pg_temp.checkout(2)::text,true);
select extensions.is((select count(*) from public.vendas),1::bigint,'operador ve apenas sua propria venda');

reset role;
insert into public.documentos_fiscais(empresa_id,venda_id,xml_path) values
  ('92000000-0000-0000-0000-000000000001',current_setting('test.sale_a')::uuid,'92000000-0000-0000-0000-000000000001/vendas/test-a/nfce.xml'),
  ('92000000-0000-0000-0000-000000000001',current_setting('test.sale_b')::uuid,'92000000-0000-0000-0000-000000000001/vendas/test-b/nfce.xml');
insert into storage.objects(bucket_id,name) values
  ('documentos-fiscais','92000000-0000-0000-0000-000000000001/vendas/test-a/nfce.xml'),
  ('documentos-fiscais','92000000-0000-0000-0000-000000000001/vendas/test-b/nfce.xml');
set local role authenticated;
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000003',true);
select extensions.is((select count(*) from public.documentos_fiscais),1::bigint,'operador ve somente seu documento');
select extensions.is((select count(*) from storage.objects where bucket_id='documentos-fiscais'),1::bigint,'Storage respeita permissao da venda');
select extensions.throws_ok($$insert into storage.objects(bucket_id,name) values ('documentos-fiscais','92000000-0000-0000-0000-000000000001/falso.xml')$$,'42501','new row violates row-level security policy for table "objects"','browser nao fabrica arquivos fiscais');
select extensions.lives_ok($$select public.cancelar_venda(current_setting('test.sale_a')::uuid,'Cancelamento de teste',true)$$,'operador cancela a propria venda');
select extensions.is((select estoque_atual from public.produtos where codigo='SAFETY-A'),8::numeric,'cancelamento estorna quantidade uma vez');
select extensions.throws_ok($$select public.cancelar_venda(current_setting('test.sale_a')::uuid,'Cancelamento de teste',true)$$,'P0001','Venda ja cancelada.','cancelamento repetido nao estorna novamente');
select extensions.is(pg_temp.checkout()::text,current_setting('test.sale_a'),'reenvio de venda cancelada nao cria outra venda');

select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000001',true);
select extensions.is((select count(*) from public.vendas),2::bigint,'admin consulta vendas dos dois operadores');
select extensions.throws_ok($$update public.produtos set estoque_atual=900 where codigo='SAFETY-A'$$,'42501','permission denied for table produtos','admin nao burla historico alterando saldo direto');
select extensions.lives_ok($$update public.produtos set preco_venda=12 where codigo='SAFETY-A'$$,'edicao de preco continua permitida');
select extensions.ok(not has_column_privilege('authenticated','public.configuracoes_fiscais','csc_token','SELECT'),'CSC nao e legivel pelo frontend');
select extensions.ok(not has_function_privilege('authenticated','public.finalizar_venda(uuid,text,public.forma_pagamento,numeric,jsonb)','EXECUTE'),'checkout legado sem chave nao e publico');
select extensions.ok(not has_function_privilege('authenticated','private.cancelar_venda_com_estorno(uuid,text,boolean)','EXECUTE'),'helper de cancelamento nao burla autorizacao');
select extensions.ok(not has_function_privilege('anon','public.finalizar_venda(uuid,text,public.forma_pagamento,numeric,jsonb,uuid)','EXECUTE'),'anonimo nao acessa checkout');
select extensions.lives_ok($$select public.movimentar_estoque('92000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','ENTRADA_MANUAL',2,null,null,null,null)$$,'entrada manual validada funciona');
select extensions.is((select estoque_atual from public.produtos where codigo='SAFETY-A'),10::numeric,'entrada manual atualiza saldo');
select extensions.throws_ok($$select public.movimentar_estoque('92000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','VENDA',1,null,null,null,null)$$,'P0001','Tipo reservado ao fluxo de vendas.','movimento manual nao fabrica uma venda');
select extensions.throws_ok($$select public.movimentar_estoque('92000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','ENTRADA_MANUAL','NaN',null,null,null,null)$$,'P0001','Quantidade invalida.','movimento NaN bloqueado');
select extensions.throws_ok($$select public.movimentar_estoque('92000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','SAIDA_MANUAL',11,null,null,null,null)$$,'P0001','Movimentacao deixaria estoque negativo.','saida maior que saldo bloqueada');

reset role;
update public.configuracoes_gerais set exigir_cpf_acima_de=10 where empresa_id='92000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select pg_temp.checkout(3)$$,'P0001','CPF obrigatorio para o valor desta venda.','exigencia de CPF aplicada no banco');
select extensions.is((select estoque_atual from public.produtos where codigo='SAFETY-A'),10::numeric,'CPF ausente desfaz toda a venda');
reset role;
update public.licencas_empresas set status='bloqueado' where empresa_id='92000000-0000-0000-0000-000000000001';
set local role authenticated;
select extensions.throws_ok($$select pg_temp.checkout(3)$$,'P0001','Venda bloqueada: licenca vencida, bloqueada ou sem periodo ativo.','licenca bloqueada impede nova venda');
select extensions.throws_ok($$select public.movimentar_estoque('92000000-0000-0000-0000-000000000001','93000000-0000-0000-0000-000000000001','ENTRADA_MANUAL',1,null,null,null,null)$$,'P0001','Movimentacao bloqueada para esta empresa.','licenca bloqueada impede entrada manual');
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000005',true);
select extensions.is((select count(*) from public.vendas),2::bigint,'visualizador le vendas da empresa');
select extensions.throws_ok($$select pg_temp.checkout(3)$$,'P0001','Usuario sem permissao para vender nesta empresa.','visualizador nao vende');
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000006',true);
select extensions.is((select count(*) from public.vendas),0::bigint,'estoquista nao acessa historico de vendas');
select extensions.is((select count(*) from public.documentos_fiscais),0::bigint,'estoquista nao acessa documentos de vendas');
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000007',true);
select extensions.is((select count(*) from public.produtos),0::bigint,'usuario inativo nao acessa produtos');
select extensions.is((select count(*) from public.vendas),0::bigint,'usuario inativo nao acessa vendas');
select set_config('request.jwt.claim.sub','91000000-0000-0000-0000-000000000002',true);
select extensions.is((select count(*) from public.vendas),0::bigint,'admin B nao acessa vendas da empresa A');
select extensions.is((select count(*) from storage.objects where bucket_id='documentos-fiscais'),0::bigint,'admin B nao acessa arquivos da empresa A');

select * from extensions.finish();
rollback;
