/**
 * admin.js — IPL Admin Panel
 * ─────────────────────────────────────────────────────────────────────────────
 * Fully local, no backend, no database.
 *
 * Architecture:
 *   1. Password gate  — hardcoded password checked client-side
 *   2. Season loader  — fetches data/ipl20XX.json into memory
 *   3. Three tabs     — Fixtures, Results, Standings (all edit in-memory)
 *   4. Export         — serialises in-memory state → downloads ipl20XX.json
 *
 * Future-proofing:
 *   The season selector drives which JSON file is loaded.
 *   Adding IPL 2027 = add <option value="ipl2027"> in admin.html and drop
 *   data/ipl2027.json in the data/ folder. Zero code changes needed.
 *
 * Safety:
 *   This file never touches index.html, script.js, simulator.js or style.css.
 *   The public predictor is completely unaffected.
 */

'use strict';

/* ─────────────────────────────────────────────────────────────────────────────
   CONFIGURATION
   ─────────────────────────────────────────────────────────────────────────────
   Change ADMIN_PASSWORD to whatever you want.
   For a real deployment, move this to a server-side check.
   ───────────────────────────────────────────────────────────────────────────── */
const ADMIN_PASSWORD = 'ipl2026admin';

/** Map of team IDs → logo paths (mirrors script.js) */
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
   IN-MEMORY STATE
   ───────────────────────────────────────────────────────────────────────────── */

/** The full JSON object currently loaded into memory */
let state = {
  season:          '',
  lastUpdated:     '',
  standings:       [],   // Array of team objects
  upcomingMatches: [],   // Array of match objects
};

/** Which season file is active, e.g. "ipl2026" */
let activeSeason = 'ipl2026';

/** Whether there are unsaved in-memory changes */
let isDirty = false;

/* ─────────────────────────────────────────────────────────────────────────────
   DOM REFERENCES
   ───────────────────────────────────────────────────────────────────────────── */
const loginScreen    = document.getElementById('login-screen');
const adminShell     = document.getElementById('admin-shell');
const loginForm      = document.getElementById('login-form');
const passwordInput  = document.getElementById('password-input');
const loginError     = document.getElementById('login-error');
const logoutBtn      = document.getElementById('logout-btn');
const seasonSelect   = document.getElementById('season-select');
const navTabs        = document.querySelectorAll('.nav-tab');
const tabPanels      = document.querySelectorAll('.tab-panel');
const exportBtn      = document.getElementById('export-btn');
const reloadBtn      = document.getElementById('reload-btn');
const exportSummary  = document.getElementById('export-summary');
const exportLabel    = document.getElementById('export-season-label');
const unsavedDot     = document.getElementById('unsaved-dot');
const toastEl        = document.getElementById('toast');
const confirmOverlay = document.getElementById('confirm-overlay');
const confirmTitle   = document.getElementById('confirm-title');
const confirmMsg     = document.getElementById('confirm-message');
const confirmOkBtn   = document.getElementById('confirm-ok');
const confirmCancelBtn = document.getElementById('confirm-cancel');

// Tab-specific
const fixturesTbody  = document.getElementById('fixtures-tbody');
const fixturesEmpty  = document.getElementById('fixtures-empty');
const addFixtureBtn  = document.getElementById('add-fixture-btn');

const resultsTbody   = document.getElementById('results-tbody');
const resultsEmpty   = document.getElementById('results-empty');

const standingsTbody = document.getElementById('standings-tbody');
const standingsEmpty = document.getElementById('standings-empty');
const addTeamBtn     = document.getElementById('add-team-btn');

/* ─────────────────────────────────────────────────────────────────────────────
   UTILITY HELPERS
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Escape a string for safe insertion into an HTML attribute value.
 * Prevents XSS from JSON data containing quotes or angle brackets.
 */
function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Show a brief toast notification.
 * @param {string} message
 * @param {'success'|'error'|'info'} type
 */
