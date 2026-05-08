$ErrorActionPreference = "Continue"
New-Item -ItemType Directory -Force -Path 'd:\program\ipl-qualification-calculator\assets\logos' | Out-Null
$teams = @("CSK", "MI", "RCB", "KKR", "RR", "SRH", "DC", "GT", "LSG", "PBKS")
foreach ($t in $teams) {
    try {
        $url = "https://scores.iplt20.com/ipl/teamlogos/" + $t + ".png"
        $dest = "d:\program\ipl-qualification-calculator\assets\logos\" + $t + ".png"
        Invoke-WebRequest -Uri $url -OutFile $dest -UseBasicParsing -ErrorAction Stop
        Write-Host "Downloaded $t"
    } catch {
        Write-Host "Failed $t"
    }
}
