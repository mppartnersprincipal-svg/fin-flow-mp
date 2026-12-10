# FinFlow MP

Financeiro interno da M|P Assessoria: clientes e contratos, MRR, custos fixos e variáveis, receitas variáveis, DRE, visão anual, inadimplência e extrato (Asaas) e a Ana (chat).

- **Repo:** `mppartnersprincipal-svg/fin-flow-mp` (`main` = produção na Vercel, projeto `fin-flow-mp`)
- **Stack:** Next.js 16 (ler `AGENTS.md` antes de mexer), React 19, Tailwind 4, Supabase (`pgvzzdkbxebzpqeedfsb`, fora do MCP), Recharts
- **Variáveis:** `vercel env pull .env.local --environment=production` (nunca commitar)
- **Testes:** `npm test` (regras de contrato, cálculo do resumo e duplicação de custos)

## Como o MRR é calculado

- Cada cliente tem `start_month` e `end_month` em `AAAA-MM`. O mês de fim é **inclusivo**: contrato que acaba em `2026-12` conta em dezembro e some em janeiro.
- Sem `end_month`, vale o status: `active` conta, `churned` não conta em nenhum mês, `inactive` (pausado) nunca conta.
- A regra fica em `src/lib/contratos.ts`. Qualquer tela ou rota que precise de "clientes ativos" ou MRR usa `getSituacaoNoMes` / `calcMrrDoMes`, nunca `status === 'active'` direto.
- `monthly_summary` guarda o resumo de cada mês e **só o sistema escreve nele**. A regra fica em `planejarResumos` (`src/lib/resumoCalc.ts`, sem acesso ao banco, coberta por testes); `syncMonthlySummaries` (`src/lib/resumo.ts`) lê as tabelas e grava só o que mudou. Do mês atual até dezembro do ano que vem o MRR sai dos contratos e os meses que faltam são criados. **Em meses passados o MRR e o número de clientes ficam como foram fechados**; só custos, receitas variáveis e totais acompanham os lançamentos. Toda tela que grava clientes, custos ou receitas variáveis chama `syncMonthlySummaries` logo depois: sem isso o resumo fica desatualizado.

## Tirar um cliente a partir de um mês

Em Clientes, abrir o mês em que ele deixa de contar e clicar em "Encerrar a partir deste mês" (ícone de calendário). Grava o mês anterior como `end_month`; os meses anteriores continuam iguais. "Excluir" apaga o cadastro inteiro.

## Calendário

Os anos do seletor vão de 2024 até o ano seguinte ao atual (`src/lib/periodo.ts`) e o mês padrão é o mês corrente. Os resumos de 2027 foram criados em 08/12/2026 com MRR pelos contratos e custos zerados (lançar os custos em Custos; "Duplicar mês" copia os fixos).

## Acesso e segurança

- O login (Supabase Auth) guarda a sessão no navegador, não em cookie. Por isso toda rota `/api/*` valida o token com `exigirUsuario` (`src/lib/serverAuth.ts`) e o navegador chama essas rotas com `fetchAutenticado` / `baixarArquivoAutenticado` (`src/lib/apiFetch.ts`). Rota nova sem `exigirUsuario` fica pública.
- As rotas consultam o banco com o cliente devolvido por `exigirUsuario` (age como o usuário logado), nunca com a chave anon pura.
- Regras do banco: `scripts/fase0-fechar-acesso.sql` (só usuários logados; a chave anon não acessa nada). O cadastro de novos usuários deve ficar desligado no Supabase, senão qualquer pessoa cria uma conta.
- O banco tinha gatilhos que regravavam o `monthly_summary` somando todos os clientes `active`, sem olhar contrato e inclusive em meses fechados. São desligados por `scripts/fase1-desligar-gatilhos.sql` (desfazer: `scripts/fase1-religar-gatilhos.sql`); as funções continuam no banco, sem uso. Alteração feita direto no banco (SQL Editor) não atualiza o resumo: abrir e salvar qualquer lançamento no sistema recalcula.
- Custos e receitas variáveis registram criação, edição e exclusão no `audit_log` (tela Histórico) e mostram erro quando a gravação falha. "Duplicar mês" não copia custo recorrente que já existe no mês de destino (`src/lib/custos.ts`).

## Previsto x Recebido (cobranças do Asaas)

Tela `/cobrancas`: cobranças do Asaas por cliente, no mês do **vencimento** (competência), com pago, em aberto e vencido. Rota `/api/asaas/cobrancas?year=AAAA` (exige login); a regra de agrupamento fica em `src/lib/cobrancas.ts` (com testes). Cobrança marcada como "recebida em dinheiro" conta como paga: ela não aparece no Extrato, só aqui. A `ASAAS_API_KEY` é variável sensível na Vercel e não vem no `vercel env pull`: scripts locais não conseguem chamar o Asaas.
