const SHELL_CACHE = 'narrative-shell-v27.0103.0304';
const IMAGE_CACHE = 'narrative-images-v3';
const BLUEPRINT_ITEM_IMAGES = [
  './images/core/blueprint/items/pre-01-core-concept.webp',
  './images/core/blueprint/items/pre-02-protagonist.webp',
  './images/core/blueprint/items/pre-03-character-charm.webp',
  './images/core/blueprint/items/pre-04-desire-motivation.webp',
  './images/core/blueprint/items/pre-05-core-conflict.webp',
  './images/core/blueprint/items/pre-06-core-entertainment.webp',
  './images/core/blueprint/items/pre-07-destination.webp',
  './images/core/blueprint/items/pre-08-theme-question.webp',
  './images/core/blueprint/items/01-current-state.webp',
  './images/core/blueprint/items/02-desire-constraint.webp',
  './images/core/blueprint/items/03-character-introduction.webp',
  './images/core/blueprint/items/04-conflict-point.webp',
  './images/core/blueprint/items/05-value-demonstration.webp',
  './images/core/blueprint/items/06-trigger-event.webp',
  './images/core/blueprint/items/07-new-goal-task.webp',
  './images/core/blueprint/items/08-reaction-motivation.webp',
  './images/core/blueprint/items/09-resolve-to-act.webp',
  './images/core/blueprint/items/10-pressure-obstacle.webp',
  './images/core/blueprint/items/11-narrowed-options.webp',
  './images/core/blueprint/items/12-solution-clue.webp',
  './images/core/blueprint/items/13-next-attempt.webp',
  './images/core/blueprint/items/14-attempt-result.webp',
  './images/core/blueprint/items/15-experience-accumulation.webp',
  './images/core/blueprint/items/16-ability-application.webp',
  './images/core/blueprint/items/17-achievement.webp',
  './images/core/blueprint/items/18-inner-conflict.webp',
  './images/core/blueprint/items/19-attitude-to-conflict.webp',
  './images/core/blueprint/items/20-problem-root.webp',
  './images/core/blueprint/items/21-new-dilemma.webp',
  './images/core/blueprint/items/22-truth-test.webp',
  './images/core/blueprint/items/23-changed-meaning.webp',
  './images/core/blueprint/items/24-rediscovery.webp',
  './images/core/blueprint/items/25-new-solution-direction.webp',
  './images/core/blueprint/items/26-foreshadowing.webp',
  './images/core/blueprint/items/27-situation-reversal.webp',
  './images/core/blueprint/items/28-gain-loss.webp',
  './images/core/blueprint/items/29-remaining-problem.webp',
  './images/core/blueprint/items/30-acceptance-farewell.webp',
  './images/core/blueprint/items/31-changed-choice.webp',
  './images/core/blueprint/items/32-final-obstacle.webp',
  './images/core/blueprint/items/33-choice-resolution.webp',
  './images/core/blueprint/items/34-fruit-of-action.webp',
  './images/core/blueprint/items/35-future-clue.webp',
  './images/core/blueprint/items/36-changed-daily-life.webp',
  './images/core/blueprint/items/37-lingering-scene.webp',
];
const SHELL = [
  './manifest.webmanifest',
  './character-workshop/index.html?v=v26.1231.1506',
  './character-workshop/ui.css?v=v26.1231.1506',
  './character-workshop/ui.js?v=v26.1231.1506',
  './character-workshop/edit.js?v=v26.1231.1506',
  './character-workshop/bruno.webp',
  './character-workshop/luna.webp',

  './css/character-charm.css?v=v27.0101.0402', './js/character-charm.js?v=v27.0101.0402', './data/character-charm.js?v=v26.1231.2013', './data/character-charm-groups.js?v=v26.1231.2341',
  './data/theme-design.js?v=v26.1230.1705', './js/theme-design.js?v=v27.0101.2006', './css/theme-design.css?v=v27.0101.2006',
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
  './data/narrative-formula-revision.js?v=v26.1221.2201', './data/story-blueprint-v2.js?v=v26.1221.2201', './js/narrative-v2-fields.js?v=v26.1230.2005', './docs/narrative-research/18-stage-blueprint-v2.md', './js/narrative-curve.js?v=v26.1228.1640', './js/narrative-formula-input.js?v=v26.1221.2201', './js/narrative-workbench.js?v=v26.1231.2314', './docs/narrative-research/18-stage-blueprint-v1.md', './data/narrative-research.js', './js/narrative-research.js', './docs/narrative-research/01-creative-data.md', './docs/narrative-research/03-research-handoff.md', './css/story-blueprint.css?v=v27.0101.2302', './data/story-blueprint.js', './data/story-blueprint-ultra.js', './data/story-blueprint-principles.js', './data/pre-design-v16.js?v=v27.0102.1800', './js/pre-design-v16.js?v=v27.0102.1800', './css/pre-design-v16.css?v=v27.0102.1800', './js/story-blueprint.js?v=v27.0102.1800', './images/core/sub-nav/list_close.webp', './images/core/sub-nav/list_open.webp', './data/character.js', './data/narrative-types.js', './data/narrative.js', './data/world.js', './data/compass.js', './images/core/mine/mining_bg-1.jpg', './css/idea-mine-mining.css', './data/idea-mine-appearance.js', './css/idea-mine.css', './data/idea-mine-materials.js', './js/idea-mine.js', './js/idea-mine-core.js', './', './index.html', './css/style.css?v=v26.1231.1404', './css/creator-notebook.css', './css/layout-3.css',
  './css/fantasy-bottom-ui.css', './css/fantasy-top-panel.css?v=v26.1231.1533', './css/deep-blue-gold-theme.css?v=v26.1221.2201', './js/popup-dismiss.js?v=v26.1231.1404', './js/app.js?v=v27.0101.0628', './js/vendor/html2canvas.min.js', './images/core/buttons/check.webp',
  './images/core/buttons/cancel.webp', './images/core/buttons/lock.webp', './images/core/sub-nav/title_divider.webp', './images/core/sub-nav/list_page_new2.webp'];

self.addEventListener('install', event => {
  event.waitUntil(Promise.all([
    caches.open(SHELL_CACHE).then(cache => cache.addAll(SHELL.map(path => new Request(path, { cache: 'reload' })))),
    caches.open(IMAGE_CACHE).then(cache => cache.addAll(BLUEPRINT_ITEM_IMAGES.map(path => new Request(path, { cache: 'reload' })))),
    caches.open(IMAGE_CACHE).then(cache => cache.addAll([
      './images/core/app-icon/castle-guard-180.png',
      './images/core/app-icon/castle-guard-192.png',
      './images/core/app-icon/castle-guard-512.webp',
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
