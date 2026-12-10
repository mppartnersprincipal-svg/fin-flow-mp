-- FinFlow MP — Fase 1: uma conta só
-- Desliga o recálculo automático do banco. Ele somava todos os clientes
-- "active" sem olhar o período do contrato e regravava o MRR de meses já
-- fechados sempre que um custo daquele mês era editado.
-- A partir daqui quem calcula o monthly_summary é só o sistema
-- (src/lib/resumoCalc.ts). Rodar SOMENTE com a versão da fase 1 em produção.
-- As funções ficam no banco (sem uso) para permitir desfazer:
-- scripts/fase1-religar-gatilhos.sql

begin;
drop trigger if exists trg_clients_recalc on public.clients;
drop trigger if exists trg_fixed_costs_recalc on public.fixed_costs;
drop trigger if exists trg_variable_costs_recalc on public.variable_costs;
drop trigger if exists trg_variable_revenues_recalc on public.variable_revenues;
commit;

-- Conferência: não deve listar nenhuma linha
select c.relname as tabela, t.tgname as gatilho
from pg_trigger t
join pg_class c on c.oid = t.tgrelid
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and not t.tgisinternal;
