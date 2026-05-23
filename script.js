/**
 * script.js — IPL Playoff Predictor
 * ─────────────────────────────────────────────────────────────────────────────
 *
 * Architecture
 * ────────────
 *  SEASONS registry  — one entry per season JSON file; add new seasons here
 *  seasonData        — raw JSON loaded from data/ipl20XX.json (never mutated)
 *  predictions       — user's match picks { matchNumber: winnerId }
 *                      persisted to localStorage per season
 *
 *  Data flow
 *  ─────────
 *    data/ipl20XX.json
 *        │
 *        ▼
 *    loadSeason(key)  →  seasonData
 *        │
 *        ├─ predictions{}
 *        │
 *        ▼
 *    renderSeason()
 *        ├─ renderMatches()   — left panel
 *        └─ renderTable()     — right panel → Simulator.simulate()
 *
 *  localStorage keys
 *  ─────────────────
 *    ipl_active_season        — last selected season key, e.g. "ipl2026"
 *    ipl_predictions_{key}    — saved predictions object for that season
 */

'use strict';

/* ─────────────────────────────────────────────────────────────────────────────
   SEASONS REGISTRY
   To add a new season: append one object here and drop data/ipl20XX.json
   in the data/ folder. No other changes needed.
   ───────────────────────────────────────────────────────────────────────────── */
const SEASONS = [
  { key: 'ipl2026', label: 'IPL 2026', file: 'data/ipl2026.json' },
  { key: 'ipl2025', label: 'IPL 2025', file: 'data/ipl2025.json' },
  { key: 'ipl2024', label: 'IPL 2024', file: 'data/ipl2024.json' },
];

/* ─────────────────────────────────────────────────────────────────────────────
   TEAM LOGO MAP  —  shared across all seasons
   ───────────────────────────────────────────────────────────────────────────── */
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

/* ─────────────────────────────────────────────────────────────────────────────
   DOM REFERENCES
   ───────────────────────────────────────────────────────────────────────────── */
const matchesContainer    = document.getElementById('matches-container');
const tableBody           = document.getElementById('table-body');
const lastUpdatedEl       = document.getElementById('last-updated');
const resetBtn            = document.getElementById('reset-btn');
const seasonSelect        = document.getElementById('season-select');
const matchesSectionTitle = document.getElementById('matches-section-title');

/* ─────────────────────────────────────────────────────────────────────────────
   APP STATE
   ───────────────────────────────────────────────────────────────────────────── */

/** Active season key, e.g. "ipl2026" */
let activeSeasonKey = 'ipl2026';

/** Raw season data — set once per load, never mutated */
let seasonData = {
  season:           '',
  lastUpdated:      '',
  seasonCompleted:  false,
  standings:        [],
  upcomingMatches:  [],
  completedMatches: [],
  qualificationData: null,
};

/** User's predictions for the active season: { matchNumber: winnerId } */
let predictions = {};

/* ─────────────────────────────────────────────────────────────────────────────
   LOCALSTORAGE
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Persist the active season key and current predictions to localStorage.
 * Called after every prediction change and on season switch.
 */
function saveSeasonState() {
  try {
    localStorage.setItem('ipl_active_season', activeSeasonKey);
    localStorage.setItem(
      `ipl_predictions_${activeSeasonKey}`,
      JSON.stringify(predictions)
    );
  } catch (_) { /* private browsing — fail silently */ }
}

/**
 * Restore saved predictions for a season key from localStorage.
 *
 * @param {string} key
 * @returns {Object} predictions map
 */
function loadSavedPredictions(key) {
  try {
    const raw = localStorage.getItem(`ipl_predictions_${key}`);
    return raw ? JSON.parse(raw) : {};
  } catch (_) {
    return {};
  }
}

/**
 * Return the last active season key from localStorage,
 * falling back to the first entry in SEASONS.
 *
 * @returns {string}
 */
function getSavedSeasonKey() {
  try {
    const saved = localStorage.getItem('ipl_active_season');
    if (saved && SEASONS.some(s => s.key === saved)) return saved;
  } catch (_) {}
  return SEASONS[0].key;
}

/* ─────────────────────────────────────────────────────────────────────────────
   SEASON SELECTOR
   ───────────────────────────────────────────────────────────────────────────── */

/** Populate the <select> from the SEASONS registry. Called once on boot. */
function buildSeasonSelector() {
  seasonSelect.innerHTML = '';
  SEASONS.forEach(s => {
    const opt       = document.createElement('option');
    opt.value       = s.key;
    opt.textContent = s.label;
    seasonSelect.appendChild(opt);
  });
}

/* ─────────────────────────────────────────────────────────────────────────────
   SEASON LOADING
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Fetch a season JSON file, hydrate state, and re-render the UI.
 * Does NOT reload the page.
 *
 * @param {string} key  Season key from SEASONS registry, e.g. "ipl2026"
 */
