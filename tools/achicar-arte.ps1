# npm run arte: copia chica de cada retrato de arte/retratos, para el juego (D-077).
# No toca los originales. Solo Windows: usa System.Drawing, que ya viene con el sistema.
Add-Type -AssemblyName System.Drawing
$raiz = Split-Path $PSScriptRoot -Parent
$destino = Join-Path $raiz 'apps\web\src\arte\retratos'
New-Item -ItemType Directory -Force $destino | Out-Null
$lado = 320
$jpg = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$calidad = New-Object System.Drawing.Imaging.EncoderParameters 1
$calidad.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter ([System.Drawing.Imaging.Encoder]::Quality), 86L
$hechas = 0
Get-ChildItem (Join-Path $raiz 'arte\retratos') -File | Where-Object { $_.Extension -match '^\.(png|jpe?g)$' } | ForEach-Object {
  $salida = Join-Path $destino ($_.BaseName + '.jpg')
  if ((Test-Path $salida) -and ((Get-Item $salida).LastWriteTime -ge $_.LastWriteTime)) { return }
  $original = [System.Drawing.Image]::FromFile($_.FullName)
  $chica = New-Object System.Drawing.Bitmap $lado, $lado
  $g = [System.Drawing.Graphics]::FromImage($chica)
  $g.InterpolationMode = 'HighQualityBicubic'
  $g.PixelOffsetMode = 'HighQuality'
  # El recorte es el cuadrado del centro, por si alguna no es cuadrada.
  $corte = [Math]::Min($original.Width, $original.Height)
  $desde = New-Object System.Drawing.Rectangle ([int](($original.Width - $corte) / 2)), ([int](($original.Height - $corte) / 2)), $corte, $corte
  $g.DrawImage($original, (New-Object System.Drawing.Rectangle 0, 0, $lado, $lado), $desde, [System.Drawing.GraphicsUnit]::Pixel)
  $chica.Save($salida, $jpg, $calidad)
  $g.Dispose(); $chica.Dispose(); $original.Dispose()
  $script:hechas++
}
Write-Output "$hechas retratos nuevos o cambiados en apps\web\src\arte\retratos"
