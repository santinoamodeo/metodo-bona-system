import { useState } from 'react'
import { phraseForThisOpen } from '../lib/phrases'

export function Phrase() {
  const [phrase] = useState(phraseForThisOpen)
  return <p className="phrase">{phrase}</p>
}