function toast(message, type = 'info') {
  toastEl.textContent = message;
  toastEl.className = `show toast-${type}`;
  clearTimeout(toastEl._timer);
  toastEl._timer = setTimeout(() => {
    toastEl.className = toastEl.className.replace('show', '').trim();
  }, 3000);
}

/**
 * Show a confirmation dialog and resolve with true/false.
 * @param {string} title
 * @param {string} message
 * @returns {Promise<boolean>}
 */
function confirm(title, message) {
  return new Promise(resolve => {
    confirmTitle.textContent   = title;
    confirmMsg.textContent     = message;
    confirmOverlay.classList.add('visible');

    const cleanup = result => {
      confirmOverlay.classList.remove('visible');
      confirmOkBtn.onclick     = null;
      confirmCancelBtn.onclick = null;
      resolve(result);
    };

    confirmOkBtn.onclick     = () => cleanup(true);
    confirmCancelBtn.onclick = () => cleanup(false);
  });
}

/**
 * Mark state as dirty (unsaved changes exist).
 */
function markDirty() {
  isDirty = true;
  unsavedDot.style.display = 'inline-block';
}

/**
 * Mark state as clean (just saved/exported).
 */
function markClean() {
  isDirty = false;
  unsavedDot.style.display = 'none';
}

/**
 * Return a logo <img> tag for a team ID, or an empty string if unknown.
 */
function logoImg(id, size = 26) {
  const src = LOGOS[id?.toUpperCase()];
  if (!src) return `<span style="display:inline-block;width:${size}px;"></span>`;
  return `<img src="${src}" width="${size}" height="${size}"
               style="object-fit:contain;vertical-align:middle;filter:drop-shadow(0 1px 3px rgba(0,0,0,.4))"
               alt="${esc(id)}" onerror="this.style.display='none'">`;
}

/**
 * Format a date string (YYYY-MM-DD) as "9 May 2026".
 */
function fmtDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d)) return dateStr;
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Update the export bar summary line.
 */
function updateSummary() {
  const t = state.standings.length;
  const m = state.upcomingMatches.length;
  exportSummary.textContent = `${t} team${t !== 1 ? 's' : ''} · ${m} upcoming match${m !== 1 ? 'es' : ''}`;
  exportLabel.textContent   = `IPL ${state.season || activeSeason.replace('ipl', '')}`;
}

/* ─────────────────────────────────────────────────────────────────────────────
   JSON HELPERS
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Deep-clone the current in-memory state into a clean JSON-serialisable object.
 * Preserves the exact schema used by script.js / simulator.js.
 */
function buildExportObject() {
  return {
    season:          state.season,
    lastUpdated:     new Date().toISOString().split('T')[0], // YYYY-MM-DD
    standings:       state.standings.map(t => ({
      id:      t.id,
      name:    t.name,
      played:  Number(t.played)  || 0,
      wins:    Number(t.wins)    || 0,
      losses:  Number(t.losses)  || 0,
      points:  Number(t.points)  || 0,
      nrr:     parseFloat(t.nrr) || 0,
    })),
    upcomingMatches: state.upcomingMatches.map(m => ({
      matchNumber: Number(m.matchNumber) || 0,
      team1:       m.team1,
      team2:       m.team2,
      venue:       m.venue  || '',
      date:        m.date   || '',
    })),
  };
}

/**
 * Trigger a browser download of the current state as a JSON file.
 * The filename matches the season, e.g. "ipl2026.json".
 */
function downloadJSON() {
  const obj      = buildExportObject();
  const json     = JSON.stringify(obj, null, 2);
  const blob     = new Blob([json], { type: 'application/json' });
  const url      = URL.createObjectURL(blob);
  const filename = `${activeSeason}.json`;

  const a    = document.createElement('a');
  a.href     = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);

  markClean();
  toast(`✓ ${filename} downloaded. Replace data/${filename} and refresh the predictor.`, 'success');
}

/* ─────────────────────────────────────────────────────────────────────────────
   DATA LOADING
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * Fetch data/{season}.json and load it into memory.
 * Re-renders all three tabs after loading.
 *
 * @param {string} season - e.g. "ipl2026"
 */
