import test from 'node:test';
import assert from 'node:assert/strict';
import { isDiscordLaunch, isExternalLink } from './launch';

test('isDiscordLaunch needs every parameter the SDK requires', () => {
  assert.equal(isDiscordLaunch('?frame_id=a&instance_id=b&platform=desktop'), true);
  assert.equal(isDiscordLaunch('?frame_id=a&instance_id=b'), false);
  assert.equal(isDiscordLaunch('?frame_id=&instance_id=b&platform=mobile'), false);
  assert.equal(isDiscordLaunch(''), false);
});

test('isExternalLink only matches web links to other origins', () => {
  const app = 'https://123.discordsays.com';
  assert.equal(isExternalLink('https://github.com/sponsors/x', app), true);
  assert.equal(isExternalLink(`${app}/#privacy`, app), false);
  assert.equal(isExternalLink('blob:https://123.discordsays.com/abc', app), false);
  assert.equal(isExternalLink('javascript:void 0', app), false);
  assert.equal(isExternalLink('', app), false);
});
