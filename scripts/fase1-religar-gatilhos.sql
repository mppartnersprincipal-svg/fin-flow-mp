-- FinFlow MP — desfaz a fase 1 (religa o recálculo automático do banco).
-- Usar só em emergência: o gatilho ignora o período dos contratos.

begin;
create trigger trg_clients_recalc
  after insert or delete or update on public.clients
  for each row execute function trigger_recalc_monthly_summary_clients();
create trigger trg_fixed_costs_recalc
  after insert or delete or update on public.fixed_costs
  for each row execute function trigger_recalc_monthly_summary_by_period();
create trigger trg_variable_costs_recalc
  after insert or delete or update on public.variable_costs
  for each row execute function trigger_recalc_monthly_summary_by_period();
create trigger trg_variable_revenues_recalc
  after insert or delete or update on public.variable_revenues
  for each row execute function trigger_recalc_monthly_summary_by_period();
commit;
