param([Parameter(Mandatory)][string]$Destination)
$ErrorActionPreference = 'Stop'
function Fetch($Url, $Path, $Hash) {
    curl.exe -fsSL --retry 3 $Url -o $Path
    if ($LASTEXITCODE -or (Get-FileHash $Path).Hash -ne $Hash) { throw "Invalid download $Path" }
}
$dir = Join-Path $Destination ocr
New-Item -ItemType Directory -Path $dir -Force | Out-Null
$zip = Join-Path $dir python.zip
Fetch https://www.python.org/ftp/python/3.12.10/python-3.12.10-embed-amd64.zip $zip 4ACBED6DD1C744B0376E3B1CF57CE906F9DC9E95E68824584C8099A63025A3C3
Expand-Archive $zip $dir -Force
Remove-Item -LiteralPath $zip
"python312.zip`n.`npackages`nimport site" | Set-Content "$dir/python312._pth" -Encoding ascii
python -m pip install --only-binary=:all: --platform win_amd64 --python-version 3.12 --implementation cp --abi cp312 --target "$dir/packages" rapidocr-onnxruntime==1.4.4 onnxruntime==1.32.0 numpy==2.5.5 opencv-python==5.1.0.95
if ($LASTEXITCODE) { throw 'OCR installation failed' }
$base = 'https://huggingface.co/ogkalu/ppocr-v5-onnx/resolve/main'
$model = 'latin_PP-OCRv5_rec_mobile_infer.onnx'
$dict = 'ppocrv5_latin_dict.txt'
Fetch "$base/$model" "$dir/$model" B20BD37C168A570F583AFBC8CD7925603890EFBCDC000A59E22C269D160B5F5A
Fetch "$base/$dict" "$dir/$dict" 3C0A8A79B612653C25F765271714F71281E4E955962C153E272B7B8C1D2B13FF
Copy-Item "$PSScriptRoot/engine.py","$PSScriptRoot/words.txt" $dir
& "$dir/python.exe" -X utf8 "$PSScriptRoot/smoke.py"
if ($LASTEXITCODE) { throw 'Local recognition failed' }
