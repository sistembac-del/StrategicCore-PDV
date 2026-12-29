create or replace function private.registrar_estoque_inicial()
returns trigger language plpgsql security definer set search_path = public, private
as $$
begin
  if new.estoque_atual > 0 then
    insert into public.movimentacoes_estoque(
      empresa_id, produto_id, tipo, quantidade, estoque_anterior,
      estoque_posterior, observacao, usuario_id
    ) values (
      new.empresa_id, new.id, 'ENTRADA_MANUAL', new.estoque_atual, 0,
      new.estoque_atual, 'Estoque inicial no cadastro do produto', auth.uid()
    );
  end if;
  return new;
end;
$$;

create trigger produtos_registrar_estoque_inicial
after insert on public.produtos
for each row execute function private.registrar_estoque_inicial();
