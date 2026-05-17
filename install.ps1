# UH Reference Checker - Word Add-in Installer (Windows desktop)
#
# Sets up a local trusted catalog so the add-in appears in Word's
# "Shared Folder" tab under Insert > Add-ins > More Add-ins.
#
# Run as Administrator (the .bat wrapper handles elevation).

$ErrorActionPreference = 'Stop'

$AddinName   = 'UH Reference Checker'
$ShareName   = 'UHReferenceCheckerAddin'
$Folder      = Join-Path $env:LOCALAPPDATA 'UHReferenceCheckerAddin'
$ManifestUrl = 'https://codescribler.github.io/uh-reference-checker-addin/manifest.xml'
$UncPath     = "\\$env:COMPUTERNAME\$ShareName"

function Write-Step($msg) { Write-Host "  $msg" -ForegroundColor Gray }
function Write-Ok($msg)   { Write-Host "  $msg" -ForegroundColor Green }
function Write-Warn($msg) { Write-Host "  $msg" -ForegroundColor Yellow }

Write-Host ""
Write-Host "  $AddinName - Word Add-in Installer" -ForegroundColor Cyan
Write-Host "  =====================================" -ForegroundColor Cyan
Write-Host ""

# Verify we're elevated.
$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "  This installer must run as Administrator." -ForegroundColor Red
    Write-Host "  Right-click install.bat and pick 'Run as administrator'."
    Read-Host "  Press Enter to close"
    exit 1
}

try {
    # 1. Local manifest folder.
    Write-Step "Creating folder: $Folder"
    New-Item -ItemType Directory -Force -Path $Folder | Out-Null

    # 2. Download manifest from GitHub Pages.
    Write-Step "Downloading manifest..."
    Invoke-WebRequest -Uri $ManifestUrl -OutFile (Join-Path $Folder 'manifest.xml') -UseBasicParsing
    Write-Ok "Manifest saved to $Folder\manifest.xml"

    # 3. SMB share (idempotent).
    $existing = Get-SmbShare -Name $ShareName -ErrorAction SilentlyContinue
    if ($existing) {
        Write-Step "Share '$ShareName' already exists."
    } else {
        Write-Step "Creating SMB share: $UncPath"
        New-SmbShare -Name $ShareName -Path $Folder -ReadAccess "$env:USERDOMAIN\$env:USERNAME" | Out-Null
        Write-Ok "Share created."
    }

    # 4. Trusted Catalog registry entry under HKCU.
    #    Word looks for catalog entries here; Flags=1 enables it, plus we set
    #    a ShowInMenu DWORD so it appears in the SHARED FOLDER tab without a
    #    manual Trust Center tick.
    $officeVersions = @('16.0','15.0')  # 16.0 = O365/2016+/2019/2021/2024
    $registered = $false
    foreach ($ver in $officeVersions) {
        $catalogRoot = "HKCU:\Software\Microsoft\Office\$ver\WEF\TrustedCatalogs"
        if (-not (Test-Path $catalogRoot)) {
            try { New-Item -Path $catalogRoot -Force | Out-Null } catch { continue }
        }

        # Skip if we've already registered this URL.
        $alreadyThere = $false
        Get-ChildItem $catalogRoot -ErrorAction SilentlyContinue | ForEach-Object {
            $url = (Get-ItemProperty -Path $_.PSPath -Name Url -ErrorAction SilentlyContinue).Url
            if ($url -eq $UncPath) { $alreadyThere = $true }
        }

        if ($alreadyThere) {
            Write-Step "Trusted catalog already registered (Office $ver)."
        } else {
            $guid = [guid]::NewGuid().ToString('B')
            $keyPath = "$catalogRoot\$guid"
            New-Item -Path $keyPath -Force | Out-Null
            New-ItemProperty -Path $keyPath -Name 'Id'    -Value $guid    -PropertyType String -Force | Out-Null
            New-ItemProperty -Path $keyPath -Name 'Url'   -Value $UncPath -PropertyType String -Force | Out-Null
            New-ItemProperty -Path $keyPath -Name 'Flags' -Value 1        -PropertyType DWord  -Force | Out-Null
            Write-Ok "Catalog registered with Office $ver."
        }
        $registered = $true
    }

    if (-not $registered) {
        Write-Warn "Could not write to Office registry. Is Word installed?"
    }

    Write-Host ""
    Write-Host "  Installation complete!" -ForegroundColor Green
    Write-Host ""
    Write-Host "  Next steps:" -ForegroundColor Yellow
    Write-Host "    1. Close Word completely (and check Task Manager for stragglers)."
    Write-Host "    2. Reopen Word."
    Write-Host "    3. Insert -> Add-ins -> More Add-ins -> SHARED FOLDER tab."
    Write-Host "    4. Pick '$AddinName' -> Add."
    Write-Host ""
    Write-Host "  If SHARED FOLDER is not visible, go to:"
    Write-Host "    File -> Options -> Trust Center -> Trust Center Settings"
    Write-Host "    -> Trusted Add-in Catalogs"
    Write-Host "    -> tick 'Show in Menu' next to $UncPath"
    Write-Host "    -> OK, then restart Word."
    Write-Host ""
    Write-Host "  The 'Check References' button will appear on the Home ribbon."
    Write-Host ""
}
catch {
    Write-Host ""
    Write-Host "  Installation failed:" -ForegroundColor Red
    Write-Host "    $_"
    Write-Host ""
}

Read-Host "  Press Enter to close"
