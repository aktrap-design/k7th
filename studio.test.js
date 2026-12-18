const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const sharp = require('sharp');

test('Studio saves only public content, preserves private history and rejects stale writes', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'assets/prints'), { recursive: true });
  fs.mkdirSync(path.join(root, 'images'));
  fs.writeFileSync(path.join(root, 'assets/prints/index.json'), '{}');
  fs.writeFileSync(
    path.join(root, 'gallery.json'),
    JSON.stringify({
      hero: [],
      gallery: [],
      categories: [],
      interlude: [{ src: 'images/a.jpg' }, { src: 'images/b.jpg' }],
      behindTheFrame: [{ title: 'one', fullPrompt: 'original' }],
    }),
  );
  fs.copyFileSync(path.join(__dirname, 'admin-server.js'), path.join(root, 'admin-server.js'));
  fs.symlinkSync(path.join(__dirname, 'node_modules'), path.join(root, 'node_modules'), 'junction');
  t.mock.method(os, 'homedir', () => root);
  const app = require(path.join(root, 'admin-server.js'));
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(() => server.close());
  const api = (route, options) => fetch('http://127.0.0.1:' + server.address().port + route, options);
  const read = async (route) => (await api(route)).json();
  const save = (s) =>
    api('/api/data', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(s),
    });
  const state = await read('/api/data');
  state.data.behindTheFrame[0].visibilityLevel = 'private';
  state.data.behindTheFrame[0].fullPrompt = 'secret';
  state.data.interlude[0].isPublished = false;
  const saved = await (await save(state)).json();
  assert.equal(saved.changed, false);
  assert.equal(saved.data.behindTheFrame[0].fullPrompt, 'secret');
  assert.equal((await save(state)).status, 409);
  const site = await read('/gallery.json');
  assert.equal(site.behindTheFrame[0].fullPrompt, undefined);
  assert.deepEqual(site.interlude, [{ src: 'images/b.jpg', slot: 1 }]);
  const old = await read('/api/history/' + saved.history[0]);
  assert.equal(old.behindTheFrame[0].fullPrompt, 'original');
  const img = await sharp({ create: { width: 800, height: 400, channels: 3, background: 'black' } })
    .png()
    .toBuffer();
  const form = new FormData();
  form.append('image', new Blob([img]), 'same.png');
  const upload = async () => (await api('/api/upload', { method: 'POST', body: form })).json();
  const first = await upload(),
    second = await upload();
  assert.notEqual(first.src, second.src);
  const manifest = await read('/assets/prints/index.json');
  for (const entry of [first, second]) assert.deepEqual(manifest[entry.src], [720, 360]);
});
