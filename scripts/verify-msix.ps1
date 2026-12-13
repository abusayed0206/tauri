param([Parameter(Mandatory)][string]$Path)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$app = Get-Content "$PSScriptRoot/../src-tauri/tauri.conf.json" -Raw | ConvertFrom-Json
$bundle = Get-Content "$PSScriptRoot/../src-tauri/gen/windows/bundle.config.json" -Raw | ConvertFrom-Json
$archive = [IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Path).Path)
try {
    $package = $archive
    if ($Path -like '*.msixbundle') {
        $entries = @($archive.Entries | Where-Object Name -Like '*.msix')
        if ($entries.Count -ne 1) { throw 'Expected one x64 MSIX in the release bundle.' }
        $nested = [IO.Compression.ZipArchive]::new($entries[0].Open())
        $package = $nested
    }
    $xml = [xml]::new()
    $xml.Load($package.GetEntry('AppxManifest.xml').Open())
    $identity = $xml.Package.Identity
    $properties = $xml.Package.Properties
    if ($identity.Name -cne $app.identifier -or
        $identity.Publisher -cne $bundle.publisher -or
        $identity.Version -cne "$($app.version).0" -or
        $identity.ProcessorArchitecture -ne 'x64' -or
        $properties.DisplayName -cne $app.productName -or
        $properties.PublisherDisplayName -cne $bundle.publisherDisplayName) {
        throw 'Packaged identity differs from the configured x64 release.'
    }
    $exe = $xml.Package.Applications.Application.Executable
    if (!$exe -or !$package.GetEntry($exe)) { throw "Missing application executable: $exe" }
    Write-Output "Verified $($identity.Name) $($identity.Version) x64 ($exe)"
} finally {
    if ($nested) { $nested.Dispose() }
    $archive.Dispose()
}