async function loadSeason(season) {
  activeSeason = season;
  const url = `./data/${season}.json`;

  try {
    const res = await fetch(`${url}?v=${Date.now()}`);
    if (!res.ok) throw new Error(`HTTP ${res.status} — ${url} not found`);
    const data = await res.json();

    state.season          = data.season          || season.replace('ipl', '');
    state.lastUpdated     = data.lastUpdated      || '';
    state.standings       = (data.standings       || []).map(t => ({ ...t }));
    state.upcomingMatches = (data.upcomingMatches || []).map(m => ({ ...m }));

    markClean();
    renderAll();
    updateSummary();
    toast(`Loaded ${url}`, 'success');
  } catch (err) {
    console.error('Failed to load season data:', err);
    toast(`Could not load ${url} — ${err.message}`, 'error');
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
   RENDER — FIXTURES TAB
   ───────────────────────────────────────────────────────────────────────────── */

function renderFixtures() {
  const matches = state.upcomingMatches;
  fixturesEmpty.style.display = matches.length === 0 ? 'block' : 'none';
  fixturesTbody.innerHTML = '';

  matches.forEach((match, idx) => {
    const tr = document.createElement('tr');
    tr.dataset.idx = idx;

    tr.innerHTML = `
      <td style="color:var(--text-muted);font-size:0.78rem;">${idx + 1}</td>
      <td>
        <input class="form-input num-input" type="number" min="1"
               value="${esc(match.matchNumber)}" data-field="matchNumber" data-idx="${idx}">
      </td>
      <td>
        <input class="form-input id-input" type="text" maxlength="6"
               value="${esc(match.team1)}" data-field="team1" data-idx="${idx}"
               placeholder="e.g. RCB" style="text-transform:uppercase">
      </td>
      <td>
        <input class="form-input id-input" type="text" maxlength="6"
               value="${esc(match.team2)}" data-field="team2" data-idx="${idx}"
               placeholder="e.g. MI" style="text-transform:uppercase">
      </td>
      <td>
        <input class="form-input venue-input" type="text"
               value="${esc(match.venue)}" data-field="venue" data-idx="${idx}"
               placeholder="City / Stadium">
      </td>
      <td>
        <input class="form-input" type="date"
               value="${esc(match.date)}" data-field="date" data-idx="${idx}"
               style="min-width:130px">
      </td>
      <td>
        <button class="btn btn-danger btn-sm delete-fixture-btn" data-idx="${idx}"
                title="Delete fixture">✕</button>
      </td>
    `;

    fixturesTbody.appendChild(tr);
  });

  // Live-edit: update state on every input change
  fixturesTbody.querySelectorAll('.form-input').forEach(input => {
    input.addEventListener('input', () => {
      const idx   = parseInt(input.dataset.idx, 10);
      const field = input.dataset.field;
      let val     = input.value;
      if (field === 'team1' || field === 'team2') val = val.toUpperCase();
      if (field === 'matchNumber') val = parseInt(val, 10) || 0;
      state.upcomingMatches[idx][field] = val;
      markDirty();
      updateSummary();
    });
  });

  // Delete buttons
  fixturesTbody.querySelectorAll('.delete-fixture-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx   = parseInt(btn.dataset.idx, 10);
      const match = state.upcomingMatches[idx];
      const ok    = await confirm(
        'Delete Fixture',
        `Remove Match ${match.matchNumber}: ${match.team1} vs ${match.team2}?`
      );
      if (!ok) return;
      state.upcomingMatches.splice(idx, 1);
      markDirty();
      renderFixtures();
      renderResults(); // Keep results tab in sync
      updateSummary();
      toast('Fixture deleted.', 'info');
    });
  });
}

/* ─────────────────────────────────────────────────────────────────────────────
   RENDER — RESULTS TAB
   ───────────────────────────────────────────────────────────────────────────── */

