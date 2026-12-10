import { supabase } from './supabase'
import { getCurrentPeriod } from './periodo'
import { planejarResumos } from './resumoCalc'
import type { LancamentoMensal, ResumoExistente } from './resumoCalc'
import type { ContratoCliente } from './contratos'

export interface SyncResult {
  error: string | null
}

const PAGINA = 1000
const COLUNAS_RESUMO =
  'id,year,month,active_clients,mrr,variable_revenue,total_revenue,fixed_costs,variable_costs,total_costs,profit,margin'

/** Lê a tabela inteira, em páginas (o Supabase devolve no máximo 1000 linhas por vez). */
async function lerTudo<T>(tabela: string, colunas: string): Promise<T[]> {
  const linhas: T[] = []
  for (let inicio = 0; ; inicio += PAGINA) {
    const { data, error } = await supabase
      .from(tabela)
      .select(colunas)
      .order('id')
      .range(inicio, inicio + PAGINA - 1)
    if (error) throw new Error(`${tabela}: ${error.message}`)
    linhas.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGINA) return linhas
  }
}

/**
 * Recalcula o resumo mensal a partir dos cadastros e lançamentos. A regra está
 * em `planejarResumos` (resumoCalc.ts); aqui só se lê e grava no banco.
 * Chamar depois de qualquer gravação em clientes, custos ou receitas variáveis.
 */
export async function syncMonthlySummaries(now: Date = new Date()): Promise<SyncResult> {
  try {
    const [clients, fixedCosts, variableCosts, variableRevenues, existentes] = await Promise.all([
      lerTudo<ContratoCliente>('clients', 'id,monthly_value,status,start_month,end_month'),
      lerTudo<LancamentoMensal>('fixed_costs', 'id,year,month,amount'),
      lerTudo<LancamentoMensal>('variable_costs', 'id,year,month,amount'),
      lerTudo<LancamentoMensal>('variable_revenues', 'id,year,month,amount'),
      lerTudo<ResumoExistente>('monthly_summary', COLUNAS_RESUMO),
    ])

    const plano = planejarResumos({
      clients,
      fixedCosts,
      variableCosts,
      variableRevenues,
      existentes,
      atual: getCurrentPeriod(now),
    })

    const gravacoes = [
      ...plano.updates.map((u) =>
        supabase.from('monthly_summary').update(u.valores).eq('id', u.id),
      ),
      ...(plano.inserts.length > 0
        ? [
            // upsert: se outra aba criou o mês ao mesmo tempo, atualiza em vez de falhar
            supabase
              .from('monthly_summary')
              .upsert(
                plano.inserts.map((linha) => ({ ...linha, source: 'mixed' })),
                { onConflict: 'year,month' },
              ),
          ]
        : []),
    ]

    const resultados = await Promise.all(gravacoes)
    const erro = resultados.find((r) => r.error)?.error
    return { error: erro ? erro.message : null }
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : 'Erro ao recalcular o resumo.' }
  }
}
