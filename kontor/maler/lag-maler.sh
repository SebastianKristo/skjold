#!/usr/bin/env bash
# Lager de tomme malene (Dokument, Regneark, Presentasjon) på nytt med redigeringsmotoren, og skriver
# drive/server/src/kontor/maler.ts. Motoren må kjøre (f.eks. docker compose -f kontor/docker-compose.yml up -d).
#   kontor/maler/lag-maler.sh [http://127.0.0.1:9980]
set -euo pipefail
MOTOR="${1:-http://127.0.0.1:9980}"
HER="$(cd "$(dirname "$0")" && pwd)"
UT="$HER/../../drive/server/src/kontor/maler.ts"
T="$(mktemp -d)"
trap 'rm -rf "$T"' EXIT
: > "$T/tom.txt"
printf '\n' > "$T/tom.csv"
curl -fsS -F "data=@$T/tom.txt" -F lang=nb-NO "$MOTOR/cool/convert-to/docx" -o "$T/tom.docx"
curl -fsS -F "data=@$T/tom.csv" -F lang=nb-NO "$MOTOR/cool/convert-to/xlsx" -o "$T/tom.xlsx"
curl -fsS -F "data=@$HER/tom.fodp" -F lang=nb-NO "$MOTOR/cool/convert-to/pptx" -o "$T/tom.pptx"
node - "$T" "$UT" <<'JS'
const fs = require('fs');
const [dir, ut] = process.argv.slice(2);
const b = (f) => fs.readFileSync(`${dir}/${f}`).toString('base64').match(/.{1,120}/g).map((l) => `      '${l}'`).join(' +\n');
const del = (slag, ext, navn) => `  ${slag}: {\n    ext: '${ext}',\n    navn: '${navn}',\n    base64:\n${b(`tom.${ext}`)},\n  },\n`;
fs.writeFileSync(ut, `// Tomme maler for «Ny → Dokument / Regneark / Presentasjon». Laget av redigeringsmotoren selv (LibreOffice i
// Collabora Online, /cool/convert-to, språk nb-NO), så de åpnes uten advarsler i Microsoft Office, LibreOffice og
// Skjold Kontor. Lag dem på nytt med kontor/maler/lag-maler.sh (ikke rediger for hånd).

export type Slag = 'dokument' | 'regneark' | 'presentasjon';

export const MALER: Record<Slag, { ext: string; navn: string; base64: string }> = {
${del('dokument', 'docx', 'Dokument uten navn')}${del('regneark', 'xlsx', 'Regneark uten navn')}${del('presentasjon', 'pptx', 'Presentasjon uten navn')}};

export const malBytes = (slag: Slag): Buffer => Buffer.from(MALER[slag].base64, 'base64');
`);
console.log('Skrev ' + ut);
JS
