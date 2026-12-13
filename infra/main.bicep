// Spielgruppe Seezwergli – Webseite auf Azure Storage (statische Website)
// mit Formularverarbeitung über Azure Functions (Flex Consumption) und
// E-Mail-Versand über Azure Communication Services. Keine Schlüssel: alles über Managed Identity.
targetScope = 'resourceGroup'

@description('Kurzname, wird in alle Ressourcennamen eingesetzt.')
param workload string = 'seezwergli'

@allowed(['dev', 'test', 'prod'])
param environment string = 'prod'

@description('Azure-Region. Daten bleiben in der Schweiz.')
param location string = 'switzerlandnorth'

@description('Empfänger für Anmeldungen und Kontaktanfragen (mehrere mit Komma trennen).')
param mailRecipient string = 'info@spielgruppe-seezwergli.ch'

@description('Front Door vor die Webseite schalten (eigene Domain mit HTTPS). Kostet eine monatliche Grundgebühr.')
param enableFrontDoor bool = false

@description('Eigene Domain, z. B. www.spielgruppe-seezwergli.ch (nur mit Front Door).')
param customDomain string = ''

@description('Weitere erlaubte Herkünfte für CORS, z. B. für Tests.')
param extraAllowedOrigins array = []

var suffix = '${workload}-${environment}'
var uniq = substring(uniqueString(resourceGroup().id), 0, 6)
var storageName = toLower('st${workload}${environment}${uniq}')
var tags = { workload: workload, environment: environment }

// ---------------------------------------------------------------------------
// Storage: statische Website ($web), Formulardaten (Tables), Function-Paket
// ---------------------------------------------------------------------------
resource storage 'Microsoft.Storage/storageAccounts@2023-05-01' = {
  name: length(storageName) > 24 ? substring(storageName, 0, 24) : storageName
  location: location
  tags: tags
  sku: { name: 'Standard_LRS' }
  kind: 'StorageV2'
  properties: {
    minimumTlsVersion: 'TLS1_2'
    supportsHttpsTrafficOnly: true
    allowBlobPublicAccess: false
    allowSharedKeyAccess: false
    defaultToOAuthAuthentication: true
    accessTier: 'Hot'
  }
}

resource blobService 'Microsoft.Storage/storageAccounts/blobServices@2023-05-01' = {
  parent: storage
  name: 'default'
  properties: {
    deleteRetentionPolicy: { enabled: true, days: 14 }
  }
}

resource packageContainer 'Microsoft.Storage/storageAccounts/blobServices/containers@2023-05-01' = {
  parent: blobService
  name: 'app-package'
}

resource tableService 'Microsoft.Storage/storageAccounts/tableServices@2023-05-01' = {
  parent: storage
  name: 'default'
}

resource tableAnmeldungen 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'anmeldungen'
}

resource tableKontakte 'Microsoft.Storage/storageAccounts/tableServices/tables@2023-05-01' = {
  parent: tableService
  name: 'kontakte'
}

var webEndpoint = storage.properties.primaryEndpoints.web // https://<name>.z1.web.core.windows.net/
var webHost = replace(replace(webEndpoint, 'https://', ''), '/', '')
var webOrigin = 'https://${webHost}'
var siteUrl = enableFrontDoor && !empty(customDomain) ? 'https://${customDomain}' : (enableFrontDoor ? 'https://${frontDoorEndpoint!.properties.hostName}' : webOrigin)

// ---------------------------------------------------------------------------
// Monitoring
// ---------------------------------------------------------------------------
resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: 'log-${suffix}'
  location: location
  tags: tags
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource appInsights 'Microsoft.Insights/components@2020-02-02' = {
  name: 'appi-${suffix}'
  location: location
  tags: tags
  kind: 'web'
  properties: {
    Application_Type: 'web'
    WorkspaceResourceId: logs.id
    DisableLocalAuth: false
  }
}

// ---------------------------------------------------------------------------
// E-Mail: Azure Communication Services mit Azure-verwalteter Absenderdomain
// (später kann eine eigene Domain wie spielgruppe-seezwergli.ch verifiziert werden)
// ---------------------------------------------------------------------------
resource emailService 'Microsoft.Communication/emailServices@2023-04-01' = {
  name: 'ecs-${suffix}'
  location: 'global'
  tags: tags
  properties: { dataLocation: 'Switzerland' }
}

resource emailDomain 'Microsoft.Communication/emailServices/domains@2023-04-01' = {
  parent: emailService
  name: 'AzureManagedDomain'
  location: 'global'
  properties: {
    domainManagement: 'AzureManaged'
    userEngagementTracking: 'Disabled'
  }
}

resource acs 'Microsoft.Communication/communicationServices@2023-04-01' = {
  name: 'acs-${suffix}-${uniq}'
  location: 'global'
  tags: tags
  properties: {
    dataLocation: 'Switzerland'
    linkedDomains: [emailDomain.id]
  }
}

// ---------------------------------------------------------------------------
// Function App (Flex Consumption, Node.js)
// ---------------------------------------------------------------------------
resource plan 'Microsoft.Web/serverfarms@2024-04-01' = {
  name: 'asp-${suffix}'
  location: location
  tags: tags
  kind: 'functionapp'
  sku: { tier: 'FlexConsumption', name: 'FC1' }
  properties: { reserved: true }
}

