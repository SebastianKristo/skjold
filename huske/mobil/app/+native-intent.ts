// WebBrowser handles the OAuth response. Don't copy its parameters into navigation.
export function redirectSystemPath({ path }: { path: string }) {
  return /^(huske:\/\/\/?)?\/?auth(?:[/?#]|$)/i.test(path) ? '/kalender' : path
}
