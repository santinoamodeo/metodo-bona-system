export function dayLabel(day: { day_number: number; title?: string | null }) {
  return day.title ? `Día ${day.day_number} · ${day.title}` : `Día ${day.day_number}`
}
