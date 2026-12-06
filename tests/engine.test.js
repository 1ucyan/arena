// Tests of the rules of the formats (public/engine.js) and of the server's check of a document
// (src/tournaments.js). Run: npm test. They take a few seconds.
import {test} from "node:test";
import assert from "node:assert/strict";
import "../public/shared.js";
import "../public/engine.js";
import {validDoc} from "../src/tournaments.js";

const E = globalThis.ArenaEngine, S = globalThis.ArenaShared;
const names = n => Array.from({length: n}, (_, i) => "Участник " + (i + 1));

/** A tournament with the draw in list order (seed 0, 1, 2…), so the pairs are known. */
function make(format, n, settings = {}) {
  const doc = E.create({name: "Турнир", sport: "Теннис", ...settings}, names(n), format);
  return settings.keepDraw ? doc : {...doc, seed: [...Array(n).keys()]};
}
const state = doc => E.derive(doc);
const open = doc => state(doc).matches.filter(m => !m.score);
/** Plays every match as it comes; by default the participant with the lower number wins 1:0. */
function playAll(doc, winner = m => Math.min(m.a, m.b), limit = 5000) {
  let at = 1;
  for (let i = 0; i < limit; i++) {
    const s = state(doc);
    if (s.champion !== null) return doc;
    const m = s.matches.find(x => !x.score);
    if (!m) return doc;
    const w = winner(m);
    doc = E.setResult(doc, m.key, w === m.a ? 1 : 0, w === m.a ? 0 : 1, null, at++);
  }
  throw Error("the tournament did not end");
}

test("shared limits are the engine's", () => {
  assert.equal(E.maxPlayers, S.MAX_PLAYERS);
  assert.equal(E.KEY, S.RESULT_KEY);
  assert.deepEqual([...E.SEEDS], [2, 4, 8]);
  assert.deepEqual(Object.keys(E.labels), [...S.FORMATS]);
});

test("single elimination of 2: one match, then a champion", () => {
  const doc = make("single", 2), s = state(doc);
  assert.equal(s.matches.length, 1);
  assert.equal(s.matches[0].label, "Финал");
  const done = state(E.setResult(doc, s.matches[0].key, 3, 1));
  assert.equal(done.champion, 0);
});

test("single elimination of 8: 7 matches and the match for third place", () => {
  const s = state(playAll(make("single", 8)));
  assert.equal(s.matches.length, 8);
  assert.equal(s.matches.filter(m => m.phase === "third").length, 1);
  assert.equal(s.champion, 0);
  assert.deepEqual(E.podium(s).map(p => p.length), [1, 1, 1]);
});

test("single elimination of 5: one first-round match, the rest have byes", () => {
  const s = state(make("single", 5));
  assert.equal(s.matches.length, 1);
  assert.deepEqual([s.matches[0].a, s.matches[0].b], [0, 1]);
  assert.deepEqual(s.byes, [2, 3, 4]);
});

test("single elimination ends for every size from 2 to 40", () => {
  for (let n = 2; n <= 40; n++) {
    const s = state(playAll(make("single", n)));
    assert.equal(s.champion, 0, "n=" + n);
    assert.equal(s.matches.length, n - 1 + (n >= 4 ? 1 : 0), "n=" + n);
  }
});

test("progress counts what the format needs and names the winner", () => {
  const doc = make("single", 6);
  assert.deepEqual(E.progress(state(doc)), {played: 0, total: 6, winner: null});
  const end = E.progress(state(playAll(doc)));
  assert.equal(end.played, 6);
  assert.equal(end.total, 6);
  assert.equal(end.winner, "Участник 1");
  assert.equal(E.progress(state(make("round", 5))).total, 10);
  assert.equal(E.progress(state(make("roundFinal", 5))).total, 11);
});

test("double elimination ends for every size from 2 to 24", () => {
  for (let n = 2; n <= 24; n++) {
    const s = state(playAll(make("double", n, {finalReset: false})));
    assert.equal(s.champion, 0, "n=" + n);
    assert.equal(s.matches.length, 2 * n - 2, "n=" + n);
  }
});