function renderResults() {
  const matches = state.upcomingMatches;
  resultsEmpty.style.display = matches.length === 0 ? 'block' : 'none';
  resultsTbody.innerHTML = '';

  matches.forEach((match, idx) => {
    const tr = document.createElement('tr');

    tr.innerHTML = `
      <td><strong>M${match.matchNumber}</strong></td>
      <td>
        <div style="display:flex;align-items:center;gap:0.4rem;">
          ${logoImg(match.team1, 22)}
          <span>${esc(match.team1)}</span>
        </div>
      </td>
      <td>
        <div style="display:flex;align-items:center;gap:0.4rem;">
          ${logoImg(match.team2, 22)}
          <span>${esc(match.team2)}</span>
        </div>
      </td>
      <td style="color:var(--text-secondary);font-size:0.82rem;">${esc(match.venue || '—')}</td>
      <td style="color:var(--text-secondary);font-size:0.82rem;white-space:nowrap;">${fmtDate(match.date)}</td>
      <td>
        <select class="winner-select" data-idx="${idx}">
          <option value="">— Select winner —</option>
          <option value="${esc(match.team1)}">${esc(match.team1)}</option>
          <option value="${esc(match.team2)}">${esc(match.team2)}</option>
        </select>
      </td>
      <td>
        <button class="btn btn-success btn-sm confirm-result-btn" data-idx="${idx}"
                disabled title="Select a winner first">
          ✓ Confirm
        </button>
      </td>
    `;

    resultsTbody.appendChild(tr);
  });

  // Enable confirm button only when a winner is selected
  resultsTbody.querySelectorAll('.winner-select').forEach(sel => {
    sel.addEventListener('change', () => {
      const idx = parseInt(sel.dataset.idx, 10);
      const confirmBtn = resultsTbody.querySelector(`.confirm-result-btn[data-idx="${idx}"]`);
      confirmBtn.disabled = !sel.value;
    });
  });

  // Confirm result: update standings + remove fixture
  resultsTbody.querySelectorAll('.confirm-result-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx    = parseInt(btn.dataset.idx, 10);
      const match  = state.upcomingMatches[idx];
      const sel    = resultsTbody.querySelector(`.winner-select[data-idx="${idx}"]`);
      const winner = sel.value;
      if (!winner) return;

      const loser = winner === match.team1 ? match.team2 : match.team1;
      const ok    = await confirm(
        'Confirm Result',
        `Record ${winner} as winner of Match ${match.matchNumber}?\n\nThis will update standings and remove the fixture.`
      );
      if (!ok) return;

      applyResult(winner, loser);

      // Remove the fixture from upcoming list
      state.upcomingMatches.splice(idx, 1);

      markDirty();
      renderAll();
      updateSummary();
      toast(`✓ Result recorded: ${winner} beat ${loser}`, 'success');
    });
  });
}

/**
 * Apply a match result to the in-memory standings.
 * Increments winner's W/Pts/M and loser's L/M.
 *
 * @param {string} winnerId - Team ID of the winner
 * @param {string} loserId  - Team ID of the loser
 */
