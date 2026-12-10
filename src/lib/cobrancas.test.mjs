import test from 'node:test'
import assert from 'node:assert/strict'

import { montarGradeCobrancas, situacaoDaCobranca } from './cobrancas.ts'

function cobranca(parcial) {
  return {
    id: 'p1',
    customerId: 'c1',
    customerName: 'Cliente A',
    value: 1000,
    netValue: 990,
    dueDate: '2026-03-10',
    paymentDate: null,
    status: 'PENDING',
    billingType: 'PIX',
    description: null,
    subscriptionId: null,
    installmentId: null,
    ...parcial,
  }
}

test('recebido em dinheiro conta como pago', () => {
  assert.equal(situacaoDaCobranca('RECEIVED_IN_CASH'), 'paga')
  assert.equal(situacaoDaCobranca('CONFIRMED'), 'paga')
  assert.equal(situacaoDaCobranca('OVERDUE'), 'vencida')
  assert.equal(situacaoDaCobranca('PENDING'), 'aberta')
  assert.equal(situacaoDaCobranca('REFUNDED'), 'cancelada')
})

test('o mês da cobrança é o do vencimento, mesmo paga no mês seguinte', () => {
  const grade = montarGradeCobrancas(
    [cobranca({ dueDate: '2026-09-28', paymentDate: '2026-10-03', status: 'RECEIVED' })],
    2026,
  )
  assert.equal(grade.totais[8].recebido, 1000)
  assert.equal(grade.totais[9].previsto, 0)
})

test('separa previsto, recebido e vencido por cliente', () => {
  const grade = montarGradeCobrancas(
    [
      cobranca({ id: 'a', status: 'RECEIVED' }),
      cobranca({ id: 'b', dueDate: '2026-04-10', status: 'OVERDUE' }),
      cobranca({ id: 'c', customerId: 'c2', customerName: 'Cliente B', value: 500 }),
    ],
    2026,
  )
  assert.equal(grade.linhas.length, 2)
  const a = grade.linhas[0]
  assert.equal(a.totalPrevisto, 2000)
  assert.equal(a.totalRecebido, 1000)
  assert.equal(a.meses[3].vencido, 1000)
  assert.equal(grade.totais[2].previsto, 1500)
  assert.equal(grade.totais[2].quantidade, 2)
})

test('ignora estornadas e cobranças de outro ano', () => {
  const grade = montarGradeCobrancas(
    [cobranca({ status: 'REFUNDED' }), cobranca({ id: 'x', dueDate: '2025-12-10' })],
    2026,
  )
  assert.equal(grade.linhas.length, 0)
  assert.equal(grade.totais[2].previsto, 0)
})
