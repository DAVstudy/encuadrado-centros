import { useState } from 'react'
import elenaImage from '../../assets/elena-demo.jpg'
import mateoImage from '../../assets/mateo-demo.jpg'
import inesImage from '../../assets/ines-demo.jpg'

const portraits: Record<number, string> = { 1: elenaImage, 2: mateoImage, 3: inesImage }

export function ProfessionalAvatar({ id, name, className }: {
  id?: number | null
  name: string
  className: string
}) {
  const [failed, setFailed] = useState(false)
  const words = name.trim().split(/\s+/)
  const initials = [words[0], ...(words.length > 1 ? [words.at(-1)!] : [])]
    .map(word => Array.from(word)[0] ?? '').join('').toLocaleUpperCase('es')
  const portrait = id === undefined || id === null ? undefined : portraits[id]

  return <span className={className} aria-hidden="true">
    {initials}
    {portrait && !failed && <img src={portrait} alt="" width="80" height="80"
      loading="lazy" onError={() => setFailed(true)} />}
  </span>
}
