import { supabase } from './supabase'

/** `fetch` para as rotas `/api/*` do próprio sistema, enviando o token do usuário logado. */
export async function fetchAutenticado(input: string, init: RequestInit = {}): Promise<Response> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  const headers = new Headers(init.headers)
  if (token) headers.set('Authorization', `Bearer ${token}`)
  return fetch(input, { ...init, headers })
}

/** Baixa um arquivo de uma rota protegida (um link comum não envia o token). */
export async function baixarArquivoAutenticado(url: string, nomePadrao: string): Promise<void> {
  const response = await fetchAutenticado(url)
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.error || 'Não foi possível gerar o arquivo.')
  }
  const disposition = response.headers.get('content-disposition') ?? ''
  const nome = /filename="?([^";]+)"?/.exec(disposition)?.[1] ?? nomePadrao
  const objectUrl = URL.createObjectURL(await response.blob())
  const link = document.createElement('a')
  link.href = objectUrl
  link.download = nome
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(objectUrl)
}
