const SHELL_CACHE = 'narrative-shell-v27.0101.0402';
const IMAGE_CACHE = 'narrative-images-v3';
const SHELL = [
  './character-workshop/index.html?v=v26.1231.1506',
  './character-workshop/ui.css?v=v26.1231.1506',
  './character-workshop/ui.js?v=v26.1231.1506',
  './character-workshop/edit.js?v=v26.1231.1506',
  './character-workshop/bruno.webp',
  './character-workshop/luna.webp',

  './css/character-charm.css?v=v27.0101.0402', './js/character-charm.js?v=v27.0101.0402', './data/character-charm.js?v=v26.1231.2013', './data/character-charm-groups.js?v=v26.1231.2341',
  './data/theme-design.js?v=v26.1230.1705', './js/theme-design.js?v=v26.1231.2314', './css/theme-design.css?v=v26.1231.2314',
  './sculpt-17.html?v=v26.1231.1404',
  './sculpt-07.html?v=v26.1231.1404',
  './js/plot-motive-icons.js?v=v26.1231.2128',
  './docs/fun-design-v1.md', './data/fun-design.js?v=v26.1221.2337', './js/fun-design.js?v=v26.1221.2337', './css/fun-design.css?v=v26.1221.2337',
  './css/narrative-board.css?v=v26.1231.2128',
  './data/narrative-board-labels.js?v=v26.1221.2201',
  './data/plot-structure-v1.js?v=v26.1228.1426',
  './data/story-stage-choices-v1.js?v=v26.1228.1426',
  './data/need-creator-v2.js?v=v26.1228.1426',
  './js/plot-structure-editor.js?v=v26.1231.2128',
  './js/narrative-board.js?v=v26.1231.2128',
  './data/narrative-short-long-review.js?v=v26.1221.2201',
  "./data/narrative-work-stories.js?v=v26.1221.2201",
  './images/core/blueprint/genres/adventure.webp',
  './images/core/blueprint/genres/all.svg',
  './images/core/blueprint/genres/conflict.webp',
  './images/core/blueprint/genres/everyday.webp',
  './images/core/blueprint/genres/horror.webp',
  './images/core/blueprint/genres/mystery.webp',
  './images/core/blueprint/genres/relationship.webp',
  './data/narrative-formula-revision.js?v=v26.1221.2201', './data/story-blueprint-v2.js?v=v26.1221.2201', './js/narrative-v2-fields.js?v=v26.1230.2005', './docs/narrative-research/18-stage-blueprint-v2.md', './js/narrative-curve.js?v=v26.1228.1640', './js/narrative-formula-input.js?v=v26.1221.2201', './js/narrative-workbench.js?v=v26.1231.2314', './docs/narrative-research/18-stage-blueprint-v1.md', './data/narrative-research.js', './js/narrative-research.js', './docs/narrative-research/01-creative-data.md', './docs/narrative-research/03-research-handoff.md', './css/story-blueprint.css?v=v26.1231.1904', './data/story-blueprint.js', './data/story-blueprint-ultra.js', './data/story-blueprint-principles.js', './js/story-blueprint.js?v=v26.1231.2314', './images/core/sub-nav/list_close.webp', './images/core/sub-nav/list_open.webp', './data/character.js', './data/narrative-types.js', './data/narrative.js', './data/world.js', './data/compass.js', './images/core/mine/mining_bg-1.jpg', './css/idea-mine-mining.css', './data/idea-mine-appearance.js', './css/idea-mine.css', './data/idea-mine-materials.js', './js/idea-mine.js', './js/idea-mine-core.js', './', './index.html', './css/style.css?v=v26.1231.1404', './css/creator-notebook.css', './css/layout-3.css',
  './css/fantasy-bottom-ui.css', './css/fantasy-top-panel.css?v=v26.1231.1533', './css/deep-blue-gold-theme.css?v=v26.1221.2201', './js/popup-dismiss.js?v=v26.1231.1404', './js/app.js?v=v26.1231.2314', './js/vendor/html2canvas.min.js', './images/core/buttons/check.webp',
  './images/core/buttons/cancel.webp', './images/core/buttons/lock.webp', './images/core/sub-nav/title_divider.webp', './images/core/sub-nav/list_page_new2.webp'];

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(path, { cache: 'reload' })))),
    caches.open(IMAGE_CACHE).then(cache => cache.addAll([
      './images/core/home/group_world-1.jpg',
      './images/core/home/group_character-1.jpg',
      './images/core/blueprint/backgrounds/blue-linen-texture.webp',
      './images/core/blueprint/backgrounds/deep-blue-paper-texture.webp',
      './images/core/blueprint/backgrounds/light-blue-constellation.webp',
      './images/core/blueprint/backgrounds/light-blue-contour.webp',
      './images/core/blueprint/backgrounds/light-blue-flow.webp',
      './images/core/blueprint/backgrounds/sky-castle.webp',
      './images/core/blueprint/decorations/gold-quill-divider.webp'
    ]))
  ]));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  const current = new Set([SHELL_CACHE, IMAGE_CACHE]);
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('narrative-') && !current.has(key))
      .map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.destination === 'image') {
    event.respondWith(caches.open(IMAGE_CACHE).then(async cache => {
      const cached = await cache.match(request);
      if (cached) return cached;
      const response = await fetch(request);
      if (response.ok) cache.put(request, response.clone());
      return response;
    }));
    return;
  }

  // 앱 코드는 네트워크 우선으로 갱신하되 오프라인/재방문 실패 때 셸을 사용한다.
  const revalidate = request.mode === 'navigate' || request.destination === 'script';
  event.respondWith(fetch(request, revalidate ? { cache: 'no-cache' } : {}).then(response => {
    if (response.ok && ['document', 'script', 'style'].includes(request.destination)) {
      caches.open(SHELL_CACHE).then(cache => cache.put(request, response.clone()));
    }
    return response;
  }).catch(() => caches.match(request)));
});
