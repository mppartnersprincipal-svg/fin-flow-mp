-- FinFlow MP — desfaz scripts/fase0-fechar-acesso.sql
-- Usar só em emergência (o sistema parou de carregar dados depois da fase 0).
-- Volta a liberar leitura e gravação para a chave pública, como era antes.

begin;

do $$
declare
  t text;
begin
  foreach t in array array[
    'clients', 'monthly_summary', 'fixed_costs',
    'variable_costs', 'variable_revenues', 'audit_log',
    'client_monthly_snapshot'
  ]
  loop
    execute format('grant select, insert, update, delete on public.%I to anon', t);
    execute format(
      'create policy "temporario anon" on public.%I
         for all to anon using (true) with check (true)', t);
  end loop;
end $$;

commit;