async function loadSeason(key) {
  const season = SEASONS.find(s => s.key === key);
  if (!season) { console.error('Unknown season key:', key); return; }

  activeSeasonKey    = key;
  seasonSelect.value = key;

  // Show a brief loading placeholder
  if (matchesContainer) {
    matchesContainer.innerHTML =
      '<p style="color:var(--text-secondary);padding:1.5rem;text-align:center;opacity:0.6;">Loading…</p>';
  }
  if (tableBody) tableBody.innerHTML = '';

  try {
    const res = await fetch(`./${season.file}?v=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    // Deep-copy into seasonData so originals are never mutated
    seasonData = {
      season:           data.season           || key.replace('ipl', ''),
      lastUpdated:      data.lastUpdated       || '',
      seasonCompleted:  data.seasonCompleted   || false,
      standings:        (data.standings        || []).map(t => ({ ...t })),
      upcomingMatches:  (data.upcomingMatches  || []).map(m => ({ ...m })),
      completedMatches: (data.completedMatches || []).map(m => ({ ...m })),
      qualificationData: data.qualificationData || null,
    };

    // Restore saved predictions for this season
    predictions = loadSavedPredictions(key);
    saveSeasonState();

    renderSeason();
  } catch (err) {
    console.error(`Failed to load ${season.file}:`, err);
    if (matchesContainer) {
      matchesContainer.innerHTML =
        `<p style="color:#ef4444;padding:1rem;text-align:center;">
           Could not load ${season.file}.<br>
           <small style="opacity:0.7">${err.message}</small>
         </p>`;
    }
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
   RENDER ORCHESTRATOR
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Re-render the full UI from current state.
 * Called after load and after every prediction change.
 */
function renderSeason() {
  const isCompleted = seasonData.seasonCompleted;

  // ── Header chrome ──
  if (lastUpdatedEl && seasonData.lastUpdated) {
    lastUpdatedEl.textContent = `Updated: ${seasonData.lastUpdated}`;
  }

  // ── Which matches to show ──
  // Live season  → upcomingMatches (interactive)
  // Completed    → completedMatches (read-only, winner already set in JSON)
  const matchesToShow = isCompleted
    ? seasonData.completedMatches
    : seasonData.upcomingMatches;

  // For live seasons, overlay the user's predictions onto the match list
  const matchesForRender = isCompleted
    ? matchesToShow                          // completed: use JSON winners as-is
    : matchesToShow.map(m => ({
        ...m,
        winner: predictions[m.matchNumber] || null,
      }));

  // ── Section title ──
  if (matchesSectionTitle) {
    matchesSectionTitle.textContent = isCompleted ? 'Completed Matches' : 'Upcoming Matches';
  }

  renderMatches(matchesForRender, !isCompleted);
  renderTable(seasonData.standings, matchesForRender, isCompleted);
}

/* ─────────────────────────────────────────────────────────────────────────────
   MATCH CARDS
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Render match cards into the left panel.
 *
 * @param {Array}   matches     - Match objects (with optional .winner)
 * @param {boolean} interactive - True for live seasons; false for completed
 */
function renderMatches(matches, interactive) {
  if (!matchesContainer) return;
  matchesContainer.innerHTML = '';

  if (matches.length === 0) {
    matchesContainer.innerHTML =
      '<p style="color:var(--text-secondary);padding:1rem;text-align:center;">' +
      'No matches to display for this season.</p>';
    return;
  }

  for (const match of matches) {
    const predicted = match.winner;
    const cls1 = predicted ? (predicted === match.team1 ? 'selected' : 'loser') : '';
    const cls2 = predicted ? (predicted === match.team2 ? 'selected' : 'loser') : '';

    const logo = id =>
      LOGOS[id]
        ? `<img src="${LOGOS[id]}" class="btn-logo" alt="${id}" onerror="this.style.display='none'">`
        : '';

    let dateStr = '';
    if (match.date) {
      const d = new Date(match.date);
      if (!isNaN(d)) {
        dateStr = d.toLocaleDateString('en-IN', {
          weekday: 'short', day: 'numeric', month: 'short',
        });
      }
    }

    // Completed matches show the actual winner below the teams row
    const winnerLabel = (!interactive && match.winner)
      ? `<div class="match-result-label">Winner: <strong>${match.winner}</strong></div>`
      : '';

    const card = document.createElement('div');
    card.className = 'match-card' + (!interactive ? ' match-card--completed' : '');
    card.innerHTML = `
      <div class="match-header">
        <span>Match ${match.matchNumber}</span>
        <span>${dateStr}</span>
      </div>
      ${match.venue ? `<div class="match-venue">${match.venue}</div>` : ''}
      <div class="match-teams">
        <button class="team-btn ${cls1}"
                data-match="${match.matchNumber}"
                data-team="${match.team1}"
                ${!interactive ? 'disabled' : ''}>
          ${logo(match.team1)}${match.team1}
        </button>
        <span class="vs-text">VS</span>
        <button class="team-btn ${cls2}"
                data-match="${match.matchNumber}"
                data-team="${match.team2}"
                ${!interactive ? 'disabled' : ''}>
          ${logo(match.team2)}${match.team2}
        </button>
      </div>
      ${winnerLabel}
    `;

    matchesContainer.appendChild(card);
  }

  if (!interactive) return; // No click handlers for completed seasons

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

      saveSeasonState();
      renderSeason();
    });
  });
}

/* ─────────────────────────────────────────────────────────────────────────────
   POINTS TABLE
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Render the points table.
 *
 * Live season    → Monte Carlo simulation drives Qual % and Status badges
 * Completed      → Final standings shown; Qual % replaced with Qualified/Eliminated
 *
 * @param {Array}   teams       - Base standings from seasonData
 * @param {Array}   matches     - Matches with .winner flags
 * @param {boolean} finalView   - True for completed seasons
 */
function renderTable(teams, matches, finalView) {
  if (!tableBody) return;
  tableBody.innerHTML = '';

  // ── Qualification data ──
  const qualPct = finalView
    ? buildFinalQualPct(teams)
    : Simulator.simulate(teams, matches);

  // ── Apply live predictions to a display copy ──
  const display = teams.map(t => ({ ...t }));

  if (!finalView) {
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
  }

  // ── Sort: Points → Wins → NRR ──
  display.sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins   !== a.wins)   return b.wins   - a.wins;
    return b.nrr - a.nrr;
  });

  // ── Render rows ──
  display.forEach((team, idx) => {
    // Playoff cutoff separator between position 4 and 5
    if (idx === 4) {
      const cutoff = document.createElement('tr');
      cutoff.className = 'cutoff-row';
      cutoff.innerHTML = '<td colspan="9" class="cutoff-cell">── PLAYOFF CUTOFF ──</td>';
      tableBody.appendChild(cutoff);
    }

    const row = document.createElement('tr');
    row.style.animationDelay = `${idx * 0.04}s`;

    const pct     = parseFloat(qualPct[team.id] ?? 0);
    const nrrStr  = (team.nrr >= 0 ? '+' : '') + parseFloat(team.nrr).toFixed(2);
    const logoHtml = LOGOS[team.id]
      ? `<img src="${LOGOS[team.id]}" class="team-logo-img" alt="${team.id}" onerror="this.style.display='none'">`
      : '';

    const qualCell = finalView
      ? (idx < 4
          ? '<span class="status-badge status-qualified">Qualified</span>'
          : '<span class="status-badge status-eliminated">Eliminated</span>')
      : `<span class="qual-percent">${pct.toFixed(1)}%</span>`;

    const statusCell = finalView
      ? (idx < 4 ? '🏆' : '—')
      : statusBadge(pct);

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
      <td>${qualCell}</td>
      <td>${statusCell}</td>
    `;

    tableBody.appendChild(row);
  });
}

