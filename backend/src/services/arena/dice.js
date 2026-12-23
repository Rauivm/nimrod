import { createHash, randomBytes } from 'node:crypto';
export const secureSeed = () => randomBytes(32).toString('hex');

// SHA-256 counter stream with rejection sampling, avoiding modulo bias.
export class DiceRoller {
  constructor(seed) {
    if (typeof seed !== 'string' || !/^[a-f0-9]{64}$/.test(seed)) throw new Error('Invalid arena seed');
    this.seed = seed; this.counter = 0;
  }
  roll(sides) {
    if (!Number.isInteger(sides) || sides < 2 || sides > 100) throw new Error('Invalid die');
    const limit = Math.floor(0x100000000 / sides) * sides;
    for (;;) {
      if (this.counter > 100000) throw new Error('Dice budget exceeded');
      const word = createHash('sha256').update(`${this.seed}:${this.counter++}`).digest().readUInt32BE(0);
      if (word < limit) return word % sides + 1;
    }
  }
}
