/**
 * simulator.js
 * ─────────────────────────────────────────────────────────────────────────────
 * Monte Carlo playoff qualification simulator for IPL.
 *
 * Core idea:
 *   Each team plays 14 league matches total. Given the current standings and
 *   the list of remaining (upcoming) matches, we simulate the rest of the
 *   season thousands of times with random outcomes and count how often each
 *   team finishes in the Top 4.
 *
 * Why Monte Carlo?
 *   It naturally handles every edge case — NRR tiebreakers, teams with many
 *   games left, mid-table congestion — without hard-coded thresholds.
 *   A team on 6 points with 8 games left can still qualify; a team on 14
 *   points with 0 games left might not if others overtake them.
 *
 * Inputs expected per team object:
 *   { id, points, wins, nrr }
 *
 * Inputs expected per match object:
 *   { team1, team2, winner? }   ← winner is set when user predicts an outcome
 *
 * Returns:
 *   { teamId: "XX.X" }   ← qualification % string for each team
 */

const Simulator = {

  // ─── Public API ────────────────────────────────────────────────────────────

  /**
   * Run the simulation.
   *
   * @param {Array}  teams      - Current standings (team objects)
   * @param {Array}  matches    - All upcoming matches (with optional .winner)
   * @param {number} iterations - Simulation runs (default 10 000 for accuracy)
   * @returns {Object}          - { teamId: percentString }
   */
  simulate(teams, matches, iterations = 10000) {
    // Count how many times each team lands in the Top 4 across all runs
    const top4Tally = {};
    teams.forEach(t => (top4Tally[t.id] = 0));

    // Separate already-predicted matches from truly random ones
    const decided   = matches.filter(m =>  m.winner);
    const undecided = matches.filter(m => !m.winner);

    // Apply the user's predictions to a base standings snapshot once,
    // so we don't redo this work inside the hot loop.
    const baseTeams = this._applyDecided(teams, decided);

    if (undecided.length === 0) {
      // Nothing left to simulate — rank the current state directly
      const sorted = this._sort([...baseTeams]);
      for (let i = 0; i < 4 && sorted[i]; i++) {
        top4Tally[sorted[i].id] = iterations; // 100 % for top 4
      }
    } else {
      for (let i = 0; i < iterations; i++) {
        // Clone base standings for this run
        const simTeams = baseTeams.map(t => ({ ...t }));

        // Randomly resolve every undecided match
        for (const match of undecided) {
          // 50/50 coin flip — no team is inherently favoured
          const winnerId = Math.random() < 0.5 ? match.team1 : match.team2;
          const loserId  = winnerId === match.team1 ? match.team2 : match.team1;

          const winner = simTeams.find(t => t.id === winnerId);
          const loser  = simTeams.find(t => t.id === loserId);

          if (winner && loser) {
            winner.points += 2;
            winner.wins   += 1;
            // Simulate a realistic NRR swing: random between +0.02 and +0.15
            const nrrSwing = 0.02 + Math.random() * 0.13;
            winner.nrr += nrrSwing;
            loser.nrr  -= nrrSwing;
          }
        }

        // Rank by IPL tiebreaker order: Points → Wins → NRR
        this._sort(simTeams);

        // Credit the top 4
        for (let j = 0; j < 4 && simTeams[j]; j++) {
          top4Tally[simTeams[j].id]++;
        }
      }
    }

    // Convert tallies to percentage strings
    const result = {};
    for (const id in top4Tally) {
      result[id] = ((top4Tally[id] / iterations) * 100).toFixed(1);
    }
    return result;
  },

  // ─── Private helpers ───────────────────────────────────────────────────────

  /**
   * Apply a set of already-decided matches to a copy of the standings.
   * Used to fold in the user's predictions before the simulation loop.
   *
   * @param {Array} teams   - Original standings
   * @param {Array} decided - Matches that have a .winner set
   * @returns {Array}       - New standings array (originals untouched)
   */
  _applyDecided(teams, decided) {
    const copy = teams.map(t => ({ ...t }));

    for (const match of decided) {
      const winner = copy.find(t => t.id === match.winner);
      const loser  = copy.find(t => t.id === (match.winner === match.team1 ? match.team2 : match.team1));

      if (winner && loser) {
        winner.points += 2;
        winner.wins   += 1;
        winner.nrr    += 0.05;
        loser.nrr     -= 0.05;
      }
    }

    return copy;
  },

  /**
   * Sort a teams array in-place by Points → Wins → NRR (descending).
   * Returns the same array for chaining convenience.
   *
   * @param {Array} teams
   * @returns {Array}
   */
  _sort(teams) {
    return teams.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.wins   !== a.wins)   return b.wins   - a.wins;
      return b.nrr - a.nrr;
    });
  },
};
