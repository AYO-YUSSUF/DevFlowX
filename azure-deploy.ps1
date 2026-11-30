<#
Deploys the DevFlowX backend API to Azure Container Apps.

Before running:
  1. Install the Azure CLI and run: az login
  2. Confirm the subscription owner and budget with your team
  3. Create a Neo4j AuraDB Free instance and keep its URI and password

Usage:  .\azure-deploy.ps1
#>
param(
    [string]$ResourceGroup = "devflowx-rg",
    [string]$Location = "eastus",
    [string]$BackendApp = "devflowx-api"
)

$ErrorActionPreference = "Continue"

function Assert-AzOk {
    if ($LASTEXITCODE -ne 0) { throw "An Azure CLI command failed. See the output above." }
}

# 1. Check the Azure CLI is installed and you are logged in
if (-not (Get-Command az -ErrorAction SilentlyContinue)) {
    throw "Azure CLI not found. Install it, then run: az login"
}
$account = az account show --output json | ConvertFrom-Json
Assert-AzOk

# 2. Show which subscription will be billed and ask for confirmation
Write-Host "Subscription: $($account.name) ($($account.id))"
$confirm = Read-Host "This will create Azure resources that may cost money. Type YES to continue"
if ($confirm -ne "YES") { Write-Host "Cancelled. Nothing was created."; exit 0 }

# 3. Ask for the Neo4j settings (the password is never written to a file)
$neo4jUri  = Read-Host "Neo4j URI (for Aura: neo4j+s://xxxx.databases.neo4j.io)"
$neo4jUser = Read-Host "Neo4j username [neo4j]"
if (-not $neo4jUser) { $neo4jUser = "neo4j" }
$neo4jDb = Read-Host "Neo4j database name [neo4j]"
if (-not $neo4jDb) { $neo4jDb = "neo4j" }
$securePassword = Read-Host "Neo4j password" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
$neo4jPassword = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)

# 4. One-time setup
az extension add --name containerapp --upgrade --only-show-errors
Assert-AzOk
az provider register --namespace Microsoft.App --wait
Assert-AzOk
az provider register --namespace Microsoft.OperationalInsights --wait
Assert-AzOk

# 5. Create the resource group (a folder that holds all the resources)
az group create --name $ResourceGroup --location $Location
Assert-AzOk

# 6. Build the backend image in Azure and deploy it
az containerapp up `
    --name $BackendApp `
    --resource-group $ResourceGroup `
    --location $Location `
    --source ./backend `
    --ingress external `
    --target-port 8000
Assert-AzOk

# 7. Store the password as a secret, then set the environment variables
az containerapp secret set `
    --name $BackendApp `
    --resource-group $ResourceGroup `
    --secrets "neo4j-password=$neo4jPassword"
Assert-AzOk

az containerapp update `
    --name $BackendApp `
    --resource-group $ResourceGroup `
    --set-env-vars `
        "GRAPH_PROVIDER=neo4j" `
        "NEO4J_URI=$neo4jUri" `
        "NEO4J_USERNAME=$neo4jUser" `
        "NEO4J_DATABASE=$neo4jDb" `
        "AI_PROVIDER=mock" `
        "NEO4J_PASSWORD=secretref:neo4j-password"
Assert-AzOk

# 8. Show the API address
$fqdn = az containerapp show `
    --name $BackendApp `
    --resource-group $ResourceGroup `
    --query properties.configuration.ingress.fqdn `
    --output tsv
Assert-AzOk

Write-Host ""
Write-Host "Backend deployed. Health check: https://$fqdn/api/health"
Write-Host "To delete everything later: az group delete --name $ResourceGroup"
