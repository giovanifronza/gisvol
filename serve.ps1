# serve.ps1 — Servidor HTTP local para o projeto Gisvol
# Uso: .\serve.ps1  (ou clique duplo no arquivo)
# Acesse em: http://localhost:8080

$Port = 8080
$Root = $PSScriptRoot
[System.Net.ServicePointManager]::SecurityProtocol = [System.Net.SecurityProtocolType]::Tls12

$mimeTypes = @{
    ".html"    = "text/html; charset=utf-8"
    ".css"     = "text/css; charset=utf-8"
    ".js"      = "application/javascript; charset=utf-8"
    ".json"    = "application/json; charset=utf-8"
    ".geojson" = "application/json; charset=utf-8"
    ".png"     = "image/png"
    ".jpg"     = "image/jpeg"
    ".jpeg"    = "image/jpeg"
    ".svg"     = "image/svg+xml"
    ".ico"     = "image/x-icon"
    ".woff"    = "font/woff"
    ".woff2"   = "font/woff2"
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()

Write-Host ""
Write-Host "  ╔══════════════════════════════════════════╗" -ForegroundColor Cyan
Write-Host "  ║   Gisvol — Servidor Local Rodando        ║" -ForegroundColor Cyan
Write-Host "  ║                                          ║" -ForegroundColor Cyan
Write-Host "  ║   http://localhost:$Port                    ║" -ForegroundColor Green
Write-Host "  ║                                          ║" -ForegroundColor Cyan
Write-Host "  ║   Pressione Ctrl+C para parar            ║" -ForegroundColor Yellow
Write-Host "  ╚══════════════════════════════════════════╝" -ForegroundColor Cyan
Write-Host ""

# Abre o navegador automaticamente
Start-Sleep -Milliseconds 300
Start-Process "http://localhost:$Port"

try {
    while ($listener.IsListening) {
        $context = $listener.GetContext()
        $request = $context.Request
        $response = $context.Response

        $urlPath = $request.Url.LocalPath
        if ($urlPath -eq "/api-mapa") {
            try {
                $apiUrl = "https://voluntarios.focolares.org.br/fichario/api-mapa/?token=8f4a2b9e1c7d6e3f5a0b8c9d2e1f4a7b3c6d9e0f2a5b8c1d4e7f0a3b6c9d2e5f"
                $webReq = [System.Net.HttpWebRequest]::Create($apiUrl)
                $webReq.Method = "GET"
                $webReq.Headers.Add("Origin", "https://voluntarios.focolares.org.br")
                $webReq.Referer = "https://voluntarios.focolares.org.br/"
                $webResp = $webReq.GetResponse()
                $stream = $webResp.GetResponseStream()
                $ms = [System.IO.MemoryStream]::new()
                $stream.CopyTo($ms)
                $bytes = $ms.ToArray()
                $webResp.Close()

                $response.ContentType = "application/json; charset=utf-8"
                $response.ContentLength64 = $bytes.Length
                $response.StatusCode = 200
                $response.Headers.Add("Access-Control-Allow-Origin", "*")
                $response.Headers.Add("Cache-Control", "no-cache")
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                Write-Host "  200  $urlPath (proxy API)" -ForegroundColor Cyan
            } catch {
                $response.StatusCode = 502
                $errJson = '{"erro":"Falha ao consultar API remota no proxy local."}'
                $bytes = [System.Text.Encoding]::UTF8.GetBytes($errJson)
                $response.ContentType = "application/json; charset=utf-8"
                $response.ContentLength64 = $bytes.Length
                $response.OutputStream.Write($bytes, 0, $bytes.Length)
                Write-Host "  502  $urlPath ($_)" -ForegroundColor Red
            }
            $response.OutputStream.Flush()
            $response.Close()
            continue
        }
        if ($urlPath -eq "/" -or $urlPath -eq "") { $urlPath = "/index.html" }

        # Evitar path traversal
        $filePath = Join-Path $Root ($urlPath.TrimStart("/").Replace("/", "\"))
        $filePath = [System.IO.Path]::GetFullPath($filePath)

        if (-not $filePath.StartsWith($Root)) {
            $response.StatusCode = 403
            $response.Close()
            continue
        }

        if (Test-Path $filePath -PathType Leaf) {
            $ext = [System.IO.Path]::GetExtension($filePath).ToLower()
            $mime = if ($mimeTypes.ContainsKey($ext)) { $mimeTypes[$ext] } else { "application/octet-stream" }

            $bytes = [System.IO.File]::ReadAllBytes($filePath)
            $response.ContentType = $mime
            $response.ContentLength64 = $bytes.Length
            $response.StatusCode = 200

            # Cabeçalhos CORS para permitir fetch() local
            $response.Headers.Add("Access-Control-Allow-Origin", "*")
            $response.Headers.Add("Cache-Control", "no-cache")

            $response.OutputStream.Write($bytes, 0, $bytes.Length)
            Write-Host "  200  $urlPath" -ForegroundColor Green
        } else {
            $response.StatusCode = 404
            $body = [System.Text.Encoding]::UTF8.GetBytes("404 - Nao encontrado: $urlPath")
            $response.ContentType = "text/plain; charset=utf-8"
            $response.ContentLength64 = $body.Length
            $response.OutputStream.Write($body, 0, $body.Length)
            Write-Host "  404  $urlPath" -ForegroundColor Red
        }

        $response.OutputStream.Flush()
        $response.Close()
    }
} finally {
    $listener.Stop()
    Write-Host "`n  Servidor encerrado." -ForegroundColor Yellow
}
