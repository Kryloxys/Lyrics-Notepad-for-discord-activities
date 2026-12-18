import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pageFromHash } from './config';

test('legal pages are reachable from linkable hashes', () => {
  assert.equal(pageFromHash('#privacy'), 'privacy');
  assert.equal(pageFromHash('#/terms'), 'terms');
  assert.equal(pageFromHash('#Licences'), 'licences');
  assert.equal(pageFromHash(''), null);
  assert.equal(pageFromHash('#unknown'), null);
});

test('third-party notices keep the CMU dictionary licence text', () => {
  const text = fs.readFileSync(new URL('./third-party-notices.txt', import.meta.url), 'utf8');
  assert.match(text, /Copyright \(C\) 1993-2015 Carnegie Mellon University\. All rights reserved\./);
  assert.match(text, /Redistributions in binary form must reproduce the above copyright/);
  assert.match(text, /THIS SOFTWARE IS PROVIDED BY CARNEGIE MELLON UNIVERSITY/);
  assert.match(text, /Meta Platforms/);
  assert.match(text, /Microsoft Corporation/);
});
