const upcomingContainer = document.getElementById("matches-container");
const tableBody = document.getElementById("table-body");
const lastUpdated = document.getElementById("last-updated");

async function loadIPLData() {
  try {
    const response = await fetch("./data/ipl2026.json");
    const data = await response.json();

    renderMatches(data.upcomingMatches || []);
    renderTable(data.standings || []);

    if (lastUpdated && data.lastUpdated) {
      lastUpdated.textContent = `Last Updated: ${data.lastUpdated}`;
    }
  } catch (err) {
    console.error("Failed to load IPL data:", err);
  }
}

function renderMatches(matches) {
  if (!upcomingContainer) return;

  upcomingContainer.innerHTML = "";

  matches.forEach((match) => {
    const card = document.createElement("div");
    card.className = "match-card";

    card.innerHTML = `
      <div class="match-number">
        Match ${match.matchNumber}
      </div>

      <div class="teams-row">
        <div class="team-box">${match.team1}</div>
        <div class="vs-text">VS</div>
        <div class="team-box">${match.team2}</div>
      </div>
    `;

    upcomingContainer.appendChild(card);
  });
}

function renderTable(teams) {
  if (!tableBody) return;

  tableBody.innerHTML = "";

  teams.forEach((team, index) => {
    const row = document.createElement("tr");

    row.innerHTML = `
      <td>${index + 1}</td>
      <td>${team.name}</td>
      <td>${team.played}</td>
      <td>${team.wins}</td>
      <td>${team.losses}</td>
      <td>${team.points}</td>
      <td>${team.nrr}</td>
      <td>${calculateQualification(team.points)}%</td>
      <td>${getStatus(team.points)}</td>
    `;

    tableBody.appendChild(row);
  });
}

function calculateQualification(points) {
  if (points >= 16) return 95;
  if (points >= 14) return 75;
  if (points >= 12) return 50;
  if (points >= 10) return 25;
  return 5;
}

function getStatus(points) {
  if (points >= 16) return "Qualified";
  if (points >= 12) return "Contender";
  return "Weak";
}

loadIPLData();