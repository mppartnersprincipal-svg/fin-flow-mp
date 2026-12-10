// Rodar com: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'

import { montarValores, planejarResumos } from './resumoCalc.ts'
import { custosParaDuplicar } from './custos.ts'

const ATUAL = { year: 2026, month: 12 }

const cliente = (extra = {}) => ({
  status: 'active',
  start_month: null,
  end_month: null,
  monthly_value: 1000,
  ...extra,
})

const resumo = (year, month, extra = {}) => ({
  id: `${year}-${month}`,
  year,
  month,
  ...montarValores(0, 0, 0, 0, 0),
  ...extra,
})

const base = (extra = {}) => ({
  clients: [],
  fixedCosts: [],
  variableCosts: [],
  variableRevenues: [],
  existentes: [],
  atual: ATUAL,
  ...extra,
})

test('monta receita, custo, lucro e margem do mês', () => {
  const v = montarValores(10000, 5, 2000, 3000, 1000)

  assert.equal(v.total_revenue, 12000)
  assert.equal(v.total_costs, 4000)
  assert.equal(v.profit, 8000)
  assert.equal(v.margin, 66.67)
})

test('margem é zero quando não há receita', () => {
  assert.equal(montarValores(0, 0, 0, 500, 0).margin, 0)
})

test('cria os meses que faltam, do mês atual até dezembro do ano seguinte', () => {
  const plano = planejarResumos(base())

  assert.equal(plano.inserts.length, 13)
  assert.deepEqual(
    [plano.inserts[0], plano.inserts[12]].map((i) => [i.year, i.month]),
    [
      [2026, 12],
      [2027, 12],
    ],
  )
  assert.equal(plano.updates.length, 0)
})

test('MRR dos meses futuros respeita o fim do contrato', () => {
  const plano = planejarResumos(
    base({ clients: [cliente(), cliente({ monthly_value: 2200, end_month: '2026-12' })] }),
  )
  const dez = plano.inserts.find((i) => i.year === 2026 && i.month === 12)
  const jan = plano.inserts.find((i) => i.year === 2027 && i.month === 1)

  assert.deepEqual([dez.mrr, dez.active_clients], [3200, 2])
  assert.deepEqual([jan.mrr, jan.active_clients], [1000, 1])
})

test('mês passado mantém o MRR fechado e atualiza só custos e totais', () => {
  const plano = planejarResumos(
    base({
      clients: [cliente({ monthly_value: 99999 })],
      fixedCosts: [{ year: 2026, month: 3, amount: 4000 }],
      variableCosts: [{ year: 2026, month: 3, amount: 500 }],
      variableRevenues: [{ year: 2026, month: 3, amount: 1500 }],
      existentes: [resumo(2026, 3, { mrr: 10000, active_clients: 6, total_revenue: 10000, profit: 10000, margin: 100 })],
    }),
  )
  const marco = plano.updates.find((u) => u.month === 3)

  assert.equal(marco.valores.mrr, 10000)
  assert.equal(marco.valores.active_clients, 6)
  assert.equal(marco.valores.total_revenue, 11500)
  assert.equal(marco.valores.total_costs, 4500)
  assert.equal(marco.valores.profit, 7000)
})

test('não cria resumo para mês passado que não existe', () => {
  const plano = planejarResumos(base({ fixedCosts: [{ year: 2025, month: 5, amount: 100 }] }))

  assert.equal(plano.inserts.some((i) => i.year === 2025), false)
})

test('não regrava mês que já está certo', () => {
  const clients = [cliente()]
  const primeiro = planejarResumos(base({ clients }))
  const existentes = primeiro.inserts.map((i) => ({ id: `${i.year}-${i.month}`, ...i }))

  const segundo = planejarResumos(base({ clients, existentes }))

  assert.deepEqual(segundo, { updates: [], inserts: [] })
})

test('valores que chegam como texto do banco são somados como número', () => {
  const plano = planejarResumos(
    base({ fixedCosts: [{ year: 2026, month: 12, amount: '100.50' }, { year: 2026, month: 12, amount: '200' }] }),
  )

  assert.equal(plano.inserts[0].fixed_costs, 300.5)
})

test('duplicar mês copia só os recorrentes que ainda não existem no destino', () => {
  const origem = [
    { category: 'Equipe', description: 'Rudah', amount: 3000, cost_type: 'recorrente' },
    { category: 'Software', description: 'Canva', amount: 100, cost_type: 'recorrente' },
    { category: 'Software', description: 'Curso', amount: 900, cost_type: 'pontual' },
  ]
  const destino = [{ category: 'Equipe', description: ' rudah ', amount: 3200, cost_type: 'recorrente' }]

  const { novos, jaExistentes } = custosParaDuplicar(origem, destino)

  assert.deepEqual(novos.map((c) => c.description), ['Canva'])
  assert.equal(jaExistentes, 1)
})

test('duplicar mês duas vezes não copia nada na segunda', () => {
  const origem = [{ category: 'Equipe', description: 'Rudah', amount: 3000, cost_type: 'recorrente' }]

  const { novos } = custosParaDuplicar(origem, origem)

  assert.equal(novos.length, 0)
})

test('duplicar mês mantém dois custos recorrentes com a mesma descrição', () => {
  const origem = [
    { category: 'Equipe', description: 'Salário', amount: 3000, cost_type: 'recorrente' },
    { category: 'Equipe', description: 'Salário', amount: 2500, cost_type: 'recorrente' },
  ]

  const { novos, jaExistentes } = custosParaDuplicar(origem, [])

  assert.equal(novos.length, 2)
  assert.equal(jaExistentes, 0)
})
