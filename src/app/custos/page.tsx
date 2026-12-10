'use client'

import { useEffect, useState, useMemo, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import { Plus, Edit2, Trash2, Receipt, Wallet, Copy, CheckCircle } from 'lucide-react'

import { supabase } from '@/lib/supabase'
import { getCurrentPeriod } from '@/lib/periodo'
import { syncMonthlySummaries } from '@/lib/resumo'
import { logAudit } from '@/lib/audit'
import { custosParaDuplicar } from '@/lib/custos'
import { MonthTabs } from '@/components/MonthTabs'
import { DataTable } from '@/components/DataTable'
import { Modal } from '@/components/Modal'
import {
  formatCurrency,
  MONTH_NAMES,
  FIXED_COST_CATEGORIES,
  VARIABLE_COST_CATEGORIES,
} from '@/lib/formatters'
import type { FixedCost, VariableCost } from '@/lib/types'

type TabType = 'fixos' | 'variaveis'

function CustosContent() {
  const searchParams = useSearchParams()
  const currentPeriod = getCurrentPeriod()
  const selectedYear = Number(searchParams.get('year')) || currentPeriod.year
  const selectedMonth = Number(searchParams.get('month')) || currentPeriod.month

  const [activeTab, setActiveTab] = useState<TabType>('fixos')

  // Fixed costs state
  const [fixedCosts, setFixedCosts] = useState<FixedCost[]>([])
  const [fixedLoading, setFixedLoading] = useState(true)
  const [fixedCategoryFilter, setFixedCategoryFilter] = useState('Todos')
  const [fixedTypeFilter, setFixedTypeFilter] = useState('Todos')

  // Variable costs state
  const [variableCosts, setVariableCosts] = useState<VariableCost[]>([])
  const [variableLoading, setVariableLoading] = useState(true)
  const [variableCategoryFilter, setVariableCategoryFilter] = useState('Todos')

  // Modal state
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false)
  const [isDuplicating, setIsDuplicating] = useState(false)
  const [duplicateResult, setDuplicateResult] = useState<{ count: number; jaExistentes: number } | null>(null)
  const [editingFixed, setEditingFixed] = useState<FixedCost | null>(null)
  const [editingVariable, setEditingVariable] = useState<VariableCost | null>(null)

  // Form state
  const [formCategory, setFormCategory] = useState('')
  const [formDescription, setFormDescription] = useState('')
  const [formAmount, setFormAmount] = useState('')
  const [formCostType, setFormCostType] = useState('recorrente')
  const [isSaving, setIsSaving] = useState(false)

  async function fetchFixedCosts() {
    setFixedLoading(true)
    const { data } = await supabase
      .from('fixed_costs')
      .select('*')
      .eq('year', selectedYear)
      .eq('month', selectedMonth)
      .order('category', { ascending: true })
    setFixedCosts(data || [])
    setFixedLoading(false)
  }

  async function fetchVariableCosts() {
    setVariableLoading(true)
    const { data } = await supabase
      .from('variable_costs')
      .select('*')
      .eq('year', selectedYear)
      .eq('month', selectedMonth)
      .order('category', { ascending: true })
    setVariableCosts(data || [])
    setVariableLoading(false)
  }

  useEffect(() => {
    fetchFixedCosts()
    fetchVariableCosts()
  }, [selectedYear, selectedMonth])

  // Filtered data
  const filteredFixed = useMemo(() => {
    let data = fixedCosts
    if (fixedCategoryFilter !== 'Todos') {
      data = data.filter((c) => c.category === fixedCategoryFilter)
    }
    if (fixedTypeFilter !== 'Todos') {
      data = data.filter((c) => c.cost_type === fixedTypeFilter)
    }
    return data
  }, [fixedCosts, fixedCategoryFilter, fixedTypeFilter])

  const filteredVariable = useMemo(() => {
    if (variableCategoryFilter === 'Todos') return variableCosts
    return variableCosts.filter((c) => c.category === variableCategoryFilter)
  }, [variableCosts, variableCategoryFilter])

  // Totals
  const fixedTotal = useMemo(
    () => filteredFixed.reduce((sum, c) => sum + c.amount, 0),
    [filteredFixed]
  )
  const fixedRecorrente = useMemo(
    () =>
      fixedCosts
        .filter((c) => c.cost_type === 'recorrente')
        .reduce((sum, c) => sum + c.amount, 0),
    [fixedCosts]
  )
  const fixedPontual = useMemo(
    () =>
      fixedCosts
        .filter((c) => c.cost_type === 'pontual')
        .reduce((sum, c) => sum + c.amount, 0),
    [fixedCosts]
  )
  const variableTotal = useMemo(
    () => filteredVariable.reduce((sum, c) => sum + c.amount, 0),
    [filteredVariable]
  )

  // Modal handlers
  function openNewFixedModal() {
    setEditingFixed(null)
    setEditingVariable(null)
    setFormCategory(Object.keys(FIXED_COST_CATEGORIES)[0])
    setFormDescription('')
    setFormAmount('')
    setFormCostType('recorrente')
    setIsModalOpen(true)
  }

  function openNewVariableModal() {
    setEditingFixed(null)
    setEditingVariable(null)
    setFormCategory(Object.keys(VARIABLE_COST_CATEGORIES)[0])
    setFormDescription('')
    setFormAmount('')
    setIsModalOpen(true)
  }

  function openEditFixedModal(cost: FixedCost) {
    setEditingFixed(cost)
    setEditingVariable(null)
    setFormCategory(cost.category)
    setFormDescription(cost.description)
    setFormAmount(String(cost.amount))
    setFormCostType(cost.cost_type)
    setIsModalOpen(true)
  }

  function openEditVariableModal(cost: VariableCost) {
    setEditingVariable(cost)
    setEditingFixed(null)
    setFormCategory(cost.category)
    setFormDescription(cost.description)
    setFormAmount(String(cost.amount))
    setIsModalOpen(true)
  }

  /** Mostra o erro e devolve true quando a gravação falhou. */
  function falhou(error: { message: string } | null, acao: string): boolean {
    if (!error) return false
    alert(`Não foi possível ${acao}: ${error.message}`)
    return true
  }

  async function syncResumo() {
    const { error } = await syncMonthlySummaries()
    if (error) alert(`Lançamento salvo, mas o resumo mensal não foi recalculado: ${error}`)
  }

  const periodoLabel = `${MONTH_NAMES[selectedMonth - 1]} ${selectedYear}`

  async function handleSaveFixed() {
    setIsSaving(true)
    const payload = {
      year: selectedYear,
      month: selectedMonth,
      category: formCategory,
      description: formDescription,
      amount: Number(formAmount) || 0,
      cost_type: formCostType,
    }
    const { data, error } = editingFixed
      ? await supabase.from('fixed_costs').update(payload).eq('id', editingFixed.id).select('id')
      : await supabase.from('fixed_costs').insert(payload).select('id')
    if (falhou(error, 'salvar o custo')) {
      setIsSaving(false)
      return
    }
    await logAudit({
      action: editingFixed ? 'update' : 'create',
      table_name: 'fixed_costs',
      record_id: data?.[0]?.id ?? editingFixed?.id,
      old_data: editingFixed ? { ...editingFixed } : undefined,
      new_data: payload,
      description: `${editingFixed ? 'Editou' : 'Lançou'} o custo fixo ${payload.description} (${periodoLabel})`,
    })
    await syncResumo()
    setIsSaving(false)
    setIsModalOpen(false)
    fetchFixedCosts()
  }

  async function handleSaveVariable() {
    setIsSaving(true)
    const payload = {
      year: selectedYear,
      month: selectedMonth,
      category: formCategory,
      description: formDescription,
      amount: Number(formAmount) || 0,
    }
    const { data, error } = editingVariable
      ? await supabase.from('variable_costs').update(payload).eq('id', editingVariable.id).select('id')
      : await supabase.from('variable_costs').insert(payload).select('id')
    if (falhou(error, 'salvar o custo')) {
      setIsSaving(false)
      return
    }
    await logAudit({
      action: editingVariable ? 'update' : 'create',
      table_name: 'variable_costs',
      record_id: data?.[0]?.id ?? editingVariable?.id,
      old_data: editingVariable ? { ...editingVariable } : undefined,
      new_data: payload,
      description: `${editingVariable ? 'Editou' : 'Lançou'} o custo variável ${payload.description} (${periodoLabel})`,
    })
    await syncResumo()
    setIsSaving(false)
    setIsModalOpen(false)
    fetchVariableCosts()
  }

  async function handleDeleteFixed(id: string) {
    if (!confirm('Tem certeza que deseja excluir este custo?')) return
    const antigo = fixedCosts.find((c) => c.id === id)
    const { error } = await supabase.from('fixed_costs').delete().eq('id', id)
    if (falhou(error, 'excluir o custo')) return
    await logAudit({
      action: 'delete',
      table_name: 'fixed_costs',
      record_id: id,
      old_data: antigo ? { ...antigo } : undefined,
      description: `Excluiu o custo fixo ${antigo?.description ?? ''} (${periodoLabel})`,
    })
    await syncResumo()
    fetchFixedCosts()
  }

  async function handleDeleteVariable(id: string) {
    if (!confirm('Tem certeza que deseja excluir este custo?')) return
    const antigo = variableCosts.find((c) => c.id === id)
    const { error } = await supabase.from('variable_costs').delete().eq('id', id)
    if (falhou(error, 'excluir o custo')) return
    await logAudit({
      action: 'delete',
      table_name: 'variable_costs',
      record_id: id,
      old_data: antigo ? { ...antigo } : undefined,
      description: `Excluiu o custo variável ${antigo?.description ?? ''} (${periodoLabel})`,
    })
    await syncResumo()
    fetchVariableCosts()
  }

  const nextMonth = selectedMonth === 12 ? 1 : selectedMonth + 1
  const nextYear = selectedMonth === 12 ? selectedYear + 1 : selectedYear

  async function handleDuplicateMonth() {
    setIsDuplicating(true)
    setDuplicateResult(null)

    const destinoRes = await supabase
      .from('fixed_costs')
      .select('category,description,amount,cost_type')
      .eq('year', nextYear)
      .eq('month', nextMonth)
    if (falhou(destinoRes.error, 'ler os custos do mês de destino')) {
      setIsDuplicating(false)
      return
    }

    const { novos, jaExistentes } = custosParaDuplicar(fixedCosts, destinoRes.data ?? [])
    if (novos.length === 0) {
      setDuplicateResult({ count: 0, jaExistentes })
      setIsDuplicating(false)
      return
    }

    const newRecords = novos.map((c) => ({
      year: nextYear,
      month: nextMonth,
      category: c.category,
      description: c.description,
      amount: c.amount,
      cost_type: c.cost_type,
    }))

    const { error } = await supabase.from('fixed_costs').insert(newRecords)
    if (falhou(error, 'duplicar os custos')) {
      setIsDuplicating(false)
      return
    }
    await logAudit({
      action: 'create',
      table_name: 'fixed_costs',
      new_data: { quantidade: newRecords.length, total: newRecords.reduce((s, c) => s + c.amount, 0) },
      description: `Duplicou ${newRecords.length} custo(s) recorrente(s) de ${periodoLabel} para ${MONTH_NAMES[nextMonth - 1]} ${nextYear}`,
    })
    await syncResumo()
    setDuplicateResult({ count: newRecords.length, jaExistentes })
    setIsDuplicating(false)
  }

  const typeBadge = (type: string) => {
    const isRecorrente = type === 'recorrente'
    return (
      <span
        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${
          isRecorrente
            ? 'bg-blue-50 text-blue-700 border-blue-200'
            : 'bg-amber-50 text-amber-700 border-amber-200'
        }`}
      >
        {isRecorrente ? 'Recorrente' : 'Pontual'}
      </span>
    )
  }

  // Fixed costs columns
  const fixedColumns = [
    {
      key: 'category',
      header: 'Categoria',
      sortable: true,
      sortValue: (c: FixedCost) => FIXED_COST_CATEGORIES[c.category] || c.category,
      render: (c: FixedCost) => (
        <span className="font-medium text-gray-900">
          {FIXED_COST_CATEGORIES[c.category] || c.category}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Descrição',
      sortable: true,
      sortValue: (c: FixedCost) => c.description,
      render: (c: FixedCost) => (
        <span className="text-gray-600">{c.description}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Valor',
      align: 'right' as const,
      sortable: true,
      sortValue: (c: FixedCost) => c.amount,
      render: (c: FixedCost) => (
        <span className="font-medium text-gray-900">
          {formatCurrency(c.amount)}
        </span>
      ),
    },
    {
      key: 'cost_type',
      header: 'Tipo',
      align: 'center' as const,
      sortable: true,
      sortValue: (c: FixedCost) => c.cost_type,
      render: (c: FixedCost) => typeBadge(c.cost_type),
    },
    {
      key: 'period',
      header: 'Mês/Ano',
      align: 'center' as const,
      render: (c: FixedCost) => (
        <span className="text-gray-500">
          {MONTH_NAMES[c.month - 1]} {c.year}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Ações',
      align: 'center' as const,
      render: (c: FixedCost) => (
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={() => openEditFixedModal(c)}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
            title="Editar"
          >
            <Edit2 size={16} />
          </button>
          <button
            onClick={() => handleDeleteFixed(c.id)}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
            title="Excluir"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ]

  // Variable costs columns
  const variableColumns = [
    {
      key: 'category',
      header: 'Categoria',
      sortable: true,
      sortValue: (c: VariableCost) =>
        VARIABLE_COST_CATEGORIES[c.category] || c.category,
      render: (c: VariableCost) => (
        <span className="font-medium text-gray-900">
          {VARIABLE_COST_CATEGORIES[c.category] || c.category}
        </span>
      ),
    },
    {
      key: 'description',
      header: 'Descrição',
      sortable: true,
      sortValue: (c: VariableCost) => c.description,
      render: (c: VariableCost) => (
        <span className="text-gray-600">{c.description}</span>
      ),
    },
    {
      key: 'amount',
      header: 'Valor',
      align: 'right' as const,
      sortable: true,
      sortValue: (c: VariableCost) => c.amount,
      render: (c: VariableCost) => (
        <span className="font-medium text-gray-900">
          {formatCurrency(c.amount)}
        </span>
      ),
    },
    {
      key: 'period',
      header: 'Mês/Ano',
      align: 'center' as const,
      render: (c: VariableCost) => (
        <span className="text-gray-500">
          {MONTH_NAMES[c.month - 1]} {c.year}
        </span>
      ),
    },
    {
      key: 'actions',
      header: 'Ações',
      align: 'center' as const,
      render: (c: VariableCost) => (
        <div className="flex items-center justify-center gap-1">
          <button
            onClick={() => openEditVariableModal(c)}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-blue-50 hover:text-blue-600"
            title="Editar"
          >
            <Edit2 size={16} />
          </button>
          <button
            onClick={() => handleDeleteVariable(c.id)}
            className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-600"
            title="Excluir"
          >
            <Trash2 size={16} />
          </button>
        </div>
      ),
    },
  ]

  const currentCategories =
    activeTab === 'fixos' ? FIXED_COST_CATEGORIES : VARIABLE_COST_CATEGORIES
  const currentFilter =
    activeTab === 'fixos' ? fixedCategoryFilter : variableCategoryFilter
  const setCurrentFilter =
    activeTab === 'fixos' ? setFixedCategoryFilter : setVariableCategoryFilter

  return (
    <div className="p-8">
      <MonthTabs selectedYear={selectedYear} selectedMonth={selectedMonth} />

      {/* Header */}
      <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold text-gray-900">Custos</h2>
          <p className="text-sm text-gray-500 mt-1">
            {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              setDuplicateResult(null)
              setIsDuplicateModalOpen(true)
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-4 py-2.5 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50"
          >
            <Copy size={18} />
            Duplicar Mês
          </button>
          <button
            onClick={activeTab === 'fixos' ? openNewFixedModal : openNewVariableModal}
            className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition-colors hover:bg-blue-700"
          >
            <Plus size={18} />
            Novo Custo
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mt-5 flex items-center gap-1 border-b border-gray-200">
        <button
          onClick={() => setActiveTab('fixos')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            activeTab === 'fixos'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Receipt size={16} />
          Custos Fixos
        </button>
        <button
          onClick={() => setActiveTab('variaveis')}
          className={`flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-medium transition-colors ${
            activeTab === 'variaveis'
              ? 'border-blue-600 text-blue-600'
              : 'border-transparent text-gray-500 hover:text-gray-700'
          }`}
        >
          <Wallet size={16} />
          Custos Variáveis
        </button>
      </div>

      {/* Filters */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-sm text-gray-500">Categoria:</span>
        <button
          onClick={() => setCurrentFilter('Todos')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
            currentFilter === 'Todos'
              ? 'bg-blue-600 text-white'
              : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
          }`}
        >
          Todos
        </button>
        {Object.entries(currentCategories).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setCurrentFilter(key)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
              currentFilter === key
                ? 'bg-blue-600 text-white'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {label}
          </button>
        ))}

        {activeTab === 'fixos' && (
          <>
            <div className="h-5 w-px bg-gray-300 mx-1" />
            <span className="text-sm text-gray-500">Tipo:</span>
            {['Todos', 'recorrente', 'pontual'].map((opt) => (
              <button
                key={opt}
                onClick={() => setFixedTypeFilter(opt)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  fixedTypeFilter === opt
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {opt === 'Todos'
                  ? 'Todos'
                  : opt === 'recorrente'
                    ? 'Recorrente'
                    : 'Pontual'}
              </button>
            ))}
          </>
        )}
      </div>

      {/* Table */}
      <div className="mt-4">
        {activeTab === 'fixos' ? (
          fixedLoading ? (
            <div className="h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
          ) : (
            <DataTable
              columns={fixedColumns}
              data={filteredFixed}
              keyExtractor={(c) => c.id}
              emptyMessage="Nenhum custo fixo neste mês."
            />
          )
        ) : variableLoading ? (
          <div className="h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
        ) : (
          <DataTable
            columns={variableColumns}
            data={filteredVariable}
            keyExtractor={(c) => c.id}
            emptyMessage="Nenhum custo variável neste mês."
          />
        )}
      </div>

      {/* Totals */}
      <div className="mt-5 flex flex-wrap items-center gap-6 rounded-xl border border-gray-200 bg-white px-6 py-4 shadow-sm">
        {activeTab === 'fixos' ? (
          <>
            <div className="flex items-center gap-2">
              <Receipt size={18} className="text-orange-500" />
              <span className="text-sm text-gray-500">Total Filtrado:</span>
              <span className="text-sm font-bold text-gray-900">
                {formatCurrency(fixedTotal)}
              </span>
            </div>
            <div className="h-6 w-px bg-gray-200" />
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Recorrentes:</span>
              <span className="text-sm font-bold text-blue-700">
                {formatCurrency(fixedRecorrente)}
              </span>
            </div>
            <div className="h-6 w-px bg-gray-200" />
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-500">Pontuais:</span>
              <span className="text-sm font-bold text-amber-600">
                {formatCurrency(fixedPontual)}
              </span>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <Wallet size={18} className="text-orange-500" />
            <span className="text-sm text-gray-500">
              Total Custos Variáveis:
            </span>
            <span className="text-sm font-bold text-gray-900">
              {formatCurrency(variableTotal)}
            </span>
          </div>
        )}
      </div>

      {/* Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={
          editingFixed || editingVariable
            ? 'Editar Custo'
            : activeTab === 'fixos'
              ? 'Novo Custo Fixo'
              : 'Novo Custo Variável'
        }
      >
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (activeTab === 'fixos' || editingFixed) {
              handleSaveFixed()
            } else {
              handleSaveVariable()
            }
          }}
          className="space-y-4"
        >
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Categoria
            </label>
            <select
              value={formCategory}
              onChange={(e) => setFormCategory(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            >
              {Object.entries(
                activeTab === 'fixos' || editingFixed
                  ? FIXED_COST_CATEGORIES
                  : VARIABLE_COST_CATEGORIES
              ).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Descrição
            </label>
            <input
              type="text"
              required
              value={formDescription}
              onChange={(e) => setFormDescription(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="Descrição do custo"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Valor (R$)
            </label>
            <input
              type="number"
              required
              step="0.01"
              min="0"
              value={formAmount}
              onChange={(e) => setFormAmount(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              placeholder="0,00"
            />
          </div>

          {(activeTab === 'fixos' || editingFixed) && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Tipo
              </label>
              <select
                value={formCostType}
                onChange={(e) => setFormCostType(e.target.value)}
                className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="recorrente">Recorrente</option>
                <option value="pontual">Pontual</option>
              </select>
            </div>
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

      {/* Duplicate Month Modal */}
      <Modal
        isOpen={isDuplicateModalOpen}
        onClose={() => setIsDuplicateModalOpen(false)}
        title="Duplicar Mês"
      >
        {duplicateResult !== null ? (
          <div className="space-y-4">
            <div className="flex items-center gap-3 rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-3">
              <CheckCircle size={20} className="text-emerald-600 shrink-0" />
              <p className="text-sm text-emerald-800">
                {duplicateResult.count > 0
                  ? `${duplicateResult.count} custo(s) recorrente(s) duplicado(s) para ${MONTH_NAMES[nextMonth - 1]} ${nextYear}.${duplicateResult.jaExistentes > 0 ? ` ${duplicateResult.jaExistentes} já existia(m) lá e não foi(ram) copiado(s).` : ''}`
                  : duplicateResult.jaExistentes > 0
                    ? `Nada a copiar: os ${duplicateResult.jaExistentes} custo(s) recorrente(s) deste mês já existem em ${MONTH_NAMES[nextMonth - 1]} ${nextYear}.`
                    : 'Nenhum custo recorrente encontrado neste mês para duplicar.'}
              </p>
            </div>
            <div className="flex justify-end">
              <button
                onClick={() => setIsDuplicateModalOpen(false)}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700"
              >
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">
              Duplicar custos fixos recorrentes de{' '}
              <span className="font-semibold text-gray-900">
                {MONTH_NAMES[selectedMonth - 1]} {selectedYear}
              </span>{' '}
              para{' '}
              <span className="font-semibold text-gray-900">
                {MONTH_NAMES[nextMonth - 1]} {nextYear}
              </span>
              ?
            </p>
            <p className="text-xs text-gray-400">
              Apenas itens com tipo &quot;Recorrente&quot; serão duplicados.
              Atualmente há{' '}
              <span className="font-medium text-gray-600">
                {fixedCosts.filter((c) => c.cost_type === 'recorrente').length}
              </span>{' '}
              custo(s) recorrente(s) neste mês.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                onClick={() => setIsDuplicateModalOpen(false)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                onClick={handleDuplicateMonth}
                disabled={isDuplicating}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-blue-700 disabled:opacity-50"
              >
                {isDuplicating ? 'Duplicando...' : 'Duplicar'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  )
}

export default function CustosPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8">
          <div className="h-10 w-80 animate-pulse rounded-lg bg-gray-200" />
          <div className="mt-8 h-64 animate-pulse rounded-xl border border-gray-200 bg-white" />
        </div>
      }
    >
      <CustosContent />
    </Suspense>
  )
}