test("double elimination: everyone but the champion loses twice", () => {
  const s = state(playAll(make("double", 9, {finalReset: false})));
  const losses = new Map();
  for (const m of s.matches) { const l = m.winner === m.a ? m.b : m.a; losses.set(l, (losses.get(l) ?? 0) + 1); }
  assert.equal(losses.get(0), undefined);
  for (let id = 1; id < 9; id++) assert.equal(losses.get(id), 2, "id " + id);
});

test("double elimination: the extra final is played when the lower bracket wins the first", () => {
  // Participant 0 wins every match except the first final, which the lower bracket's finalist takes.
  const play = reset => {
    let firstFinal = true;
    return state(playAll(make("double", 4, {finalReset: reset}), m => {
      if (m.phase === "final" && firstFinal) { firstFinal = false; return m.a === 0 ? m.b : m.a; }
      return Math.min(m.a, m.b);
    }));
  };
  const withReset = play(true), without = play(false);
  assert.equal(withReset.matches.filter(m => m.phase === "final").length, 2);
  assert.equal(without.matches.filter(m => m.phase === "final").length, 1);
  assert.notEqual(without.champion, 0);
});

test("round robin of 4: 6 matches, each pair once", () => {
  const s = state(make("round", 4));
  assert.equal(s.matches.length, 6);
  const pairs = new Set(s.matches.map(m => Math.min(m.a, m.b) + "-" + Math.max(m.a, m.b)));
  assert.equal(pairs.size, 6);
});

test("round robin: points win/draw/loss and the champion from the table", () => {
  let doc = make("round", 3, {allowDraw: true, points: {win: 3, draw: 1, loss: 0}});
  const keys = state(doc).matches.map(m => m.key);
  doc = E.setResult(doc, keys[0], 2, 2);
  doc = playAll(doc);
  const s = state(doc), rows = E.table(s, null);
  assert.equal(s.champion, rows[0].id);
  assert.equal(rows.reduce((n, r) => n + r.d, 0), 2);
  assert.ok(rows.every(r => r.pts === 3 * r.w + r.d));
});

test("tie-break order: goal difference before goals scored, or the other way round", () => {
  // 0 beats 1 5:0 and loses to 2 0:1; 1 beats 2 1:0; 2: … every one has 2 points of one win.
  const base = make("round", 3, {tiebreak: ["diff", "for", "h2h", "wins"]});
  let doc = base;
  for (const m of state(doc).matches) {
    const [a, b] = [m.a, m.b], score = {"0-1": [5, 0], "0-2": [0, 1], "1-2": [3, 2]}[Math.min(a, b) + "-" + Math.max(a, b)];
    doc = E.setResult(doc, m.key, a < b ? score[0] : score[1], a < b ? score[1] : score[0]);
  }
  // diff: 0:+4, 1:-4, 2:0. for: 0:5, 1:3, 2:3.
  assert.deepEqual(E.table(state(doc), null).map(r => r.id), [0, 2, 1]);
  const byFor = E.configure(doc, {tiebreak: ["for", "diff", "h2h", "wins"]});
  // for: 0 (5), then 1 and 2 with 3: diff decides, 2 (0) before 1 (-4).
  assert.deepEqual(E.table(state(byFor), null).map(r => r.id), [0, 2, 1]);
});

test("head-to-head decides between two level participants", () => {
  let doc = make("round", 4, {tiebreak: ["h2h", "diff", "for", "wins"]});
  // 0 and 1 both win twice, 2 and 3 once; 1 beat 0.
  const win = {"0-1": 1, "0-2": 0, "0-3": 0, "1-2": 2, "1-3": 1, "2-3": 3};
  for (const m of state(doc).matches) {
    const key = Math.min(m.a, m.b) + "-" + Math.max(m.a, m.b), w = win[key];
    doc = E.setResult(doc, m.key, w === m.a ? 1 : 0, w === m.a ? 0 : 1);
  }
  const rows = E.table(state(doc), null);
  assert.equal(rows[0].pts, rows[1].pts);
  assert.equal(rows[0].id, 1);
});

test("round robin with a final: the two leaders play it", () => {
  const s = state(playAll(make("roundFinal", 5)));
  const final = s.matches.find(m => m.phase === "final");
  assert.ok(final);
  assert.deepEqual([final.a, final.b].sort(), [0, 1]);
  assert.equal(s.champion, 0);
  assert.equal(E.places(s).get(0), 1);
  assert.equal(E.places(s).size, 5);
});

