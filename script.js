(() => {
  'use strict';
  const $ = (selector) => document.querySelector(selector);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const conserve = navigator.connection?.saveData;
  const quiet = () => reduced.matches || conserve;
  const pad = (n) => String(n).padStart(2, '0');
  const clamp = (n) => Math.max(0, Math.min(1, n));
  const list = (data) =>
    Object.values(data || {}).filter((item) => item?.src && item.isPublished !== false);
  const dialog = $('#lightbox');
  const viewer = $('#lightbox-image');
  const hero = $('#hero');
  const track = $('#curated-track');
  const grid = $('#gallery-grid');
  let prints = {};
  let syncPlayback = () => {};
  let syncRail = () => {};

  function make(tag, className, content) {
    const node = document.createElement(tag);
    node.className = className;
    if (content != null) node.textContent = content;
    return node;
  }

  function direct(node, work) {
    node.dataset.motion = work.motion || 'auto';
    if (work.focus) node.classList.add('has-focus');
    if (work.mobileFocus) node.classList.add('has-mobile-focus');
    if (work.focus) node.style.setProperty('--point', work.focus);
    if (work.mobileFocus) node.style.setProperty('--mobile-point', work.mobileFocus);
  }

  function picture(work, preview = false) {
    const img = new Image();
    img.alt = work.alt || '';
    img.decoding = 'async';
    img.loading = 'lazy';
    const size = preview && prints[work.src];
    if (size) {
      [img.width, img.height] = size;
      img.addEventListener(
        'error',
        () => {
          img.src = work.src;
        },
        { once: true },
      );
      img.src = 'assets/prints/' + encodeURIComponent(work.src.split('/').pop()) + '.webp';
    } else {
      img.src = work.src;
    }
    return img;
  }

  function swipe(target, move) {
    let start;
    target.addEventListener(
      'touchstart',
      (e) => {
        start = e.touches.length === 1 ? e.touches[0] : null;
      },
      { passive: true },
    );
    target.addEventListener(
      'touchend',
      (e) => {
        if (!start) return;
        const touch = e.changedTouches[0];
        const dx = start.clientX - touch.clientX;
        if (Math.abs(dx) > Math.max(48, Math.abs(start.clientY - touch.clientY) * 1.4))
          move(Math.sign(dx));
        start = null;
      },
      { passive: true },
    );
  }

  // Read geometry before writing styles. Only scenes close to the viewport participate.
  const nearby = new Map();
  const motions = new WeakMap();
  let pending = 0;
  const enter = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries) {
        if (isIntersecting) {
          nearby.set(target, motions.get(target));
          if (target.classList.contains('print') && !target.classList.contains('seen')) {
            target.classList.add('seen');
            if (
              target.dataset.motion === 'tile' ||
              (target.classList.contains('gallery-item') && target.dataset.motion === 'auto')
            )
              assemble(target);
          }
        } else nearby.delete(target);
      }
      schedule();
    },
    { rootMargin: '60px' },
  );
  function follow(node, callback) {
    motions.set(node, callback);
    enter.observe(node);
  }
  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(() => {
      pending = 0;
      const height = innerHeight;
      const frames = Array.from(nearby, ([node, update]) => [node.getBoundingClientRect(), update]);
      document.body.classList.toggle('scrolled', scrollY > 55);
      $('#page-top').hidden = scrollY < height;
      for (const [rect, update] of frames) {
        const progress = clamp((height - rect.top) / (height + rect.height));
        update(quiet() ? 0.5 : progress, rect, height);
      }
    });
  }
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  reduced.addEventListener('change', () => {
    schedule();
    syncPlayback();
    syncRail();
  });

  // A temporary canvas keeps the fragments out of the DOM. Always finish on the intact print.
  let assembling = 0;
  async function assemble(node) {
    if (quiet() || assembling >= 3 || !node.querySelector('img').width) return;
    const img = node.querySelector('img');
    try {
      await img.decode();
    } catch {
      return;
    }
    const rect = img.getBoundingClientRect();
    if ((!nearby.has(node) && !node.matches('.hero-slide.active')) || !rect.width || assembling >= 3)
      return;
    const layer = make('canvas', 'fragments');
    const ctx = layer.getContext('2d');
    if (!ctx) return;
    const w = (layer.width = Math.min(720, img.naturalWidth, Math.round(rect.width * devicePixelRatio)));
    const h = (layer.height = Math.round((w * rect.height) / rect.width));
    const edge = Math.ceil(w / (matchMedia('(pointer:coarse)').matches ? 12 : 16));
    const pattern = Number(node.dataset.layout || 0) % 3;
    // Match object-fit: cover for wide cinematic frames.
    const cover = getComputedStyle(img).objectFit === 'cover';
    const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
    const sw = cover ? w / scale : img.naturalWidth;
    const sh = cover ? h / scale : img.naturalHeight;
    const [fx, fy] = getComputedStyle(img)
      .objectPosition.split(' ')
      .map((v) => parseFloat(v) / 100);
    const tiles = [];
    for (let y = 0; y < h; y += edge) {
      for (let x = 0; x < w; x += edge) {
        const dx = x / w - 0.5,
          dy = y / h - 0.5;
        const noise = Math.random();
        const delay = [1 - Math.hypot(dx, dy) * 1.4, y / h, noise][pattern];
        tiles.push({
          x,
          y,
          delay: delay * 0.28 + noise * 0.09,
          tx: pattern === 0 ? dx * 2 : (noise - 0.5) * 2,
          ty: pattern === 1 ? 0 : dy * 1.7,
        });
      }
    }
    layer.setAttribute('aria-hidden', 'true');
    img.after(layer);
    assembling++;
    const start = performance.now();
    function draw(now) {
      const t = (now - start) / 960;
      if (
        t >= 1 ||
        quiet() ||
        (!nearby.has(node) && !node.matches('.hero-slide.active')) ||
        dialog.open
      ) {
        layer.remove();
        assembling--;
        return;
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#131414';
      ctx.fillRect(0, 0, w, h);
      for (const { x, y, delay, tx, ty } of tiles) {
        const p = clamp((t - delay) / 0.62);
        if (!p) continue;
        const d = (1 - p) ** 3 * edge;
        ctx.globalAlpha = Math.min(1, p * 3);
        ctx.drawImage(
          img,
          (img.naturalWidth - sw) * fx + (x / w) * sw,
          (img.naturalHeight - sh) * fy + (y / h) * sh,
          (edge / w) * sw,
          (edge / h) * sh,
          x + d * tx,
          y + d * ty,
          edge - d * 0.25,
          edge - d * 0.25,
        );
      }
      layer.style.opacity = clamp((1 - t) * 5);
      requestAnimationFrame(draw);
    }
    requestAnimationFrame(draw);
  }

  // Use a single modal for every series so keyboard, swipe and focus behavior agree.
  let series,
    position,
    source,
    seriesName,
    openingIndex,
    closing = false;
  let flight;
  function fly(rect, reverse) {
    if (quiet() || !rect?.width || rect.bottom < 0 || rect.top > innerHeight) return;
    const end = viewer.getBoundingClientRect();
    if (!end.width || !end.height) return;
    const scale = Math.max(rect.width / end.width, rect.height / end.height);
    const x = rect.left + rect.width / 2 - end.left - end.width / 2;
    const y = rect.top + rect.height / 2 - end.top - end.height / 2;
    const cropX = Math.max(0, (end.width - rect.width / scale) / 2);
    const cropY = Math.max(0, (end.height - rect.height / scale) / 2);
    const start = {
      transform: 'translate(' + x + 'px,' + y + 'px) scale(' + scale + ')',
      clipPath: 'inset(' + cropY + 'px ' + cropX + 'px)',
    };
    flight = viewer.animate([start, { transform: 'none', clipPath: 'inset(0px)' }], {
      duration: reverse ? 360 : 620,
      direction: reverse ? 'reverse' : 'normal',
      easing: 'cubic-bezier(.22,.72,.18,1)',
    });
    return flight.finished.catch(() => {});
  }
  function showWork(index, initial = false) {
    if (closing) return;
    position = (index + series.length) % series.length;
    const work = series[position];
    const thumb = initial && source;
    const rect = thumb && thumb.getBoundingClientRect();
    flight?.cancel();
    viewer.alt = work.alt;
    viewer.src = thumb?.currentSrc || work.src;
    $('.lightbox-title').textContent = work.alt;
    $('.lightbox-category').textContent = seriesName || work.category;
    $('.lightbox-counter').textContent = pad(position + 1) + ' / ' + pad(series.length);
    if (initial) {
      dialog.showModal();
      syncPlayback();
      syncRail();
      fly(rect, false);
    } else if (!quiet()) {
      viewer.animate(
        [
          { opacity: 0.2, transform: 'scale(.98)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 390 },
      );
    }
    if (thumb && thumb.getAttribute('src') !== work.src) {
      const full = new Image();
      full.src = work.src;
      full
        .decode()
        .then(() => {
          if (dialog.open && series[position] === work) viewer.src = work.src;
        })
        .catch(() => {});
    }
  }
  function open(workList, index, img, name = '') {
    if (!workList.length || dialog.open) return;
    series = workList;
    seriesName = name;
    source = img;
    openingIndex = index;
    showWork(index, true);
  }
  async function close() {
    if (closing || !dialog.open) return;
    closing = true;
    flight?.cancel();
    if (openingIndex === position) await fly(source?.getBoundingClientRect(), true);
    dialog.close();
    viewer.removeAttribute('src');
    closing = false;
    syncPlayback();
    syncRail();
  }
  dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    close();
  });
  dialog.addEventListener('click', (e) => {
    if (e.target.closest('.forward')) showWork(position + 1);
    else if (e.target.closest('.back')) showWork(position - 1);
    else close();
  });
  dialog.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') showWork(position - 1);
    if (e.key === 'ArrowRight') showWork(position + 1);
  });
  swipe(dialog, (dir) => showWork(position + dir));

  function buildHero(works) {
    if (!works.length) {
      hero.hidden = true;
      return;
    }
    const focus = {
      MODE: '48% 32%',
      SPRING: '53% 33%',
      Abandoned: '54% 35%',
      WHITE: '45% 29%',
      Japonesque: '54% 32%',
      SILVER: '44% 48%',
    };
    let current = 0,
      paused = quiet(),
      visible = true,
      timer,
      sequence = 0;
    const slides = works.map((work, i) => {
      const slide = make('button', 'hero-slide');
      slide.dataset.work = work.alt;
      direct(slide, work);
      slide.style.setProperty('--focus', focus[work.alt] || '50% 38%');
      slide.setAttribute('aria-label', 'View ' + work.alt);
      slide.inert = true;
      slide.onclick = () => open(works, i, slide.firstChild, 'Portrait');
      $('#hero-track').append(slide);
      const dot = make('button', 'hero-dot');
      dot.setAttribute('aria-label', 'Slide ' + (i + 1));
      dot.onclick = () => select(i);
      $('#hero-indicators').append(dot);
      return { slide, dot };
    });
    $('#slide-total').textContent = pad(works.length);
    const playback = $('.playback');
    syncPlayback = () => {
      clearTimeout(timer);
      const stop = paused || !visible || document.hidden || dialog.open || !$('#menu').hidden;
      hero.classList.toggle('paused', stop);
      playback.setAttribute('aria-label', paused ? 'Play slideshow' : 'Pause slideshow');
      if (!stop && works.length > 1) timer = setTimeout(() => select(current + 1), 8500);
    };
    async function select(index, first = false) {
      const ticket = ++sequence;
      const next = (index + works.length) % works.length;
      const { slide } = slides[next];
      if (!slide.firstChild) {
        const img = picture(works[next]);
        img.loading = 'eager';
        img.fetchPriority = 'high';
        slide.append(img);
      }
      if (!first) await slide.firstChild.decode().catch(() => {});
      if (ticket !== sequence) return;
      slides.forEach(({ slide, dot }, i) => {
        slide.inert = i !== next;
        slide.classList.toggle('active', i === next);
        slide.classList.toggle('entering', !first && i === next);
        dot.setAttribute('aria-current', i === next);
      });
      if (slide.dataset.motion === 'tile') {
        requestAnimationFrame(() => requestAnimationFrame(() => assemble(slide)));
      }
      current = next;
      $('#slide-current').textContent = pad(next + 1);
      $('.work-name').textContent = works[next].alt;
      syncPlayback();
    }
    playback.onclick = () => {
      paused = !paused;
      syncPlayback();
    };
    $('.work-name').onclick = () => slides[current].slide.click();
    $('.slide-nav .back').onclick = () => select(current - 1);
    $('.slide-nav .forward').onclick = () => select(current + 1);
    swipe(hero, (dir) => select(current + dir));
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    }).observe(hero);
    document.addEventListener('visibilitychange', syncPlayback);
    reduced.addEventListener('change', () => {
      paused = quiet();
      syncPlayback();
    });
    select(0, true);
    follow(hero, (_, rect) => {
      const t = quiet() ? 0 : clamp(-rect.top / rect.height);
      hero.style.setProperty('--camera', t * rect.height * 0.25 + 'px');
      hero.style.setProperty('--zoom', 1 + t * 0.09);
      hero.style.setProperty('--type', t * rect.height * 0.1 + 'px');
    });
  }

  function print(work, index, curated) {
    const node = make('button', curated ? 'print' : 'print gallery-item');
    direct(node, work);
    const art = make('span', 'art');
    const img = picture(work, !['feature', 'wide', 'solo'].includes(work.layout));
    if (!prints[work.src])
      img.addEventListener(
        'load',
        () => {
          art.style.aspectRatio = img.naturalWidth + ' / ' + img.naturalHeight;
        },
        { once: true },
      );
    const serial = make('span', 'gallery-item-serial', pad(index + 1));
    serial.setAttribute('aria-hidden', 'true');
    art.style.aspectRatio = (prints[work.src] || [3, 4]).join(' / ');
    art.append(img);
    if (!curated) art.append(serial);
    const meta = make('span', 'print-meta');
    meta.append(make('span', '', work.alt), make('span', '', curated ? pad(index + 1) : work.category));
    node.setAttribute(
      'aria-label',
      work.alt + ' — ' + (curated ? 'CURATED' : work.category) + ' を拡大表示',
    );
    node.style.setProperty('--delay', (index % 3) * 85 + 'ms');
    node.append(art, meta);
    follow(node, (p) => {
      if (work.motion === 'still') return;
      if (curated) node.style.transform = 'translateY(' + (p - 0.5) * [36, -58, 70][index % 3] + 'px)';
      else serial.style.setProperty('--serial', (p - 0.5) * 48 + 'px');
    });
    return node;
  }

  function buildCurated(works) {
    if (!works.length) {
      $('#curated').hidden = true;
      return;
    }
    let dragging = false,
      start,
      initial,
      visible = false,
      frame,
      last = 0,
      offset = 0,
      hold = false;
    works.forEach((work, i) => {
      const node = print(work, i, true);
      node.onclick = (e) => {
        if (!dragging || !e.detail) open(works, i, node.querySelector('img'), 'Curated');
      };
      track.append(node);
    });
    const advance = (dir) => {
      const atEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
      const left =
        dir > 0 && atEnd
          ? 0
          : dir < 0 && track.scrollLeft < 2
            ? track.scrollWidth
            : track.scrollLeft + dir * innerWidth * 0.62;
      track.scrollTo({ left, behavior: quiet() ? 'instant' : 'smooth' });
    };
    $('.rail-nav .back').onclick = () => advance(-1);
    $('.rail-nav .forward').onclick = () => advance(1);
    track.ondragstart = () => false;
    track.onpointerdown = (e) => {
      dragging = false;
      if (e.pointerType !== 'mouse') return;
      start = e.clientX;
      initial = track.scrollLeft;
    };
    track.onpointermove = (e) => {
      if (start == null || Math.abs(e.clientX - start) < 5) return;
      track.setPointerCapture(e.pointerId);
      dragging = true;
      track.classList.add('dragging');
      track.scrollLeft = initial + start - e.clientX;
    };
    track.onpointercancel =
      track.onpointerup =
      track.onpointerleave =
        () => {
          start = null;
          track.classList.remove('dragging');
        };
    let direction = 1;
    const drift = (now) => {
      if (last) offset += Math.min(now - last, 50) * 0.017 * direction;
      last = now;
      if (Math.abs(offset) >= 1) {
        track.scrollLeft += Math.trunc(offset);
        offset %= 1;
        if (track.scrollLeft + track.clientWidth >= track.scrollWidth - 1) direction = -1;
        if (track.scrollLeft <= 0) direction = 1;
      }
      frame = requestAnimationFrame(drift);
    };
    syncRail = () => {
      cancelAnimationFrame(frame);
      last = 0;
      if (visible && !quiet() && !hold && !dialog.open && !document.hidden)
        frame = requestAnimationFrame(drift);
    };
    track.onpointerenter = track.onfocusin = () => {
      hold = true;
      syncRail();
    };
    track.onmouseleave = track.onfocusout = () => {
      hold = track.matches(':focus-within,:hover');
      syncRail();
    };
    document.addEventListener('visibilitychange', syncRail);
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      syncRail();
    }).observe(track);
  }

  function buildScenes(scenes, curated) {
    document.querySelectorAll('.scene').forEach((scene, i) => {
      const art = scene.querySelector('.scene-art');
      if (!scenes[i]) {
        scene.hidden = true;
        return;
      }
      const works = i === 1 ? [scenes[i], curated[1], curated[3]].filter(Boolean) : [scenes[i]];
      works.forEach((work, j) => {
        const btn = make('button', '');
        const img = picture(work, j > 0);
        direct(btn, work);
        if (work.motion && work.motion !== 'auto') {
          follow(btn, () => {
            if (!btn.classList.contains('seen')) {
              btn.classList.add('seen');
              if (work.motion === 'tile') assemble(btn);
            }
          });
        }
        btn.append(img);
        btn.onclick = () => open(works, j, img, scene.querySelector('h2').textContent);
        art.append(btn);
      });
      follow(scene, (p, rect, h) => {
        const t = quiet() ? 0.5 : clamp((h * 0.45 - rect.top) / (rect.height - h * 0.1));
        scene.style.setProperty('--shift', (p - 0.5) * -120 + 'px');
        if (i === 0) {
          scene.style.setProperty('--mask', Math.max(0, Math.abs(t - 0.5) * 2 - 0.38) * 42 + '%');
          scene.style.setProperty('--scale', quiet() ? 1 : 1.23 - t * 0.23);
        } else if (i === 1) {
          Array.from(art.children).forEach((node, n) =>
            node.style.setProperty('--drift', (p - 0.5) * [145, -225, 260][n] + 'px'),
          );
          const fade = Math.min(1, Math.min(p, 1 - p) * 4);
          scene.style.setProperty(
            '--room',
            'color-mix(in srgb, var(--paper) ' + fade * 100 + '%, var(--ink))',
          );
        } else scene.style.setProperty('--scale', quiet() ? 1 : 1 + t * 0.17);
      });
    });
  }

  function buildGrid(works, categories) {
    const search = $('#gallery-search');
    const filters = $('#filter-bar');
    const loading = $('#gallery-loading');
    let active = 'ALL',
      results;
    const nodes = works.map((work, i) => {
      const node = print(work, i, false);
      node.onclick = () => open(results, results.indexOf(work), node.querySelector('img'));
      grid.append(node);
      return node;
    });
    categories.forEach((cat) => {
      const btn = make('button', 'filter-btn', cat);
      btn.dataset.filter = cat;
      btn.append(make('sup', 'filter-count', works.filter((work) => work.category === cat).length));
      filters.append(btn);
    });
    function filter() {
      const query = search.value.trim().toLowerCase();
      results = [];
      works.forEach((work, i) => {
        const match =
          (active === 'ALL' || work.category === active) &&
          (work.alt + ' ' + work.category).toLowerCase().includes(query);
        nodes[i].hidden = !match;
        if (match) {
          nodes[i].dataset.layout = results.length % 7;
          results.push(work);
        }
      });
      let paired = false;
      nodes.forEach((node, i) => {
        if (node.hidden) return;
        node.dataset.size = paired ? 'partner' : works[i].layout || 'auto';
        paired = !paired && works[i].layout === 'pair';
      });
      for (const btn of filters.children)
        btn.setAttribute('aria-pressed', btn.dataset.filter === active);
      $('#gallery-count').textContent =
        pad(results.length) + (results.length === 1 ? ' Frame' : ' Frames');
      loading.hidden = !!results.length;
      loading.setAttribute('aria-hidden', !!results.length);
      loading.textContent = 'No matching frames';
      schedule();
    }
    filters.onclick = (e) => {
      const btn = e.target.closest('button');
      if (btn) {
        active = btn.dataset.filter;
        filter();
      }
    };
    search.oninput = filter;
    filter();
    const bar = $('#gallery-progress-bar');
    follow(grid, (_, r, h) => {
      bar.style.transform = 'scaleX(' + clamp((h - r.top) / (h + r.height)) + ')';
    });
  }

  function buildArchive(works) {
    if (!works.length) {
      $('#throwback-section').hidden = true;
      return;
    }
    const banner = $('#throwback-banner');
    const strip = make('span', 'archive-strip');
    works.slice(0, 4).forEach((work) => strip.append(picture(work, true)));
    banner.prepend(strip);
    banner.onclick = () => open(works, 0, strip.firstChild, 'Throwback');
    follow(banner, (p) => {
      strip.style.setProperty('--pan', -p * 19 + '%');
    });
  }

  function buildBehind(items) {
    const featured = items
      .filter((i) => i.isPublished && i.isFeatured)
      .sort((a, b) => (a.sortOrder || 0) - (b.sortOrder || 0))
      .slice(0, 3);
    $('#behind-empty').hidden = !!featured.length;
    featured.forEach((item) => {
      const article = make('article', 'behind-card');
      if (item.image) {
        const img = picture({ src: item.image, alt: item.title });
        img.className = 'behind-image';
        article.append(img);
      }
      const body = make('div', 'behind-body');
      body.append(
        make('h3', 'behind-title', item.title),
        make('p', 'behind-preview', item.promptPreview),
      );
      if ((item.visibilityLevel || 'public') === 'public' && item.fullPrompt) {
        const details = make('details', 'behind-full');
        const summary = make('summary', 'behind-toggle', 'View full prompt');
        details.append(summary, make('p', '', item.fullPrompt));
        details.ontoggle = () => {
          summary.textContent = details.open ? 'Hide full prompt' : 'View full prompt';
        };
        body.append(details);
      }
      if (item.notes) body.append(make('p', 'behind-notes', item.notes));
      if (item.linkedWork) body.append(make('p', 'behind-notes', 'Linked work: ' + item.linkedWork));
      const tags = make('div', 'behind-tags');
      for (const tag of item.tags || []) tags.append(make('span', 'behind-tag', tag));
      body.append(tags);
      article.append(body);
      $('#behind-grid').append(article);
    });
  }

  function setupControls() {
    const menu = $('#menu');
    const toggle = $('.menu-toggle');
    function setOpen(value) {
      menu.hidden = !value;
      toggle.setAttribute('aria-expanded', value);
      document.body.classList.toggle('menu-open', value);
      syncPlayback();
    }
    toggle.onclick = () => setOpen(menu.hidden);
    document.addEventListener('click', (e) => {
      if (!menu.hidden && !toggle.contains(e.target)) setOpen(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!menu.hidden) {
        setOpen(false);
        toggle.focus();
      }
    });
    $('#page-top').onclick = () => {
      scrollTo({ top: 0, behavior: quiet() ? 'instant' : 'smooth' });
    };
    const video = $('#video-bg');
    let resume = true;
    new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if (resume && !quiet()) video.play().catch(() => {});
      } else if (video.currentTime > 0) {
        resume = !video.paused;
        video.pause();
      }
    }).observe(video);
    reduced.addEventListener('change', () => {
      if (quiet()) video.pause();
    });
    setupBGM();
    schedule();
  }

  async function init() {
    setupControls();
    const params = new URLSearchParams(location.search);
    const preview =
      params.get('studio') === '1' &&
      window.parent !== window &&
      document.referrer.startsWith(location.origin + '/admin/');
    const data = preview
      ? structuredClone(parent.studioPreview)
      : await fetch('gallery.json').then((r) => r.json());
    const heroes = list(data.hero);
    // Keep the CMS sequence cyclic, opening on the portrait with space for the masthead.
    const first = data.studioVersion
      ? heroes.findIndex((w) => w.cover)
      : heroes[0]?.src === 'heroes/k7-hero001.jpg' && heroes[1]?.src === 'heroes/k7-hero002.jpg'
        ? 1
        : 0;
    const item = Number(params.get('item'));
    const section = params.get('section');
    const start = preview && section === 'hero' && item >= 0 ? item : first;
    if (start > 0) heroes.push(...heroes.splice(0, start));
    buildHero(heroes);
    prints = await fetch('assets/prints/index.json')
      .then((r) => r.json())
      .catch(() => ({}));
    const curated = list(data.curated);
    const works = list(data.gallery);
    buildCurated(curated);
    const scenes = [];
    data.interlude?.forEach((work, i) => {
      if (work.src && work.isPublished !== false) scenes[work.slot ?? i] = work;
    });
    buildScenes(data.interlude ? scenes : works, curated);
    buildGrid(works, data.categories || []);
    buildArchive(list(data.throwback).length ? list(data.throwback) : list(data.throwBack));
    const behind = data.behindTheFrame || [];
    buildBehind(data.studioVersion ? behind : behind.filter((i) => i.image !== 'images/the_cos.png'));
    if (location.hash) {
      await document.fonts.ready;
      const anchor = document.getElementById(location.hash.slice(1));
      const target =
        preview && item >= 0
          ? {
              gallery: grid.children[item],
              curated: track.children[item],
              interlude:
                document.querySelectorAll('.scene')[
                  data.interlude.filter((w) => w.isPublished !== false)[item]?.slot
                ],
            }[section]
          : null;
      const align = () =>
        (target || anchor)?.scrollIntoView({
          behavior: 'instant',
          block: target ? 'center' : 'start',
          inline: 'center',
        });
      align();
      if (preview) addEventListener('studio-resize', () => requestAnimationFrame(align));
    }
  }

  init().catch((error) => {
    console.error(error);
    $('#gallery-loading').hidden = false;
    $('#gallery-loading').textContent = 'Gallery could not be loaded';
  });

  function setupBGM() {
    const tracks = [
      { title: 'Calculated Grace', src: 'sound/Calculated_Grace.ogg' },
      { title: 'Planet Lounge', src: 'sound/Planet_Rounge.mp3' },
      { title: 'The Obsidian Step', src: 'sound/The_Obsidian_Step.ogg' },
      { title: 'Velvet Stride', src: 'sound/Velvet_Stride.ogg' },
    ];
    const audio = $('#bgm-audio');
    const toggle = $('#sound-toggle');
    const state = $('#sound-state');
    const title = $('#sound-track-title');
    const AudioEngine = window.AudioContext || window.webkitAudioContext;
    const buffers = new Map();
    let index = 0;
    let enabled = false;
    let context;
    let source;
    let request = 0;

    function loadBuffer(src) {
      if (!buffers.has(src)) {
        const loading = fetch(src)
          .then((response) => {
            if (!response.ok) throw new Error('Track unavailable');
            return response.arrayBuffer();
          })
          .then((data) => context.decodeAudioData(data))
          .catch((error) => {
            buffers.delete(src);
            throw error;
          });
        buffers.set(src, loading);
      }
      return buffers.get(src);
    }

    // Prefer gapless Web Audio loops. Keep native audio for unsupported decoders.
    async function play(src, id) {
      if (AudioEngine) {
        try {
          context ??= new AudioEngine();
          if (context.state !== 'running') await context.resume();
          if (id !== request) return;
          const buffer = await loadBuffer(src);
          if (id !== request) return;
          source = context.createBufferSource();
          source.buffer = buffer;
          source.loop = true;
          source.connect(context.destination);
          source.start();
          return;
        } catch {
          if (id !== request) return;
          source?.disconnect();
          source = null;
        }
      }
      audio.src = src;
      await audio.play();
    }

    audio.addEventListener('timeupdate', () => {
      // Skip the encoder padding on the MP3 when using the native player.
      if (!audio.paused && audio.currentSrc.endsWith('.mp3') && audio.duration - audio.currentTime < 0.3)
        audio.currentTime = 0;
    });

    async function update(on) {
      // A previous decode can finish after a rapid track change or a tap on Off.
      const id = ++request;
      if (source) {
        source.stop();
        source.disconnect();
        source = null;
      }
      audio.pause();
      const track = tracks[index];
      title.textContent = track.title;
      enabled = on;
      toggle.setAttribute('aria-pressed', on);
      toggle.classList.remove('is-playing');
      state.textContent = on ? '…' : 'Off';
      if (!on) return;
      try {
        await play(track.src, id);
        if (id !== request) return;
        toggle.classList.add('is-playing');
        state.textContent = 'On';
      } catch (error) {
        if (id !== request) return;
        enabled = false;
        toggle.setAttribute('aria-pressed', 'false');
        state.textContent = 'Off';
        title.textContent = 'Unavailable';
        console.error('Audio playback failed', error);
      }
    }

    function step(delta) {
      index = (index + delta + tracks.length) % tracks.length;
      update(enabled);
    }

    toggle.onclick = () => update(!enabled);
    $('#sound-prev').onclick = () => step(-1);
    $('#sound-next').onclick = () => step(1);
    update(false);
  }
})();
