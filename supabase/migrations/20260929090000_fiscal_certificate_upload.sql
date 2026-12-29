insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('certificados-fiscais','certificados-fiscais',false,1048576,
  array['application/x-pkcs12','application/octet-stream'])
on conflict (id) do update set public=false,file_size_limit=1048576,
  allowed_mime_types=excluded.allowed_mime_types;

alter table public.configuracoes_fiscais
  add column if not exists certificado_enviado boolean not null default false,
  add column if not exists certificado_senha_cifrada text,
  add column if not exists certificado_hash text;

-- The old UI accepted arbitrary text as a certificate path. None of those
-- entries prove the A1 was uploaded or can be used for fiscal operations.
update public.configuracoes_fiscais
set certificado_configurado=false, certificado_path=null
where certificado_path is not null and certificado_enviado=false;
update public.configuracoes_fiscais
set certificado_configurado=false
where certificado_enviado=false;

revoke all on public.configuracoes_fiscais from anon, authenticated;
grant select (id,empresa_id,ambiente,serie_nfce,proximo_numero_nfce,
  certificado_configurado,certificado_enviado,csc_configurado,ativo,updated_at)
  on public.configuracoes_fiscais to authenticated;
