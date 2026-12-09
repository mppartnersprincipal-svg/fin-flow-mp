# FinFlow MP

Financeiro interno da M|P Assessoria: clientes e contratos, MRR, custos fixos e variáveis, receitas variáveis, DRE, visão anual, inadimplência e extrato (Asaas) e a Ana (chat).

- **Repo:** `mppartnersprincipal-svg/fin-flow-mp` (`main` = produção na Vercel, projeto `fin-flow-mp`)
- **Stack:** Next.js 16 (ler `AGENTS.md` antes de mexer), React 19, Tailwind 4, Supabase (`pgvzzdkbxebzpqeedfsb`, fora do MCP), Recharts
- **Variáveis:** `vercel env pull .env.local --environment=production` (nunca commitar)
- **Testes:** `npm test` (regras de contrato)

## Como o MRR é calculado

- Cada cliente tem `start_month` e `end_month` em `AAAA-MM`. O mês de fim é **inclusivo**: contrato que acaba em `2026-12` conta em dezembro e some em janeiro.
- Sem `end_month`, vale o status: `active` conta, `churned` não conta em nenhum mês, `inactive` (pausado) nunca conta.
- A regra fica em `src/lib/contratos.ts`. Qualquer tela ou rota que precise de "clientes ativos" ou MRR usa `getSituacaoNoMes` / `calcMrrDoMes`, nunca `status === 'active'` direto.
- `monthly_summary` guarda o resumo de cada mês. `syncMonthlySummaries` (`src/lib/resumo.ts`) recalcula **do mês atual até dezembro do ano que vem** e cria os meses que faltam. Roda ao salvar, encerrar ou excluir cliente. **Meses passados não são recalculados**: o histórico fica como foi fechado.

## Tirar um cliente a partir de um mês

Em Clientes, abrir o mês em que ele deixa de contar e clicar em "Encerrar a partir deste mês" (ícone de calendário). Grava o mês anterior como `end_month`; os meses anteriores continuam iguais. "Excluir" apaga o cadastro inteiro.

## Calendário

Os anos do seletor vão de 2024 até o ano seguinte ao atual (`src/lib/periodo.ts`) e o mês padrão é o mês corrente. Os resumos de 2027 foram criados em 08/12/2026 com MRR pelos contratos e custos zerados (lançar os custos em Custos; "Duplicar mês" copia os fixos).

## Acesso e segurança

- O login (Supabase Auth) guarda a sessão no navegador, não em cookie. Por isso toda rota `/api/*` valida o token com `exigirUsuario` (`src/lib/serverAuth.ts`) e o navegador chama essas rotas com `fetchAutenticado` / `baixarArquivoAutenticado` (`src/lib/apiFetch.ts`). Rota nova sem `exigirUsuario` fica pública.
- As rotas consultam o banco com o cliente devolvido por `exigirUsuario` (age como o usuário logado), nunca com a chave anon pura.
- Regras do banco: `scripts/fase0-fechar-acesso.sql` (só usuários logados; a chave anon não acessa nada). O cadastro de novos usuários deve ficar desligado no Supabase, senão qualquer pessoa cria uma conta.
- O banco tem um recálculo próprio do `monthly_summary` (gatilho fora do repositório, ver `scripts/diagnostico-gatilhos.sql`) que ignora o período do contrato. Enquanto ele existir, toda tela que grava clientes, custos ou receitas chama `syncMonthlySummaries` logo depois.
