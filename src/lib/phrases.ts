const PHRASES = [
  'Una serie bien hecha.',
  'Técnica primero.',
  'Respirá y seguí.',
  'El descanso también cuenta.',
  'Constancia.',
  'Atención en cada repetición.',
  'Sin apuro.',
  'Terminá lo que empezaste.',
]

export function phraseForThisOpen() {
  const index = Math.floor(Math.random() * PHRASES.length)
  return PHRASES[index]
}
