/**
 * Regras de vigência de contrato.
 *
 * start_month e end_month são guardados como 'AAAA-MM'. O mês de fim é
 * inclusivo: contrato que termina em 2026-12 conta em dezembro e some em
 * janeiro. Sem mês de fim, vale o status do cadastro.
 */

export interface ContratoCliente {
  status: string
  start_month: string | null
  end_month: string | null
  monthly_value: number
}

export type SituacaoNoMes = 'ativo' | 'nao_iniciado' | 'encerrado' | 'inativo'

export interface MrrDoMes {
  mrr: number
  activeCount: number
}

export interface Periodo {
  year: number
  month: number
}

const MESES_NO_ANO = 12

export function toMonthKey(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

/** Aceita 'AAAA-MM' ou 'AAAA-MM-DD' e devolve 'AAAA-MM' (ou null). */
export function normalizeMonthKey(value: string | null | undefined): string | null {
  if (!value) return null
  const match = /^(\d{4})-(\d{2})/.exec(value.trim())
  return match ? `${match[1]}-${match[2]}` : null
}

export function previousPeriod({ year, month }: Periodo): Periodo {
  return month === 1 ? { year: year - 1, month: MESES_NO_ANO } : { year, month: month - 1 }
}

/** Lista os meses de `from` até `to`, inclusive. */
export function listPeriods(from: Periodo, to: Periodo): Periodo[] {
  const periods: Periodo[] = []
  let current = from
  while (toMonthKey(current.year, current.month) <= toMonthKey(to.year, to.month)) {
    periods.push(current)
    current =
      current.month === MESES_NO_ANO
        ? { year: current.year + 1, month: 1 }
        : { year: current.year, month: current.month + 1 }
  }
  return periods
}

export function getSituacaoNoMes(
  client: ContratoCliente,
  year: number,
  month: number,
): SituacaoNoMes {
  const key = toMonthKey(year, month)
  const start = normalizeMonthKey(client.start_month)
  const end = normalizeMonthKey(client.end_month)

  if (client.status === 'inactive') return 'inativo'
  if (start && key < start) return 'nao_iniciado'
  if (end) return key <= end ? 'ativo' : 'encerrado'
  return client.status === 'active' ? 'ativo' : 'encerrado'
}

export function isActiveInMonth(
  client: ContratoCliente,
  year: number,
  month: number,
): boolean {
  return getSituacaoNoMes(client, year, month) === 'ativo'
}

export function calcMrrDoMes(
  clients: ContratoCliente[],
  year: number,
  month: number,
): MrrDoMes {
  const ativos = clients.filter((c) => isActiveInMonth(c, year, month))
  return {
    mrr: ativos.reduce((sum, c) => sum + (c.monthly_value || 0), 0),
    activeCount: ativos.length,
  }
}

/**
 * Mês de fim para um cliente que deixa de contar a partir de `periodo`
 * (ou seja, o mês imediatamente anterior).
 */
export function endMonthParaSaidaEm(periodo: Periodo): string {
  const anterior = previousPeriod(periodo)
  return toMonthKey(anterior.year, anterior.month)
}
