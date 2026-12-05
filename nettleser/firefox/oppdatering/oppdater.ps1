# Skjold Bifrost: bytter ut programmappen med en ny versjon (Windows). Kjøres av skjold.cfg, ikke for hånd.
#
#   oppdater.ps1 -Steg Forbered -Arkiv <zip> -Gammel <mappe> -Ny <mappe>
#   oppdater.ps1 -Steg Bytt -Prosess <pid> -Gammel <mappe> -Ny <mappe>
#   -Logg <fil>: feilmeldingen skrives også hit, så nettleseren kan vise den.
#
# «Forbered» kjøres mens nettleseren er åpen: pakker ut zip-en ved siden av den gamle mappen og sjekker den.
# Feiler noe, ryddes den nye bort, og den gamle står urørt. Nettleseren viser feilen.
# «Bytt» kjøres løsrevet: venter til nettleseren har avsluttet, bytter mappene og starter den nye.
# Feiler byttet, legges den gamle tilbake.
# Profilen ligger i %APPDATA% (Profile= i application.ini) og røres ikke. Ny versjon må ha samme Profile=.
param(
  [Parameter(Mandatory = $true)][ValidateSet('Forbered', 'Bytt')][string]$Steg,
  [string]$Arkiv,
  [int]$Prosess,
  [Parameter(Mandatory = $true)][string]$Gammel,
  [Parameter(Mandatory = $true)][string]$Ny,
  [string]$Logg
)
$ErrorActionPreference = 'Stop'

function Profil([string]$ini) {
  if (-not (Test-Path -LiteralPath $ini)) { return '' }
  $linje = Get-Content -LiteralPath $ini | Where-Object { $_ -like 'Profile=*' } | Select-Object -First 1
  if ($linje) { return $linje.Substring(8).Trim() } else { return '' }
}

function Forbered {
  if (-not (Test-Path -LiteralPath $Arkiv)) { throw "Finner ikke $Arkiv" }
  $tmp = "$Ny.utpakking"
  foreach ($m in @($Ny, $tmp)) { if (Test-Path -LiteralPath $m) { Remove-Item -LiteralPath $m -Recurse -Force } }
  try {
    Expand-Archive -LiteralPath $Arkiv -DestinationPath $tmp -Force
    $innhold = Get-ChildItem -LiteralPath $tmp -Directory | Select-Object -First 1
    if (-not $innhold -or -not (Test-Path -LiteralPath (Join-Path $innhold.FullName 'firefox\firefox.exe'))) {
      throw 'Arkivet har ikke firefox\firefox.exe'
    }
    Move-Item -LiteralPath $innhold.FullName -Destination $Ny
    $nyProfil = Profil (Join-Path $Ny 'firefox\application.ini')
    $gammelProfil = Profil (Join-Path $Gammel 'firefox\application.ini')
    if (-not $nyProfil) { throw 'Den nye versjonen har ingen egen profilmappe (Profile=)' }
    if ($gammelProfil -and $gammelProfil -ne $nyProfil) {
      throw "Den nye versjonen bruker en annen profilmappe ($nyProfil, ikke $gammelProfil)"
    }
  } catch {
    if (Test-Path -LiteralPath $Ny) { Remove-Item -LiteralPath $Ny -Recurse -Force -ErrorAction SilentlyContinue }
    throw
  } finally {
    if (Test-Path -LiteralPath $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }
  }
}

function Bytt {
  if (-not (Test-Path -LiteralPath $Ny)) { throw "Finner ikke den nye versjonen ($Ny)" }
  # Vent til nettleseren har avsluttet (høyst ett døgn).
  try { Wait-Process -Id $Prosess -Timeout 86400 -ErrorAction Stop } catch [Microsoft.PowerShell.Commands.ProcessCommandException] { }
  $reserve = "$Gammel.gammel"
  if (Test-Path -LiteralPath $reserve) { Remove-Item -LiteralPath $reserve -Recurse -Force }
  # Filene kan være låst en liten stund etter avslutning. Prøv i opptil 30 sekunder.
  $flyttet = $false
  for ($i = 0; $i -lt 30 -and -not $flyttet; $i++) {
    try { Move-Item -LiteralPath $Gammel -Destination $reserve; $flyttet = $true } catch { Start-Sleep -Seconds 1 }
  }
  if (-not $flyttet) {
    Remove-Item -LiteralPath $Ny -Recurse -Force -ErrorAction SilentlyContinue
    throw 'Kunne ikke flytte den gamle versjonen'
  }
  try {
    Move-Item -LiteralPath $Ny -Destination $Gammel
  } catch {
    Move-Item -LiteralPath $reserve -Destination $Gammel
    Remove-Item -LiteralPath $Ny -Recurse -Force -ErrorAction SilentlyContinue
    throw 'Kunne ikke legge inn den nye versjonen. Den gamle er lagt tilbake.'
  }
  Remove-Item -LiteralPath $reserve -Recurse -Force -ErrorAction SilentlyContinue
  Start-Process -FilePath (Join-Path $Gammel 'firefox\firefox.exe')
}

try {
  if ($Steg -eq 'Forbered') { Forbered } else { Bytt }
  exit 0
} catch {
  $melding = "Feil: $($_.Exception.Message)"
  [Console]::Error.WriteLine($melding)
  if ($Logg) { Set-Content -LiteralPath $Logg -Value $melding -Encoding UTF8 }
  exit 1
}
