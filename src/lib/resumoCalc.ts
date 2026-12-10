/**
 * Cálculo do resumo mensal (monthly_summary). É a única conta do sistema:
 * o banco não recalcula mais nada sozinho.
 *
 * - Do mês atual até dezembro do ano que vem: MRR e clientes ativos saem dos
 *   contratos (início/fim de cada cliente). Meses que faltam são criados.
 * - Meses passados: MRR e clientes ativos ficam como foram fechados; só
 *   custos, receitas variáveis e os totais acompanham os lançamentos.
 */

import { calcMrrDoMes, listPeriods, toMonthKey } from './contratos.ts'
import type { ContratoCliente, Periodo } from './contratos.ts'

export interface LancamentoMensal {
  year: number
  month: number
  amount: number
}

export interface ValoresResumo {
  active_clients: number
  mrr: number
  variable_revenue: number
  total_revenue: number
  fixed_costs: number
  variable_costs: number
  total_costs: number
  profit: number
  margin: number
}

export interface ResumoExistente extends ValoresResumo {
  id: string
  year: number
  month: number
}

export interface DadosParaResumo {
  clients: ContratoCliente[]
  fixedCosts: LancamentoMensal[]
  variableCosts: LancamentoMensal[]
  variableRevenues: LancamentoMensal[]
  existentes: ResumoExistente[]
  /** Mês corrente: daqui para a frente o MRR é recalculado pelos contratos. */
  atual: Periodo
}

export interface PlanoDeResumo {
  updates: { id: string; year: number; month: number; valores: ValoresResumo }[]
  inserts: ({ year: number; month: number } & ValoresResumo)[]
}

const CAMPOS: (keyof ValoresResumo)[] = [
  'active_clients',
  'mrr',
  'variable_revenue',
  'total_revenue',
  'fixed_costs',
  'variable_costs',
  'total_costs',
  'profit',
  'margin',
]

const TOLERANCIA = 0.005

function round2(value: number): number {
  return Math.round(value * 100) / 100
}

function somaPorMes(rows: LancamentoMensal[]): Map<string, number> {
  const totals = new Map<string, number>()
  for (const row of rows) {
    const key = toMonthKey(row.year, row.month)
    totals.set(key, (totals.get(key) ?? 0) + (Number(row.amount) || 0))
  }
  return totals
}

export function montarValores(
  mrr: number,
  activeClients: number,
  variableRevenue: number,
  fixedCosts: number,
  variableCosts: number,
): ValoresResumo {
  const totalRevenue = round2(mrr + variableRevenue)
  const totalCosts = round2(fixedCosts + variableCosts)
  const profit = round2(totalRevenue - totalCosts)
  return {
    active_clients: activeClients,
    mrr: round2(mrr),
    variable_revenue: round2(variableRevenue),
    total_revenue: totalRevenue,
    fixed_costs: round2(fixedCosts),
    variable_costs: round2(variableCosts),
    total_costs: totalCosts,
    profit,
    margin: totalRevenue > 0 ? round2((profit / totalRevenue) * 100) : 0,
  }
}

function mudou(antes: ValoresResumo, depois: ValoresResumo): boolean {
  return CAMPOS.some(
    (campo) => Math.abs((Number(antes[campo]) || 0) - depois[campo]) > TOLERANCIA,
  )
}

/** Decide o que gravar no monthly_summary. Não acessa o banco. */
export function planejarResumos(dados: DadosParaResumo): PlanoDeResumo {
  const { clients, existentes, atual } = dados
  const fixos = somaPorMes(dados.fixedCosts)
  const variaveis = somaPorMes(dados.variableCosts)
  const receitas = somaPorMes(dados.variableRevenues)
  const chaveAtual = toMonthKey(atual.year, atual.month)
  const existentePorMes = new Map(existentes.map((e) => [toMonthKey(e.year, e.month), e]))

  const plano: PlanoDeResumo = { updates: [], inserts: [] }

  const calcular = (year: number, month: number, mrr: number, ativos: number) => {
    const key = toMonthKey(year, month)
    return montarValores(
      mrr,
      ativos,
      receitas.get(key) ?? 0,
      fixos.get(key) ?? 0,
      variaveis.get(key) ?? 0,
    )
  }

  // Meses passados: MRR congelado, custos e receitas acompanham os lançamentos.
  for (const existente of existentes) {
    if (toMonthKey(existente.year, existente.month) >= chaveAtual) continue
    const valores = calcular(
      existente.year,
      existente.month,
      Number(existente.mrr) || 0,
      Number(existente.active_clients) || 0,
    )
    if (mudou(existente, valores)) {
      plano.updates.push({ id: existente.id, year: existente.year, month: existente.month, valores })
    }
  }

  // Mês atual em diante: MRR pelos contratos.
  for (const { year, month } of listPeriods(atual, { year: atual.year + 1, month: 12 })) {
    const { mrr, activeCount } = calcMrrDoMes(clients, year, month)
    const valores = calcular(year, month, mrr, activeCount)
    const existente = existentePorMes.get(toMonthKey(year, month))
    if (!existente) plano.inserts.push({ year, month, ...valores })
    else if (mudou(existente, valores)) plano.updates.push({ id: existente.id, year, month, valores })
  }

  return plano
}
