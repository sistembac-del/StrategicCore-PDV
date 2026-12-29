begin;
select extensions.no_plan();

insert into auth.users(id,email,aud,role,created_at,updated_at)
values ('95000000-0000-0000-0000-000000000001','fiscal-test@coreflow.test','authenticated','authenticated',now(),now());
insert into public.empresas(id,razao_social,cnpj,regime_tributario,uf,municipio)
values ('96000000-0000-0000-0000-000000000001','Empresa fiscal teste','96000000000100','simples_nacional','CE','Fortaleza');
insert into public.usuarios_empresas(user_id,empresa_id,perfil)
values ('95000000-0000-0000-0000-000000000001','96000000-0000-0000-0000-000000000001','admin');
insert into public.configuracoes_fiscais(empresa_id,certificado_enviado,certificado_configurado,certificado_senha_cifrada)
values ('96000000-0000-0000-0000-000000000001',true,false,'test-ciphertext-not-a-real-secret');

select extensions.ok((select not public from storage.buckets where id='certificados-fiscais'),'bucket de certificados privado');
select extensions.is((select file_size_limit from storage.buckets where id='certificados-fiscais'),1048576::bigint,'certificado limitado a 1 MB');
select extensions.ok(not has_column_privilege('authenticated','public.configuracoes_fiscais','certificado_senha_cifrada','SELECT'),'senha cifrada invisivel ao frontend');
select extensions.ok(not has_column_privilege('authenticated','public.configuracoes_fiscais','certificado_path','SELECT'),'caminho privado invisivel ao frontend');
select extensions.ok(not has_column_privilege('authenticated','public.configuracoes_fiscais','certificado_configurado','UPDATE'),'frontend nao marca certificado como validado');

set local role authenticated;
select set_config('request.jwt.claim.sub','95000000-0000-0000-0000-000000000001',true);
select extensions.is((select certificado_enviado from public.configuracoes_fiscais where empresa_id='96000000-0000-0000-0000-000000000001'),true,'admin enxerga estado de envio');
select extensions.is((select certificado_configurado from public.configuracoes_fiscais where empresa_id='96000000-0000-0000-0000-000000000001'),false,'envio nao declara o certificado pronto');
select extensions.throws_ok($$insert into storage.objects(bucket_id,name) values ('certificados-fiscais','96000000-0000-0000-0000-000000000001/certificados/falso.pfx')$$,'42501','new row violates row-level security policy for table "objects"','navegador nao grava certificado diretamente');
select extensions.is((select count(*) from storage.objects where bucket_id='certificados-fiscais'),0::bigint,'navegador nao lista certificados');

select * from extensions.finish();
rollback;
