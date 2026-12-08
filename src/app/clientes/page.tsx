'use client'

import { useEffect, useState, useMemo, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Plus, Users, Edit2, Trash2, CalendarX } from 'lucide-react'

import { supabase } from '@/lib/supabase'
import { MonthTabs } from '@/components/MonthTabs'
import { DataTable } from '@/components/DataTable'
import { Modal } from '@/components/Modal'
import { formatCurrency, MONTH_NAMES, MONTH_SHORT } from '@/lib/formatters'
import { logAudit } from '@/lib/audit'
import {
  calcMrrDoMes,
  endMonthParaSaidaEm,
  getSituacaoNoMes,
  normalizeMonthKey,
} from '@/lib/contratos'
import type { SituacaoNoMes } from '@/lib/contratos'
import { getCurrentPeriod } from '@/lib/periodo'
import { syncMonthlySummaries } from '@/lib/resumo'
import type { Client } from '@/lib/types'

const FILTER_OPTIONS = ['Ativos no mês', 'Fora do mês', 'Todos'] as const
type FilterOption = (typeof FILTER_OPTIONS)[number]

const STATUS_TO_DB: Record<string, string> = {
  Ativo: 'active',
  Inativo: 'inactive',
  Churned: 'churned',
}

const STATUS_TO_DISPLAY: Record<string, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  churned: 'Churned',
}

const SITUACAO_LABEL: Record<SituacaoNoMes, string> = {
  ativo: 'Ativo',
  nao_iniciado: 'Ainda não iniciou',
  encerrado: 'Encerrado',
  inativo: 'Inativo',
}

const SITUACAO_COLORS: Record<SituacaoNoMes, string> = {
  ativo: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  nao_iniciado: 'bg-amber-50 text-amber-700 border-amber-200',
  encerrado: 'bg-red-50 text-red-600 border-red-200',
  inativo: 'bg-gray-50 text-gray-500 border-gray-200',
}

/** '2026-12' -> 'Dez/2026' */
function formatMonthKey(value: string | null): string {
  const key = normalizeMonthKey(value)
  if (!key) return '—'
  const [year, month] = key.split('-')
  return `${MONTH_SHORT[Number(month) - 1]}/${year}`
}

