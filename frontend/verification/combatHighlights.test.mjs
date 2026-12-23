import { test } from 'node:test';
import assert from 'node:assert/strict';
import { combatHighlight } from '../src/modules/arena/combatHighlights.js';

const names = ['Liora', 'Nina'];

test('combat highlights describe opposed maneuvers and spell rolls in Portuguese', () => {
  const event = { actor: 0, target: 1, type: 'unarmed-strike', option: 'shove', shove: 'prone', dc: 13 };
  assert.match(combatHighlight({ ...event, resisted: true }, names), /Liora tenta derrubar Nina.*resistiu.*13/);
  assert.match(combatHighlight({ ...event, resisted: false }, names), /manobra funcionou/);
  const dice = combatHighlight({ type: 'spell-damage-dice', actor: 0, rolls: [4, 6], bonus: 0 }, names);
  assert.match(dice, /Dano da magia.*Liora.*\[4, 6\].*modificador 0/);
  assert.match(combatHighlight({ type: 'temporary-hp', actor: 1, amount: 5 }, names), /Nina.*5 PV temporários/);
});

test('future engine events and structured rolls do not leak technical payloads into the narrative', () => {
  const future = combatHighlight({ type: 'new-engine-event', actor: 0, meta: { debug: true } }, names);
  assert.match(future, /Liora.*auditoria/);
  assert.doesNotMatch(future, /new-engine|debug|[{}]/);
  assert.doesNotMatch(combatHighlight({ type: 'spell-healing-dice', rolls: [{}] }, names), /object Object/);
});
