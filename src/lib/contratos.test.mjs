// Rodar com: npm test
import { test } from 'node:test'
import assert from 'node:assert/strict'

import {
  calcMrrDoMes,
  endMonthParaSaidaEm,
  getSituacaoNoMes,
  listPeriods,
  normalizeMonthKey,
} from './contratos.ts'

const cliente = (extra = {}) => ({
  status: 'active',
  start_month: null,
  end_month: null,
  monthly_value: 1000,
  ...extra,
})

test('contrato que termina em dezembro conta em dezembro e some em janeiro', () => {
  const c = cliente({ start_month: '2026-03', end_month: '2026-12' })

  assert.equal(getSituacaoNoMes(c, 2026, 12), 'ativo')
  assert.equal(getSituacaoNoMes(c, 2027, 1), 'encerrado')
})

test('cliente não conta antes do início do contrato', () => {
  const c = cliente({ start_month: '2026-10' })

  assert.equal(getSituacaoNoMes(c, 2026, 9), 'nao_iniciado')
  assert.equal(getSituacaoNoMes(c, 2026, 10), 'ativo')
})

test('cliente ativo sem datas conta em qualquer mês', () => {
  assert.equal(getSituacaoNoMes(cliente(), 2027, 6), 'ativo')
})

test('cliente churned sem data de fim não conta em nenhum mês', () => {
  const c = cliente({ status: 'churned', start_month: '2026-02' })

  assert.equal(getSituacaoNoMes(c, 2026, 5), 'encerrado')
})

test('cliente churned com data de fim continua nos meses em que esteve ativo', () => {
  const c = cliente({ status: 'churned', start_month: '2026-02', end_month: '2026-08' })

  assert.equal(getSituacaoNoMes(c, 2026, 8), 'ativo')
  assert.equal(getSituacaoNoMes(c, 2026, 9), 'encerrado')
})

test('cliente inativo (pausado) não conta mesmo dentro do período', () => {
  const c = cliente({ status: 'inactive', end_month: '2027-12' })

  assert.equal(getSituacaoNoMes(c, 2026, 12), 'inativo')
})

test('MRR do mês soma só quem está no período do contrato', () => {
  const clients = [
    cliente({ monthly_value: 2000 }),
    cliente({ monthly_value: 1500, end_month: '2026-12' }),
    cliente({ monthly_value: 3000, start_month: '2027-02' }),
    cliente({ monthly_value: 900, status: 'churned' }),
  ]

  assert.deepEqual(calcMrrDoMes(clients, 2026, 12), { mrr: 3500, activeCount: 2 })
  assert.deepEqual(calcMrrDoMes(clients, 2027, 1), { mrr: 2000, activeCount: 1 })
  assert.deepEqual(calcMrrDoMes(clients, 2027, 2), { mrr: 5000, activeCount: 2 })
})

test('sair a partir de janeiro grava dezembro do ano anterior como fim', () => {
  assert.equal(endMonthParaSaidaEm({ year: 2027, month: 1 }), '2026-12')
  assert.equal(endMonthParaSaidaEm({ year: 2027, month: 5 }), '2027-04')
})

test('normaliza datas completas para ano-mês', () => {
  assert.equal(normalizeMonthKey('2026-09-01'), '2026-09')
  assert.equal(normalizeMonthKey(''), null)
  assert.equal(normalizeMonthKey(null), null)
})

test('lista os meses atravessando a virada do ano', () => {
  const periods = listPeriods({ year: 2026, month: 12 }, { year: 2027, month: 2 })

  assert.deepEqual(periods, [
    { year: 2026, month: 12 },
    { year: 2027, month: 1 },
    { year: 2027, month: 2 },
  ])
})
