import fs from "node:fs";
import { pathToFileURL } from "node:url";

const cutoffs = [1, 3, 10];
const ringMiles = [0, 1, 3, 5, 10, 15, 20, 30];
const rate = (value, base) => base ? Math.round(value / base * 1000) / 10 : null;
const topWeight = (rank) => rank > 0 && rank <= 10 ? 11 - rank : 0;
const text = (value) => typeof value === "string" && value.trim() === value && value.length > 0;
const validRank = (rank, depth) => Number.isInteger(rank) && rank >= 1 && rank <= depth;
const knownAt = ({ status, depth }, cutoff) => status === "ranked" || (status === "outside_depth" && depth >= cutoff);

function validate({ date, surface, method, observations, competitors = [] }) {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date ||
      !text(surface) || !text(method) || !Array.isArray(observations) || !observations.length ||
      !Array.isArray(competitors) || competitors.some((id) => !text(id) || id === "sweetEscape") ||
      new Set(competitors).size !== competitors.length) {
    throw new Error("Expected an actual ISO date, surface, method, observations and optional unique competitor IDs");
  }

  const points = new Map();
  for (const row of observations) {
    const { keyword, lat, lng, status, rank, depth, ring, competitorRanks } = row;
    const key = JSON.stringify([keyword, lat, lng]);
    if (!text(keyword) || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
        !Number.isFinite(lng) || Math.abs(lng) > 180 || points.has(key) ||
        (ring !== undefined && !ringMiles.includes(ring)) ||
        !["ranked", "outside_depth", "unmeasured"].includes(status)) {
      throw new Error(`Invalid or repeated observation: ${key}`);
    }
    if (status === "unmeasured" ? depth != null : !Number.isInteger(depth) || depth < 1) {
      throw new Error(`Invalid inspected depth: ${key}`);
    }
    if (status === "ranked" ? !validRank(rank, depth) : rank != null) {
      throw new Error(`Invalid observed rank: ${key}`);
    }
    if (competitorRanks !== undefined) {
      if (status === "unmeasured" || !competitorRanks || typeof competitorRanks !== "object" || Array.isArray(competitorRanks)) {
        throw new Error(`Invalid competitor observations: ${key}`);
      }
      const places = new Set(rank == null ? [] : [rank]);
      for (const [id, position] of Object.entries(competitorRanks)) {
        if (!competitors.includes(id) || (position === null ? depth < 10 : !validRank(position, depth) || places.has(position))) {
          throw new Error(`Invalid competitor rank (${id}): ${key}`);
        }
        if (position !== null) places.add(position);
      }
    }
    points.set(key, row);
  }
  return points;
}

function metrics(rows, competitors) {
  const ranked = rows.filter(({ status }) => status === "ranked");
  const observed = rows.filter(({ status }) => status !== "unmeasured");
  const surveyed = rows.filter((row) => knownAt(row, 10));
  const result = {
    points: rows.length,
    checked: observed.length,
    ranked: ranked.length,
    outsideInspectedDepth: observed.length - ranked.length,
    meanObservedRank: ranked.length ? +(ranked.reduce((n, row) => n + row.rank, 0) / ranked.length).toFixed(2) : null,
    coverage: Object.fromEntries(cutoffs.map((cutoff) => {
      const eligible = rows.filter((row) => knownAt(row, cutoff)).length;
      const matches = ranked.filter(({ rank }) => rank <= cutoff).length;
      return [`top${cutoff}`, { matches, eligible, percent: rate(matches, eligible) }];
    })),
    weightedTop10VisibilityPercent: rate(surveyed.reduce((n, row) => n + topWeight(row.rank), 0), surveyed.length * 10),
  };
  if (competitors.length) {
    const matched = surveyed.filter(({ competitorRanks }) =>
      competitorRanks && competitors.every((id) => Object.hasOwn(competitorRanks, id)));
    const scores = [
      ["sweetEscape", matched.reduce((sum, row) => sum + topWeight(row.rank), 0)],
      ...competitors.map((id) => [id, matched.reduce((sum, row) => sum + topWeight(row.competitorRanks[id]), 0)]),
    ];
    const total = scores.reduce((sum, [, score]) => sum + score, 0);
    result.competitorVisibility = {
      matched: matched.length,
      sharePercent: Object.fromEntries(scores.map(([id, score]) => [id, rate(score, total)])),
    };
  }
  return result;
}

function summarize(report, points) {
  const { date, surface, method, competitors = [] } = report;
  const byKeyword = Map.groupBy(points.values(), (row) => row.keyword);
  const keywords = Object.fromEntries(Array.from(byKeyword, ([keyword, rows]) => {
    const group = metrics(rows, competitors);
    const ringGroups = Map.groupBy(rows.filter(({ ring }) => ring !== undefined), ({ ring }) => ring);
    if (ringGroups.size) {
      group.rings = Object.fromEntries(Array.from(ringGroups, ([ring, ringRows]) => [ring, metrics(ringRows, competitors)]));
    }
    return [keyword, group];
  }));
  return { date, surface, method, competitors, keywords };
}

export function reportRanks(currentReport, previousReport) {
  const points = validate(currentReport);
  const current = summarize(currentReport, points);
  if (!previousReport) return { current };
  const earlier = validate(previousReport);
  const previous = summarize(previousReport, earlier);
  const comparable = current.date > previous.date && current.surface === previous.surface &&
    current.method === previous.method && points.size === earlier.size &&
    [...points].every(([key, row]) => earlier.has(key) && earlier.get(key).ring === row.ring);
  if (!comparable) return { current, previous, comparable };

  const delta = (next, prev) => next === null || prev === null ? null : +(next - prev).toFixed(1);
  const sameCompetitors = current.competitors.length > 0 &&
    current.competitors.length === previous.competitors.length &&
    current.competitors.every((id) => previous.competitors.includes(id));
  const deltaPercent = Object.fromEntries(Object.entries(current.keywords).map(([keyword, next]) => {
    const prev = previous.keywords[keyword];
    const changes = Object.fromEntries(cutoffs.map((cutoff) => {
      const name = `top${cutoff}`;
      return [name, next.coverage[name].eligible === next.points && prev.coverage[name].eligible === prev.points
        ? delta(next.coverage[name].percent, prev.coverage[name].percent) : null];
    }));
    if (sameCompetitors) {
      const newShares = next.competitorVisibility;
      const oldShares = prev.competitorVisibility;
      changes.competitorShare = Object.fromEntries(["sweetEscape", ...current.competitors].map((id) => [
        id, newShares.matched === next.points && oldShares.matched === prev.points
          ? delta(newShares.sharePercent[id], oldShares.sharePercent[id]) : null,
      ]));
    }
    return [keyword, changes];
  }));
  return { current, previous, comparable, deltaPercent };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const files = process.argv.slice(2);
  if (!files.length || files.length > 2) {
    throw new Error("Usage: node scripts/local-rank-report.mjs <observations.json> [previous.json]");
  }
  const reports = files.map((file) => JSON.parse(fs.readFileSync(file, "utf8")));
  console.log(JSON.stringify(reportRanks(...reports), null, 2));
}
