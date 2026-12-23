export const BORG = [
  { value: 0, label: 'Reposo' },
  { value: 1, label: 'Muy, muy ligero' },
  { value: 2, label: 'Muy ligero' },
  { value: 3, label: 'Ligero' },
  { value: 4, label: 'Algo pesado' },
  { value: 5, label: 'Pesado' },
  { value: 6, label: 'Más pesado' },
  { value: 7, label: 'Muy pesado' },
  { value: 8, label: 'Muy, muy pesado' },
  { value: 9, label: 'Máximo' },
  { value: 10, label: 'Extremo' },
] as const

export function borgLabel(value: number | null | undefined) {
  if (value === null || value === undefined) return null
  const item = BORG.find((entry) => entry.value === value)
  return item ? `Borg ${item.value} · ${item.label}` : `Borg ${value}`
}
