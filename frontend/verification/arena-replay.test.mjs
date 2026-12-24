import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReplay, eventCue, rollDetails, roundName } from '../src/modules/arena/replayTimeline.js';

const snapshots = [20, 15].map(maxHp => ({ profile: { maxHp } }));
const framesFor = events => buildReplay(snapshots, events.map((e, sequence) => ({ sequence, round:1, ...e }))).frames;

test('Multiple packets, summaries and backward seeks preserve recorded HP and dice', () => {
  const events = [
    {sequence:0, round:0, type:'initiative', actor:1, rolls:[6,15], roll:15, total:17},
    {sequence:1, round:1, type:'damage', target:0, damage:6, remainingHp:11},
    {sequence:2, round:1, type:'damage', target:0, damage:3, remainingHp:11},
    {sequence:3, round:1, type:'attack', actor:1, target:0, hit:true, critical:true,
      rolls:[20], total:26, ac:12, damageRolls:[{sides:8, initial:1, reroll:6}], damage:9, remainingHp:11},
    {sequence:4, round:2, type:'healing', actor:0, healed:3, remainingHp:14},
    {sequence:5, round:2, type:'result', winner:null, remainingHp:[14,15]},
  ];
  const original = structuredClone(events);
  const { frames, rounds, warning } = buildReplay(snapshots, events);
  assert.equal(warning, '');
  assert.deepEqual(rounds, [[0,0],[1,1],[2,4]]);
  assert.deepEqual(frames.map(f => f.hp[0]), [20,11,11,11,14,14]);
  assert.deepEqual(rollDetails(events[0]), ['d20 · 6, 15','Total 17']);
  assert.deepEqual(rollDetails(events[3]), ['d20 · 20','Total 26','CA 12','Dano · d8 1 → 6']);
  assert.equal(eventCue(events[3])[0], 'critical');
  assert.deepEqual(events, original);
});

test('Companions are separate, revivals use target, rally uses actor', () => {
  const frames = framesFor([
    {type:'companion-turn', actor:2, remainingHp:4},
    {type:'damage', target:2, remainingHp:1},
    {type:'knockout', actor:1, remainingHp:0},
    {type:'revived', actor:0, target:1, remainingHp:2},
    {type:'regulation-rally', actor:1, remainingHp:3},
    {type:'temporary-hp', actor:1, amount:12},
    {type:'instant-death', actor:0, target:1},
  ]);
  assert.deepEqual(frames.map(f => f.hp), [[20,15],[20,15],[20,0],[20,2],[20,3],[20,3],[20,null]]);
});

test('Wild Shape replaces body in older duels and grants only temporary HP in 2024', () => {
  const frames = framesFor([
    {type:'wild-shape', actor:0, form:'bear', originalHp:17, remainingHp:30},
    {type:'wild-shape-ended', actor:0, remainingHp:16},
    {type:'wild-shape', actor:1, form:'wolf', temporaryHp:5, remainingHp:15},
  ]);
  assert.equal(frames[0].max[0], null);
  assert.equal(frames[0].forms[0], 'bear');
  assert.deepEqual(frames[1].forms, [null,null]);
  assert.deepEqual(frames[2].hp, [16,15]);
  assert.deepEqual(frames[2].max, [20,15]);
});

test('Missing data stays unknown and no final event or roll is manufactured', () => {
  assert.deepEqual(buildReplay(null, null).frames, []);
  const { frames, warning } = buildReplay(snapshots, [
    {sequence:0, round:0, type:'order'}, {sequence:2, type:'attack', target:0, hit:true, damage:3},
    null, {sequence:4, round:1, type:'turn', actor:1, remainingHp:8}, {type:'legacy-event'},
  ]);
  assert.deepEqual(frames[1].hp, [null,null]);
  assert.deepEqual(frames.at(-1).hp, [null,8]);
  assert.equal(frames.length, 4);
  assert.match(warning, /lacunas/);
  assert.match(warning, /ilegíveis/);
  assert.match(warning, /evento final/);
  assert.equal(roundName(frames[1].round), 'Rodada sem registro');
  assert.deepEqual(rollDetails(frames[1].event), []);
  assert.equal(eventCue(frames.at(-1).event)[0], 'effect');
});
