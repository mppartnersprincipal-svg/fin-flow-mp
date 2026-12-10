'use client'

import { useEffect, useMemo, useState } from 'react'
import { RefreshCw } from 'lucide-react'

import { fetchAutenticado } from '@/lib/apiFetch'
import { montarGradeCobrancas, type CelulaMes, type Cobranca } from '@/lib/cobrancas'
import { formatCurrency } from '@/lib/formatters'
import { getAvailableYears, getCurrentPeriod } from '@/lib/periodo'

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function semCentavos(valor: number): string {
  return Math.round(valor).toLocaleString('pt-BR')
}

function classeDaCelula(celula: CelulaMes): string {
  if (celula.quantidade === 0) return 'text-gray-300'
  if (celula.vencido > 0) return 'bg-red-50 text-red-700 font-semibold'
  if (celula.recebido >= celula.previsto) return 'text-emerald-700'
  return 'bg-amber-50 text-amber-700'
}

interface Resultado {
  chave: string
  cobrancas: Cobranca[]
  error: string | null
}

async function buscarCobrancas(ano: number): Promise<Omit<Resultado, 'chave'>> {
  try {
    const response = await fetchAutenticado(`/api/asaas/cobrancas?year=${ano}`)
    const data = await response.json()
    if (!response.ok) {
      return { cobrancas: [], error: data.error || 'Erro ao carregar as cobranças' }
    }
    return { cobrancas: data.cobrancas || [], error: null }
  } catch {
    return { cobrancas: [], error: 'Erro de conexão ao buscar as cobranças' }
  }
}

export default function CobrancasPage() {
  const [year, setYear] = useState(getCurrentPeriod().year)
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState<Resultado | null>(null)

  const chave = `${year}-${versao}`
  const isLoading = resultado?.chave !== chave
  const cobrancas = useMemo(() => (isLoading ? [] : resultado.cobrancas), [isLoading, resultado])
  const error = isLoading ? null : resultado.error

  useEffect(() => {
    let cancelado = false
    buscarCobrancas(year).then((dados) => {
      if (!cancelado) setResultado({ chave, ...dados })
    })
    return () => {
      cancelado = true
    }
  }, [year, chave])

  const grade = useMemo(() => montarGradeCobrancas(cobrancas, year), [cobrancas, year])
  const totalPrevisto = grade.totais.reduce((s, c) => s + c.previsto, 0)
  const totalRecebido = grade.totais.reduce((s, c) => s + c.recebido, 0)
  const totalVencido = grade.totais.reduce((s, c) => s + c.vencido, 0)

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Previsto x Recebido</h1>
          <p className="mt-1 text-sm text-gray-500">
            Cobranças do Asaas por cliente, no mês do vencimento. Verde: pago. Amarelo: em
            aberto. Vermelho: vencido.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setVersao((v) => v + 1)}
          disabled={isLoading}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      <div className="flex items-center gap-2">
        <span className="text-sm text-gray-500">Ano:</span>
        {getAvailableYears().map((ano) => (
          <button
            key={ano}
            type="button"
            onClick={() => setYear(ano)}
            className={`rounded-md px-3 py-1 text-sm font-medium ${
              ano === year ? 'bg-black text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {ano}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-gray-500">Previsto no ano</p>
          <p className="mt-1 text-xl font-bold text-gray-900">{formatCurrency(totalPrevisto)}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-gray-500">Recebido</p>
          <p className="mt-1 text-xl font-bold text-emerald-700">{formatCurrency(totalRecebido)}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="text-xs font-medium uppercase text-gray-500">Vencido</p>
          <p className="mt-1 text-xl font-bold text-red-600">{formatCurrency(totalVencido)}</p>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-gray-500">Carregando cobranças…</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
          <table id="grade-cobrancas" className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-xs uppercase text-gray-500">
                <th className="px-3 py-2 text-left">Cliente</th>
                {MESES.map((mes) => (
                  <th key={mes} className="px-2 py-2 text-right">
                    {mes}
                  </th>
                ))}
                <th className="px-3 py-2 text-right">Recebido</th>
              </tr>
            </thead>
            <tbody>
              {grade.linhas.map((linha) => (
                <tr key={linha.customerId} className="border-b border-gray-100">
                  <td className="whitespace-nowrap px-3 py-2 font-medium text-gray-900">
                    {linha.customerName}
                  </td>
                  {linha.meses.map((celula, i) => (
                    <td
                      key={MESES[i]}
                      className={`px-2 py-2 text-right tabular-nums ${classeDaCelula(celula)}`}
                      title={`Previsto ${formatCurrency(celula.previsto)} · recebido ${formatCurrency(celula.recebido)}`}
                    >
                      {celula.quantidade === 0 ? '–' : semCentavos(celula.previsto)}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right font-semibold tabular-nums text-gray-900">
                    {semCentavos(linha.totalRecebido)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-gray-300 bg-gray-50 font-semibold">
                <td className="px-3 py-2">Previsto</td>
                {grade.totais.map((celula, i) => (
                  <td key={MESES[i]} className="px-2 py-2 text-right tabular-nums">
                    {semCentavos(celula.previsto)}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums">{semCentavos(totalPrevisto)}</td>
              </tr>
              <tr className="bg-gray-50 font-semibold text-emerald-700">
                <td className="px-3 py-2">Recebido</td>
                {grade.totais.map((celula, i) => (
                  <td key={MESES[i]} className="px-2 py-2 text-right tabular-nums">
                    {semCentavos(celula.recebido)}
                  </td>
                ))}
                <td className="px-3 py-2 text-right tabular-nums">{semCentavos(totalRecebido)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
