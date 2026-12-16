param([switch]$ShareOnly)
$ErrorActionPreference = 'Stop'
$signingDir = Join-Path $env:LOCALAPPDATA 'ShiguangBuild\share-local-signing'
New-Item -Path $signingDir -ItemType Directory -Force | Out-Null
$protectedFile = Join-Path $signingDir 'signing.dpapi'
if (!(Test-Path -LiteralPath $protectedFile)) {
    if (Test-Path -LiteralPath (Join-Path $signingDir 'shiguang.p12')) {
        throw 'Restore the signing data for this build before updating the APK.'
    }
    $bytes = New-Object byte[] 32
    $rng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    $rng.GetBytes($bytes)
    $rng.Dispose()
    $protected = ConvertTo-SecureString -String ([Convert]::ToBase64String($bytes)) -AsPlainText -Force
    ConvertFrom-SecureString -SecureString $protected | Set-Content -LiteralPath $protectedFile -Encoding ascii
}
$signingData = Get-Content -LiteralPath $protectedFile | ConvertTo-SecureString
try {
    $env:SHIGUANG_SIGNING = [System.Net.NetworkCredential]::new('', $signingData).Password
    python -X utf8 (Join-Path $PSScriptRoot 'build.py')
    if ($LASTEXITCODE -ne 0) { throw 'APK build failed.' }
} finally {
    Remove-Item Env:SHIGUANG_SIGNING -ErrorAction SilentlyContinue
}
