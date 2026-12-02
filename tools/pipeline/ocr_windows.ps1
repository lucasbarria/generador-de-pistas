# OCR local con Windows.Media.Ocr (sin Tesseract ni dependencias externas).
# Uso: powershell.exe -NoProfile -STA -ExecutionPolicy Bypass -File ocr_windows.ps1 <imagen.png>
# Salida: JSON en stdout {"ok":true,"words":[{"text":"...","x":..,"y":..,"w":..,"h":..}]}
param([Parameter(Mandatory=$true)][string]$ImagePath)

$ErrorActionPreference = 'Stop'
try {
    $ImagePath = [System.IO.Path]::GetFullPath($ImagePath)
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $null = [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime]
    $null = [Windows.Graphics.Imaging.BitmapDecoder,Windows.Graphics.Imaging,ContentType=WindowsRuntime]
    $null = [Windows.Media.Ocr.OcrEngine,Windows.Media.Ocr,ContentType=WindowsRuntime]
    $null = [Windows.Globalization.Language,Windows.Globalization,ContentType=WindowsRuntime]

    $asTaskGeneric = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.GetGenericArguments().Count -eq 1 -and
        $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    })[0]
    function Await($winRtTask, [type]$resultType) {
        $asTask = $asTaskGeneric.MakeGenericMethod($resultType)
        $netTask = $asTask.Invoke($null, @($winRtTask))
        $netTask.Wait(-1) | Out-Null
        $netTask.Result
    }

    $file = Await ([Windows.Storage.StorageFile]::GetFileFromPathAsync($ImagePath)) ([Windows.Storage.StorageFile])
    $stream = Await ($file.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream])
    $decoder = Await ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream)) ([Windows.Graphics.Imaging.BitmapDecoder])
    $bitmap = Await ($decoder.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap])
    $lang = [Windows.Globalization.Language]::new('es-ES')
    $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang)
    if ($null -eq $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }
    if ($null -eq $engine) { throw 'WINRT_OCR_NO_DISPONIBLE' }
    $result = Await ($engine.RecognizeAsync($bitmap)) ([Windows.Media.Ocr.OcrResult])

    $words = @()
    foreach ($line in $result.Lines) {
        foreach ($word in $line.Words) {
            $words += [ordered]@{
                text = $word.Text
                x = [math]::Round($word.BoundingRect.X, 1)
                y = [math]::Round($word.BoundingRect.Y, 1)
                w = [math]::Round($word.BoundingRect.Width, 1)
                h = [math]::Round($word.BoundingRect.Height, 1)
            }
        }
    }
    $stream.Dispose()
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    ConvertTo-Json -InputObject ([ordered]@{ ok = $true; words = $words }) -Compress -Depth 5
} catch {
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
    ConvertTo-Json -InputObject ([ordered]@{ ok = $false; error = $_.Exception.Message; detail = $_.Exception.ToString(); line = $_.InvocationInfo.Line }) -Compress
    exit 3
}