function ClientesContent() {
  const searchParams = useSearchParams()
  const currentPeriod = getCurrentPeriod()
  const selectedYear = Number(searchParams.get('year')) || currentPeriod.year
  const selectedMonth = Number(searchParams.get('month')) || currentPeriod.month
  const selectedLabel = `${MONTH_NAMES[selectedMonth - 1]} de ${selectedYear}`

  const [clients, setClients] = useState<Client[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [filter, setFilter] = useState<FilterOption>('Ativos no mês')
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<Client | null>(null)

  // Form state
  const [formName, setFormName] = useState('')
  const [formService, setFormService] = useState('')
  const [formValue, setFormValue] = useState('')
  const [formStatus, setFormStatus] = useState('Ativo')
  const [formStart, setFormStart] = useState('')
  const [formEnd, setFormEnd] = useState('')
  const [formNotes, setFormNotes] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [pageError, setPageError] = useState<string | null>(null)

  async function fetchClients() {
    setIsLoading(true)
    const { data, error } = await supabase
      .from('clients')
      .select('*')
      .order('name', { ascending: true })
    if (error) setPageError(`Não foi possível carregar os clientes: ${error.message}`)
    setClients(data || [])
    setIsLoading(false)
  }

  useEffect(() => {
    fetchClients()
  }, [])

  const filteredClients = useMemo(() => {
    if (filter === 'Todos') return clients
    const wantActive = filter === 'Ativos no mês'
    return clients.filter(
      (c) => (getSituacaoNoMes(c, selectedYear, selectedMonth) === 'ativo') === wantActive,
    )
  }, [clients, filter, selectedYear, selectedMonth])

  const { mrr: totalMRR, activeCount } = useMemo(
    () => calcMrrDoMes(clients, selectedYear, selectedMonth),
    [clients, selectedYear, selectedMonth],
  )

  /** Recalcula os resumos (mês atual em diante) e recarrega a lista. */
  async function refreshAfterChange() {
    const { error } = await syncMonthlySummaries()
    if (error) setPageError(`Cliente salvo, mas o resumo mensal não foi recalculado: ${error}`)
    await fetchClients()
  }

  function openNewClientModal() {
    setEditingClient(null)
    setFormName('')
    setFormService('')
    setFormValue('')
    setFormStatus('Ativo')
    setFormStart('')
    setFormEnd('')
    setFormNotes('')
    setFormError(null)
    setIsModalOpen(true)
  }

  function openEditClientModal(client: Client) {
    setEditingClient(client)
    setFormName(client.name)
    setFormService(client.service)
    setFormValue(String(client.monthly_value))
    setFormStatus(STATUS_TO_DISPLAY[client.status] || 'Ativo')
    setFormStart(normalizeMonthKey(client.start_month) ?? '')
    setFormEnd(normalizeMonthKey(client.end_month) ?? '')
    setFormNotes(client.notes || '')
    setFormError(null)
    setIsModalOpen(true)
  }

  async function handleSave() {
    if (formStart && formEnd && formEnd < formStart) {
      setFormError('O fim do contrato não pode ser antes do início.')
      return
    }
    setFormError(null)
    setIsSaving(true)

    const payload = {
      name: formName.trim(),
      service: formService.trim(),
      monthly_value: Number(formValue) || 0,
      status: STATUS_TO_DB[formStatus] || 'active',
      start_month: formStart || null,
      end_month: formEnd || null,
      notes: formNotes || null,
    }

    const { error } = editingClient
      ? await supabase.from('clients').update(payload).eq('id', editingClient.id)
      : await supabase.from('clients').insert(payload)

    if (error) {
      setFormError(`Não foi possível salvar: ${error.message}`)
      setIsSaving(false)
      return
    }

    await logAudit({
      action: editingClient ? 'update' : 'create',
      table_name: 'clients',
      record_id: editingClient?.id,
      old_data: editingClient ? { ...editingClient } : undefined,
      new_data: payload,
      description: `${editingClient ? 'Editou' : 'Criou'} o cliente ${payload.name}`,
    })

    await refreshAfterChange()
    setIsSaving(false)
    setIsModalOpen(false)
  }

  /** Tira o cliente a partir do mês selecionado, mantendo os meses anteriores. */
  async function handleEndFromSelectedMonth(client: Client) {
    const start = normalizeMonthKey(client.start_month)
    const endMonth = endMonthParaSaidaEm({ year: selectedYear, month: selectedMonth })
    if (start && endMonth < start) {
      setPageError(
        `${client.name} começa em ${formatMonthKey(start)}: não dá para encerrar antes do início. Ajuste as datas em Editar.`,
      )
      return
    }
    const question =
      `Encerrar ${client.name} a partir de ${selectedLabel}?\n\n` +
      `O último mês do contrato passa a ser ${formatMonthKey(endMonth)}. ` +
      'Os meses anteriores continuam como estão.'
    if (!confirm(question)) return

    setPageError(null)
    const { error } = await supabase
      .from('clients')
      .update({ end_month: endMonth })
      .eq('id', client.id)
    if (error) {
      setPageError(`Não foi possível encerrar ${client.name}: ${error.message}`)
      return
    }
    await logAudit({
      action: 'update',
      table_name: 'clients',
      record_id: client.id,
      old_data: { end_month: client.end_month },
      new_data: { end_month: endMonth },
      description: `Encerrou o contrato de ${client.name} a partir de ${selectedLabel}`,
    })
    await refreshAfterChange()
  }

  async function handleDelete(client: Client) {
    const question =
      `Excluir ${client.name} de vez?\n\n` +
      'Isso apaga o cliente de todos os meses. Para tirar só a partir de um mês, ' +
      'use o botão "Encerrar a partir deste mês".'
    if (!confirm(question)) return

    setPageError(null)
    const { error } = await supabase.from('clients').delete().eq('id', client.id)
    if (error) {
      setPageError(`Não foi possível excluir ${client.name}: ${error.message}`)
      return
    }
    await logAudit({
      action: 'delete',
      table_name: 'clients',
      record_id: client.id,
      old_data: { ...client },
      description: `Excluiu o cliente ${client.name}`,
    })
    await refreshAfterChange()
  }

  const situacaoBadge = (client: Client) => {
    const situacao = getSituacaoNoMes(client, selectedYear, selectedMonth)
    return (
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${SITUACAO_COLORS[situacao]}`}
      >
        {SITUACAO_LABEL[situacao]}
      </span>
    )
  }

  const columns = [
    {
      key: 'name',
      header: 'Nome',
      sortable: true,
      sortValue: (c: Client) => c.name,
      render: (c: Client) => (
        <span className="font-medium text-gray-900">{c.name}</span>
      ),
    },
    {
      key: 'service',
      header: 'Serviço',
      sortable: true,
      sortValue: (c: Client) => c.service,
      render: (c: Client) => (
        <span className="text-gray-600">{c.service}</span>
      ),
    },
    {
      key: 'monthly_value',
      header: 'Valor Mensal',
      align: 'right' as const,
      sortable: true,
      sortValue: (c: Client) => c.monthly_value,
      render: (c: Client) => (
        <span className="font-medium text-gray-900">
          {formatCurrency(c.monthly_value)}
        </span>
      ),
    },
    {
      key: 'start_month',
      header: 'Início',
      align: 'center' as const,
      sortable: true,
      sortValue: (c: Client) => normalizeMonthKey(c.start_month) ?? '',
      render: (c: Client) => (
        <span className="text-gray-600">{formatMonthKey(c.start_month)}</span>
      ),
    },
    {
      key: 'end_month',
      header: 'Fim',
      align: 'center' as const,
      sortable: true,
      sortValue: (c: Client) => normalizeMonthKey(c.end_month) ?? '9999-99',
      render: (c: Client) => (
        <span className="text-gray-600">{formatMonthKey(c.end_month)}</span>
      ),
    },
    {
      key: 'status',
      header: `Situação em ${MONTH_SHORT[selectedMonth - 1]}/${selectedYear}`,
      align: 'center' as const,
      sortable: true,
      sortValue: (c: Client) => getSituacaoNoMes(c, selectedYear, selectedMonth),
      render: (c: Client) => situacaoBadge(c),
    },
    {
      key: 'actions',
      header: 'Ações',
      align: 'center' as const,
      render: (c: Client) => (
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={() => openEditClientModal(c)}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
            title="Editar"
          >
            <Edit2 size={16} />
          </button>
          {getSituacaoNoMes(c, selectedYear, selectedMonth) === 'ativo' && (
            <button
              onClick={() => handleEndFromSelectedMonth(c)}
              className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-amber-50 hover:text-amber-600"
              title={`Encerrar a partir de ${selectedLabel} (mantém os meses anteriores)`}
              aria-label={`Encerrar ${c.name} a partir de ${selectedLabel}`}
            >
              <CalendarX size={16} />
            </button>
          )}
          <button
            onClick={() => handleDelete(c)}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
            title="Excluir de todos os meses"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ]

  return (
    <div className="p-8">
      <MonthTabs selectedYear={selectedYear} selectedMonth={selectedMonth} />

      {/* Header */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Clientes</h2>
          <p className="text-sm text-gray-500 mt-1">
            Carteira em {selectedLabel}, pelo período de contrato de cada cliente
          </p>
        </div>
        <button
          onClick={openNewClientModal}
          className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
        >
          <Plus size={18} />
          Novo Cliente
        </button>
      </div>

      {/* Filters */}
      <div className="mt-5 flex items-center gap-2">
        <span className="text-sm text-gray-500">Mostrar:</span>
        {FILTER_OPTIONS.map((opt) => (
          <button
            key={opt}
            onClick={() => setFilter(opt)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === opt
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>

      {pageError && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
          {pageError}
        </p>
      )}

      {/* Table */}
      <div className="mt-5">
        {isLoading ? (
          <div className="h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
        ) : (
          <DataTable
            columns={columns}
            data={filteredClients}
            keyExtractor={(c) => c.id}
            emptyMessage="Nenhum cliente encontrado."
          />
        )}
      </div>

      {/* Summary */}
      <div className="mt-5 flex flex-wrap items-center gap-6 rounded-xl border border-gray-200 bg-white px-6 py-4 shadow-sm">
        <div className="flex items-center gap-2">
          <Users size={18} className="text-blue-600" />
          <span className="text-sm text-gray-500">
            Clientes ativos em {MONTH_SHORT[selectedMonth - 1]}/{selectedYear}:
          </span>
          <span className="text-sm font-bold text-gray-900">{activeCount}</span>
        </div>
        <div className="h-6 w-px bg-gray-200" />
        <div className="flex items-center gap-2">
          <span className="text-sm text-gray-500">MRR do mês:</span>
          <span className="text-sm font-bold text-blue-700">
            {formatCurrency(totalMRR)}
          </span>
        </div>
      </div>

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingClient ? 'Editar Cliente' : 'Novo Cliente'}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            handleSave()
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Nome
            </label>
            <input
              type="text"
              required
              value={formName}
              onChange={(e) => setFormName(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Nome do cliente"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Serviço
            </label>
            <input
              type="text"
              required
              value={formService}
              onChange={(e) => setFormService(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Ex: Gestão de redes sociais"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Valor Mensal (R$)
            </label>
            <input
              type="number"
              required
              step="0.01"
              min="0"
              value={formValue}
              onChange={(e) => setFormValue(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="0,00"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="cliente-inicio" className="block text-sm font-medium text-gray-700 mb-1">
                Início do contrato
              </label>
              <input
                id="cliente-inicio"
                type="month"
                value={formStart}
                onChange={(e) => setFormStart(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label htmlFor="cliente-fim" className="block text-sm font-medium text-gray-700 mb-1">
                Fim do contrato
              </label>
              <input
                id="cliente-fim"
                type="month"
                value={formEnd}
                min={formStart || undefined}
                onChange={(e) => setFormEnd(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <p className="col-span-2 text-xs text-gray-500">
              O mês de fim é o último em que o cliente conta. Deixe em branco se o contrato não tem data para acabar.
            </p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Status
            </label>
            <select
              value={formStatus}
              onChange={(e) => setFormStatus(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              <option value="Ativo">Ativo</option>
              <option value="Inativo">Inativo</option>
              <option value="Churned">Churned</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Observações
            </label>
            <textarea
              value={formNotes}
              onChange={(e) => setFormNotes(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Notas opcionais..."
            />
          </div>
          {formError && (
            <p role="alert" className="text-sm text-red-600">
              {formError}
            </p>
          )}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
            >
              {isSaving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  )
}

export default function ClientesPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8">
          <div className="h-10 w-80 animate-pulse rounded-lg bg-gray-200" />
          <div className="mt-8 h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
        </div>
      }
    >
      <ClientesContent />
    </Suspense>
  )
}
