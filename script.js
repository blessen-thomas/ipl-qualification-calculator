/**
 * script.js
 * ─────────────────────────────────────────────────────────────────────────────
 * IPL Playoff Predictor — main UI logic.
 *
 * Architecture (simple, static, GitHub Pages compatible):
 *
 *   1. On page load → fetch data/ipl2026.json
 *   2. Store original data in module-level variables (never mutated)
 *   3. Render match cards (left panel) — each card has two clickable team btns
 *   4. Render points table (right panel) with Monte Carlo qual % from simulator.js
 *   5. User clicks a team button → prediction stored → both panels re-render
 *   6. "Reset Predictions" → clear predictions → re-render from original data
 *
 * Data flow:
 *   ipl2026.json → loadData() → originalStandings / originalMatches
 *                                        ↓
 *                             predictions{} (user picks)
 *                                        ↓
 *                    renderMatches()   renderTable()
 *                                        ↓
 *                              Simulator.simulate()
 */

// ─── DOM refs ─────────────────────────────────────────────────────────────────
const matchesContainer = document.getElementById('matches-container');
const tableBody        = document.getElementById('table-body');
const lastUpdatedEl    = document.getElementById('last-updated');
const resetBtn         = document.getElementById('reset-btn');

// ─── App state ────────────────────────────────────────────────────────────────
// Originals are set once on load and never changed — they are the source of truth.
let originalStandings = [];
let originalMatches   = [];

// User's match predictions: { matchNumber: winnerId }
// Toggling the same team again removes the prediction.
let predictions = {};

// ─── Team logo paths ──────────────────────────────────────────────────────────
// Maps team ID → logo file. Add new teams here for future seasons.
const LOGOS = {
  RCB:  'assets/logos/RCB.png',
  MI:   'assets/logos/MI.png',
  CSK:  'assets/logos/CSK.png',
  KKR:  'assets/logos/KKR.png',
  RR:   'assets/logos/RR.png',
  SRH:  'assets/logos/SRH.png',
  GT:   'assets/logos/GT.png',
  DC:   'assets/logos/DC.png',
  LSG:  'assets/logos/LSG.png',
  PBKS: 'assets/logos/PBKS.png',
};

// ─── Data loading ─────────────────────────────────────────────────────────────

/**
 * Fetch data/ipl2026.json and boot the UI.
 * This is the only place data is loaded from — no APIs, no scraping.
 */
async function loadData() {
  try {
    const res = await fetch('./data/ipl2026.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    originalStandings = data.standings       || [];
    originalMatches   = data.upcomingMatches || [];
    predictions       = {};

    if (lastUpdatedEl && data.lastUpdated) {
      lastUpdatedEl.textContent = `Updated: ${data.lastUpdated}`;
    }

    render();
  } catch (err) {
    console.error('Failed to load ipl2026.json:', err);
    if (matchesContainer) {
      matchesContainer.innerHTML =
        '<p style="color:#ef4444;padding:1rem;text-align:center;">' +
        'Could not load match data. Check that data/ipl2026.json exists.</p>';
    }
  }
}

// ─── Render orchestrator ──────────────────────────────────────────────────────

/**
 * Re-render both panels. Called on load and after every prediction change.
 * Builds the "matches with winner flags" list that the simulator needs.
 */
function render() {
  // Attach winner flags to each match based on current predictions
  const matchesWithPredictions = originalMatches.map(m => ({
    ...m,
    winner: predictions[m.matchNumber] || null,
  }));

  renderMatches(matchesWithPredictions);
  renderTable(originalStandings, matchesWithPredictions);
}

// ─── Match cards ──────────────────────────────────────────────────────────────

/**
 * Render interactive match cards into the left panel.
 *
 * Each card shows:
 *   - Match number + formatted date
 *   - Venue (if present in JSON)
 *   - Two team buttons — clicking one predicts that team as winner
 *     Clicking the already-selected team toggles the prediction off.
 *
 * @param {Array} matches - upcomingMatches with optional .winner set
 */
function renderMatches(matches) {
  if (!matchesContainer) return;
  matchesContainer.innerHTML = '';

  if (matches.length === 0) {
    matchesContainer.innerHTML =
      '<p style="color:var(--text-secondary);padding:1rem;text-align:center;">' +
      'No upcoming matches in the JSON.</p>';
    return;
  }

  for (const match of matches) {
    const predicted = match.winner; // null or a team ID

    // CSS classes for winner/loser highlight
    const cls1 = predicted ? (predicted === match.team1 ? 'selected' : 'loser') : '';
    const cls2 = predicted ? (predicted === match.team2 ? 'selected' : 'loser') : '';

    // Logo HTML — silently hides if the image file is missing
    const logo = id =>
      LOGOS[id]
        ? `<img src="${LOGOS[id]}" class="btn-logo" alt="${id}" onerror="this.style.display='none'">`
        : '';

    // Format date as "Fri, 9 May" if the field is present
    let dateStr = '';
    if (match.date) {
      const d = new Date(match.date);
      if (!isNaN(d)) {
        dateStr = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
      }
    }

    const card = document.createElement('div');
    card.className = 'match-card';
    card.innerHTML = `
      <div class="match-header">
        <span>Match ${match.matchNumber}</span>
        <span>${dateStr}</span>
      </div>
      ${match.venue ? `<div class="match-venue">${match.venue}</div>` : ''}
      <div class="match-teams">
        <button class="team-btn ${cls1}" data-match="${match.matchNumber}" data-team="${match.team1}">
          ${logo(match.team1)}${match.team1}
        </button>
        <span class="vs-text">VS</span>
        <button class="team-btn ${cls2}" data-match="${match.matchNumber}" data-team="${match.team2}">
          ${logo(match.team2)}${match.team2}
        </button>
      </div>
    `;

    matchesContainer.appendChild(card);
  }

  // Attach click handlers via event delegation on the container
  matchesContainer.querySelectorAll('.team-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const matchNum = parseInt(btn.dataset.match, 10);
      const teamId   = btn.dataset.team;

      // Toggle: clicking the already-selected team clears the prediction
      if (predictions[matchNum] === teamId) {
        delete predictions[matchNum];
      } else {
        predictions[matchNum] = teamId;
      }

      render(); // Re-render both panels
    });
  });
}

