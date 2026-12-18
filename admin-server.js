const express = require('express');
const multer = require('multer');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const sharp = require('sharp');
const app = express();
const port = Number(process.env.PORT || 3000);
const hash = (s) => createHash('sha256').update(s).digest('hex');
const store = path.join(require('node:os').homedir(), '.k7th-studio', hash(__dirname).slice(0, 12));
const gallery = path.join(__dirname, 'gallery.json');
const manifest = path.join(__dirname, 'assets/prints/index.json');
const collections = ['hero', 'interlude', 'curated', 'gallery', 'throwback', 'behindTheFrame'];
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
function write(file, data) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' });
  fs.renameSync(tmp, file);
}
function normalize(d) {
  for (const k of collections) d[k] ??= [];
  if (d.interlude.some((item, i) => item.slot != null && item.slot !== i)) {
    const slots = Array.from({ length: 3 }, () => ({ isPublished: false, empty: true }));
    for (const item of d.interlude) slots[item.slot] = item;
    d.interlude = slots;
  }
  if (!d.studioVersion) {
    const [first, second] = d.hero;
    if (first?.src === 'heroes/k7-hero001.jpg' && second?.src === 'heroes/k7-hero002.jpg')
      second.cover = true;
    for (const work of d.behindTheFrame)
      if (work.image === 'images/the_cos.png') work.isPublished = false;
    d.behindTheFrame.sort((a, b) => a.sortOrder - b.sortOrder);
    d.studioVersion = 1;
  }
  return d;
}
function publish(data) {
  const d = structuredClone(data);
  // Keep Interlude slot numbers stable even when a scene is hidden.
  d.interlude.forEach((item, slot) => (item.slot = slot));
  for (const k of collections) d[k] = d[k].filter((i) => !i.empty && i.isPublished !== false);
  for (const i of d.behindTheFrame) if (i.visibilityLevel === 'private') delete i.fullPrompt;
  return d;
}
const draft = path.join(store, 'library.json');
const history = () =>
  fs.existsSync(store)
    ? fs
        .readdirSync(store)
        .filter((x) => /^\d{13}\.json$/.test(x))
        .sort()
        .reverse()
    : [];
function current() {
  const publicData = read(gallery);
  const local = fs.existsSync(draft) ? read(draft) : null;
  const changed = local && JSON.stringify(publish(local)) !== JSON.stringify(publicData);
  return {
    data: changed || !local ? normalize(structuredClone(publicData)) : local,
    changed: !!changed,
    revision: hash(JSON.stringify([publicData, local])),
    history: history(),
  };
}
app.use('/api', (req, res, next) => {
  if (
    !['localhost', '127.0.0.1'].includes(req.hostname) ||
    (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
  )
    return res.sendStatus(403);
  res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.json({ limit: '10mb' }));
app.get('/api/data', (req, res) => res.json(current()));
app.get('/api/history/:id', (req, res) => {
  if (!history().includes(req.params.id)) return res.sendStatus(404);
  res.json(read(path.join(store, req.params.id)));
});
app.post('/api/data', (req, res) => {
  const before = current(),
    { data, revision } = req.body;
  if (revision !== before.revision)
    return res.status(409).json({ error: '別の変更があります。再読み込みしてください。' });
  if (
    !data ||
    !collections.every((k) => Array.isArray(data[k])) ||
    !Array.isArray(data.categories) ||
    data.interlude.length > 3
  )
    return res.sendStatus(400);
  fs.mkdirSync(store, { recursive: true, mode: 0o700 });
  const time = Date.now();
  if (before.changed) write(path.join(store, time - 1 + '.json'), read(draft));
  write(path.join(store, time + '.json'), before.data);
  write(draft, data);
  write(gallery, publish(data));
  res.json(current());
});
const upload = multer({ limits: { fileSize: 50 * 1024 * 1024, files: 1 } });
app.post('/api/upload', upload.single('image'), async (req, res) => {
  if (!req.file) return res.sendStatus(400);
  const img = sharp(req.file.buffer).rotate();
  const { format, compression } = await img.metadata();
  if (
    !['jpeg', 'png', 'webp', 'heif', 'gif'].includes(format) ||
    (format === 'heif' && compression !== 'av1')
  )
    return res.status(400).json({ error: '非対応の画像形式です' });
  const stem =
    path
      .parse(req.file.originalname)
      .name.replace(/[^a-zA-Z0-9_-]/g, '')
      .slice(0, 90) || 'photo';
  const ext = format === 'heif' ? 'avif' : format;
  const filename = stem + '-' + randomUUID().slice(0, 8) + '.' + ext;
  const src = 'images/' + filename;
  const { data, info } = await img
    .resize({ width: 720, withoutEnlargement: true })
    .webp({ quality: 84 })
    .toBuffer({ resolveWithObject: true });
  fs.writeFileSync(path.join(__dirname, src), req.file.buffer, { flag: 'wx' });
  fs.writeFileSync(path.join(path.dirname(manifest), filename + '.webp'), data, { flag: 'wx' });
  const sizes = read(manifest);
  sizes[src] = [info.width, info.height];
  write(manifest, sizes);
  res.json({ src, dimensions: sizes[src] });
});
app.get('/admin/sortable.js', (req, res) => res.sendFile(require.resolve('sortablejs/Sortable.min.js')));
app.get('/admin/thumb', async (req, res) => {
  const src = req.query.src;
  if (typeof src !== 'string' || !/^(images|heroes)\/[^/\\]+\.(png|jpe?g|gif|webp|avif)$/i.test(src))
    return res.sendStatus(400);
  const preview = path.join(path.dirname(manifest), path.basename(src) + '.webp');
  const file = fs.existsSync(preview) ? preview : path.join(__dirname, src);
  res
    .type('webp')
    .set('Cache-Control', 'private, max-age=3600')
    .send(await sharp(file).rotate().resize({ width: 320, withoutEnlargement: true }).webp().toBuffer());
});
app.use(express.static(__dirname));
app.use((err, req, res, next) => {
  console.error(err);
  res
    .status(400)
    .json({ error: '処理に失敗しました。画像形式・容量（50MB以下）または保存先を確認してください。' });
});
if (require.main === module)
  app.listen(port, '127.0.0.1', () => console.log('K7TH Studio http://localhost:' + port + '/admin/'));
module.exports = app;
