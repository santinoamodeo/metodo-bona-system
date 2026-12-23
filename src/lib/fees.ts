import { supabase } from './supabase'
import type { Profile } from './types'

export const FEE_AMOUNT = 40000

export function todayMendoza() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Argentina/Mendoza' })
}

export function money(amount: number) {
  return amount.toLocaleString('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 })
}

export function formatFeeDate(iso: string) {
  const [year, month, day] = iso.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('es-AR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function periodLabel(iso: string) {
  const [year, month] = iso.split('-').map(Number)
  const label = new Date(year, month - 1, 1).toLocaleDateString('es-AR', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

export function addMonth(iso: string) {
  const [year, month, day] = iso.split('-').map(Number)
  const nextMonth = month === 12 ? 1 : month + 1
  const nextYear = month === 12 ? year + 1 : year
  const lastDay = new Date(nextYear, nextMonth, 0).getDate()
  const nextDay = Math.min(day, lastDay)
  return `${nextYear}-${String(nextMonth).padStart(2, '0')}-${String(nextDay).padStart(2, '0')}`
}

export function feeIsDue(dueOn: string | null | undefined, today = todayMendoza()) {
  return Boolean(dueOn && dueOn <= today)
}

export function feeIsOverdue(dueOn: string | null | undefined, today = todayMendoza()) {
  return Boolean(dueOn && dueOn < today)
}

export async function markFeePaid(client: Pick<Profile, 'id' | 'fee_due_on'>) {
  if (!supabase) return 'Falta configurar Supabase'
  if (!client.fee_due_on) return 'Este cliente no tiene fecha de cuota'
  const dueOn = client.fee_due_on
  const { data: existing, error: lookupError } = await supabase
    .from('payments')
    .select('id')
    .eq('client_id', client.id)
    .eq('due_on', dueOn)
    .not('paid_on', 'is', null)
    .limit(1)
  if (lookupError) return lookupError.message
  if (!existing?.length) {
    const { error: insertError } = await supabase.from('payments').insert({
      client_id: client.id,
      amount: FEE_AMOUNT,
      period_label: periodLabel(dueOn),
      due_on: dueOn,
      paid_on: todayMendoza(),
    })
    if (insertError) return insertError.message
  }
  const { error: updateError } = await supabase
    .from('profiles')
    .update({ fee_due_on: addMonth(dueOn) })
    .eq('id', client.id)
  return updateError?.message ?? null
}
