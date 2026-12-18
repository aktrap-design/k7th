'use strict';
const $ = (s) => document.querySelector(s);
function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}
function btn(text, fn, cls) {
  const b = el('button', text, cls);
  b.onclick = fn;
  return b;
}
const row = (...children) => {
  const r = el('div', null, 'row');
  r.append(...children);
  return r;
};
function select(options, value, change) {
  const s = el('select');
  for (const [key, text] of Object.entries(options)) s.add(new Option(text, key));
  s.value = value;
  s.onchange = () => change(s.value);
  return s;
}
function label(text, field) {
  const l = el('label', text);
  l.append(field);
  return l;
}
const sections = {
  hero: 'Hero',
  interlude: 'Interlude',
  curated: 'Curated',
  gallery: 'Imaginations',
  throwback: 'Throwback',
  behindTheFrame: 'Behind the Frame',
};
const anchors = {
  hero: 'hero',
  interlude: 'kinetic',
  curated: 'curated',
  gallery: 'gallery',
  throwback: 'throwback-section',
  behindTheFrame: 'behind-section',
};
const layouts = {
  auto: 'Auto',
  feature: 'Feature / 大判',
  wide: 'Wide / 全幅',
  pair: 'Pair / 次の作品と対に',
  solo: 'Solo / 単独',
};
const motions = {
  auto: 'Auto',
  breathe: 'Breathing Frame',
  tile: 'Digital Tile',
  mask: 'Mask Reveal',
  zoom: 'Slow Zoom Out',
  drift: 'Memory Drift',
  still: '静止',
};
const grid = $('#grid'),
  editor = $('#editor'),
  aside = $('aside'),
  modal = $('#modal'),
  panel = $('#panel');
let section = 'gallery',
  data,
  revision,
  historyFiles,
  active,
  dirty = false,
  busy = false,
  timer;
