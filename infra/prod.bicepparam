using 'main.bicep'

param workload = 'seezwergli'
param environment = 'prod'
param location = 'switzerlandnorth'
param mailRecipient = 'info@spielgruppe-seezwergli.ch'

// Für www.spielgruppe-seezwergli.ch mit HTTPS auf true setzen (Front Door, kostenpflichtig)
param enableFrontDoor = false
param customDomain = ''
