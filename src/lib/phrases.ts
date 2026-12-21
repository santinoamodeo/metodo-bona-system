const PHRASES = [
  'Hoy alcanza con hacerlo bien.',
  'Una serie más ya cuenta.',
  'El descanso también es parte del trabajo.',
  'Constancia antes que apuro.',
  'Entrená con atención, no con prisa.',
  'Lo de hoy suma para la próxima sesión.',
  'Buen movimiento, después la carga.',
  'Aparecer ya es la mitad.',
]

export function phraseForThisOpen() {
  const index = Math.floor(Math.random() * PHRASES.length)
  return PHRASES[index]
}