function applyResult(winnerId, loserId) {
  const winner = state.standings.find(t => t.id === winnerId);
  const loser  = state.standings.find(t => t.id === loserId);

  if (winner) {
    winner.wins   = (Number(winner.wins)   || 0) + 1;
    winner.played = (Number(winner.played) || 0) + 1;
    winner.points = (Number(winner.points) || 0) + 2;
  }

  if (loser) {
    loser.losses = (Number(loser.losses) || 0) + 1;
    loser.played = (Number(loser.played) || 0) + 1;
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
   RENDER — STANDINGS TAB
   ───────────────────────────────────────────────────────────────────────────── */

function renderStandings() {
  const teams = state.standings;
  standingsEmpty.style.display = teams.length === 0 ? 'block' : 'none';
  standingsTbody.innerHTML = '';

  // Sort by points desc for display (doesn't mutate state order)
  const sorted = [...teams]
    .map((t, originalIdx) => ({ ...t, _idx: originalIdx }))
    .sort((a, b) => (b.points - a.points) || (b.wins - a.wins) || (b.nrr - a.nrr));

  sorted.forEach(team => {
    const idx = team._idx; // index into state.standings
    const tr  = document.createElement('tr');

    const nrrVal = parseFloat(team.nrr) || 0;
    const nrrDisplay = (nrrVal >= 0 ? '+' : '') + nrrVal.toFixed(3);

    tr.innerHTML = `
      <td>${logoImg(team.id, 26)}</td>
      <td>
        <input class="form-input id-input" type="text" maxlength="6"
               value="${esc(team.id)}" data-field="id" data-idx="${idx}"
               placeholder="RCB" style="text-transform:uppercase">
      </td>
      <td>
        <input class="form-input name-input" type="text"
               value="${esc(team.name)}" data-field="name" data-idx="${idx}"
               placeholder="Team full name">
      </td>
      <td>
        <input class="form-input num-input" type="number" min="0"
               value="${team.played}" data-field="played" data-idx="${idx}">
      </td>
      <td>
        <input class="form-input num-input" type="number" min="0"
               value="${team.wins}" data-field="wins" data-idx="${idx}">
      </td>
      <td>
        <input class="form-input num-input" type="number" min="0"
               value="${team.losses}" data-field="losses" data-idx="${idx}">
      </td>
      <td>
        <input class="form-input num-input" type="number" min="0"
               value="${team.points}" data-field="points" data-idx="${idx}">
      </td>
      <td>
        <input class="form-input nrr-input" type="text"
               value="${nrrDisplay}" data-field="nrr" data-idx="${idx}"
               placeholder="+0.000">
      </td>
      <td>
        <button class="btn btn-danger btn-sm delete-team-btn" data-idx="${idx}"
                title="Remove team">✕</button>
      </td>
    `;

    standingsTbody.appendChild(tr);
  });

  // Live-edit
  standingsTbody.querySelectorAll('.form-input').forEach(input => {
    input.addEventListener('input', () => {
      const idx   = parseInt(input.dataset.idx, 10);
      const field = input.dataset.field;
      let val     = input.value;

      if (field === 'id')   val = val.toUpperCase();
      if (['played','wins','losses','points'].includes(field)) val = parseInt(val, 10) || 0;
      if (field === 'nrr')  val = parseFloat(val) || 0;

      state.standings[idx][field] = val;
      markDirty();
      updateSummary();

      // Refresh logo column if ID changed
      if (field === 'id') {
        const logoCell = input.closest('tr').querySelector('td:first-child');
        logoCell.innerHTML = logoImg(val, 26);
      }
    });
  });

  // Delete team
  standingsTbody.querySelectorAll('.delete-team-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      const idx  = parseInt(btn.dataset.idx, 10);
      const team = state.standings[idx];
      const ok   = await confirm(
        'Remove Team',
        `Remove ${team.name || team.id} from the standings?`
      );
      if (!ok) return;
      state.standings.splice(idx, 1);
      markDirty();
      renderStandings();
      updateSummary();
      toast('Team removed.', 'info');
    });
  });
}

/* ─────────────────────────────────────────────────────────────────────────────
   RENDER ALL
   ───────────────────────────────────────────────────────────────────────────── */

function renderAll() {
  renderFixtures();
  renderResults();
  renderStandings();
}

/* ─────────────────────────────────────────────────────────────────────────────
   ADD ROW HELPERS
   ───────────────────────────────────────────────────────────────────────────── */

function addBlankFixture() {
  // Find the next match number (max existing + 1)
  const maxNum = state.upcomingMatches.reduce((m, x) => Math.max(m, x.matchNumber || 0), 0);
  state.upcomingMatches.push({
    matchNumber: maxNum + 1,
    team1:       '',
    team2:       '',
    venue:       '',
    date:        '',
  });
  markDirty();
  renderFixtures();
  renderResults();
  updateSummary();

  // Scroll to the new row and focus the first input
  const rows = fixturesTbody.querySelectorAll('tr');
  const last = rows[rows.length - 1];
  if (last) {
    last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const firstInput = last.querySelector('input');
    if (firstInput) setTimeout(() => firstInput.focus(), 150);
  }
}

