/**
 * Previsto x recebido das cobranças do Asaas.
 *
 * O mês de uma cobrança é o do vencimento (competência), não o do pagamento:
 * mensalidade de setembro paga em outubro continua sendo de setembro.
 */

export interface Cobranca {
  id: string
  customerId: string
  customerName: string
  value: number
  netValue: number
  dueDate: string
  paymentDate: string | null
  status: string
  billingType: string
  description: string | null
  subscriptionId: string | null
  installmentId: string | null
}

export type SituacaoCobranca = 'paga' | 'aberta' | 'vencida' | 'cancelada'

export interface CelulaMes {
  previsto: number
  recebido: number
  vencido: number
  quantidade: number
}

export interface LinhaCliente {
  customerId: string
  customerName: string
  meses: CelulaMes[]
  totalPrevisto: number
  totalRecebido: number
}

export interface GradeCobrancas {
  linhas: LinhaCliente[]
  totais: CelulaMes[]
}

const MESES_NO_ANO = 12
const STATUS_PAGOS = new Set(['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'])
const STATUS_CANCELADOS = new Set([
  'REFUNDED',
  'REFUND_REQUESTED',
  'REFUND_IN_PROGRESS',
  'CHARGEBACK_REQUESTED',
  'CHARGEBACK_DISPUTE',
  'AWAITING_CHARGEBACK_REVERSAL',
])

export function situacaoDaCobranca(status: string): SituacaoCobranca {
  if (STATUS_PAGOS.has(status)) return 'paga'
  if (STATUS_CANCELADOS.has(status)) return 'cancelada'
  if (status === 'OVERDUE' || status === 'DUNNING_REQUESTED') return 'vencida'
  return 'aberta'
}

function celulaVazia(): CelulaMes {
  return { previsto: 0, recebido: 0, vencido: 0, quantidade: 0 }
}

function somar(celula: CelulaMes, cobranca: Cobranca): CelulaMes {
  const situacao = situacaoDaCobranca(cobranca.status)
  if (situacao === 'cancelada') return celula
  return {
    previsto: celula.previsto + cobranca.value,
    recebido: celula.recebido + (situacao === 'paga' ? cobranca.value : 0),
    vencido: celula.vencido + (situacao === 'vencida' ? cobranca.value : 0),
    quantidade: celula.quantidade + 1,
  }
}

/** Agrupa as cobranças de um ano por cliente e mês de vencimento. */
export function montarGradeCobrancas(cobrancas: Cobranca[], year: number): GradeCobrancas {
  const porCliente = new Map<string, LinhaCliente>()
  let totais = Array.from({ length: MESES_NO_ANO }, celulaVazia)

  for (const cobranca of cobrancas) {
    const [ano, mes] = cobranca.dueDate.split('-').map(Number)
    if (ano !== year || !(mes >= 1 && mes <= MESES_NO_ANO)) continue
    const indice = mes - 1

    const atual = porCliente.get(cobranca.customerId) ?? {
      customerId: cobranca.customerId,
      customerName: cobranca.customerName,
      meses: Array.from({ length: MESES_NO_ANO }, celulaVazia),
      totalPrevisto: 0,
      totalRecebido: 0,
    }
    const meses = atual.meses.map((c, i) => (i === indice ? somar(c, cobranca) : c))
    porCliente.set(cobranca.customerId, {
      ...atual,
      meses,
      totalPrevisto: meses.reduce((s, c) => s + c.previsto, 0),
      totalRecebido: meses.reduce((s, c) => s + c.recebido, 0),
    })
    totais = totais.map((c, i) => (i === indice ? somar(c, cobranca) : c))
  }

  const linhas = [...porCliente.values()]
    .filter((l) => l.meses.some((c) => c.quantidade > 0))
    .sort((a, b) => a.customerName.localeCompare(b.customerName, 'pt-BR'))

  return { linhas, totais }
}
