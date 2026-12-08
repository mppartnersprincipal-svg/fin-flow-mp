import type { Periodo } from './contratos'

const FIRST_YEAR = 2024

/** Anos do seletor: do primeiro ano com dados até o ano que vem. */
export function getAvailableYears(now: Date = new Date()): number[] {
  const lastYear = now.getFullYear() + 1
  return Array.from({ length: lastYear - FIRST_YEAR + 1 }, (_, i) => FIRST_YEAR + i)
}

/** Mês e ano atuais, usados quando a URL não informa o período. */
export function getCurrentPeriod(now: Date = new Date()): Periodo {
  return { year: now.getFullYear(), month: now.getMonth() + 1 }
}