function addBlankTeam() {
  state.standings.push({
    id:     '',
    name:   '',
    played: 0,
    wins:   0,
    losses: 0,
    points: 0,
    nrr:    0,
  });
  markDirty();
  renderStandings();
  updateSummary();

  const rows = standingsTbody.querySelectorAll('tr');
  const last = rows[rows.length - 1];
  if (last) {
    last.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const firstInput = last.querySelector('input');
    if (firstInput) setTimeout(() => firstInput.focus(), 150);
  }
}

/* ─────────────────────────────────────────────────────────────────────────────
   TAB SWITCHING
   ───────────────────────────────────────────────────────────────────────────── */

function switchTab(tabName) {
  navTabs.forEach(t => t.classList.toggle('active', t.dataset.tab === tabName));
  tabPanels.forEach(p => {
    const isActive = p.id === `tab-${tabName}`;
    p.classList.toggle('active', isActive);
  });
}

/* ─────────────────────────────────────────────────────────────────────────────
   LOGIN / LOGOUT
   ───────────────────────────────────────────────────────────────────────────── */

function showAdmin() {
  loginScreen.style.display = 'none';
  adminShell.classList.add('visible');
  loadSeason(activeSeason);
}

function showLogin() {
  adminShell.classList.remove('visible');
  loginScreen.style.display = 'flex';
  passwordInput.value = '';
  loginError.classList.remove('visible');
}

/* ─────────────────────────────────────────────────────────────────────────────
   EVENT WIRING
   ───────────────────────────────────────────────────────────────────────────── */

// Login form submit
loginForm.addEventListener('submit', e => {
  e.preventDefault();
  if (passwordInput.value === ADMIN_PASSWORD) {
    loginError.classList.remove('visible');
    showAdmin();
  } else {
    loginError.classList.add('visible');
    passwordInput.value = '';
    passwordInput.focus();
  }
});

// Logout
logoutBtn.addEventListener('click', async () => {
  if (isDirty) {
    const ok = await confirm(
      'Unsaved Changes',
      'You have unsaved changes. Logging out will discard them. Continue?'
    );
    if (!ok) return;
  }
  showLogin();
});

// Season selector
seasonSelect.addEventListener('change', async () => {
  if (isDirty) {
    const ok = await confirm(
      'Switch Season',
      'You have unsaved changes. Switching seasons will discard them. Continue?'
    );
    if (!ok) {
      // Revert selector to current season
      seasonSelect.value = activeSeason;
      return;
    }
  }
  loadSeason(seasonSelect.value);
});

// Tab navigation
navTabs.forEach(tab => {
  tab.addEventListener('click', () => switchTab(tab.dataset.tab));
});

// Add fixture
addFixtureBtn.addEventListener('click', addBlankFixture);

// Add team
addTeamBtn.addEventListener('click', addBlankTeam);

// Export / download
exportBtn.addEventListener('click', downloadJSON);

// Reload from disk
reloadBtn.addEventListener('click', async () => {
  if (isDirty) {
    const ok = await confirm(
      'Reload JSON',
      'Reloading will discard all unsaved changes. Continue?'
    );
    if (!ok) return;
  }
  loadSeason(activeSeason);
});

// Close confirm dialog on overlay click
confirmOverlay.addEventListener('click', e => {
  if (e.target === confirmOverlay) {
    confirmOverlay.classList.remove('visible');
  }
});

// Keyboard: Enter to submit login, Escape to close confirm
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && confirmOverlay.classList.contains('visible')) {
    confirmOverlay.classList.remove('visible');
  }
});

/* ─────────────────────────────────────────────────────────────────────────────
   BOOT
   ───────────────────────────────────────────────────────────────────────────── */
// Start on the login screen — nothing else runs until password is correct.
showLogin();
