[CmdletBinding()]
param(
    [switch]$NoBrowser
)

$ErrorActionPreference = 'Stop'
$rootDir = Split-Path -Parent $PSScriptRoot
$candidatePorts = @(5502, 5503, 5505, 5506, 5507, 5508, 5509, 5510, 8080, 8081, 8888)

$mimeTypes = @{
    '.html'  = 'text/html; charset=utf-8'
    '.htm'   = 'text/html; charset=utf-8'
    '.js'    = 'application/javascript; charset=utf-8'
    '.mjs'   = 'application/javascript; charset=utf-8'
    '.css'   = 'text/css; charset=utf-8'
    '.json'  = 'application/json; charset=utf-8'
    '.svg'   = 'image/svg+xml'
    '.png'   = 'image/png'
    '.jpg'   = 'image/jpeg'
    '.jpeg'  = 'image/jpeg'
    '.ico'   = 'image/x-icon'
    '.woff2' = 'font/woff2'
}

$listener = $null
$boundPort = $null

foreach ($port in $candidatePorts) {
    $tryListener = New-Object System.Net.HttpListener
    $tryListener.Prefixes.Add("http://localhost:$port/")
    try {
        $tryListener.Start()
        $listener = $tryListener
        $boundPort = $port
        break
    } catch {
        try { $tryListener.Close() } catch {}
    }
}

if (-not $listener) {
    Write-Error 'Khong the khoi tao HttpListener tren bat ky cong nao.'
    exit 1
}

$url = "http://localhost:$boundPort"
Write-Host '========================================================'
Write-Host "  BIA HOI POS - DANG CHAY TAI $url"
Write-Host "  Thu muc goc: $rootDir"
Write-Host '  Nhan Ctrl+C hoac dong cua so nay de tat server.'
Write-Host '========================================================'

if (-not $NoBrowser) {
    Start-Process $url
}

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        try {
            $rawPath = [System.Uri]::UnescapeDataString($request.Url.AbsolutePath)
            if ($rawPath -eq '/' -or [string]::IsNullOrWhiteSpace($rawPath)) {
                $rawPath = '/index.html'
            }

            $relative = $rawPath.TrimStart('/').Replace('/', [System.IO.Path]::DirectorySeparatorChar)
            $fullPath = [System.IO.Path]::GetFullPath((Join-Path $rootDir $relative))
            $rootFull = [System.IO.Path]::GetFullPath($rootDir)

            if (-not $fullPath.StartsWith($rootFull, [System.StringComparison]::OrdinalIgnoreCase)) {
                $response.StatusCode = 403
                $response.Close()
                continue
            }

            if (Test-Path -LiteralPath $fullPath -PathType Container) {
                $fullPath = Join-Path $fullPath 'index.html'
            }

            if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
                $response.StatusCode = 404
                $bytes = [System.Text.Encoding]::UTF8.GetBytes('Not Found')
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                $response.Close()
                continue
            }

            $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
            $contentType = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { 'application/octet-stream' }
            $bytes = [System.IO.File]::ReadAllBytes($fullPath)

            $response.StatusCode = 200
            $response.ContentType = $contentType
            $response.Headers['Cache-Control'] = 'no-store'
            $response.ContentLength64 = $bytes.Length
            $response.OutputStream.Write($bytes, 0, $bytes.Length)
        } catch {
            try { $response.StatusCode = 500 } catch {}
        } finally {
            try { $response.OutputStream.Close() } catch {}
            try { $response.Close() } catch {}
        }
    }
} finally {
    $listener.Stop()
    $listener.Close()
}
