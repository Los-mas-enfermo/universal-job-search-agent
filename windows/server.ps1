<#
  Runs one version of the job search app on this computer.

  It needs nothing installed: Windows PowerShell 5.1 comes with Windows. It
  answers only this computer, saves only in the JobSearchAgent folder inside
  your user folder, and runs until its window is closed.

  macos/server.pl does the same job on a Mac. Change both together.

  Keep this file plain ASCII. Windows PowerShell misreads anything else.
#>
param(
  [Parameter(Mandatory = $true)][ValidateSet('no-ai', 'any-llm')][string]$App,
  [int]$Port = 8755,
  [string]$Data = '',
  [switch]$NoBrowser
)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (-not $Data) { $Data = Join-Path ([Environment]::GetFolderPath('UserProfile')) 'JobSearchAgent' }
$address = "http://localhost:$Port/"

function Open-App { if (-not $NoBrowser) { Start-Process $address } }

# If the app is already running, show it instead of starting a second copy.
$running = ''
try {
  $probe = [Net.WebRequest]::Create($address + 'ping'); $probe.Timeout = 1500; $probe.Proxy = $null
  $reply = $probe.GetResponse()
  $running = (New-Object IO.StreamReader($reply.GetResponseStream())).ReadToEnd(); $reply.Close()
} catch { $running = '' }
if ($running -eq "job-search-agent $App") { Open-App; exit 0 }
if ($running -like 'job-search-agent *') {
  Write-Host 'The other version of the job search app is running. Close its window first, then start this one.'
  exit 1
}

[void][IO.Directory]::CreateDirectory((Join-Path $Data 'jobs'))
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
[Net.ServicePointManager]::DefaultConnectionLimit = 20

$secret = New-Object byte[] 32
$rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($secret); $rng.Dispose()
$shared = @{
  App = $App; Port = $Port; Root = $root; Data = $Data; Lock = New-Object object
  Token = ([BitConverter]::ToString($secret) -replace '-', '')
}

$listener = New-Object Net.HttpListener
$listener.Prefixes.Add($address)
try { $listener.Start() } catch {
  Write-Host "Port $Port is in use by another program, so the app could not start. $($_.Exception.Message)"
  exit 1
}