const list = () => data[section];
const src = (i) => i.src || i.image || '';
const nameOf = (i) => i.alt || i.title || src(i) || '空き枠';
const categories = () => Object.fromEntries(data.categories.map((c) => [c, c]));
function notify(text) {
  clearTimeout(timer);
  $('#message').hidden = false;
  $('#message').textContent = text;
  timer = setTimeout(() => ($('#message').hidden = true), 5000);
}
function mark(value = true) {
  dirty = value;
  $('#state').textContent = value ? '未保存の変更あり' : '保存済み';
  $('#state').classList.toggle('dirty', value);
  $('#save').disabled = !value || busy;
}
window.onbeforeunload = (e) => {
  if (dirty || busy) {
    e.preventDefault();
    e.returnValue = true;
  }
};
async function api(route, options) {
  const r = await fetch('/api/' + route, options);
  const result = await r.json().catch(() => null);
  if (!r.ok || !result) throw Error(result?.error || '管理サーバーを確認してください');
  return result;
}
function show(title, view = false) {
  modal.classList.toggle('view', view);
  $('#heading').textContent = title;
  panel.replaceChildren();
  modal.showModal();
}
modal.oncancel = (e) => {
  if (busy) e.preventDefault();
};
modal.onclose = () => {
  panel.replaceChildren();
  delete window.studioPreview;
};
$('#dismiss').onclick = () => {
  if (!busy) modal.close();
};
function closeEditor() {
  active = null;
  aside.hidden = true;
  grid.querySelector('.selected')?.classList.remove('selected');
}
$('#close').onclick = closeEditor;
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !modal.open) closeEditor();
});
function switchSection(k) {
  section = k;
  closeEditor();
  $('#search').value = $('#status').value = '';
  $('#category').replaceChildren(
    new Option('全カテゴリ', ''),
    ...data.categories.map((c) => new Option(c, c)),
  );
  $('#category').hidden = k !== 'gallery';
  $('h1').textContent = sections[k];
  $('#hint').textContent =
    {
      hero: '表紙に指定した作品から再生します。',
      interlude: '上から Kinetic Vision、Memories、Kana-Nana の順です。最大3点。',
      behindTheFrame: '掲載中かつピックアップ対象の先頭3件を表示します。',
    }[k] || '写真を選んで編集。左上のハンドルで並べ替えられます。';
  render();
  if (innerWidth <= 760) {
    const nav = $('nav'),
      tab = nav.querySelector('.active');
    nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
  }
}
function render() {
  const navOffset = $('nav').scrollLeft;
  $('nav').replaceChildren(
    ...Object.entries(sections).map(([k, text]) => {
      const b = btn(text, () => switchSection(k), k === section ? 'active' : '');
      b.append(el('small', data[k].length));
      return b;
    }),
  );
  $('nav').scrollLeft = navOffset;
  const query = $('#search').value.trim().toLowerCase(),
    cat = $('#category').value,
    status = $('#status').value;
  const filtered = query || cat || status;
  const nodes = [];
  list().forEach((item, index) => {
    const visible = item.isPublished !== false;
    if (
      (cat && item.category !== cat) ||
      (status && visible !== (status === 'show')) ||
      ![nameOf(item), src(item), item.category].join(' ').toLowerCase().includes(query)
    )
      return;
    const n = el(
      'article',
      null,
      'tile' + (visible ? '' : ' off') + (active === item ? ' selected' : ''),
    );
    const b = btn('', () => edit(item, n)),
      img = el('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.alt = '';
    if (src(item)) img.src = 'thumb?src=' + encodeURIComponent(src(item));
    if (item.focus) img.style.objectPosition = item.focus;
    b.append(
      img,
      el('b', nameOf(item)),
      el(
        'small',
        [
          String(index + 1).padStart(2, '0'),
          item.category,
          item.layout !== 'auto' && item.layout,
          item.motion !== 'auto' && item.motion,
        ]
          .filter(Boolean)
          .join('  /  '),
      ),
    );
    n.append(b);
    if (!filtered) n.append(el('span', '☰', 'handle'));
    const tag = !visible ? '非掲載' : item.cover ? '表紙' : item.isFeatured ? 'Featured' : '';
    if (tag) n.append(el('span', tag, 'badge'));
    nodes.push(n);
  });
  grid.replaceChildren(...nodes);
  $('#total').textContent = nodes.length + ' / ' + list().length + ' 点';
  if (!nodes.length) grid.append(el('p', '該当する作品がありません'));
}
function reorder(from, to) {
  const arr = list();
  if (from === to || to < 0 || to >= arr.length) return;
  arr.splice(to, 0, ...arr.splice(from, 1));
  mark();
  render();
}
function edit(item, node) {
  active = item;
  aside.hidden = false;
  aside.scrollTop = 0;
  if (node) {
    grid.querySelector('.selected')?.classList.remove('selected');
    node.classList.add('selected');
  }
  editor.replaceChildren();
  const behind = section === 'behindTheFrame';
  if (item.empty) {
    editor.append(btn('空き枠に画像を追加', () => upload(item)));
    return;
  }
  const change = (k, v) => {
    item[k] = v;
    mark();
    if (
      [
        'notes',
        'promptPreview',
        'fullPrompt',
        'tags',
        'linkedWork',
        'visibilityLevel',
        'mobileFocus',
      ].includes(k)
    )
      return;
    if (k === 'alt' || k === 'title') {
      const caption = grid.querySelector('.selected b');
      if (caption) caption.textContent = nameOf(item);
      return;
    }
    render();
  };
  function field(k, text, type = 'text') {
    const input = el(type === 'textarea' ? 'textarea' : 'input');
    if (type !== 'textarea') input.type = type;
    if (type === 'checkbox') {
      input.checked = k === 'isPublished' ? item[k] !== false : !!item[k];
      const l = label(text, input);
      l.prepend(input);
      editor.append(l);
    } else {
      input.value = k === 'tags' ? (item.tags || []).join(', ') : item[k] || '';
      editor.append(label(text, input));
    }
    input.name = k;
    input.oninput = () =>
      change(
        k,
        type === 'checkbox'
          ? input.checked
          : k === 'tags'
            ? input.value
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean)
            : input.value,
      );
  }
  const point = btn('', null, 'point'),
    image = el('img'),
    pin = el('i');
  if (src(item)) image.src = '../' + src(item);
  image.alt = '注目点を指定';
  point.append(image, pin);
  editor.append(point);
  if (['hero', 'gallery', 'curated', 'interlude'].includes(section)) {
    let mode = 'focus';
    const desktop = btn('PC', () => update('focus')),
      mobile = btn('スマホ', () => update('mobileFocus'));
    function update(key) {
      mode = key;
      desktop.classList.toggle('active', key === 'focus');
      mobile.classList.toggle('active', key === 'mobileFocus');
      const pos = item[key] || item.focus;
      pin.hidden = !pos;
      if (pos) [pin.style.left, pin.style.top] = pos.split(' ');
    }
    point.onclick = (e) => {
      const r = image.getBoundingClientRect();
      const pos = (a, b) => Math.round(Math.min(1, Math.max(0, a / b)) * 100) + '%';
      change(
        mode,
        e.detail ? pos(e.clientX - r.left, r.width) + ' ' + pos(e.clientY - r.top, r.height) : '50% 50%',
      );
      update(mode);
    };
    point.onkeydown = (e) => {
      const keys = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
      if (!keys[e.key]) return;
      e.preventDefault();
      change(
        mode,
        (item[mode] || item.focus || '50% 50%')
          .split(' ')
          .map((x, i) => Math.max(0, Math.min(100, parseInt(x) + keys[e.key][i])) + '%')
          .join(' '),
      );
      update(mode);
    };
    editor.append(
      row(
        desktop,
        mobile,
        btn('解除', () => {
          delete item[mode];
          mark();
          update(mode);
          render();
        }),
      ),
      el('p', '写真をクリックして注目点を指定。矢印キーで微調整。スマホは未設定時にPCを継承。'),
    );
    update(mode);
  } else {
    pin.remove();
    point.disabled = true;
  }
  editor.append(el('small', src(item).split('/').pop()));
  field(behind ? 'title' : 'alt', '作品名');
  field('isPublished', 'サイトに掲載', 'checkbox');
  if (section === 'hero')
    editor.append(
      btn('この写真を表紙に設定', () => {
        list().forEach((i) => delete i.cover);
        item.isPublished = true;
        change('cover', true);
        edit(item);
      }),
    );
  if (section === 'gallery') {
    editor.append(
      label(
        'カテゴリ',
        select(categories(), item.category, (v) => change('category', v)),
      ),
      label(
        '展示サイズ',
        select(layouts, item.layout || 'auto', (v) => change('layout', v)),
      ),
    );
  }
  if (['gallery', 'curated', 'hero', 'interlude'].includes(section))
    editor.append(
      label(
        '演出',
        select(motions, item.motion || 'auto', (v) => change('motion', v)),
      ),
    );
  if (behind) {
    field('isFeatured', 'ピックアップ', 'checkbox');
    editor.append(
      label(
        'プロンプト全文',
        select(
          { public: '公開', private: '非公開（この端末のみ）' },
          item.visibilityLevel || 'public',
          (v) => change('visibilityLevel', v),
        ),
      ),
    );
    field('promptPreview', '公開用の抜粋', 'textarea');
    field('fullPrompt', 'プロンプト全文', 'textarea');
    field('notes', 'ノート', 'textarea');
    field('tags', 'タグ（カンマ区切り）');
    field('linkedWork', '関連作品');
  }
  const move = (n) => reorder(list().indexOf(item), list().indexOf(item) + n);
  editor.append(
    row(
      btn('↑ 前へ', () => move(-1)),
      btn('↓ 次へ', () => move(1)),
    ),
    row(
      btn('画像を差し替え', () => upload(item)),
      btn(
        '一覧から削除',
        () => {
          if (confirm('この一覧から外しますか？ 原画は残ります。')) {
            list().splice(list().indexOf(item), 1);
            closeEditor();
            mark();
            render();
          }
        },
        'danger',
      ),
    ),
  );
}
function upload(target) {
  const max = target ? 1 : section === 'interlude' ? 3 - list().length : Infinity;
  if (max <= 0) return notify('Interlude は最大3点です。差し替えをお使いください。');
  show(target ? '画像を差し替え' : '画像を追加');
  const input = el('input'),
    name = el('input'),
    progress = el('p'),
    cat = select(categories(), data.categories[0], () => {});
  input.type = 'file';
  input.multiple = !target;
  input.accept = 'image/jpeg,image/png,image/webp,image/avif,image/gif';
  const drop = label('ここにドロップ、またはファイルを選択', input);
  drop.className = 'drop';
  drop.ondragover = (e) => e.preventDefault();
  drop.ondrop = (e) => {
    e.preventDefault();
    if (!busy) input.files = e.dataTransfer.files;
  };
  panel.append(drop);
  if (!target) {
    name.placeholder = '未入力・複数選択時はファイル名';
    panel.append(label('作品名', name));
    if (section === 'gallery') panel.append(label('カテゴリ', cat));
  }
  const submit = btn(
    target ? '差し替え' : '追加する',
    async () => {
      const files = Array.from(input.files);
      if (!files.length || files.length > max) {
        progress.textContent = '画像の選択数を確認してください';
        return;
      }
      submit.disabled = input.disabled = busy = true;
      let added = 0;
      try {
        for (const file of files) {
          progress.textContent = added + 1 + ' / ' + files.length + '　最適化中…';
          const body = new FormData();
          body.append('image', file);
          const { src } = await api('upload', { method: 'POST', body });
          const title = (files.length === 1 && name.value.trim()) || file.name.replace(/\.[^.]+$/, '');
          const behind = section === 'behindTheFrame';
          if (target) {
            target[behind ? 'image' : 'src'] = src;
            if (target.empty) {
              delete target.empty;
              target.alt = title;
              target.isPublished = true;
            }
          } else
            list().splice(
              added,
              0,
              behind
                ? { image: src, title, isPublished: true, isFeatured: false, visibilityLevel: 'public' }
                : { src, alt: title, ...(section === 'gallery' ? { category: cat.value } : {}) },
            );
          added++;
          mark();
        }
        modal.close();
      } catch (e) {
        progress.textContent = added + '点追加済み。' + e.message;
        input.value = '';
      } finally {
        submit.disabled = input.disabled = busy = false;
        mark(dirty);
        render();
        if (target) edit(target);
      }
    },
    'gold',
  );
  panel.append(progress, submit);
}
function accept(result) {
  data = result.data;
  revision = result.revision;
  historyFiles = result.history;
  mark(false);
  switchSection(section);
  if (result.changed) {
    $('#state').textContent = '外部変更あり';
    notify('公開データの外部変更を検出しました。端末の旧データは次の保存時に履歴へ退避します。');
  }
}
function snapshot() {
  const d = structuredClone(data);
  d.interlude.forEach((item, i) => (item.slot = i));
  d.behindTheFrame.forEach((item, i) => (item.sortOrder = i + 1));
  return d;
}
async function init() {
  accept(await api('data'));
  new Sortable(grid, {
    handle: '.handle',
    animation: 150,
    onEnd: (e) => reorder(e.oldIndex, e.newIndex),
  });
  $('#search').oninput =
    $('#category').onchange =
    $('#status').onchange =
      () => {
        closeEditor();
        render();
      };
  $('#add').onclick = () => upload();
  $('#save').onclick = async () => {
    if (busy) return;
    busy = true;
    $('.workspace').inert = true;
    mark();
    try {
      const result = await api('data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ data: snapshot(), revision }),
      });
      accept(result);
      notify('ローカルに保存しました');
    } catch (e) {
      notify(e.message);
    } finally {
      busy = false;
      $('.workspace').inert = false;
      mark(dirty);
    }
  };
  $('#history').onclick = () => {
    if (busy) return;
    show('保存前の履歴');
    panel.append(el('p', '選択した版を編集画面に読み込みます。保存するまでサイトには反映されません。'));
    for (const file of historyFiles)
      panel.append(
        row(
          el('span', new Date(Number(file.split('.')[0])).toLocaleString('ja-JP')),
          btn('復元', async () => {
            if (dirty && !confirm('未保存の変更を破棄して復元しますか？')) return;
            try {
              data = await api('history/' + file);
              modal.close();
              switchSection(section);
              mark();
            } catch (e) {
              alert(e.message);
            }
          }),
        ),
      );
    if (!historyFiles.length) panel.append(el('p', 'まだ履歴はありません'));
  };
  $('#preview').onclick = () => {
    if (busy) return;
    show('保存前プレビュー', true);
    const frame = el('iframe');
    frame.style.setProperty('--fit', panel.clientWidth / 1280);
    frame.classList.toggle('mobile', innerWidth <= 760);
    frame.title = 'ギャラリーのプレビュー';
    function setSize(mobile) {
      frame.classList.toggle('mobile', mobile);
      frame.contentWindow.dispatchEvent(new Event('studio-resize'));
    }
    window.studioPreview = snapshot();
    const jump =
      active && active.isPublished !== false
        ? list()
            .filter((i) => i.isPublished !== false)
            .indexOf(active)
        : -1;
    frame.src = '/?studio=1&section=' + section + '&item=' + jump + '#' + anchors[section];
    panel.append(
      row(
        btn('PC', () => setSize(false)),
        btn('スマホ', () => setSize(true)),
      ),
      frame,
    );
  };
}
init().catch((e) => notify(e.message));
