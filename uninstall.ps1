# UH Reference Checker - Uninstaller
#
# Removes:
#   - The Trusted Catalog registry entry under HKCU\Software\Microsoft\Office\*\WEF\TrustedCatalogs
#   - The SMB share
#   - The local manifest folder
#
# Does NOT remove the add-in from Word's My Add-ins list - you remove that
# from inside Word: Insert > Add-ins > My Add-ins > right-click > Remove.

$ErrorActionPreference = 'Continue'

$ShareName = 'UHReferenceCheckerAddin'
$Folder    = Join-Path $env:LOCALAPPDATA 'UHReferenceCheckerAddin'
$UncPath   = "\\$env:COMPUTERNAME\$ShareName"

Write-Host ""
Write-Host "  UH Reference Checker - Uninstaller" -ForegroundColor Cyan
Write-Host "  ====================================" -ForegroundColor Cyan
Write-Host ""

$principal = New-Object Security.Principal.WindowsPrincipal([Security.Principal.WindowsIdentity]::GetCurrent())
if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Host "  Must run as Administrator." -ForegroundColor Red
    Read-Host "  Press Enter to close"
    exit 1
}

# Registry cleanup
foreach ($ver in @('16.0','15.0')) {
    $catalogRoot = "HKCU:\Software\Microsoft\Office\$ver\WEF\TrustedCatalogs"
    if (-not (Test-Path $catalogRoot)) { continue }
    Get-ChildItem $catalogRoot | ForEach-Object {
        $url = (Get-ItemProperty -Path $_.PSPath -Name Url -ErrorAction SilentlyContinue).Url
        if ($url -eq $UncPath) {
            Remove-Item -Path $_.PSPath -Recurse -Force
            Write-Host "  Removed catalog entry under Office $ver." -ForegroundColor Green
        }
    }
}

# Share cleanup
if (Get-SmbShare -Name $ShareName -ErrorAction SilentlyContinue) {
    Remove-SmbShare -Name $ShareName -Force
    Write-Host "  Removed SMB share '$ShareName'." -ForegroundColor Green
}

# Folder cleanup
if (Test-Path $Folder) {
    Remove-Item -Path $Folder -Recurse -Force
    Write-Host "  Removed folder $Folder." -ForegroundColor Green
}

Write-Host ""
Write-Host "  Uninstall complete." -ForegroundColor Green
Write-Host "  (To remove the add-in from Word's My Add-ins list, open Word ->"
Write-Host "   Insert -> Add-ins -> My Add-ins -> right-click the add-in -> Remove.)"
Write-Host ""
Read-Host "  Press Enter to close"
