# Factory Dashboard - installateur Windows (sans dependance)
# Version pack 26/12/2026 : sans onglet Scrap, theme Astryx atelier
# Lancement en arriere-plan : aucune fenetre Node dans la barre des taches
$ErrorActionPreference = 'Stop'
$src = Join-Path (Split-Path $PSScriptRoot -Parent) 'app'
$dest = Join-Path $env:LOCALAPPDATA 'Factory-Dashboard'

Write-Host "Installation de Factory Dashboard dans $dest ..."
New-Item -ItemType Directory -Force -Path $dest | Out-Null
# Arret VERIFIE de toute ancienne instance : pid, ligne de commande, ET port 4400
# (cause de "l'ancienne version reste" : un ancien serveur lance depuis un autre
#  dossier gardait le port 4400, le raccourci ouvrait donc l'ancien serveur)
$version = '2.2'
function Test-Port4400 {
  try {
    $c = New-Object Net.Sockets.TcpClient
    $r = $c.BeginConnect('127.0.0.1', 4400, $null, $null)
    $ok = $r.AsyncWaitHandle.WaitOne(300)
    if ($ok) { $c.EndConnect($r) }
    $c.Close(); return $ok
  } catch { return $false }
}
$pidFile = Join-Path $dest 'serveur.pid'
if (Test-Path $pidFile) {
  try { Stop-Process -Id ([int](Get-Content $pidFile -Raw)) -Force -ErrorAction SilentlyContinue } catch {}
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}
try {
  $old = Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*server.js*' -and ($_.CommandLine -like "*$dest*" -or $_.CommandLine -like '*Factory-Dashboard*' -or $_.CommandLine -like '*ProductionDashboard*' -or $_.CommandLine -like '*factory-dashboard*') }
  foreach ($o in $old) {
    Stop-Process -Id $o.ProcessId -Force -ErrorAction SilentlyContinue
    Write-Host "Ancienne instance arretee (PID $($o.ProcessId))."
  }
} catch {}
# Tout Node qui ecoute encore sur 4400 = ancien serveur, quel que soit son dossier
for ($i = 0; $i -lt 25 -and (Test-Port4400); $i++) {
  try {
    $conn = Get-NetTCPConnection -LocalPort 4400 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($conn) {
      $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
      if ($proc -and $proc.ProcessName -eq 'node') {
        Write-Host "Ancien serveur sur le port 4400 arrete (PID $($conn.OwningProcess))."
        Stop-Process -Id $conn.OwningProcess -Force -ErrorAction SilentlyContinue
      } elseif ($proc) {
        Write-Host "ATTENTION : le port 4400 est occupe par $($proc.ProcessName) (pas Node). Fermez-le puis relancez." -ForegroundColor Yellow
        break
      }
    }
  } catch {}
  Start-Sleep -Milliseconds 200
}
if (Test-Port4400) { Write-Host "ATTENTION : port 4400 toujours occupe apres arret." -ForegroundColor Yellow }
else { Write-Host "Port 4400 libere : aucune ancienne version active." }

foreach ($f in @('server.js','index.html','manifest.webmanifest','sw.js','LISEZ-MOI.txt')) {
  Copy-Item (Join-Path $src $f) (Join-Path $dest $f) -Force
}
# Remplacement GARANTI : empreinte source = destination, sinon erreur claire
foreach ($f in @('server.js','index.html','sw.js')) {
  $hSrc = (Get-FileHash (Join-Path $src $f) -Algorithm SHA256).Hash
  $hDst = (Get-FileHash (Join-Path $dest $f) -Algorithm SHA256).Hash
  if ($hSrc -ne $hDst) { throw "Remplacement echoue pour $f : fermez l'application puis relancez l'installateur." }
}
Set-Content -Path (Join-Path $dest 'version.txt') -Value $version -Encoding ASCII
Write-Host "Fichiers v$version copies et verifies (empreinte SHA256)."
$iconsDest = Join-Path $dest 'icons'
New-Item -ItemType Directory -Force -Path $iconsDest | Out-Null
Copy-Item (Join-Path $src 'icons\*') $iconsDest -Force
# Ne jamais ecraser les donnees existantes
$dataDir = Join-Path $dest 'data'
if (-not (Test-Path $dataDir)) { New-Item -ItemType Directory -Force -Path $dataDir | Out-Null }
# Base de depart (compte admin) seulement si aucune base existante
$seedDb = Join-Path $src 'data\production.sqlite'
$destDb = Join-Path $dataDir 'production.sqlite'
if ((Test-Path $seedDb) -and (-not (Test-Path $destDb))) { Copy-Item $seedDb $destDb }