resource func 'Microsoft.Web/sites@2024-04-01' = {
  name: 'func-${suffix}-${uniq}'
  location: location
  tags: tags
  kind: 'functionapp,linux'
  identity: { type: 'SystemAssigned' }
  properties: {
    serverFarmId: plan.id
    httpsOnly: true
    siteConfig: {
      minTlsVersion: '1.2'
      ftpsState: 'Disabled'
      cors: {
        allowedOrigins: union([webOrigin, siteUrl], extraAllowedOrigins)
        supportCredentials: false
      }
      appSettings: [
        { name: 'AzureWebJobsStorage__accountName', value: storage.name }
        { name: 'APPLICATIONINSIGHTS_CONNECTION_STRING', value: appInsights.properties.ConnectionString }
        { name: 'TABLE_ENDPOINT', value: storage.properties.primaryEndpoints.table }
        { name: 'ACS_ENDPOINT', value: 'https://${acs.properties.hostName}' }
        { name: 'MAIL_SENDER', value: 'DoNotReply@${emailDomain.properties.mailFromSenderDomain}' }
        { name: 'MAIL_RECIPIENT', value: mailRecipient }
        { name: 'SITE_URL', value: siteUrl }
      ]
    }
    functionAppConfig: {
      deployment: {
        storage: {
          type: 'blobContainer'
          value: '${storage.properties.primaryEndpoints.blob}${packageContainer.name}'
          authentication: { type: 'SystemAssignedIdentity' }
        }
      }
      scaleAndConcurrency: {
        maximumInstanceCount: 40
        instanceMemoryMB: 512
      }
      runtime: { name: 'node', version: '22' }
    }
  }
}

// ---------------------------------------------------------------------------
// Berechtigungen der Managed Identity
// ---------------------------------------------------------------------------
var roles = {
  blobDataOwner: 'b7e6dc6d-f1e8-4753-8033-0f276bb0955b'
  queueDataContributor: '974c5e8b-45b9-4653-ba55-5f855dd0fb88'
  tableDataContributor: '0a9a7e1f-b9d0-4cc4-a60d-0319b160aaa3'
  contributor: 'b24988ac-6180-42a0-ab88-20f7382dd24c'
}

resource raStorage 'Microsoft.Authorization/roleAssignments@2022-04-01' = [for r in ['blobDataOwner', 'queueDataContributor', 'tableDataContributor']: {
  name: guid(storage.id, func.id, roles[r])
  scope: storage
  properties: {
    principalId: func.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles[r])
  }
}]

// ACS hat (noch) keine eigene Datenrolle für E-Mail; Contributor nur auf diese eine Ressource.
resource raAcs 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(acs.id, func.id, roles.contributor)
  scope: acs
  properties: {
    principalId: func.identity.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', roles.contributor)
  }
}

// ---------------------------------------------------------------------------
// Optional: Front Door für eigene Domain mit HTTPS-Zertifikat
// ---------------------------------------------------------------------------
resource frontDoor 'Microsoft.Cdn/profiles@2024-02-01' = if (enableFrontDoor) {
  name: 'afd-${suffix}'
  location: 'global'
  tags: tags
  sku: { name: 'Standard_AzureFrontDoor' }
}

resource frontDoorEndpoint 'Microsoft.Cdn/profiles/afdEndpoints@2024-02-01' = if (enableFrontDoor) {
  parent: frontDoor
  name: 'fde-${suffix}-${uniq}'
  location: 'global'
  properties: { enabledState: 'Enabled' }
}

resource originGroup 'Microsoft.Cdn/profiles/originGroups@2024-02-01' = if (enableFrontDoor) {
  parent: frontDoor
  name: 'web'
  properties: {
    loadBalancingSettings: { sampleSize: 4, successfulSamplesRequired: 3 }
    healthProbeSettings: { probePath: '/', probeRequestType: 'HEAD', probeProtocol: 'Https', probeIntervalInSeconds: 240 }
  }
}

resource origin 'Microsoft.Cdn/profiles/originGroups/origins@2024-02-01' = if (enableFrontDoor) {
  parent: originGroup
  name: 'storage-web'
  properties: {
    hostName: webHost
    originHostHeader: webHost
    httpsPort: 443
    priority: 1
    weight: 1000
  }
}

resource domain 'Microsoft.Cdn/profiles/customDomains@2024-02-01' = if (enableFrontDoor && !empty(customDomain)) {
  parent: frontDoor
  name: replace(customDomain, '.', '-')
  properties: {
    hostName: customDomain
    tlsSettings: { certificateType: 'ManagedCertificate', minimumTlsVersion: 'TLS12' }
  }
}

resource route 'Microsoft.Cdn/profiles/afdEndpoints/routes@2024-02-01' = if (enableFrontDoor) {
  parent: frontDoorEndpoint
  name: 'default'
  dependsOn: [origin]
  properties: {
    originGroup: { id: originGroup.id }
    customDomains: enableFrontDoor && !empty(customDomain) ? [{ id: domain.id }] : []
    supportedProtocols: ['Http', 'Https']
    httpsRedirect: 'Enabled'
    forwardingProtocol: 'HttpsOnly'
    patternsToMatch: ['/*']
    linkToDefaultDomain: 'Enabled'
    cacheConfiguration: {
      queryStringCachingBehavior: 'IgnoreQueryString'
      compressionSettings: {
        isCompressionEnabled: true
        contentTypesToCompress: ['text/html', 'text/css', 'application/javascript', 'image/svg+xml', 'application/xml', 'text/plain']
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Ausgaben für die Pipeline
// ---------------------------------------------------------------------------
output storageAccountName string = storage.name
output websiteUrl string = siteUrl
output storageWebEndpoint string = webEndpoint
output functionAppName string = func.name
output apiBase string = 'https://${func.properties.defaultHostName}'
output mailSender string = 'DoNotReply@${emailDomain.properties.mailFromSenderDomain}'
output customDomainValidationToken string = enableFrontDoor && !empty(customDomain) ? domain!.properties.validationProperties.validationToken : ''
output frontDoorHostName string = enableFrontDoor ? frontDoorEndpoint!.properties.hostName : ''
