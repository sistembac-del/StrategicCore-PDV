create table if not exists public.fiscal_provider_credentials (
  empresa_id uuid not null references public.empresas(id) on delete cascade,
  ambiente public.ambiente_fiscal not null,
  provider text not null check (provider = 'focus'),
  token_ciphertext text not null,
  updated_at timestamptz not null default now(),
  primary key (empresa_id, ambiente)
);

alter table public.fiscal_provider_credentials enable row level security;
revoke all on public.fiscal_provider_credentials from anon, authenticated;
grant all on public.fiscal_provider_credentials to service_role;
