const Simulator = {
    /**
     * Runs a Monte Carlo simulation of the remaining unpredicted matches.
     * Iterates x times computing random match winners and tracks how many times
     * each team places in the Top 4.
     */
    simulate: function(currentTeams, currentMatches, iterations = 5000) {
        const probabilities = {};
        currentTeams.forEach(t => probabilities[t.id] = 0);

        const unpredictedMatches = currentMatches.filter(m => !m.winner);

        // If no matches left, just seeใคร top 4 right now
        if (unpredictedMatches.length === 0) {
            const sorted = [...currentTeams].sort((a, b) => {
                if (b.points !== a.points) return b.points - a.points;
                if (b.wins !== a.wins) return b.wins - a.wins;
                return b.nrr - a.nrr;
            });
            for(let i=0; i<4; i++) {
                if(sorted[i]) probabilities[sorted[i].id] = iterations;
            }
        } else {
            for (let i = 0; i < iterations; i++) {
                // Shallow clone for rapid algorithmic simulation
                const simTeams = currentTeams.map(t => ({
                    id: t.id,
                    points: t.points,
                    wins: t.wins,
                    nrr: t.nrr
                }));

                // Randomly decide outcomes
                unpredictedMatches.forEach(match => {
                    const winnerId = Math.random() > 0.5 ? match.team1 : match.team2;
                    const loserId = winnerId === match.team1 ? match.team2 : match.team1;

                    const winner = simTeams.find(t => t.id === winnerId);
                    const loser = simTeams.find(t => t.id === loserId);

                    if (winner && loser) {
                        winner.points += 2;
                        winner.wins += 1;
                        winner.nrr += 0.05; // Nominal simulated NRR bump
                        loser.nrr -= 0.05;
                    }
                });

                // Sort simulated finishes by Points > Wins > NRR
                simTeams.sort((a, b) => {
                    if (b.points !== a.points) return b.points - a.points;
                    if (b.wins !== a.wins) return b.wins - a.wins;
                    return b.nrr - a.nrr;
                });

                // Top 4 placed teams get a +1 tally over total iterations
                for (let j = 0; j < 4; j++) {
                    if(simTeams[j]) probabilities[simTeams[j].id]++;
                }
            }
        }

        // Convert raw tallies back to display percentages
        const exactResults = {};
        for(const id in probabilities) {
            exactResults[id] = ((probabilities[id] / iterations) * 100).toFixed(1);
        }
        return exactResults;
    },

    /**
     * Pure Static Local JSON loader natively deployed side-by-side on Pages.
     * Guaranteed NO REST network CORS failures!
     */
    fetchData: async function() {
        try {
            const res = await fetch('data/ipl2026.json');
            if (!res.ok) throw new Error("Local Database missing or unreadable.");
            const data = await res.json();
            return data;
        } catch (e) {
            console.error("Local JSON Loading Error:", e);
            throw e;
        }
    }
};
