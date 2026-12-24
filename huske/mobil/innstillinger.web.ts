// Nettforhåndsvisningen lagrer innstillingene i nettleseren.
import { standardValg, tolkValg, type Valg } from './plan'

export function lesValg(): Valg {
  try {
    return tolkValg(JSON.parse(localStorage.getItem('huske-innstillinger') || 'null'))
  } catch {
    return standardValg
  }
}
export function lagreValg(v: Valg) {
  try {
    localStorage.setItem('huske-innstillinger', JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
