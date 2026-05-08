$ErrorActionPreference = "Stop"
New-Item -ItemType Directory -Force -Path 'd:\program\ipl-qualification-calculator\assets\logos' | Out-Null
$logos = @{
    'RR'='https://upload.wikimedia.org/wikipedia/en/6/60/Rajasthan_Royals_Logo.svg'
    'KKR'='https://upload.wikimedia.org/wikipedia/en/4/4c/Kolkata_Knight_Riders_Logo.svg'
    'CSK'='https://upload.wikimedia.org/wikipedia/en/2/2b/Chennai_Super_Kings_Logo.svg'
    'SRH'='https://upload.wikimedia.org/wikipedia/en/8/81/Sunrisers_Hyderabad.svg'
    'RCB'='https://upload.wikimedia.org/wikipedia/en/2/2a/Royal_Challengers_Bengaluru_Logo.png'
    'DC'='https://upload.wikimedia.org/wikipedia/en/f/f5/Delhi_Capitals_Logo.svg'
    'LSG'='https://upload.wikimedia.org/wikipedia/en/a/a9/Lucknow_Super_Giants_IPL_Logo.svg'
    'GT'='https://upload.wikimedia.org/wikipedia/en/0/09/Gujarat_Titans_Logo.svg'
    'PBKS'='https://upload.wikimedia.org/wikipedia/en/d/d4/Punjab_Kings_Logo.svg'
    'MI'='https://upload.wikimedia.org/wikipedia/en/c/cd/Mumbai_Indians_Logo.svg'
}
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
foreach ($key in $logos.Keys) {
    $url = $logos[$key]
    $ext = [System.IO.Path]::GetExtension($url)
    $dest = "d:\program\ipl-qualification-calculator\assets\logos\$key$ext"
    try {
        Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing
        Write-Host "Downloaded $key"
    } catch {
        Write-Host "Failed $key"
    }
}
