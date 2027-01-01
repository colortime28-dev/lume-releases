param([Parameter(Mandatory)][string]$Asar, [Parameter(Mandatory)][string]$OutDir)
$ErrorActionPreference = 'Stop'

function ConvertTo-SafeRel([string]$rel) {
    if ([string]::IsNullOrEmpty($rel)) { return '' }
    $parts = @()
    foreach ($p in ($rel -split '[\\/]')) {
        if ($p -eq '' -or $p -eq '.') { continue }
        if ($p -eq '..') { throw "Unsafe path in asar: $rel" }
        $parts += ($p -replace '[<>:"|?*]', '_')
    }
    return ($parts -join [IO.Path]::DirectorySeparatorChar)
}

$fs = [IO.File]::OpenRead($Asar)
try {
    $br = New-Object IO.BinaryReader($fs)
    $b0 = $br.ReadUInt32(); $headerPickleSize = $br.ReadUInt32()
    if ($b0 -ne 4) { throw "Unexpected asar header ($b0)" }
    $payloadSize = $br.ReadUInt32(); $strLen = $br.ReadUInt32()
    $jsonBytes = $br.ReadBytes([int]$strLen)
    $json = [Text.Encoding]::UTF8.GetString($jsonBytes)
    $baseOffset = 8 + $headerPickleSize

    $script:dirCount = 0; $script:fileCount = 0; $script:total = 0L
    $root = $json | ConvertFrom-Json

    $walk = $null
    $walk = {
        param($node, [string]$rel)
        $filesProp = $node.PSObject.Properties['files']
        if ($filesProp) {
            $dir = ConvertTo-SafeRel $rel
            $full = if ($dir) { Join-Path $OutDir $dir } else { $OutDir }
            [void][IO.Directory]::CreateDirectory($full)
            $script:dirCount++
            foreach ($prop in $filesProp.Value.PSObject.Properties) {
                $name = $prop.Name
                $childRel = if ($rel) { "$rel/$name" } else { $name }
                & $walk $prop.Value $childRel
            }
        } else {
            $relSafe = ConvertTo-SafeRel $rel
            $full = Join-Path $OutDir $relSafe
            [void][IO.Directory]::CreateDirectory((Split-Path -Parent $full))
            $size = [long]$node.size
            $off = [long]$node.offset
            $fs.Seek($baseOffset + $off, [IO.SeekOrigin]::Begin) | Out-Null
            $ofs = [IO.File]::Open($full, [IO.FileMode]::Create, [IO.FileAccess]::Write)
            try {
                $buf = New-Object byte[] (1MB)
                $left = $size
                while ($left -gt 0) {
                    $want = [int][Math]::Min($buf.Length, $left)
                    $n = $fs.Read($buf, 0, $want)
                    if ($n -le 0) { throw "Unexpected EOF extracting $rel" }
                    $ofs.Write($buf, 0, $n)
                    $left -= $n
                }
            } finally { $ofs.Close() }
            if ($node.PSObject.Properties['unpacked']) { Write-Warning "Marked unpacked: $rel" }
            $script:fileCount++; $script:total += $size
        }
    }
    & $walk $root ''
    "Extracted $($script:fileCount) files ($([math]::Round($script:total/1MB,2)) MB) into $OutDir (dirs: $($script:dirCount))"
} finally { $fs.Close() }
