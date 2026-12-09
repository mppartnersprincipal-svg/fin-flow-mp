-- FinFlow MP — diagnóstico (somente leitura)
-- Mostra os gatilhos e funções do banco que recalculam o resumo mensal.
-- Rodar no SQL Editor do Supabase e enviar o resultado; serve para a fase 1.

select
  c.relname            as tabela,
  t.tgname             as gatilho,
  p.proname            as funcao,
  p.prosecdef          as security_definer,
  pg_get_triggerdef(t.oid)   as definicao_gatilho,
  pg_get_functiondef(p.oid)  as codigo_funcao
from pg_trigger t
join pg_class c      on c.oid = t.tgrelid
join pg_namespace n  on n.oid = c.relnamespace
join pg_proc p       on p.oid = t.tgfoid
where n.nspname = 'public'
  and not t.tgisinternal
order by c.relname, t.tgname;
