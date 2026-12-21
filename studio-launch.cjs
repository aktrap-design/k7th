'use strict';
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

async function checkPackages() {
  const lock = require('./package-lock.json');
  for (const name of Object.keys(require('./package.json').dependencies)) {
    const pkg = join(__dirname, 'node_modules', name, 'package.json');
    if (JSON.parse(readFileSync(pkg, 'utf8')).version !== lock.packages['node_modules/' + name].version)
      throw new Error(name + ' のバージョンが一致しません。');
  }
  require.resolve('sortablejs/Sortable.min.js');
  require('./admin-server.js');
  const sharp = require('sharp');
  const image = await sharp({create:{width:4,height:4,channels:3,background:'black'}})
    .resize(2).webp().toBuffer();
  const info = await sharp(image).metadata();
  if (info.format !== 'webp' || info.width !== 2) throw new Error('WebP変換に失敗しました。');
}

async function start(port, openBrowser) {
  const server = require('./admin-server.js').listen(port, '127.0.0.1');
  try {
    await once(server, 'listening');
    const root = 'http://127.0.0.1:' + server.address().port;
    const url = root + '/admin/';
    for (const route of ['/admin/', '/admin/sortable.js', '/api/data']) {
      const response = await fetch(root + route, {signal: AbortSignal.timeout(8000)});
      if (!response.ok) throw new Error(route + ' HTTP ' + response.status);
      if (route === '/api/data') {
        const {data} = await response.json();
        if (!Array.isArray(data?.gallery)) throw new Error('gallery.json の内容を確認してください。');
      } else await response.arrayBuffer();
    }
    console.log('管理画面を起動しました。終了するには Ctrl+C を押してください。\n' + url);
    openBrowser(url);
    return server;
  } catch (err) {
    server.close();
    throw err;
  }
}

function openWindows(url) {
  const browser = spawn('explorer.exe', [url], {stdio:'ignore'});
  browser.on('error', () => console.warn('ブラウザで次のURLを開いてください。' + url));
  browser.unref();
}

async function main() {
  try {
    await checkPackages();
  } catch (err) {
    console.error('依存パッケージまたは画像変換の確認に失敗しました。',err.message);
    // Only the initial check requests installation. Never retry in a loop.
    process.exitCode = process.argv.includes('--check') ? 10 : 1;
    return;
  }
  if (!process.argv.includes('--check')) await start(3000,openWindows);
}
if (require.main === module) main().catch(err=>{
  console.error(err.code==='EADDRINUSE'
    ? 'ポート3000は使用中です。起動済みの管理画面を確認するか、使用中のアプリを終了してください。'
    : '管理画面を起動できません。' + err.message);
  process.exitCode=1;
});
module.exports={checkPackages,start};
