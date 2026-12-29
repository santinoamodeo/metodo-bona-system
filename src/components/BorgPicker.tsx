import { BORG } from '../lib/borg'

export function BorgPicker({
  value,
  onChange,
  name,
}: {
  value: string
  onChange: (value: string) => void
  name: string
}) {
  const selected = BORG.find((item) => String(item.value) === value)
  return (
    <div className="borg-picker">
      <span className="borg-label">Borg {selected ? `· ${selected.value} ${selected.label}` : ''}</span>
      <div className="borg-row" role="group" aria-label={name}>
        {BORG.map((item) => (
          <button
            key={item.value}
            className={value === String(item.value) ? 'borg-chip on' : 'borg-chip'}
            type="button"
            onClick={() => onChange(value === String(item.value) ? '' : String(item.value))}
          >
            {item.value}
          </button>
        ))}
      </div>
    </div>
  )
}