# Each request runs on its own thread, so saving still works during a long AI answer.
$handler = {
  param($ctx, $cfg)
  $ErrorActionPreference = 'Stop'
  $req = $ctx.Request; $res = $ctx.Response
  $utf8 = New-Object Text.UTF8Encoding($false)
  $state = @{ Streaming = $false }

  function Send([int]$code, [string]$type, [byte[]]$bytes) {
    $res.StatusCode = $code; $res.ContentType = $type; $res.ContentLength64 = $bytes.Length
    $res.OutputStream.Write($bytes, 0, $bytes.Length)
  }
  function Send-Json([int]$code, $value) { Send $code 'application/json; charset=utf-8' $utf8.GetBytes((ConvertTo-Json $value -Compress -Depth 5)) }
  function Send-Problem([int]$code, [string]$message) { Send-Json $code @{ error = $message } }
  function Read-Body {
    $reader = New-Object IO.StreamReader($req.InputStream, $utf8)
    try { $reader.ReadToEnd() } finally { $reader.Dispose() }
  }
  # The real cause sits under the wrappers PowerShell and .NET add
  function Get-Cause($e) { while ($e.InnerException -and $e -isnot [Net.WebException]) { $e = $e.InnerException }; $e }

  # ---------- saved files ----------
  function Get-DataPath([string]$name) {
    if ($name -cnotmatch '^(profile|search|jobs/[A-Za-z0-9_-]{1,80})$') { throw 'bad name' }
    [IO.Path]::Combine($cfg.Data, ($name -replace '/', [string][IO.Path]::DirectorySeparatorChar) + '.json')
  }
  function Get-Version([string]$path) { if ([IO.File]::Exists($path)) { [string][IO.File]::GetLastWriteTimeUtc($path).Ticks } else { 'new' } }
  # Write beside the old file, then swap, so a crash never leaves half a file. Virus scanners can hold a file for a moment.
  # With $expected, it stops if the file is no longer that version, checking at the last moment before the swap.
  function Write-Whole([string]$path, [string]$text, [string]$expected) {
    $tmp = $path + '.tmp'
    [IO.File]::WriteAllText($tmp, $text, $utf8)
    for ($n = 1; ; $n++) {
      if ($expected -and (Get-Version $path) -ne $expected) { [IO.File]::Delete($tmp); return $false }
      try {
        if ([IO.File]::Exists($path)) { [IO.File]::Replace($tmp, $path, [NullString]::Value) } else { [IO.File]::Move($tmp, $path) }
        return $true
      } catch { if ($n -gt 4) { throw }; Start-Sleep -Milliseconds (150 * $n) }
    }
  }
  function Invoke-Files {
    if ($req.Url.AbsolutePath -eq '/api/files') {
      $names = @('profile', 'search' | Where-Object { [IO.File]::Exists((Get-DataPath $_)) })
      $names += @([IO.Directory]::GetFiles([IO.Path]::Combine($cfg.Data, 'jobs'), '*.json') | ForEach-Object { 'jobs/' + [IO.Path]::GetFileNameWithoutExtension($_) } | Where-Object { $_ -cmatch '^jobs/[A-Za-z0-9_-]{1,80}$' })
      return Send-Json 200 @{ files = @($names) }
    }
    $path = Get-DataPath $req.QueryString['name']
    if ($req.HttpMethod -eq 'GET') {
      if (-not [IO.File]::Exists($path)) { return Send-Problem 404 'missing' }
      $res.Headers['X-Version'] = Get-Version $path
      return Send 200 'application/json; charset=utf-8' ([IO.File]::ReadAllBytes($path))
    }
    $body = if ($req.HttpMethod -eq 'PUT') { Read-Body } else { '' }
    [Threading.Monitor]::Enter($cfg.Lock)
    try {
      # Never replace a file that changed since the page read it
      if ((Get-Version $path) -ne $req.Headers['X-Version']) { return Send-Problem 409 'changed' }
      if ($req.HttpMethod -eq 'PUT') { if (-not (Write-Whole $path $body $req.Headers['X-Version'])) { return Send-Problem 409 'changed' } }
      elseif ($req.HttpMethod -eq 'DELETE') { [IO.File]::Delete($path) }
      else { return Send-Problem 405 'method' }
      # Another program may have saved in the instant after the swap. Its text differs, so don't pass its version off as this one's.
      $version = Get-Version $path
      if ($req.HttpMethod -eq 'PUT' -and [IO.File]::ReadAllText($path, $utf8) -cne $body) { return Send-Problem 409 'changed' }
      Send-Json 200 @{ version = $version }
    } finally { [Threading.Monitor]::Exit($cfg.Lock) }
  }

  # ---------- reading job boards and postings ----------
  function Test-Private([Net.IPAddress]$ip) {
    if ($ip.IsIPv4MappedToIPv6) { $ip = $ip.MapToIPv4() }
    if ([Net.IPAddress]::IsLoopback($ip)) { return $true }
    $b = $ip.GetAddressBytes()
    if ($b.Length -eq 4) {
      return ($b[0] -in 0, 10, 127) -or ($b[0] -ge 224) -or ($b[0] -eq 172 -and $b[1] -ge 16 -and $b[1] -le 31) -or
        ($b[0] -eq 192 -and $b[1] -eq 168) -or ($b[0] -eq 169 -and $b[1] -eq 254) -or ($b[0] -eq 100 -and $b[1] -ge 64 -and $b[1] -le 127)
    }
    # Only 2000::/3 is public internet, and 2002::/16 can wrap a private IPv4 address
    return (($b[0] -band 0xE0) -ne 0x20) -or ($b[0] -eq 0x20 -and $b[1] -eq 0x02)
  }
  function New-Request([Uri]$uri, [string]$method) {
    $r = [Net.HttpWebRequest][Net.WebRequest]::Create($uri)
    $r.Method = $method; $r.AllowAutoRedirect = $false
    $r.AutomaticDecompression = [Net.DecompressionMethods]::GZip -bor [Net.DecompressionMethods]::Deflate
    $r
  }
  # A refusal such as 404 is still an answer worth passing on
  function Get-Reply($r) {
    try { $r.GetResponse() } catch { $e = Get-Cause $_.Exception; if ($e -is [Net.WebException] -and $e.Response) { $e.Response } else { throw $e } }
  }
  function Invoke-Fetch {
    $ask = ConvertFrom-Json (Read-Body); $uri = [Uri]$ask.url; $question = [string]$ask.body
    # Only Remote Rocketship's connection for apps takes a question. Everything else is just read.
    if ($question -and $uri.AbsoluteUri -cne 'https://www.remoterocketship.com/api/openclaw/mcp/') { return Send-Problem 400 'That site cannot be asked questions.' }
    for ($hop = 0; $hop -lt 6; $hop++) {
      if (-not $uri.IsAbsoluteUri -or $uri.Scheme -ne 'https' -or $uri.Port -ne 443) { return Send-Problem 400 'Only https links can be read.' }
      foreach ($ip in [Net.Dns]::GetHostAddresses($uri.DnsSafeHost)) { if (Test-Private $ip) { return Send-Problem 400 'That link points inside your own network, so it was not read.' } }
      $r = New-Request $uri 'GET'; $r.Timeout = 25000; $r.ReadWriteTimeout = 25000
      $r.UserAgent = 'Mozilla/5.0 (compatible; job-search-agent)'; $r.Accept = 'text/html,application/json,application/xml;q=0.9,*/*;q=0.8'
      if ($question) {
        $r.Method = 'POST'; $r.ContentType = 'application/json'; $r.Accept = 'application/json, text/event-stream'
        $bytes = $utf8.GetBytes($question); $r.ContentLength = $bytes.Length
        $to = $r.GetRequestStream(); $to.Write($bytes, 0, $bytes.Length); $to.Close()
      }
      $answer = Get-Reply $r
      try {
        $code = [int]$answer.StatusCode; $next = $answer.Headers['Location']
        if ($code -ge 300 -and $code -lt 400 -and $next -and -not $question) { $uri = New-Object Uri($uri, $next); continue }
        $in = $answer.GetResponseStream(); $all = New-Object IO.MemoryStream; $buffer = New-Object byte[] 65536
        while (($n = $in.Read($buffer, 0, $buffer.Length)) -gt 0) { $all.Write($buffer, 0, $n); if ($all.Length -gt 25MB) { return Send-Problem 413 'That page is too large to read.' } }
        $charset = $utf8
        if ($answer.ContentType -match 'charset="?([\w-]+)') { try { $charset = [Text.Encoding]::GetEncoding($Matches[1]) } catch { $charset = $utf8 } }
        $res.Headers['X-Status'] = [string]$code; $res.Headers['X-Url'] = $uri.AbsoluteUri
        return Send 200 'text/plain; charset=utf-8' $utf8.GetBytes($charset.GetString($all.ToArray()))
      } finally { $answer.Close() }
    }
    Send-Problem 400 'That link redirects too many times.'
  }

  # ---------- the AI model (any-llm only) ----------
  function Get-Llm {
    $path = [IO.Path]::Combine($cfg.Data, 'any-llm.json')
    if ([IO.File]::Exists($path)) {
      $c = ConvertFrom-Json ([IO.File]::ReadAllText($path))
      # A key saved by the Mac version stays in that Mac's keychain
      if ($c.key -eq 'keychain') { $c.key = '' }
      $c
    } else { [pscustomobject]@{ provider = ''; kind = ''; url = ''; model = ''; key = '' } }
  }
  function Show-Llm($c) { Send-Json 200 @{ provider = $c.provider; kind = $c.kind; url = $c.url; model = $c.model; hasKey = [bool]$c.key } }
  function Save-Llm {
    $new = ConvertFrom-Json (Read-Body); $old = Get-Llm; $url = ([string]$new.url).TrimEnd('/'); $key = ''
    if ($new.kind -notin 'openai', 'ollama', 'paste') { return Send-Problem 400 'Choose a provider.' }
    if ($new.kind -ne 'paste') {
      $uri = $null
      if (-not [Uri]::TryCreate($url, [UriKind]::Absolute, [ref]$uri) -or $uri.Scheme -notin 'http', 'https' -or $uri.UserInfo) { return Send-Problem 400 'That address is not valid.' }
      if ($uri.Scheme -eq 'http') {
        try { $open = @([Net.Dns]::GetHostAddresses($uri.DnsSafeHost) | Where-Object { -not (Test-Private $_) }).Count } catch { return Send-Problem 400 'That address could not be found.' }
        if ($open) { return Send-Problem 400 'Use an https address for a model on the internet, so your text is encrypted on the way.' }
      }
      # A saved key only ever goes to the address it was entered for
      if ($new.key) { $key = ConvertFrom-SecureString (ConvertTo-SecureString ([string]$new.key).Trim() -AsPlainText -Force) }
      elseif ($old.key -and $old.url -and ([Uri]$old.url).GetLeftPart([UriPartial]::Authority) -eq $uri.GetLeftPart([UriPartial]::Authority) -and -not $new.forgetKey) { $key = $old.key }
    }
    $c = [pscustomobject]@{ provider = [string]$new.provider; kind = $new.kind; url = $url; model = ([string]$new.model).Trim(); key = $key }
    [Threading.Monitor]::Enter($cfg.Lock)
    try { [void](Write-Whole ([IO.Path]::Combine($cfg.Data, 'any-llm.json')) (ConvertTo-Json $c) '') } finally { [Threading.Monitor]::Exit($cfg.Lock) }
    Show-Llm $c
  }
  function Invoke-Llm([string]$what) {
    $c = Get-Llm
    if (-not $c.url) { return Send-Problem 400 'Choose a model first.' }
    $uri = [Uri]($c.url + $what)
    $r = New-Request $uri $req.HttpMethod
    $r.Timeout = 900000; $r.ReadWriteTimeout = 900000
    if ($uri.IsLoopback) { $r.Proxy = $null }
    if ($c.key) {
      $key = (New-Object Net.NetworkCredential('', (ConvertTo-SecureString $c.key))).Password
      $r.Headers['Authorization'] = 'Bearer ' + $key
      if ($uri.Host -eq 'api.anthropic.com') { $r.Headers['x-api-key'] = $key; $r.Headers['anthropic-version'] = '2023-06-01' }
    }
    if ($req.HttpMethod -eq 'POST') {
      $bytes = $utf8.GetBytes((Read-Body)); $r.ContentType = 'application/json'; $r.ContentLength = $bytes.Length
      $o = $r.GetRequestStream(); $o.Write($bytes, 0, $bytes.Length); $o.Close()
    }
    $answer = Get-Reply $r
    try {
      $code = [int]$answer.StatusCode
      # Say what happened without letting a redirect carry the key elsewhere
      if ($code -ge 300 -and $code -lt 400) { return Send-Problem 502 'That address redirects somewhere else. Check it.' }
      $res.StatusCode = $code; $res.ContentType = 'text/plain; charset=utf-8'; $res.SendChunked = $true; $state.Streaming = $true
      $in = $answer.GetResponseStream(); $buffer = New-Object byte[] 8192
      while (($n = $in.Read($buffer, 0, $buffer.Length)) -gt 0) { $res.OutputStream.Write($buffer, 0, $n); $res.OutputStream.Flush() }
    } finally { $r.Abort(); $answer.Close() }
  }

  # ---------- the page itself ----------
  $types = @{ '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8' }
  function Send-Page([string]$path) {
    if ($path -eq '/') { return $res.Redirect("/$($cfg.App)/") }
    if ($path.EndsWith('/')) { $path += 'index.html' }
    if ($path -cnotmatch "^/($($cfg.App)|shared|shared/vendor)/[a-z][a-z.-]*\.(html|js|css)$") { return Send-Problem 404 'Not found' }
    $file = [IO.Path]::Combine($cfg.Root, $path.Substring(1).Replace('/', [string][IO.Path]::DirectorySeparatorChar))
    if (-not [IO.File]::Exists($file)) { return Send-Problem 404 'Not found' }
    $bytes = [IO.File]::ReadAllBytes($file)
    if ($path.EndsWith('.html')) { $bytes = $utf8.GetBytes($utf8.GetString($bytes).Replace('{{TOKEN}}', $cfg.Token)) }
    Send 200 $types[[IO.Path]::GetExtension($file)] $bytes
  }

  try {
    $path = $req.Url.AbsolutePath
    $res.Headers['Cache-Control'] = 'no-store'
    $res.Headers['X-Content-Type-Options'] = 'nosniff'
    $res.Headers['Referrer-Policy'] = 'no-referrer'
    $res.Headers['Content-Security-Policy'] = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
    # Another website must not be able to reach this through a made-up host name
    if ($req.UserHostName -ne "localhost:$($cfg.Port)" -or -not $req.IsLocal) { Send-Problem 403 'Wrong address' }
    elseif ($path -eq '/ping') { Send 200 'text/plain' $utf8.GetBytes("job-search-agent $($cfg.App)") }
    elseif (-not $path.StartsWith('/api/')) { Send-Page $path }
    # Only the page itself knows the token, so other websites can't read or change saved data
    elseif ($req.Headers['X-Token'] -cne $cfg.Token) { Send-Problem 403 'This page is out of date. Reload it.' }
    elseif ($path -in '/api/files', '/api/file') { Invoke-Files }
    elseif ($path -eq '/api/fetch') { Invoke-Fetch }
    elseif ($path -eq '/api/folder') { Start-Process $cfg.Data; Send-Json 200 @{ ok = $true } }
    elseif ($cfg.App -ne 'any-llm') { Send-Problem 404 'Not found' }
    elseif ($path -eq '/api/llm' -and $req.HttpMethod -eq 'GET') { Show-Llm (Get-Llm) }
    elseif ($path -eq '/api/llm' -and $req.HttpMethod -eq 'PUT') { Save-Llm }
    elseif ($path -eq '/api/llm/models') { if ((Get-Llm).kind -eq 'ollama') { Invoke-Llm '/api/tags' } else { Invoke-Llm '/models' } }
    elseif ($path -eq '/api/llm/chat' -and $req.HttpMethod -eq 'POST') { if ((Get-Llm).kind -eq 'ollama') { Invoke-Llm '/api/chat' } else { Invoke-Llm '/chat/completions' } }
    else { Send-Problem 404 'Not found' }
  } catch {
    # An answer that has already begun is broken off, so the page knows it isn't whole
    if ($state.Streaming) { $res.Abort() }
    else { try { Send-Problem 500 (Get-Cause $_.Exception).Message } catch { $res.Abort() } }
  } finally { try { $res.Close() } catch { $res.Abort() } }
}

$pool = [RunspaceFactory]::CreateRunspacePool(1, 12); $pool.Open()
$jobs = New-Object Collections.ArrayList
Write-Host ''
Write-Host "  The job search app is running at $address"
Write-Host "  Your data is saved in $Data"
Write-Host ''
Write-Host '  Keep this window open while you use the app. Close it to stop.'
Open-App
try {
  while ($listener.IsListening) {
    $next = $listener.GetContextAsync()
    # Short waits, so Ctrl+C is noticed
    while (-not $next.Wait(300)) {}
    $ps = [PowerShell]::Create(); $ps.RunspacePool = $pool
    [void]$ps.AddScript($handler.ToString()).AddArgument($next.Result).AddArgument($shared)
    [void]$jobs.Add(@{ Shell = $ps; Handle = $ps.BeginInvoke() })
    foreach ($j in @($jobs | Where-Object { $_.Handle.IsCompleted })) { $j.Shell.Dispose(); $jobs.Remove($j) }
  }
} finally { $listener.Stop(); $listener.Close() }