# Verification Node.js
$node = Get-Command node -ErrorAction SilentlyContinue
if (-not $node) {
  Write-Host "Node.js introuvable. Installez Node.js LTS depuis https://nodejs.org puis relancez cet installateur." -ForegroundColor Yellow
} else {
  Write-Host ("Node.js detecte : " + (& node --version))
}

# Regle pare-feu (reseau prive, port 4400) - necessite parfois les droits admin
try {
  if (-not (Get-NetFirewallRule -DisplayName 'Factory Dashboard 4400' -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName 'Factory Dashboard 4400' -Direction Inbound -Protocol TCP `
      -LocalPort 4400 -Action Allow -Profile Private | Out-Null
    Write-Host "Regle pare-feu ajoutee (port 4400, reseau prive)."
  }
} catch { Write-Host "Pare-feu : regle non ajoutee (droits insuffisants). L'application reste accessible en local." -ForegroundColor Yellow }

# Lanceurs caches : aucune fenetre Node dans la barre des taches
Set-Content -Path (Join-Path $dest 'demarrer.ps1') -Encoding UTF8 -Value @'
param([switch]$SansNavigateur)
# Factory Dashboard - demarrage du serveur SANS fenetre console (arriere-plan)
$ErrorActionPreference = 'SilentlyContinue'
$dest = $PSScriptRoot
$port = 4400
$url = "http://localhost:$port/"
function Test-Port {
  try {
    $c = New-Object Net.Sockets.TcpClient
    $r = $c.BeginConnect('127.0.0.1', $port, $null, $null)
    $ok = $r.AsyncWaitHandle.WaitOne(300)
    if ($ok) { $c.EndConnect($r) }
    $c.Close()
    return $ok
  } catch { return $false }
}
$versionAttendue = '2.2'
if (Test-Port) {
  $sante = $null
  try { $sante = Invoke-RestMethod -Uri "http://localhost:$port/api/health" -TimeoutSec 2 } catch {}
  if (-not $sante -or $sante.version -ne $versionAttendue) {
    # Ancien serveur sur le port : on l'arrete, on demarre la version installee
    try {
      $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
      if ($conn) {
        $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
        if ($proc -and $proc.ProcessName -eq 'node') { Stop-Process -Id $conn.OwningProcess -Force }
      }
    } catch {}
    for ($i = 0; $i -lt 25 -and (Test-Port); $i++) { Start-Sleep -Milliseconds 200 }
  }
}
if (-not (Test-Port)) {
  $node = (Get-Command node -ErrorAction SilentlyContinue).Source
  if (-not $node) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show("Node.js introuvable. Installez Node.js LTS depuis https://nodejs.org puis relancez le raccourci.", "Factory Dashboard")
    exit 1
  }
  $p = Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $dest 'server.js') + '"') `
    -WorkingDirectory $dest -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput (Join-Path $dest 'serveur.log') `
    -RedirectStandardError (Join-Path $dest 'serveur-erreurs.log')
  Set-Content -Path (Join-Path $dest 'serveur.pid') -Value $p.Id -Encoding ASCII
  for ($i = 0; $i -lt 50 -and -not (Test-Port); $i++) { Start-Sleep -Milliseconds 200 }
}
if (-not $SansNavigateur) { Start-Process ($url + "?v=" + $versionAttendue) }
'@
Set-Content -Path (Join-Path $dest 'arreter.ps1') -Encoding UTF8 -Value @'
# Factory Dashboard - arret propre du serveur en arriere-plan
$ErrorActionPreference = 'SilentlyContinue'
$dest = $PSScriptRoot
$port = 4400
$arrete = $false
$pidFile = Join-Path $dest 'serveur.pid'
if (Test-Path $pidFile) {
  $srvPid = [int](Get-Content $pidFile -Raw)
  $proc = Get-Process -Id $srvPid -ErrorAction SilentlyContinue
  if ($proc -and $proc.ProcessName -eq 'node') {
    Stop-Process -Id $srvPid -Force
    $arrete = $true
  }
  Remove-Item $pidFile -Force -ErrorAction SilentlyContinue
}
if (-not $arrete) {
  # Repli : processus Node qui ecoute sur le port de l'application
  $conn = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($conn) {
    $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') {
      Stop-Process -Id $conn.OwningProcess -Force
      $arrete = $true
    }
  }
}
Add-Type -AssemblyName System.Windows.Forms
if ($arrete) {
  [void][System.Windows.Forms.MessageBox]::Show("Le serveur Factory Dashboard est arrete.", "Factory Dashboard")
} else {
  [void][System.Windows.Forms.MessageBox]::Show("Le serveur Factory Dashboard ne tournait pas (rien a arreter).", "Factory Dashboard")
}
'@
Set-Content -Path (Join-Path $dest 'demarrer.vbs') -Encoding ASCII -Value @'
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\demarrer.ps1""", 0, False
'@
Set-Content -Path (Join-Path $dest 'demarrer-silencieux.vbs') -Encoding ASCII -Value @'
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\demarrer.ps1"" -SansNavigateur", 0, False
'@
Set-Content -Path (Join-Path $dest 'arreter.vbs') -Encoding ASCII -Value @'
Dim sh, fso, dir
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Run "powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & dir & "\arreter.ps1""", 0, False
'@

# Raccourcis Bureau + menu Demarrer (via wscript : aucune fenetre console)
$w = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
$links = @(
  @{ Path = (Join-Path $desktop 'Factory Dashboard.lnk');           Target = 'wscript.exe'; Args = '"' + $dest + '\demarrer.vbs"'; Desc = 'Factory Dashboard - demarrer le serveur (arriere-plan) et ouvrir le navigateur' },
  @{ Path = (Join-Path $startMenu 'Factory Dashboard.lnk');         Target = 'wscript.exe'; Args = '"' + $dest + '\demarrer.vbs"'; Desc = 'Factory Dashboard - demarrer le serveur (arriere-plan) et ouvrir le navigateur' },
  @{ Path = (Join-Path $desktop 'Factory Dashboard - Arreter.lnk'); Target = 'wscript.exe'; Args = '"' + $dest + '\arreter.vbs"';  Desc = 'Arreter le serveur Factory Dashboard' },
  @{ Path = (Join-Path $startMenu 'Factory Dashboard - Arreter.lnk'); Target = 'wscript.exe'; Args = '"' + $dest + '\arreter.vbs"'; Desc = 'Arreter le serveur Factory Dashboard' }
)
foreach ($l in $links) {
  try {
    $s = $w.CreateShortcut($l.Path)
    $s.TargetPath = $l.Target
    $s.Arguments = $l.Args
    $s.WorkingDirectory = $dest
    $s.Description = $l.Desc
    $s.Save()
  } catch {}
}

# Demarrage automatique avec Windows (optionnel, sans ouvrir le navigateur)
$startupLnk = Join-Path ([Environment]::GetFolderPath('Startup')) 'Factory Dashboard.lnk'
$rep = Read-Host "Demarrer Factory Dashboard automatiquement avec Windows, en arriere-plan et sans ouvrir le navigateur ? (O/N)"
if ($rep -match '^[oOyY]') {
  try {
    $s = $w.CreateShortcut($startupLnk)
    $s.TargetPath = 'wscript.exe'
    $s.Arguments = '"' + $dest + '\demarrer-silencieux.vbs"'
    $s.WorkingDirectory = $dest
    $s.Description = 'Factory Dashboard - demarrage automatique (arriere-plan)'
    $s.Save()
    Write-Host "Demarrage automatique active. Pour le retirer : relancez cet installateur et repondez N, ou supprimez le raccourci dans le dossier Demarrage (Win+R puis shell:startup)."
  } catch {}
} else {
  if (Test-Path $startupLnk) { Remove-Item $startupLnk -Force; Write-Host "Demarrage automatique retire." }
}

Write-Host ""
# Demarrage + verification de la version REELLEMENT servie sur le port 4400
if ($node) {
  & powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File (Join-Path $dest 'demarrer.ps1') -SansNavigateur
  $sante = $null
  for ($i = 0; $i -lt 25 -and -not $sante; $i++) {
    try { $sante = Invoke-RestMethod -Uri 'http://localhost:4400/api/health' -TimeoutSec 2 } catch { Start-Sleep -Milliseconds 300 }
  }
  if ($sante -and $sante.version -eq $version) {
    Write-Host "VERIFIE : Factory Dashboard v$version repond sur http://localhost:4400/ (badge v$version dans la barre laterale)." -ForegroundColor Green
    Start-Process "http://localhost:4400/?v=$version"
  } else {
    Write-Host "ATTENTION : verification version impossible. Ouvrez http://localhost:4400/?v=$version et verifiez le badge v$version." -ForegroundColor Yellow
  }
}
Write-Host "Installation terminee - version $version." -ForegroundColor Green
Write-Host "Lancez le raccourci 'Factory Dashboard' (Bureau) : le serveur demarre en arriere-plan,"
Write-Host "sans aucune fenetre Node, et le navigateur s'ouvre sur http://localhost:4400/"
Write-Host "Pour arreter le serveur : raccourci 'Factory Dashboard - Arreter' (Bureau)."
Write-Host "  utilisateur : admin    mot de passe : admin123"
Write-Host "Changez ce mot de passe immediatement dans la page Admin."