test("groups: 12 participants make 4 groups and an 8-place play-off", () => {
  const s = state(make("groups", 12));
  assert.equal(Object.keys(s.groups).length, 4);
  assert.ok(Object.values(s.groups).every(g => g.length === 3));
  const end = state(playAll(make("groups", 12)));
  assert.equal(end.matches.filter(m => m.phase === "knock").length, 7);
  assert.ok(end.champion !== null);
  assert.equal(E.places(end).size, 12);
});

test("groups: fewer than 6 play in one group", () => {
  assert.equal(Object.keys(state(make("groups", 5)).groups).length, 1);
  assert.equal(Object.keys(state(make("groups", 6)).groups).length, 2);
});

test("every format ends for 2 to 20 participants and keeps its keys valid", () => {
  for (const format of S.FORMATS) for (let n = 2; n <= 20; n++) {
    const doc = playAll(make(format, n, format === "double" ? {finalReset: true} : {}));
    const s = state(doc);
    assert.ok(s.champion !== null, format + " n=" + n);
    assert.ok(Object.keys(doc.results).every(k => S.RESULT_KEY.test(k)), format + " keys");
    assert.ok(validDoc(doc), format + " n=" + n + " fails the server's check");
  }
});

test("seeding in a bracket: 1 and 2 in different halves, 3 and 4 in the other quarters", () => {
  for (let i = 0; i < 60; i++) {
    const doc = make("single", 16, {seeds: 4, keepDraw: true}), at = new Map(doc.seed.map((id, place) => [id, place]));
    const half = id => Math.floor(at.get(id) / 8), quarter = id => Math.floor(at.get(id) / 4);
    assert.notEqual(half(0), half(1));
    assert.equal(new Set([0, 1, 2, 3].map(quarter)).size, 4);
  }
});

test("seeding with byes: the seeds take the byes first", () => {
  for (let i = 0; i < 30; i++) {
    const doc = make("single", 12, {seeds: 4, keepDraw: true}), s = state(doc);
    const playing = new Set(s.matches.flatMap(m => [m.a, m.b]));
    for (const seed of [0, 1, 2, 3]) assert.ok(!playing.has(seed), "seed " + seed + " plays the first round");
  }
});

test("seeding in groups goes by the snake", () => {
  const doc = make("groups", 16, {seeds: 8, keepDraw: true}), s = state(doc);
  const groupOf = id => Object.entries(s.groups).find(([, ids]) => ids.includes(id))[0];
  assert.deepEqual([0, 1, 2, 3].map(groupOf), ["1", "2", "3", "4"]);
  assert.deepEqual([7, 6, 5, 4].map(groupOf), ["1", "2", "3", "4"]);
});

test("seeding in a round robin keeps the seeds first in the draw", () => {
  const doc = make("round", 8, {seeds: 2, keepDraw: true});
  assert.deepEqual(doc.seed.slice(0, 2), [0, 1]);
  assert.equal(doc.seeds, 2);
});

test("more seeds than half the participants means no seeding", () => {
  const doc = make("single", 6, {seeds: 4, keepDraw: true});
  assert.equal(doc.seeds, undefined);
  assert.equal(E.seedCount(4, 6), 0);
  assert.equal(E.seedCount(2, 4), 2);
});

test("a corrected score keeps the time of the first result", () => {
  let doc = make("single", 4);
  const key = state(doc).matches[0].key;
  doc = E.setResult(doc, key, 1, 0, null, 100);
  doc = E.setResult(doc, key, 3, 0, null, 500);
  assert.equal(doc.results[key].at, 100);
  assert.deepEqual(doc.results[key].s, [3, 0]);
});

test("a new result comes after every earlier one even with a clock behind", () => {
  let doc = make("single", 4);
  const [m1, m2] = state(doc).matches;
  doc = E.setResult(doc, m1.key, 1, 0, null, 1000);
  doc = E.setResult(doc, m2.key, 1, 0, null, 10);
  assert.ok(doc.results[m2.key].at > doc.results[m1.key].at);
});

