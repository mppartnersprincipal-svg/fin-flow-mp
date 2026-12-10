/** Regras de lançamento de custos que não dependem do banco. */

export interface CustoFixoBase {
  category: string
  description: string
  amount: number
  cost_type: string
}

function chave(custo: CustoFixoBase): string {
  return `${custo.category}|${custo.description.trim().toLowerCase()}`
}

/**
 * "Duplicar mês": dos custos recorrentes do mês de origem, devolve só os que
 * ainda não existem no mês de destino (mesma categoria e descrição). Assim,
 * clicar duas vezes não lança o mesmo custo em dobro.
 */
export function custosParaDuplicar<T extends CustoFixoBase>(
  origem: T[],
  destino: CustoFixoBase[],
): { novos: T[]; jaExistentes: number } {
  const recorrentes = origem.filter((c) => c.cost_type === 'recorrente')
  const noDestino = new Set(destino.map(chave))
  const novos = recorrentes.filter((custo) => !noDestino.has(chave(custo)))
  return { novos, jaExistentes: recorrentes.length - novos.length }
}
