import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import type { SupabaseClient } from '@supabase/supabase-js'

interface Autenticado {
  ok: true
  /** Cliente do Supabase que age como o usuário logado (respeita as regras do banco). */
  supabase: SupabaseClient
}

interface NaoAutenticado {
  ok: false
  response: NextResponse
}

function negar(): NaoAutenticado {
  return {
    ok: false,
    response: NextResponse.json({ error: 'Faça login para continuar.' }, { status: 401 }),
  }
}

/**
 * Exige um usuário logado nas rotas de API. O navegador envia o token da sessão
 * em `Authorization: Bearer <token>` (ver `fetchAutenticado`); aqui o token é
 * validado no Supabase antes de qualquer consulta ao banco ou ao Asaas.
 */
export async function exigirUsuario(request: Request): Promise<Autenticado | NaoAutenticado> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const header = request.headers.get('authorization') ?? ''
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''

  if (!url || !anonKey || !token) return negar()

  const supabase = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data, error } = await supabase.auth.getUser(token)
  if (error || !data.user) return negar()

  return { ok: true, supabase }
}