test("a draw is refused when draws are off", () => {
  const doc = make("round", 3);
  assert.throws(() => E.setResult(doc, state(doc).matches[0].key, 1, 1), /Ничья отключена/);
});

test("a level knock-out score with draws on is a replay, or a tie-break win", () => {
  let doc = make("single", 2, {allowDraw: true});
  const key = state(doc).matches[0].key;
  doc = E.setResult(doc, key, 2, 2);
  assert.deepEqual(doc.results[key].d, [2]);
  assert.equal(state(doc).champion, null);
  assert.throws(() => E.setResult(doc, key, 1, 1, 7), /тай-брейка/);
  doc = E.setResult(doc, key, 1, 1, 1);
  assert.equal(state(doc).champion, 1);
  assert.equal(doc.results[key].w, 1);
});

test("scores are stored in the order of the participants' numbers", () => {
  let doc = make("single", 2);
  const m = state(doc).matches[0], [lo, hi] = m.a < m.b ? ["a", "b"] : ["b", "a"];
  doc = E.setResult(doc, m.key, 5, 2);
  const stored = doc.results[m.key].s;
  assert.deepEqual(stored, lo === "a" ? [5, 2] : [2, 5]);
  assert.deepEqual(state(doc).matches[0].score, [5, 2]);
  void hi;
});

test("a correction that would change a played meeting of the next round is refused", () => {
  let doc = make("single", 4);
  const [m1, m2] = state(doc).matches;
  doc = E.setResult(doc, m1.key, 1, 0);
  doc = E.setResult(doc, m2.key, 1, 0);
  const final = state(doc).matches.find(m => m.label === "Финал");
  doc = E.setResult(doc, final.key, 1, 0);
  assert.throws(() => E.setResult(doc, m1.key, 0, 1), /меняет состав/);
});

test("a correction before the next round is played moves the winner on", () => {
  let doc = make("single", 4);
  const [m1, m2] = state(doc).matches;
  doc = E.setResult(doc, m1.key, 1, 0);
  doc = E.setResult(doc, m2.key, 1, 0);
  doc = E.setResult(doc, m1.key, 0, 1);
  const final = state(doc).matches.find(m => m.label === "Финал");
  assert.ok([final.a, final.b].includes(m1.b));
});

test("a participant plays one match at a time", () => {
  let doc = make("round", 4);
  const ms = state(doc).matches, first = ms[0], clash = ms.find(m => m !== first && (m.a === first.a || m.b === first.a));
  doc = E.setMatch(doc, first.key, {live: [0, 0], court: "1"});
  assert.ok(E.busy(state(doc), state(doc).matches.find(m => m.key === clash.key)));
  assert.throws(() => E.setMatch(doc, clash.key, {live: [0, 0]}), /другой матч/);
  assert.equal(doc.results[first.key].c, "1");
});

test("finishing drops running scores and keeps courts", () => {
  let doc = make("round", 3);
  const key = state(doc).matches[0].key;
  doc = E.setMatch(doc, key, {live: [1, 0], court: "2"});
  const done = E.finish(doc, true);
  assert.equal(done.finished, true);
  assert.equal(done.results[key].live, undefined);
  assert.equal(done.results[key].c, "2");
  assert.equal(E.finish(done, false).finished, false);
});

test("new points change the table; draws cannot be switched after the start", () => {
  let doc = make("round", 3, {allowDraw: false});
  doc = E.setResult(doc, state(doc).matches[0].key, 1, 0);
  const next = E.configure(doc, {points: {win: 3, draw: 1, loss: 0}, allowDraw: true});
  assert.equal(next.allowDraw, false);
  assert.equal(Math.max(...E.table(state(next), null).map(r => r.pts)), 3);
});

test("a new draw only before the first match", () => {
  let doc = make("single", 8);
  const again = E.redraw(doc, "single", undefined, 2);
  assert.equal(again.seeds, 2);
  doc = E.setResult(doc, state(doc).matches[0].key, 1, 0);
  assert.throws(() => E.redraw(doc, "single"), /жеребьёвку/);
});

test("renaming keeps the results", () => {
  let doc = playAll(make("single", 4));
  const renamed = E.rename(doc, ["А", "Б", "В", "Г"]);
  assert.deepEqual(renamed.results, doc.results);
  assert.equal(E.progress(state(renamed)).winner, "А");
});