/* ─────────────────────────────────────────────────────────────────────────────
   HELPERS
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Build a qual % map for a completed season.
 * Uses qualificationData from the JSON if present; otherwise derives
 * top-4 from the sorted standings.
 *
 * @param {Array} teams
 * @returns {Object} { teamId: number }
 */
function buildFinalQualPct(teams) {
  if (seasonData.qualificationData) return seasonData.qualificationData;

  const sorted = [...teams].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.wins   !== a.wins)   return b.wins   - a.wins;
    return b.nrr - a.nrr;
  });

  const result = {};
  sorted.forEach((t, i) => { result[t.id] = i < 4 ? 100 : 0; });
  return result;
}

/**
 * Return a coloured status badge based on Monte Carlo qualification %.
 *
 * ≥ 75 %  → Qualified  (green)
 * ≥ 40 %  → Strong     (blue)
 * ≥ 15 %  → Contender  (amber)
 *  < 15 % → Weak       (red)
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

/* ─────────────────────────────────────────────────────────────────────────────
   EVENT WIRING
   ───────────────────────────────────────────────────────────────────────────── */

seasonSelect.addEventListener('change', () => loadSeason(seasonSelect.value));

resetBtn.addEventListener('click', () => {
  predictions = {};
  saveSeasonState();
  renderSeason();
});

/* ─────────────────────────────────────────────────────────────────────────────
   BOOT
   ───────────────────────────────────────────────────────────────────────────── */
buildSeasonSelector();
loadSeason(getSavedSeasonKey());