// ─── Points table ─────────────────────────────────────────────────────────────

/**
 * Render the points table with live Monte Carlo qualification percentages.
 *
 * Steps:
 *   1. Run Simulator.simulate() — it internally applies predictions and
 *      simulates all remaining undecided matches 10 000 times.
 *   2. Apply predictions to a working copy of standings for display purposes
 *      (so the Pts/W/L columns reflect the user's picks).
 *   3. Sort by Points → Wins → NRR.
 *   4. Inject rows, inserting a "PLAYOFF CUTOFF" separator after position 4.
 *
 * @param {Array} teams   - Original standings (never mutated here)
 * @param {Array} matches - Matches with .winner flags applied
 */
function renderTable(teams, matches) {
  if (!tableBody) return;
  tableBody.innerHTML = '';

  // ── Run simulation first (uses original standings + prediction flags) ──
  const qualPct = Simulator.simulate(teams, matches);

  // ── Build display standings: apply predictions to a working copy ──
  const display = teams.map(t => ({ ...t }));

  for (const match of matches) {
    if (!match.winner) continue;
    const loserId = match.winner === match.team1 ? match.team2 : match.team1;
    const winner  = display.find(t => t.id === match.winner);
    const loser   = display.find(t => t.id === loserId);
    if (winner && loser) {
      winner.points += 2;
      winner.wins   += 1;
      winner.played += 1;
      loser.losses  += 1;
      loser.played  += 1;
    }
  }

  // ── Sort by Points → Wins → NRR ──
  display.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins   !== a.wins)   return b.wins   - a.wins;
    return b.nrr - a.nrr;
  });

  // ── Render rows ──
  display.forEach((team, idx) => {
    // Insert the playoff cutoff line between position 4 and 5
    if (idx === 4) {
      const cutoff = document.createElement('tr');
      cutoff.className = 'cutoff-row';
      cutoff.innerHTML =
        '<td colspan="9" class="cutoff-cell">── PLAYOFF CUTOFF ──</td>';
      tableBody.appendChild(cutoff);
    }

    const row = document.createElement('tr');
    // Stagger the fade-in animation per row
    row.style.animationDelay = `${idx * 0.04}s`;

    const pct     = parseFloat(qualPct[team.id] ?? 0);
    const nrrStr  = (team.nrr >= 0 ? '+' : '') + team.nrr.toFixed(2);
    const logoHtml = LOGOS[team.id]
      ? `<img src="${LOGOS[team.id]}" class="team-logo-img" alt="${team.id}" onerror="this.style.display='none'">`
      : '';

    row.innerHTML = `
      <td>${idx + 1}</td>
      <td>
        <div class="team-cell">
          ${logoHtml}
          <span>${team.name}</span>
        </div>
      </td>
      <td>${team.played}</td>
      <td>${team.wins}</td>
      <td>${team.losses}</td>
      <td><strong>${team.points}</strong></td>
      <td>${nrrStr}</td>
      <td class="qual-percent">${pct.toFixed(1)}%</td>
      <td>${statusBadge(pct)}</td>
    `;

    tableBody.appendChild(row);
  });
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Return a coloured status badge based on simulation qualification %.
 * Thresholds reflect realistic IPL scenarios — not fixed point cutoffs.
 *
 * ≥ 75 %  → Qualified  (green)   — very likely in
 * ≥ 40 %  → Strong     (blue)    — genuine contender
 * ≥ 15 %  → Contender  (amber)   — still alive
 *  < 15 % → Weak       (red)     — long shot
 *
 * @param {number} pct
 * @returns {string} HTML string
 */
function statusBadge(pct) {
  if (pct >= 75) return '<span class="status-badge status-qualified">Qualified</span>';
  if (pct >= 40) return '<span class="status-badge status-strong">Strong</span>';
  if (pct >= 15) return '<span class="status-badge status-weak">Contender</span>';
  return '<span class="status-badge status-eliminated">Weak</span>';
}

// ─── Reset button ─────────────────────────────────────────────────────────────

if (resetBtn) {
  resetBtn.addEventListener('click', () => {
    predictions = {};
    render();
  });
}

// ─── Boot ─────────────────────────────────────────────────────────────────────
loadData();
