-- FinFlow MP — Fase 0: fechar o acesso ao banco
-- Rodar no Supabase (projeto do FinFlow) > SQL Editor, de uma vez só.
-- Rodar SOMENTE depois que a versão do sistema que envia o login nas rotas
-- (commit "fase 0") estiver em produção.
--
-- O que faz: só usuários logados leem e gravam. A chave pública (anon), que
-- vai embutida no site, deixa de ter qualquer acesso às tabelas.
-- Para desfazer: scripts/fase0-desfazer.sql

begin;

do $$
declare
  t text;
  p record;
begin
  foreach t in array array[
    'clients', 'monthly_summary', 'fixed_costs',
    'variable_costs', 'variable_revenues', 'audit_log',
    'client_monthly_snapshot'
  ]
  loop
    execute format('alter table public.%I enable row level security', t);

    -- remove todas as regras antigas (inclusive as que liberavam "anon")
    for p in
      select policyname from pg_policies
      where schemaname = 'public' and tablename = t
    loop
      execute format('drop policy %I on public.%I', p.policyname, t);
    end loop;

    execute format(
      'create policy "somente usuarios logados" on public.%I
         for all to authenticated using (true) with check (true)', t);

    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

commit;

-- Conferência: deve listar 6 linhas, todas com roles = {authenticated}
select tablename, policyname, roles, cmd
from pg_policies
where schemaname = 'public'
order by tablename;
