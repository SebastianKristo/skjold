// Skjold Huske · innstillingene lagres på enheten, i egen fil ved siden av planen.
import { File, Paths } from 'expo-file-system'
import { standardValg, tolkValg, type Valg } from './plan'

const fil = () => new File(Paths.document, 'innstillinger.json')
export function lesValg(): Valg {
  try {
    const f = fil()
    return f.exists ? tolkValg(JSON.parse(f.textSync())) : standardValg
  } catch {
    return standardValg
  }
}
export function lagreValg(v: Valg) {
  try {
    fil().writeSync(JSON.stringify(v))
    return true
  } catch {
    return false
  }
}
