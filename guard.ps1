# Check filenames only. Avoid writing private paths or file contents to logs.
$paths = git -c core.quotepath=false diff --cached --name-only --diff-filter=ACMR
if ($LASTEXITCODE) { throw 'Cannot inspect staged files' }
foreach ($path in $paths) {
  if ($path -match '(^|/)(private|photos|exports|snapshots)/|\.(jsonl?|ndjson|csv|tsv|xlsx|parquet|gz|zip|webp|jpe?g|png|ostoslista|db.*|sqlite.*)$') {
    throw 'Remove private data files from the staged changes before committing.'
  }
  $size = git cat-file -s ":$path"
  if ($LASTEXITCODE -or [long]$size -gt 524288) { throw 'Review large staged files before committing.' }
}
