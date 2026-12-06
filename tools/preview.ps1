# Local preview server — needs nothing installed (uses Windows PowerShell only).
# Run from the project folder:   powershell -ExecutionPolicy Bypass -File tools\preview.ps1
# Then open http://localhost:8787 . Press Ctrl+C to stop.
#
# It serves /public like Cloudflare does. There is NO backend here, so /api/* answers
# "unavailable" — the website must show friendly errors for that (which is a good test).

param([int]$Port = 8787)

$root = (Resolve-Path (Join-Path $PSScriptRoot '..\public')).Path
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.svg' = 'image/svg+xml'; '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.webp' = 'image/webp'
  '.json' = 'application/json'; '.ico' = 'image/x-icon'; '.woff2' = 'font/woff2'
}

$listener = [System.Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Overtier preview running at http://localhost:$Port  (Ctrl+C to stop)"

function Send-Bytes($ctx, [int]$status, [string]$type, [byte[]]$bytes) {
  $ctx.Response.StatusCode = $status
  $ctx.Response.ContentType = $type
  $ctx.Response.Headers['Cache-Control'] = 'no-store'
  $ctx.Response.ContentLength64 = $bytes.Length
  $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  $ctx.Response.Close()
}

try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
      $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath)

      if ($path.StartsWith('/api/')) {
        $body = [Text.Encoding]::UTF8.GetBytes('{"error":{"code":"no_backend","message":"Local preview has no backend. Deploy to Cloudflare to test the API."}}')
        Send-Bytes $ctx 503 'application/json; charset=utf-8' $body
        continue
      }
      if ($path.StartsWith('/overlay/')) { $path = '/overlay/index.html' }
      if ($path.EndsWith('/')) { $path += 'index.html' }

      $file = [IO.Path]::GetFullPath((Join-Path $root ($path.TrimStart('/'))))
      # Block "../" tricks: the file must stay inside /public.
      if (-not $file.StartsWith($root, [StringComparison]::OrdinalIgnoreCase)) {
        Send-Bytes $ctx 403 'text/plain' ([Text.Encoding]::UTF8.GetBytes('Forbidden')); continue
      }
      if (-not (Test-Path $file -PathType Leaf)) {
        # Single-page app: unknown paths without a file extension get index.html.
        if ([IO.Path]::GetExtension($path) -eq '') { $file = Join-Path $root 'index.html' }
        else { Send-Bytes $ctx 404 'text/plain' ([Text.Encoding]::UTF8.GetBytes('Not found')); continue }
      }
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $type = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
      Send-Bytes $ctx 200 $type ([IO.File]::ReadAllBytes($file))
    } catch {
      try { $ctx.Response.Abort() } catch {}
    }
  }
} finally {
  $listener.Stop()
}
