# npm run arte: copias chicas de arte/retratos y arte/escenas para el juego (D-077, D-096, D-097).
# No toca los originales. Solo Windows: usa System.Drawing, que ya viene con el sistema.
Add-Type -AssemblyName System.Drawing
$raiz = Split-Path $PSScriptRoot -Parent
$jpg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }

# Copia $origen a $salida; $corte es el pedazo que se toma del original. Devuelve 1 si hizo falta.
function Copy-Chica($origen, $salida, [int]$ancho, [int]$alto, [bool]$cuadrada, [long]$calidad) {
  $original = [System.Drawing.Image]::FromFile($origen)
  if ($cuadrada) {
    $corte = [Math]::Min($original.Width, $original.Height)
    $desde = New-Object System.Drawing.Rectangle ([int](($original.Width - $corte) / 2)), ([int](($original.Height - $corte) / 2)), $corte, $corte
  } else {
    $ancho = [Math]::Min($ancho, $original.Width); $alto = [int]($original.Height * $ancho / $original.Width)
    $desde = New-Object System.Drawing.Rectangle 0, 0, $original.Width, $original.Height
  }
  $chica = New-Object System.Drawing.Bitmap $ancho, $alto
  $g = [System.Drawing.Graphics]::FromImage($chica)
  $g.InterpolationMode = 'HighQualityBicubic'; $g.PixelOffsetMode = 'HighQuality'
  $g.DrawImage($original, (New-Object System.Drawing.Rectangle 0, 0, $ancho, $alto), $desde, [System.Drawing.GraphicsUnit]::Pixel)
  $p = New-Object System.Drawing.Imaging.EncoderParameters 1
  $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), $calidad
  if ($salida -like '*.png') { $chica.Save($salida, [System.Drawing.Imaging.ImageFormat]::Png) } else { $chica.Save($salida, $jpg, $p) }
  $g.Dispose(); $chica.Dispose(); $original.Dispose()
}
function Get-Imagenes($carpeta) { Get-ChildItem (Join-Path $raiz $carpeta) -File | Where-Object { $_.Extension -match '^\.(png|jpe?g)$' } }

# Retratos. Una foto con el nombre exacto del personaje siempre gana; si no hay, arte/reparto.csv le presta otra.
$destino = Join-Path $raiz 'apps\web\src\arte\retratos'
New-Item -ItemType Directory -Force $destino | Out-Null
$fotos = @{}
Get-Imagenes 'arte\retratos' | ForEach-Object { $fotos[$_.BaseName] = $_.FullName }
$texto = [IO.File]::ReadAllText((Join-Path $raiz 'content\escenarios\asuncion_2027\actores.yaml'))
$elenco = [regex]::Matches($texto, '\{ id: ([a-z_]+), nombre') | ForEach-Object { $_.Groups[1].Value }
$prestadas = @{}
Import-Csv (Join-Path $raiz 'arte\reparto.csv') -Encoding UTF8 | ForEach-Object { $prestadas[$_.personaje] = $_.imagen }
$hechas = 0; $sinFoto = @()
foreach ($quien in $elenco) {
  $salida = Join-Path $destino "$quien.jpg"
  $foto = $fotos[$quien]
  if (-not $foto -and $prestadas[$quien]) { $foto = $fotos[$prestadas[$quien]] }
  if ($foto) { Copy-Chica $foto $salida 320 320 $true 86; $hechas++ } elseif (-not (Test-Path $salida)) { $sinFoto += $quien }
}
# Lo que no es de nadie del elenco no va al juego.
Get-ChildItem $destino -Filter *.jpg | Where-Object { $elenco -notcontains $_.BaseName } | Remove-Item
Write-Output "$hechas retratos"
if ($sinFoto.Count -gt 0) { Write-Output ('Todavia sin imagen: ' + ($sinFoto -join ', ')) }

# Escenas: apaisadas, para los fondos. Solo las que llenan la pantalla van grandes.
$grandes = 'inicio', 'salida', 'victoria', 'derrota'
$destino = Join-Path $raiz 'apps\web\src\arte\escenas'
New-Item -ItemType Directory -Force $destino | Out-Null
$hechas = 0
Get-Imagenes 'arte\escenas' | ForEach-Object { Copy-Chica $_.FullName (Join-Path $destino "$($_.BaseName).jpg") $(if ($grandes -contains $_.BaseName) { 1920 } else { 1280 }) 0 $false 78; $hechas++ }
Write-Output "$hechas escenas"

# Logos de medios y emblemas de partidos: con transparencia.
foreach ($clase in 'medios', 'partidos') {
  $destino = Join-Path $raiz "apps\web\src\arte\$clase"
  New-Item -ItemType Directory -Force $destino | Out-Null
  $hechas = 0
  Get-Imagenes "arte\$clase" | ForEach-Object { Copy-Chica $_.FullName (Join-Path $destino "$($_.BaseName).png") 192 192 $true 90; $hechas++ }
  Write-Output "$hechas $clase"
}
