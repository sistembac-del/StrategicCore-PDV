-- Even a privileged writer cannot leave an active rule with malformed basic codes.
alter table public.fiscal_saida_regras add constraint fiscal_regra_ativa_resultado_formato check (
  status <> 'ativa' or (
    coalesce(resultado->>'ncm','') ~ '^[0-9]{8}$'
    and coalesce(resultado->>'cfop','') ~ '^5[0-9]{3}$'
    and coalesce(resultado->>'origem','') ~ '^[0-8]$'
    and ((nullif(resultado->>'csosn','') is null) <> (nullif(resultado->>'cst','') is null))
    and (nullif(resultado->>'csosn','') is null or resultado->>'csosn' ~ '^[0-9]{3}$')
    and (nullif(resultado->>'cst','') is null or resultado->>'cst' ~ '^[0-9]{2}$')
    and coalesce(resultado->>'pis_cst','') ~ '^[0-9]{2}$'
    and coalesce(resultado->>'cofins_cst','') ~ '^[0-9]{2}$'
  )
);
