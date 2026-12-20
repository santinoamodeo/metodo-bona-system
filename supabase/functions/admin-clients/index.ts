import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

const EMAIL_DOMAIN = 'users.metodobona.app'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function usernameToEmail(username: string) {
  return `${username.trim().toLowerCase()}@${EMAIL_DOMAIN}`
}

function adminClient() {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS')
  const secret = secretKeys ? JSON.parse(secretKeys).default : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return createClient(url, secret ?? '', { auth: { persistSession: false, autoRefreshToken: false } })
}

function userClient(req: Request) {
  const url = Deno.env.get('SUPABASE_URL') ?? ''
  const publishable = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
  const anon = publishable ? JSON.parse(publishable).default : Deno.env.get('SUPABASE_ANON_KEY')
  return createClient(url, anon ?? '', {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    auth: { persistSession: false, autoRefreshToken: false },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  try {
    const authHeader = req.headers.get('Authorization')
    if (!authHeader) return json({ error: 'Tenés que iniciar sesión' }, 401)

    const supabase = userClient(req)
    const token = authHeader.replace('Bearer ', '')
    const { data: userData, error: userError } = await supabase.auth.getUser(token)
    if (userError || !userData.user) return json({ error: 'Sesión inválida' }, 401)

    const { data: profile } = await supabase.from('profiles').select('role').eq('id', userData.user.id).maybeSingle()
    if (profile?.role !== 'trainer') return json({ error: 'Solo el Profe puede hacer esto' }, 403)

    const body = await req.json()
    const admin = adminClient()

    if (body.action === 'create') {
      const username = String(body.username || '').trim().toLowerCase()
      const displayName = String(body.display_name || '').trim()
      const password = String(body.password || '')
      if (!/^[a-z0-9._-]{3,40}$/.test(username)) return json({ error: 'El usuario solo puede tener letras, números, punto, guion o guion bajo' }, 400)
      if (displayName.length < 1) return json({ error: 'Falta el nombre' }, 400)
      if (password.length < 6) return json({ error: 'La contraseña tiene que tener al menos 6 caracteres' }, 400)

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email: usernameToEmail(username),
        password,
        email_confirm: true,
        user_metadata: { display_name: displayName },
      })
      if (createError || !created.user) return json({ error: createError?.message || 'No se pudo crear la cuenta' }, 400)

      const { error: profileError } = await admin.from('profiles').insert({
        id: created.user.id,
        username,
        display_name: displayName,
        role: 'client',
      })
      if (profileError) {
        await admin.auth.admin.deleteUser(created.user.id)
        return json({ error: profileError.message }, 400)
      }
      return json({ ok: true, id: created.user.id, username })
    }

    if (body.action === 'reset') {
      const clientId = String(body.client_id || '')
      const password = String(body.password || '')
      if (password.length < 6) return json({ error: 'La contraseña tiene que tener al menos 6 caracteres' }, 400)
      const { data: client } = await admin.from('profiles').select('id, role').eq('id', clientId).maybeSingle()
      if (!client || client.role !== 'client') return json({ error: 'Cliente no encontrado' }, 404)
      const { error: updateError } = await admin.auth.admin.updateUserById(clientId, { password })
      if (updateError) return json({ error: updateError.message }, 400)
      return json({ ok: true })
    }

    return json({ error: 'Acción desconocida' }, 400)
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Error interno' }, 500)
  }
})
