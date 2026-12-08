import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

// Transfer-size guard, not a substitute for browser or hosted loading measurements.
test('initial desktop and phone assets stay within the three-second transfer budget',()=>{
  const bytes = path => readFileSync(new URL('../'+path,import.meta.url));
  const shared = ['app.css','app.js','app.html'].reduce((n,path)=>n+gzipSync(bytes(path)).length,0)
    + bytes('assets/fonts/manrope-latin.woff').length
    + bytes('assets/brand/event-gumbo-social.svg').length
    + bytes('assets/photos/service-scenes.webp').length;
  const desktop = shared+bytes('assets/photos/rooftop-social.webp').length;
  const phone = shared+bytes('assets/photos/rooftop-social-small.webp').length;
  assert.ok(desktop<270000,`Desktop payload ${desktop} exceeds 270 KB`);
  assert.ok(phone<235000,`Phone payload ${phone} exceeds 235 KB`);
});