test("the server's check refuses what the engine never writes", () => {
  const doc = playAll(make("single", 4));
  assert.ok(validDoc(doc));
  assert.ok(!validDoc({...doc, name: " "}));
  assert.ok(!validDoc({...doc, extra: 1}));
  assert.ok(!validDoc({...doc, players: names(S.MAX_PLAYERS.round + 1), format: "round"}));
  assert.ok(!validDoc({...doc, points: {win: S.POINTS_MAX + 1, draw: 0, loss: 0}}));
  assert.ok(!validDoc({...doc, results: {"K.1.0-9": {s: [1, 0]}}}));
  assert.ok(!validDoc({...doc, results: {"K.1.1-0": {s: [1, 0]}}}));
  assert.ok(!validDoc({...doc, results: {"K.1.0-1": {s: [1, 1]}}}));
  assert.ok(!validDoc({...doc, results: {"L.1.0-1": {s: [1, 0]}}}), "a round-robin key in a knock-out");
  assert.ok(!validDoc({...doc, results: {"K2.1.0-1": {s: [1, 0]}}}), "a group in a knock-out key");
  assert.ok(!validDoc({...doc, name: "<b>" + "x".repeat(S.TEXT.name) + "</b>"}));
});

test("a running match keeps the time it started until its result", () => {
  let doc = make("single", 4);
  const key = open(doc)[0].key;
  doc = E.setMatch(doc, key, {live: [0, 0]}, 1000);
  assert.equal(doc.results[key].t, 1000);
  assert.equal(state(doc).matches.find(m => m.key === key).started, 1000);
  doc = E.setMatch(doc, key, {live: [2, 1]}, 5000);
  assert.equal(doc.results[key].t, 1000, "a new score keeps the clock");
  assert.ok(validDoc(doc));
  assert.ok(!validDoc({...doc, results: {[key]: {live: [0, 0], t: -1}}}), "a start time before 1970");
  const stopped = E.setMatch(doc, key, {live: null});
  assert.equal(stopped.results[key], undefined);
  const done = E.setResult(doc, key, 3, 1);
  assert.equal(done.results[key].t, undefined);
  assert.equal(done.results[key].live, undefined);
});

test("undoing a result brings the running match back and takes the new pairs apart", () => {
  let doc = make("double", 4);
  const [first, second] = open(doc);
  doc = E.setMatch(doc, first.key, {live: [1, 0], court: "2"}, 1000);
  const previous = structuredClone(doc.results[first.key]);
  const before = state(doc).matches.length;
  const saved = E.setResult(doc, first.key, 3, 0);
  const formed = state(E.setResult(saved, second.key, 3, 0)).matches.length;
  assert.ok(formed > before);
  // Undo while the next pair has only a court and a running score: it comes apart.
  let next = E.setResult(saved, second.key, 3, 0);
  const pair = open(next).find(m => ![first.key, second.key].includes(m.key));
  next = E.setMatch(next, pair.key, {live: [0, 0], court: "1"});
  const undone = E.restore(next, first.key, previous);
  assert.deepEqual(undone.results[first.key], previous);
  assert.equal(undone.results[pair.key], undefined);
  assert.ok(state(undone).matches.find(m => m.key === first.key).live);
  // Once the next pair has a result, the undo is refused.
  const played = E.setResult(next, pair.key, 3, 0);
  assert.throws(() => E.restore(played, first.key, previous), /Отменить нельзя/);
});

test("knock-out formats place everyone once there is a champion", () => {
  for (const format of ["single", "double"]) for (const n of [3, 5, 8, 9]) {
    const s = state(playAll(make(format, n)));
    const places = E.places(s);
    assert.equal(places.size, n, format + " " + n);
    assert.deepEqual([...places.values()].sort((a, b) => a - b), Array.from({length: n}, (_, i) => i + 1));
    const podium = E.podium(s);
    podium.forEach((ids, i) => { if (ids.length === 1) assert.equal(places.get(ids[0]), i + 1); });
  }
  assert.equal(E.places(state(make("double", 6))), null, "no champion yet");
});
