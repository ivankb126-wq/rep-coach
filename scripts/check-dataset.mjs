// Spec 11: every dataset id used by the plan and the guides must exist in free-exercise-db.
// Missing ids fail the build. Image URLs are only reported, never fail it.
// If GitHub cannot be reached at all, it warns and passes, so an outage never blocks a deploy.
import { readdirSync, readFileSync } from 'node:fs';

const BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main';
const program = JSON.parse(readFileSync(new URL('../data/program.json', import.meta.url), 'utf8'));
const guideDir = new URL('../data/guides/', import.meta.url);
const guides = readdirSync(guideDir)
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(new URL(f, guideDir), 'utf8')));

const used = new Map(); // dataset id -> where it is used
const use = (id, where) => used.set(id, [...(used.get(id) ?? []), where]);
for (const w of Object.values(program.workouts)) {
  for (const e of w.exercises) {
    use(e.datasetId, e.id);
    for (const a of e.altDatasetIds ?? []) use(a, `${e.id} (Smith)`);
  }
}
const home = JSON.parse(readFileSync(new URL('../data/home.json', import.meta.url), 'utf8'));
for (const e of home.exercises) for (const l of e.levels) if (l.datasetId) use(l.datasetId, `${e.id} ${l.id}`);
for (const g of guides) for (const s of g.swaps) use(s.datasetId, `${g.id} swap`);

let dataset;
try {
  const r = await fetch(`${BASE}/dist/exercises.json`);
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  dataset = await r.json();
} catch (err) {
  console.warn(`::warning::Could not download free-exercise-db (${err.message}); dataset check skipped.`);
  process.exit(0);
}

const byId = new Map(dataset.map((e) => [e.id, e]));
const missing = [...used].filter(([id]) => !byId.has(id));
for (const [id, where] of missing) console.error(`::error::Dataset id ${id} (used by ${where.join(', ')}) is not in free-exercise-db.`);

let broken = 0;
for (const id of used.keys()) {
  for (const i of [0, 1]) {
    try {
      const r = await fetch(`${BASE}/exercises/${id}/${i}.jpg`, { method: 'HEAD' });
      if (!r.ok) {
        broken++;
        console.warn(`::warning::Image ${id}/${i}.jpg answered HTTP ${r.status}.`);
      }
    } catch (err) {
      broken++;
      console.warn(`::warning::Image ${id}/${i}.jpg could not be checked (${err.message}).`);
    }
  }
}

console.log(`${used.size} dataset ids checked, ${missing.length} missing, ${broken} image problems.`);
process.exit(missing.length > 0 ? 1 : 0);
