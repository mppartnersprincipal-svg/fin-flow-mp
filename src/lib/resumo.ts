import { supabase } from './supabase'
import { calcMrrDoMes, listPeriods, toMonthKey } from './contratos'
import type { ContratoCliente, Periodo } from './contratos'
import { getCurrentPeriod } from './periodo'

interface LancamentoMensal {
  year: number
  month: number
  amount: number
}

interface ResumoExistente {
  id: string
  year: number
  month: number
}

export interface SyncResult {
  error: string | null
}

function somaPorMes(rows: LancamentoMensal[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const key = toMonthKey(row.year, row.month)
    totals.set(key, (totals.get(key) ?? 0) + (row.amount || 0))
  }
  return totals
}

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/**
 * Recalcula o resumo mensal do mês atual até dezembro do ano que vem,
 * usando o período de contrato de cada cliente. Cria os meses que ainda
 * não existem. Meses passados não são tocados: o histórico fica como foi fechado.
 */
export async function syncMonthlySummaries(now: Date = new Date()): Promise<SyncResult> {
  const from = getCurrentPeriod(now)
  const to: Periodo = { year: from.year + 1, month: 12 }

  const [clientsRes, fixedRes, varCostRes, varRevRes, summaryRes] = await Promise.all([
    supabase.from('clients').select('monthly_value,status,start_month,end_month'),
    supabase.from('fixed_costs').select('year,month,amount').gte('year', from.year),
    supabase.from('variable_costs').select('year,month,amount').gte('year', from.year),
    supabase.from('variable_revenues').select('year,month,amount').gte('year', from.year),
    supabase.from('monthly_summary').select('id,year,month').gte('year', from.year),
  ])

  const readError =
    clientsRes.error || fixedRes.error || varCostRes.error || varRevRes.error || summaryRes.error
  if (readError) return { error: readError.message }

  const clients = (clientsRes.data ?? []) as ContratoCliente[]
  const fixedByMonth = somaPorMes((fixedRes.data ?? []) as LancamentoMensal[])
  const varCostByMonth = somaPorMes((varCostRes.data ?? []) as LancamentoMensal[])
  const varRevByMonth = somaPorMes((varRevRes.data ?? []) as LancamentoMensal[])
  const existingByMonth = new Map(
    ((summaryRes.data ?? []) as ResumoExistente[]).map((s) => [toMonthKey(s.year, s.month), s.id]),
  )

  const writes = listPeriods(from, to).map(({ year, month }) => {
    const key = toMonthKey(year, month)
    const { mrr, activeCount } = calcMrrDoMes(clients, year, month)
    const variableRevenue = varRevByMonth.get(key) ?? 0
    const fixedCosts = fixedByMonth.get(key) ?? 0
    const variableCosts = varCostByMonth.get(key) ?? 0
    const totalRevenue = mrr + variableRevenue
    const totalCosts = fixedCosts + variableCosts
    const profit = totalRevenue - totalCosts

    const summaryData = {
      active_clients: activeCount,
      mrr,
      variable_revenue: variableRevenue,
      total_revenue: totalRevenue,
      fixed_costs: fixedCosts,
      variable_costs: variableCosts,
      total_costs: totalCosts,
      profit: round2(profit),
      margin: totalRevenue > 0 ? round2((profit / totalRevenue) * 100) : 0,
    }

    const existingId = existingByMonth.get(key)
    return existingId
      ? supabase.from('monthly_summary').update(summaryData).eq('id', existingId)
      : supabase.from('monthly_summary').insert({ year, month, ...summaryData, source: 'mixed' })
  })

  const results = await Promise.all(writes)
  const writeError = results.find((r) => r.error)?.error
  return { error: writeError ? writeError.message : null }
}
