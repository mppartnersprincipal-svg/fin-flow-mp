import { NextRequest, NextResponse } from 'next/server'

import type { Cobranca } from '@/lib/cobrancas'
import { exigirUsuario } from '@/lib/serverAuth'

const ASAAS_API_KEY = process.env.ASAAS_API_KEY
const ASAAS_BASE_URL = process.env.ASAAS_BASE_URL || 'https://api.asaas.com'
const LIMITE_POR_PAGINA = 100
const MAXIMO_DE_REGISTROS = 20000

interface AsaasPayment {
  id: string
  customer: string
  value: number
  netValue: number
  dueDate: string
  paymentDate: string | null
  clientPaymentDate: string | null
  status: string
  billingType: string
  description: string | null
  subscription?: string | null
  installment?: string | null
}

interface AsaasCustomer {
  id: string
  name: string
}

interface AsaasLista<T> {
  data: T[]
  hasMore: boolean
}

async function listarTudo<T>(caminho: string, parametros: Record<string, string>): Promise<T[]> {
  const itens: T[] = []
  for (let offset = 0; offset < MAXIMO_DE_REGISTROS; offset += LIMITE_POR_PAGINA) {
    const url = new URL(caminho, ASAAS_BASE_URL)
    for (const [chave, valor] of Object.entries(parametros)) url.searchParams.set(chave, valor)
    url.searchParams.set('offset', String(offset))
    url.searchParams.set('limit', String(LIMITE_POR_PAGINA))

    const response = await fetch(url, {
      headers: { access_token: ASAAS_API_KEY! },
      cache: 'no-store',
    })
    if (!response.ok) throw new Error(`Asaas respondeu ${response.status} em ${caminho}`)

    const pagina = (await response.json()) as AsaasLista<T>
    itens.push(...pagina.data)
    if (!pagina.hasMore) break
  }
  return itens
}

export async function GET(request: NextRequest) {
  const auth = await exigirUsuario(request)
  if (!auth.ok) return auth.response

  if (!ASAAS_API_KEY) {
    return NextResponse.json({ error: 'ASAAS_API_KEY não configurada' }, { status: 500 })
  }

  const year = Number(request.nextUrl.searchParams.get('year'))
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    return NextResponse.json({ error: 'Informe o ano (year=AAAA)' }, { status: 400 })
  }

  try {
    const [pagamentos, clientes] = await Promise.all([
      listarTudo<AsaasPayment>('/v3/payments', {
        'dueDate[ge]': `${year}-01-01`,
        'dueDate[le]': `${year}-12-31`,
      }),
      listarTudo<AsaasCustomer>('/v3/customers', {}),
    ])
    const nomes = new Map(clientes.map((c) => [c.id, c.name]))

    const cobrancas: Cobranca[] = pagamentos.map((p) => ({
      id: p.id,
      customerId: p.customer,
      customerName: nomes.get(p.customer) ?? 'Cliente não encontrado',
      value: p.value,
      netValue: p.netValue,
      dueDate: p.dueDate,
      paymentDate: p.clientPaymentDate ?? p.paymentDate ?? null,
      status: p.status,
      billingType: p.billingType,
      description: p.description,
      subscriptionId: p.subscription ?? null,
      installmentId: p.installment ?? null,
    }))

    return NextResponse.json({ year, cobrancas })
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Erro ao buscar cobranças'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
