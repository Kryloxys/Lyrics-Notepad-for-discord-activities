import test from 'node:test';
import assert from 'node:assert/strict';
import { describeMicError } from './micMonitor';

test('mic errors are explained in plain words', () => {
  assert.match(describeMicError(new DOMException('x', 'NotAllowedError')), /blocked/);
  assert.match(describeMicError(new DOMException('x', 'NotFoundError')), /No microphone/);
  assert.match(describeMicError(new DOMException('x', 'NotReadableError')), /another app/);
  assert.match(describeMicError(new Error('x')), /Could not start/);
});
