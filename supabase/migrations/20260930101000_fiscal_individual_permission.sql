create policy configuracoes_fiscais_update_permissao_individual
on public.configuracoes_fiscais as restrictive for update to authenticated
using (private.usuario_acao_permitida(empresa_id, 'fiscal'))
with check (private.usuario_acao_permitida(empresa_id, 'fiscal'));
