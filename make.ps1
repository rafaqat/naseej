# Windows developer commands. Same target names as the Makefile; logic lives in scripts/tasks.py.
# Usage: ./make.ps1 <setup|reference|demo-data|corpus|dev|test|e2e|lint|build|demo|clean>
param([Parameter(Mandatory = $true)][ValidateSet("setup", "reference", "demo-data", "corpus", "dev", "test", "e2e", "lint", "build", "demo", "clean")][string]$Target)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
uv run --no-project --python 3.12 python scripts/tasks.py $Target
exit $LASTEXITCODE
