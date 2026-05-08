const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");

const POINTS_TABLE_URL =
  "https://www.espncricinfo.com/series/ipl-2026-1510719/points-table-standings";

const FIXTURES_URL =
  "https://www.espncricinfo.com/series/ipl-2026-1510719/match-schedule-fixtures-and-results";

async function scrapePointsTable(page) {
  console.log("Opening points table...");

  await page.goto(POINTS_TABLE_URL, {
    waitUntil: "networkidle",
    timeout: 60000,
  });

  await page.waitForTimeout(8000);

  console.log("Scraping points table...");

  const standings = await page.evaluate(() => {
    const tables = document.querySelectorAll("table");

    console.log("Tables found:", tables.length);

    const teams = [];

    tables.forEach((table) => {
      const rows = table.querySelectorAll("tbody tr");

      rows.forEach((row) => {
        const cols = row.querySelectorAll("td");

        if (cols.length < 8) return;

        const teamName =
          cols[0]?.innerText
            ?.replace(/\n/g, " ")
            ?.replace(/\s+/g, " ")
            ?.trim() || "";

        if (!teamName) return;

        teams.push({
          name: teamName,
          played: parseInt(cols[1]?.innerText || "0"),
          wins: parseInt(cols[2]?.innerText || "0"),
          losses: parseInt(cols[3]?.innerText || "0"),
          points: parseInt(cols[6]?.innerText || "0"),
          nrr: parseFloat(cols[7]?.innerText || "0"),
        });
      });
    });

    return teams;
  });

  console.log("Standings scraped:", standings.length);

  return standings;
}

async function scrapeFixtures(page) {
  console.log("Opening fixtures page...");

  await page.goto(FIXTURES_URL, {
    waitUntil: "networkidle",
    timeout: 60000,
  });

  await page.waitForTimeout(8000);

  console.log("Scraping fixtures...");

  const matches = await page.evaluate(() => {
    const sections = Array.from(document.querySelectorAll("section"));

    const fixtures = [];

    sections.forEach((section) => {
      const text = section.innerText;

      if (!text.includes("vs")) return;

      const lines = text
        .split("\n")
        .map((x) => x.trim())
        .filter(Boolean);

      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase() === "vs") {
          const team1 = lines[i - 1];
          const team2 = lines[i + 1];

          if (!team1 || !team2) continue;

          fixtures.push({
            matchNumber: fixtures.length + 1,
            team1,
            team2,
          });

          break;
        }
      }
    });

    return fixtures;
  });

  console.log("Fixtures scraped:", matches.length);

  return matches;
}

async function updateIPLData() {
  const browser = await chromium.launch({
    headless: false,
  });

  const page = await browser.newPage();

  try {
    const standings = await scrapePointsTable(page);
    const upcomingMatches = await scrapeFixtures(page);

    const finalData = {
      season: "2026",
      lastUpdated: new Date().toLocaleString(),
      standings,
      upcomingMatches,
    };

    const outputPath = path.join(
      __dirname,
      "..",
      "data",
      "ipl2026.json"
    );

    fs.writeFileSync(outputPath, JSON.stringify(finalData, null, 2));

    console.log("================================");
    console.log("IPL DATA UPDATED SUCCESSFULLY");
    console.log("Saved to:");
    console.log(outputPath);
    console.log("================================");
  } catch (err) {
    console.error(err);
  }

  await browser.close();
}

updateIPLData();