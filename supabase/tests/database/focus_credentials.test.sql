begin;
select extensions.plan(5);

select extensions.ok(
  (select relrowsecurity from pg_class where oid = 'public.fiscal_provider_credentials'::regclass),
  'RLS habilitado para o cofre Focus'
);
select extensions.ok(
  not has_table_privilege('anon', 'public.fiscal_provider_credentials', 'SELECT'),
  'anon nao le tokens Focus'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.fiscal_provider_credentials', 'SELECT'),
  'usuarios autenticados nao leem tokens Focus'
);
select extensions.ok(
  not has_table_privilege('authenticated', 'public.fiscal_provider_credentials', 'INSERT'),
  'usuarios autenticados nao cadastram tokens diretamente'
);
select extensions.ok(
  has_table_privilege('service_role', 'public.fiscal_provider_credentials', 'SELECT'),
  'Edge Function com service_role pode acessar o cofre'
);

select * from extensions.finish();
rollback;
