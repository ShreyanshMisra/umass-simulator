import assert from 'node:assert/strict';
import { test } from 'node:test';
import { REACTIONS, SKIN_IDS, encodeReaction, reactionCode, skinIndex, validAppearance } from '../src/presence/protocol.js';

test('reactions round-trip through 2 bits without touching skin or flags', () => {
  for (let code = 0; code < REACTIONS.length; code++) {
    const [flagBits, phaseBits] = encodeReaction(code);
    const flags = (3 << 1) | 1 | flagBits;
    const phase = (200 & ~1) | phaseBits;
    assert.equal(reactionCode(flags, phase), code);
    assert.equal(skinIndex(flags), 3);
    assert.equal(validAppearance(flags), true);
  }
  assert.equal(REACTIONS.length, 4);
  assert.ok(SKIN_IDS.length <= 8);
});

test('unknown skin values are still rejected', () => {
  assert.equal(validAppearance(7 << 1), false);
});
