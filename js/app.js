// Undefined on normal visits; diagnostic code is loaded only by explicit opt-in.
const APP_PERF = window.APP_PERF;
// Query-only experiment: ordinary visits always keep the existing reveal.
const PERF_FANTASY_NO_FLIP = Boolean(APP_PERF)
  && new URLSearchParams(location.search).get('fantasyFlip') === 'off';

/* ════════════════════════════════════════════════
   데이터 조립
   각 데이터 파일에서 NAV_DATA / CARD_DATA 조립
════════════════════════════════════════════════ */
const NAV_DATA = {
  character:  CHARACTER_NAV,
  narrative2: NARRATIVE_NAV,
  world:      WORLD_NAV,
  compass:    COMPASS_NAV,
};

const CARD_DATA = {
  ...CHARACTER_CARDS,
  ...NARRATIVE_CARDS,
  ...WORLD_CARDS,
  ...COMPASS_CARDS,
};

/* ════════════════════════════════════════════════
   단계적 이미지 준비
   동일 URL의 요청/디코드를 한 Promise로 합쳐 재방문 때 재사용하고, 짧은 유휴 시간에
   다음 화면만 준비한다. 전체 이미지 디렉터리를 한꺼번에 읽지는 않는다.
════════════════════════════════════════════════ */
const IMAGE_LOADER = (() => {
  const jobs = new Map();
  const ready = new Set();
  const idle = window.requestIdleCallback
    ? callback => window.requestIdleCallback(callback, { timeout: 1200 })
    : callback => setTimeout(callback, 80);

  function normalize(src) {
    if (!src) return null;
    try { return new URL(src, document.baseURI).href; } catch (_) { return null; }
  }

  function load(src) {
    const url = normalize(src);
    if (!url) return Promise.resolve(false);
    if (jobs.has(url)) return jobs.get(url);

    const perfImage = APP_PERF?.begin('image.prepare');
    const job = new Promise(resolve => {
      const image = new Image();
      image.decoding = 'async';
      let settled = false;
      const finish = async loaded => {
        if (settled) return;
        settled = true;
        if (!loaded) { APP_PERF?.end(perfImage, { url: APP_PERF.safeURL(url), loaded: false }); return resolve(false); }
        try { if (image.decode) await image.decode(); } catch (_) { /* decoded by load fallback */ }
        APP_PERF?.end(perfImage, { url: APP_PERF.safeURL(url), loaded: true });
        ready.add(url);
        resolve(true);
      };
      image.addEventListener('load', () => finish(true), { once: true });
      image.addEventListener('error', () => finish(false), { once: true });
      image.src = url;
      if (image.complete) finish(image.naturalWidth > 0);
    });
    jobs.set(url, job);
    // A temporary network/service-worker failure must not poison this URL for
    // the rest of the app session. The next render is allowed to try it again.
    job.then(loaded => {
      if (!loaded && jobs.get(url) === job) jobs.delete(url);
    });
    return job;
  }

  function preload(sources, { background = true, limit = 6 } = {}) {
    const queue = [...new Set(sources.filter(Boolean))];
    const run = async () => {
      for (let index = 0; index < queue.length; index += limit) {
        await Promise.all(queue.slice(index, index + limit).map(load));
      }
    };
    if (!background) return run();
    idle(run);
    return Promise.resolve();
  }

  async function reveal(element) {
    // 이미 로딩/디코딩을 마친 패널 이미지는 다시 요청하거나 숨기지 않는다.
    if (element.classList.contains('image-ready') && element.complete && element.naturalWidth > 0) return;
    element.classList.add('managed-image');
    const url = normalize(element.currentSrc || element.src);
    if (!url) return;
    const loaded = ready.has(url) || await load(url);
    // On failure leave the native img rendering path visible. Keeping the
    // loader's opacity:0 class here turned one transient request failure into a
    // permanently blank card/group button.
    if (element.isConnected) {
      if (loaded) element.classList.add('image-ready');
      else element.classList.remove('managed-image');
    }
  }

  function watch(root = document) {
    root.querySelectorAll('img').forEach(reveal);
  }

  new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => {
    if (!(node instanceof Element)) return;
    if (node.matches('img')) reveal(node);
    watch(node);
  }))).observe(document.documentElement, { childList: true, subtree: true });

  return { load, preload, reveal, watch, isReady: src => ready.has(normalize(src)) };
})();

const NAV_IMAGE_VERSION = '20261005-1';

const CORE_IMAGE_SOURCES = [
  'images/core/home/forestglow.jpg', 'images/core/home/royal-banner.webp',
  'images/core/buttons/bottom_panel.jpg', 'images/core/buttons/check.webp',
  'images/core/buttons/lock.webp', 'images/core/buttons/cancel.webp',
  'images/core/buttons/select.webp', 'images/core/buttons/detail.webp',
  'images/core/buttons/close.webp', 'images/core/buttons/lock-on2.webp',
  'images/core/buttons/lock-off.webp', 'images/core/buttons/menu-button-on.webp',
  'images/core/buttons/menu-button-off.webp',
  ...['character', 'story', 'idea', 'world', 'compass'].flatMap(name => [
    `images/core/buttons/nav_${name}-a.webp?v=${NAV_IMAGE_VERSION}`,
    `images/core/buttons/nav_${name}-b.webp?v=${NAV_IMAGE_VERSION}`
  ])
];

function imageSources(items) {
  return items.flatMap(item => item ? [item.img, item.subImg] : []).filter(Boolean);
}

function preloadNavImages(navId) {
  const subs = NAV_DATA[navId]?.subs || [];
  IMAGE_LOADER.preload(imageSources(subs));
  IMAGE_LOADER.preload(CREATIVE_BACKGROUNDS[navId]?.top?.map(file => `images/core/home/${file}`) || []);
}

function preloadGroupDestinations(subId) {
  const groups = CARD_DATA[subId]?.groups || [];
  IMAGE_LOADER.preload(imageSources(groups));
  // 각 그룹의 첫 화면에 보일 카드 일부만 준비하여 데이터/메모리 폭증을 막는다.
  const nearby = groups.flatMap(group => group.subgroups
    ? imageSources(group.subgroups).concat(imageSources(group.subgroups[0]?.cards?.slice(0, 12) || []))
    : imageSources(group.cards?.slice(0, 12) || []));
  IMAGE_LOADER.preload(nearby);
}

function preloadCards(cards) {
  IMAGE_LOADER.preload(imageSources((cards || []).filter(card => card?.type !== 'section').slice(0, 24)));
}

/* ════════════════════════════════════════════════
   효과음
   모든 UI 오디오는 이 작은 컨트롤러를 통과하므로 나중에 한 곳에서 음량 및 음소거
   제어를 추가할 수 있다. 시작할 때 파일을 가져와 디코딩하므로 클릭이 확정되면
   가벼운 버퍼 소스를 생성하고 시작하기만 하면 된다.
════════════════════════════════════════════════ */
const UI_SOUND = (() => {
  const sources = {
    // 기존 파일명을 유지하지만 재생 방식은 다른 버튼과 같은 단발성 SFX다.
    start: 'sounds/bgm_start.mp3',
    touch: 'sounds/se/se_touch.mp3',
    detailItem: 'sounds/select/touch-1.mp3',
    detailExclude: 'sounds/select/soft_touch-4.mp3',
    softTouch1: 'sounds/select/soft_touch-1.mp3',
    softTouch5: 'sounds/select/soft_touch-5.mp3',
    softTouch5New: 'sounds/select/soft_touch-5new.mp3',
    paper5: 'sounds/paper/paper_5.mp3',
    cardList: 'sounds/paper/card_list.mp3',
    select6: 'sounds/select/select-6.mp3',
    lockOn: 'sounds/select/lock_1.mp3',
    lockOff: 'sounds/select/lock_2.mp3',
    text: 'sounds/select/text.mp3',
    cardInfo: 'sounds/select/click_3.mp3',
    softPage1: 'sounds/paper/soft_page-1.mp3',
    softPage2: 'sounds/paper/soft_page-2.mp3',
    softPage3: 'sounds/paper/soft_page-3.mp3',
    softPage3New: 'sounds/paper/soft_page-3new.mp3',
    softTouch4: 'sounds/select/soft_touch-4.mp3',
    cancel1: 'sounds/select/cancel-1.mp3',
    touch2: 'sounds/select/touch-2.mp3',
    paper1: 'sounds/paper/paper_1.mp3',
    paper2: 'sounds/paper/paper_2.mp3',
    paper3: 'sounds/paper/paper_3.mp3',
    paper4: 'sounds/paper/paper_4.mp3',
    touchNew1: 'sounds/se/se_touch_new1.mp3',
    touchNew2: 'sounds/se/se_touch_new2.mp3',
    touchNew3: 'sounds/se/se_touch_new3.mp3',
    page: 'sounds/paper/se_page.mp3',
    nav: 'sounds/se/se_nav.mp3',
    select3: 'sounds/select/select-3.mp3',
    miningEntry: 'sounds/select/mining-2.mp3',
    miningRoll: 'sounds/select/mining-4.mp3',
    miningRefresh: 'sounds/select/mining-3.mp3',
    menuOpen: 'sounds/select/select-1.mp3',
    menuClose: 'sounds/select/soft_touch-4.mp3',
    click: 'sounds/select/click_1.mp3',
    card: 'sounds/se/se_card.mp3',
    walkClick: 'sounds/se/walk-click.mp3',
    card1: 'sounds/se/se_card1.mp3',
    card2: 'sounds/se/se_card2.mp3',
    category1: 'sounds/se/se_category1.mp3',
    category2: 'sounds/se/se_category2.mp3',
    category3: 'sounds/se/se_category3.mp3',
    category4: 'sounds/se/se_category4.mp3',
    category5: 'sounds/se/se_category5.mp3',
    delete: 'sounds/se/se_delete.mp3',
    delete2: 'sounds/se/se_delete2.mp3',
    cancel: 'sounds/se/se_cancel.mp3',
    selectYes: 'sounds/se/se_select_yes.mp3',
    selectOk: 'sounds/se/se_select_ok.mp3',
    selectNo: 'sounds/se/se_select_no.mp3',
    pong1: 'sounds/se/se_pong1.mp3',
    pong2: 'sounds/se/se_pong2.mp3',
    pong3: 'sounds/se/se_pong3.mp3',
    pong4: 'sounds/se/se_pong4.mp3',
    pong5: 'sounds/se/se_pong5.mp3',
    pongNew1: 'sounds/se/se_pong-new1.mp3',
    pongNew2: 'sounds/se/se_pong-new2.mp3',
    pongNew3: 'sounds/se/se_pong-new3.mp3'
  };
  // File-based trim applies equally to every alias and screen, before master volume.
  const fileVolumes = new Map([
    ['select-6.mp3', 0.7], ['lock_1.mp3', 0.7], ['lock_2.mp3', 0.7],
    ['lock.mp3', 0.7], ['se_select_ok.mp3', 0.7], ['se_select_yes.mp3', 0.7],
    ['mining-3.mp3', 0.8], ['mining-4.mp3', 0.9]
  ]);
  // 지원되는 Safari/PWA에서는 외부 음악과 혼합하는 세션을 요청한다.
  // 지원하지 않는 브라우저에서는 표준 Web Audio 효과음으로 동작한다.
  try {
    if (navigator.audioSession) navigator.audioSession.type = 'ambient';
  } catch (error) {
    console.warn('Unable to configure ambient audio session', error);
  }
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  const context = AudioContextClass ? new AudioContextClass({ latencyHint: 'interactive' }) : null;
  const output = context ? context.createGain() : null;
  const buffers = new Map();
  let startReady;
  let muted = false;
  let volume = 0.7;

  if (output) {
    output.gain.value = volume;
    output.connect(context.destination);
  }

  // 이 스크립트가 실행되자마자 모든 효과음을 병렬로 디코딩한다. AudioBuffer만
  // 유지하면 재생 시 HTML 미디어 요소를 기다리거나 공유 음원의 위치를 찾지 않아도 된다.
  // decodeAudioData의 콜백은 이전 버전의 iOS Safari도 지원한다.
  if (context) {
    Object.entries(sources).forEach(([name, src]) => {
      const ready = fetch(src)
        .then(response => {
          if (!response.ok) throw new Error(`Unable to load sound: ${src}`);
          return response.arrayBuffer();
        })
        .then(arrayBuffer => new Promise((resolve, reject) => {
          context.decodeAudioData(arrayBuffer, resolve, reject);
        }))
        .then(buffer => buffers.set(name, buffer))
        .catch(error => console.warn(error));
      if (name === 'start') startReady = ready;
    });
  }

  function play(name) {
    const buffer = buffers.get(name);
    if (muted || !context) return;
    if (!buffer && name !== 'start') return;

    // 스크롤/첫 터치로 오디오 세션을 활성화하지 않는다. 실제 효과음 요청에서만
    // Safari의 사용자 제스처 제한을 해제하고, 복귀 후 suspended 상태도 처리한다.
    if (context.state === 'suspended') {
      context.resume().catch(error => console.warn(error));
    }

    // 느린 연결에서 준비 전에 누른 시작 버튼도 1회 재생한다. 사용자 제스처 안의
    // resume 호출은 위에서 먼저 수행하고, 파일 준비 자체는 자동 재생을 유발하지 않는다.
    if (!buffer) {
      if (startReady) startReady.then(() => {
        if (buffers.has(name)) play(name);
      });
      return;
    }

    // AudioBufferSourceNode는 의도적으로 한 번만 사용한다. 클릭마다 새 노드를 만들면
    // 즉시 시작되며 아무리 빠른 연속 입력도 겹쳐서 재생할 수 있다.
    const source = context.createBufferSource();
    source.buffer = buffer;
    const fileVolume = fileVolumes.get(sources[name]?.split('/').pop()) ?? 1;
    const trim = fileVolume !== 1 ? context.createGain() : null;
    if (trim) {
      trim.gain.value = fileVolume;
      source.connect(trim);
      trim.connect(output);
    } else source.connect(output);
    source.start();
    source.addEventListener('ended', () => {
      source.disconnect();
      trim?.disconnect();
    }, { once: true });
  }

  return {
    play,
    setMuted(value) { muted = Boolean(value); },
    setVolume(value) {
      volume = Math.max(0, Math.min(1, Number(value) || 0));
      if (output) output.gain.value = volume;
    }
  };
})();

// Add a future third return sound here only when explicitly specified.
const CARD_INFO_OPEN_SOUND = 'softTouch1';
const CATEGORY_SELECT_SOUND = 'card';
const WORKSPACE_BACK_SOUND = 'softTouch5New';
const WORKSPACE_PAGE_SOUND = 'softPage3New';

const RETURN_SOUNDS = ['softTouch5', 'softPage3'];
function playReturnSound() {
  playRandomSound(RETURN_SOUNDS);
}

function playRandomSound(names) {
  UI_SOUND.play(names[Math.floor(Math.random() * names.length)]);
}

function playOverlaySwipeSound() {
  playRandomSound(['softPage1', 'softPage2', 'paper3']);
}

function playPaperSound() {
  UI_SOUND.play(['paper1', 'paper2', 'paper3', 'paper4'][Math.floor(Math.random() * 4)]);
}

function playDetailCloseSound() {
  UI_SOUND.play(['paper3', 'touchNew2', 'touchNew3'][Math.floor(Math.random() * 3)]);
}

function initUiSounds() {
  const cardSounds = ['pong1', 'pong2', 'pong3', 'pong4', 'pong5', 'pongNew1', 'pongNew2', 'pongNew3'];

  function playRandom(sounds) {
    UI_SOUND.play(sounds[Math.floor(Math.random() * sounds.length)]);
  }

  function playActivationSound(event) {
    if (event.target.closest('#blueprint-back, .blueprint-status-grip, .blueprint-status-dot')) return;
    // Blueprint-specific activation sounds share the actual Creative Journey
    // effects. The save/read handlers own completion feedback, so their
    // initial click must not also play a generic sound.
    const blueprintControl = event.target.closest('button, [role="button"]');
    if (blueprintControl && document.querySelector('#screen-story-blueprint.active') &&
        blueprintControl.closest('#screen-story-blueprint, #app-dialog-overlay.active, #blueprint-confirm-dialog, .plot-workroom, .narrative-board-dialog, .board-roll-preview, .plot-replace-confirm')) {
      if (blueprintControl.disabled) return;
      // The confirmed reset owns its sound; accepting must not also click.
      if (blueprintControl.matches('[data-blueprint-reset-confirm]')) return;
      const label = (blueprintControl.getAttribute('aria-label') || blueprintControl.textContent || '').trim();
      if (blueprintControl.matches('.charm-item-title, .charm-check')) {
        playRandom(['pongNew1', 'pongNew3', 'pong1']);
        return;
      }
      if (label === '닫기' || label === '취소' || label === '아니오' || label.endsWith(' 닫기')) {
        UI_SOUND.play('cancel1');
        return;
      }
      if (label === '초기화 및 기본값' || label === '초기화' || label.endsWith(' 초기화')) {
        UI_SOUND.play('click');
        return;
      }
      if (['설계도 확인','다른 기기에 저장','보관함 저장','보관함에 저장','현재 설계도 보관함에 저장'].includes(label)) return;
    }
    const themeControl = event.target.closest('.theme-modal :is(button, summary, textarea)');
    if (themeControl) {
      if (!themeControl.disabled) UI_SOUND.play(themeControl.matches('summary') ? CARD_INFO_OPEN_SOUND :
        themeControl.matches('.theme-area, .theme-group, .theme-choice, .theme-related, .theme-question-card') ? CATEGORY_SELECT_SOUND : 'click');
      return;
    }
    if (document.querySelector('#screen-story-blueprint.active[data-page="editor"]')) {
      const control = event.target.closest('button, input, textarea, select');
      if (control?.closest('#screen-story-blueprint, #app-dialog-overlay.active')) {
        if (!control.disabled) UI_SOUND.play(control.dataset.sound || CARD_INFO_OPEN_SOUND);
        return;
      }
    }
    const target = event.target.closest('button, [role="button"], [onclick], .pressable, .card-info-popover');
    if (!target || target.disabled) return;

    // 완료된 `click`에서만 피드백을 재생한다. 특히 pointerdown/touchstart는 손가락이
    // 닿는 즉시뿐 아니라 스크롤이나 길게 누르기를 시작할 때도 발생하므로 사용하지 않는다.
    if (target.matches('.detail-close, .status-close')) {
      UI_SOUND.play('cancel1');
      return;
    } else if (target.matches('#nav-idea')) {
      // The integration overlay owns its opening sound.
      return;
    } else if (target.matches('#detail-overlay, #status-overlay, #card-minimap-toggle, .page-title-card')) {
      // Opening/closing feedback belongs to the actual overlay transition.
      return;
    } else if (target.matches('#detail-icon, #detail-desc')) {
      UI_SOUND.play('detailExclude');
    } else if (target.matches('.detail-idea-block, .detail-sub-image-row')) {
      UI_SOUND.play('detailItem');
    } else if (target.matches('.card-info-detail, .card-info-popover')) {
      // The detail overlay owns this activation sound, including keyboard opening.
      return;
    } else if (target.matches('.data-card')) {
      playRandom(cardSounds);
    } else if (target.matches('#btn-extra-menu, #card-menu-toggle')) {
      UI_SOUND.play(target.getAttribute('aria-expanded') === 'true' ? 'menuClose' : 'menuOpen');
    } else if (target.matches('#card-panel-toggle')) {
      UI_SOUND.play('menuOpen');
    } else if (target.matches('.extra-btn-home, .narrative-back-btn, #mine-home')) {
      // Home routing owns the single successful-return sound.
      return;
    } else if (target.matches('.group-select-btn')) {
      UI_SOUND.play('detailItem');
    } else if (target.matches('.extra-btn')) {
      UI_SOUND.play('click');
    } else if (target.matches('.subnav-item')) {
      UI_SOUND.play(CATEGORY_SELECT_SOUND);
    } else if (target.matches('.app-dialog-btn-cancel')) {
      UI_SOUND.play('cancel');
    } else if (target.matches('.app-dialog-btn-confirm, .card-info-select')) {
      // 확인 버튼에 지정된 효과음은 클릭이 확정되는 즉시 재생한다. 별도 효과음이 없는
      // 선택 버튼의 결과별 효과음은 실제 동작을 처리하는 핸들러에서 재생한다.
      if (target.dataset.sound) UI_SOUND.play(target.dataset.sound);
      return;
    } else if (target.matches('.card-info-lock')) {
      // Capture the pre-click state so locking and unlocking each play once.
      UI_SOUND.play(target.getAttribute('aria-pressed') === 'true' ? 'cancel1' : 'lockOn');
    } else if (target.matches('#mine-slots .lock')) {
      UI_SOUND.play(target.classList.contains('on') ? 'cancel1' : 'lockOn');
    } else if (target.dataset.sound) {
      UI_SOUND.play(target.dataset.sound);
    } else if (target.closest('.bottom-nav')) {
      UI_SOUND.play('nav');
    } else {
      UI_SOUND.play('click');
    }
  }

  // 클릭은 같은 컨트롤 위에서 손을 뗀 뒤에만 전달되며, 일반적인 스크롤 및 드래그
  // 제스처에서는 브라우저가 취소한다. 대상 핸들러가 렌더링이나 이동을 수행하기 전에
  // 이를 캡처하여 UI 작업이 끝난 뒤가 아니라 입력이 확정되는 순간 재생을 시작한다.
  // 이것이 유일한 일반 활성화 경로이므로 touchend/pointerup에서 중복 실행되지 않는다.
  document.addEventListener('click', event => {
    if (_lpDidFire) return;
    playActivationSound(event);
  }, { capture: true });

}

/* ════════════════════════════════════════════════
   창작 페이지 배경
   nav 종류와 화면 단계(top/group/card)별 후보를 한 곳에서 관리합니다.
════════════════════════════════════════════════ */
const CREATIVE_BACKGROUNDS = {
  character: {
    top: ['top_character-1.jpg', 'top_character-2.jpg', 'top_character-3.jpg','top_character-4.jpg'],
    group: ['group_character-1.jpg', 'group_character-2.jpg','group_character-3.jpg'],
    card: ['card_character-1.jpg', 'card_character-2.jpg', 'card_character-3.jpg', 'bg_monster.jpg'],
  },
  narrative2: {
    top: ['top_story.jpg', 'top_story-1.jpg', 'top_story-2.jpg','top_story-3.jpg'],
    group: ['group_story.jpg', 'group_story-1.jpg', 'group_story-2.jpg', 'group_story-3.jpg', 'group_story-4.jpg'],
    card: ['card_story-1.jpg', 'card_story-2.jpg', 'card_story-3.jpg', 'card_story-4.jpg', 'card_story-5.jpg'],
  },
  world: {
    top: ['top_world-1.jpg', 'top_world-2.jpg', 'top_world-3.jpg','top_world-4.jpg'],
    group: ['group_world-1.jpg', 'group_world-2.jpg'],
    card: ['bg_map.jpg', 'card_world-1.jpg', 'card_world-2.jpg', 'card_world-3.jpg', 'card_world-4.jpg',  'card_world-6.jpg'],
  },
  compass: {
    top: ['top_comp.jpg'],
    group: ['group_comp-0.jpg','group_comp-1.jpg', 'group_comp-2.jpg', 'group_comp-3.jpg', 'bg_explorer.jpg'],
    card: ['card_comp-1.jpg', 'card_comp-2.jpg', 'card_comp-3.jpg', 'card_comp-4.jpg'],
  },
};

// 배경 후보의 단일 원본은 CREATIVE_BACKGROUNDS로 유지한다. 화면에서 어떤 배경을
// 선택할지는 기존 getCreativeBackground가 진입 시점에 결정하고, 이 목록은 파일을
// 미리 다운로드/디코드하는 데만 사용한다.
const CREATIVE_BACKGROUND_SOURCES = [...new Set(
  Object.values(CREATIVE_BACKGROUNDS).flatMap(stages =>
    Object.values(stages).flatMap(files =>
      files.map(file => `images/core/home/${file}`)))
)];

function preloadCreativeBackgrounds() {
  // 모바일에서 한꺼번에 수십 장을 디코드하지 않도록 작은 묶음으로 진행한다.
  // IMAGE_LOADER는 개별 실패를 false로 처리하고 실패한 작업을 캐시에서 제거하므로
  // 나중에 실제 화면이 요청할 때 같은 URL을 다시 시도할 수 있다.
  return IMAGE_LOADER.preload(CREATIVE_BACKGROUND_SOURCES, { limit: 4 });
}

let activeBackgroundScreen = null;
let backgroundSessionSubId = null;
const creativeBackgroundMemory = new Map();
let visibleBackgroundLayer = -1;
let visibleBackgroundUrl = null;
let backgroundRequestId = 0;
let currentBackgroundDescriptor = null;
const backgroundLayerDescriptors = new WeakMap();

function backgroundCssValue(imageUrl) {
  return `url(${JSON.stringify(imageUrl)})`;
}

function layerHasBackground(layer) {
  return Boolean(layer?.style.backgroundImage && layer.style.backgroundImage !== 'none');
}

function setBackgroundLayerActive(layers, activeLayer) {
  layers.forEach(layer => {
    const isActive = layer === activeLayer;
    layer.classList.toggle('is-active', isActive);
    layer.classList.toggle('is-inactive', !isActive);
    layer.classList.remove('is-incoming');
    layer.style.opacity = isActive ? '1' : '0';
  });
}

// 배경 선택 메모리와 DOM 레이어 모두 현재 화면의 소유권/후보 목록을 검증한다.
function isAllowedCreativeBackground(imageUrl, descriptor = currentBackgroundDescriptor) {
  return Boolean(descriptor && (CREATIVE_BACKGROUNDS[descriptor.navId]?.[descriptor.stage] || [])
    .some(file => new URL(`images/core/home/${file}`, document.baseURI).href === new URL(imageUrl, document.baseURI).href));
}

function getCreativeBackground(navId, stage) {
  const candidates = CREATIVE_BACKGROUNDS[navId]?.[stage];
  if (!candidates?.length) return null;
  const filename = candidates[Math.floor(Math.random() * candidates.length)];
  return `images/core/home/${filename}`;
}

async function applyCreativeBackground({ navId = currentNav, stage, screenKey }, commitPage = () => {}, titleGroup = null) {
  const area = document.getElementById('center-area');
  if (!area || !stage || !screenKey) return false;
  const descriptor = { navId, stage, screenKey };
  const activationKey = `${navId}:${stage}:${screenKey}`;
  const requestId = ++backgroundRequestId;
  const titlePreparation = titleGroup ? prepareTitleAssets(titleGroup) : null;
  let path = creativeBackgroundMemory.get(activationKey);
  if (!path || !isAllowedCreativeBackground(path, descriptor)) path = getCreativeBackground(navId, stage);
  const candidates = (CREATIVE_BACKGROUNDS[navId]?.[stage] || [])
    .map(file => new URL(`images/core/home/${file}`, document.baseURI).href);
  let imageUrl = path ? new URL(path, document.baseURI).href : null;
  const urls = [...new Set([imageUrl, ...candidates.filter(url => IMAGE_LOADER.isReady(url)), ...candidates].filter(Boolean))];
  let loaded = false;
  area.classList.add('is-background-pending');
  // Share the existing decode/cache jobs. A bounded total wait also covers a
  // stalled network or decode; failure retains the opaque outgoing bitmap.
  const deadline = performance.now() + 2500;
  for (const url of urls) {
    if (requestId !== backgroundRequestId) return false;
    if (IMAGE_LOADER.isReady(url)) loaded = true;
    else {
      const remaining = deadline - performance.now();
      if (remaining <= 0) break;
      let timer;
      loaded = await Promise.race([
        IMAGE_LOADER.load(url),
        new Promise(resolve => { timer = setTimeout(() => resolve(false), remaining); })
      ]);
      clearTimeout(timer);
    }
    if (requestId !== backgroundRequestId) return false;
    if (loaded) { imageUrl = url; break; }
  }
  if (requestId !== backgroundRequestId) return false;
  const titleAssets = titleGroup
    ? getPreparedTitleAssets(titleGroup) || await titlePreparation : null;
  if (requestId !== backgroundRequestId) return false;
  const layers = Array.from(area.querySelectorAll('.creative-background-layer'));
  if (loaded && isAllowedCreativeBackground(imageUrl, descriptor) && layers.length) {
    const index = visibleBackgroundUrl === imageUrl && visibleBackgroundLayer >= 0
      ? visibleBackgroundLayer : (visibleBackgroundLayer === 0 && layers.length > 1 ? 1 : 0);
    const layer = layers[index];
    layer.style.backgroundImage = backgroundCssValue(imageUrl);
    layer.dataset.backgroundOwner = activationKey;
    backgroundLayerDescriptors.set(layer, descriptor);
    setBackgroundLayerActive(layers, layer);
    visibleBackgroundLayer = index;
    visibleBackgroundUrl = imageUrl;
    creativeBackgroundMemory.set(activationKey, imageUrl);
  }
  activeBackgroundScreen = activationKey;
  currentBackgroundDescriptor = descriptor;
  area.dataset.backgroundStage = stage;
  area.classList.remove('is-background-pending');
  // Both writes occur in one task, before the browser can paint either one.
  // Cached images take this path synchronously, without RAF or transition waits.
  commitPage(titleAssets);
  return true;
}

// 스와이프/PWA 복원에서는 현재 화면 소유의 유효한 레이어만 유지한다.
// 목적지 화면이 바뀌면 applyCreativeBackground가 이를 제거하고 기억된 배경을 복원한다.
function retainCreativeBackgroundForSwipeBack() {
  const area = document.getElementById('center-area');
  if (!area) return;

  backgroundRequestId++;

  const layers = Array.from(area.querySelectorAll('.creative-background-layer'));
  const retainedLayer = layers[visibleBackgroundLayer];
  const descriptor = retainedLayer && backgroundLayerDescriptors.get(retainedLayer);
  const valid = layerHasBackground(retainedLayer)
    && isAllowedCreativeBackground(visibleBackgroundUrl, descriptor);
  if (valid) setBackgroundLayerActive(layers, retainedLayer);
}

function resetCreativeBackgroundActivation() {
  backgroundRequestId++;
  activeBackgroundScreen = null;
  backgroundSessionSubId = null;
  currentBackgroundDescriptor = null;
  creativeBackgroundMemory.clear();
}

// Safari can restore a PWA page from its back/forward cache without rerunning the
// render functions. Inline compositor state is not always restored with the JS
// heap, so reassert the selected URL on pageshow/foreground instead of choosing
// another random image. applyCreativeBackground also verifies the actual layer,
// rather than trusting metadata that may have survived a discarded WebKit layer.
function restoreCreativeBackgroundAfterPageResume() {
  const createScreen = document.getElementById('screen-create');
  if (!createScreen?.classList.contains('active') || !currentBackgroundDescriptor) return;
  const area = document.getElementById('center-area');
  if (area?.classList.contains('is-background-pending')) {
    // 준비 중인 페이지 렌더 요청을 취소하지 않는다. outgoing 합성 상태만 재확정한다.
    const layer = area.querySelectorAll('.creative-background-layer')[visibleBackgroundLayer];
    if (layer && visibleBackgroundUrl
        && isAllowedCreativeBackground(visibleBackgroundUrl, backgroundLayerDescriptors.get(layer))) {
      layer.style.transition = 'none';
      layer.style.backgroundImage = backgroundCssValue(visibleBackgroundUrl);
      layer.style.opacity = '1';
      layer.classList.add('is-active');
      layer.classList.remove('is-inactive');
      void layer.offsetWidth;
      layer.style.removeProperty('transition');
    }
    return;
  }
  retainCreativeBackgroundForSwipeBack();
  applyCreativeBackground(currentBackgroundDescriptor);
}

window.addEventListener('pageshow', restoreCreativeBackgroundAfterPageResume);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') restoreCreativeBackgroundAfterPageResume();
});

function beginBackgroundCategorySession(subId, navId = currentNav) {
  // Keep the TOP ancestor, but start a fresh category exploration. Image decode
  // caches and independent category strip positions are intentionally untouched.
  const topKey = `${navId}:top:top`;
  for (const key of creativeBackgroundMemory.keys()) {
    if (key !== topKey) creativeBackgroundMemory.delete(key);
  }
  backgroundSessionSubId = subId;
}


/* ════════════════════════════════════════════════
   상태
════════════════════════════════════════════════ */
let currentNav   = 'character';
let currentSubId = null;
const autoSelectedCardKeys = new Set();
let selectedCards = {};   // { subId: Set<idx> }
let lockedCards = {};     // { subId: Set<idx> } - random/partial reset에서 유지할 카드
let selectedDetails = {}; // { "subId__globalIdx": Set<detailItemIdx> }
let selectedSubImages = {}; // { "subId__globalIdx": true }
let excludedMainImages = {}; // Default included; only explicit exclusions are stored.
let selectedDescs = {}; // { "subId__globalIdx": true/false }, omitted means included by default
let focusedCard  = null;  // { subId, idx, name, icon }
let addressTrail = [];
// Routes only; existing renderers own data, selection, scroll and background memory.
const groupCardReentries = new Map();
function rememberGroupCardReentry(subId, groupIdx, sgIdx) {
  const route = { type: 'cards', subId, groupIdx, sgIdx };
  // Each button screen remembers only its immediate child, never a descendant.
  const key = sgIdx === undefined ? `${currentNav}:group:${subId}`
    : `${currentNav}:subgroup:${subId}:${groupIdx}`;
  groupCardReentries.set(key, route);
}
function getGroupCardReentry(page) {
  if (!page || !['group', 'subgroup'].includes(page.dataset.chromeView)) return null;
  const route = groupCardReentries.get(page.dataset.reentryKey);
  const group = route && CARD_DATA[route.subId]?.groups?.[route.groupIdx];
  if (!group) return null;
  if (route.type === 'subgroup') return page.dataset.chromeView === 'group' && Array.isArray(group.subgroups) ? route : null;
  if (page.dataset.chromeView !== (route.sgIdx === undefined ? 'group' : 'subgroup')) return null;
  return Array.isArray(route.sgIdx === undefined ? group.cards : group.subgroups?.[route.sgIdx]?.cards) ? route : null;
}
function reenterGroupCards(route) {
  if (route.type === 'subgroup') return showSubgroupPage(route.subId, route.groupIdx);
  return route.sgIdx === undefined ? showGroupCards(route.subId, route.groupIdx)
    : showSubgroupCards(route.subId, route.groupIdx, route.sgIdx);
}

const MAIN_CATEGORY_INFO = {
  character:  { icon: '🛡️' },
  narrative2: { icon: '📜' },
  world:      { icon: '🌍' },
  compass:    { icon: '🧭' }
};

/* 하단 내비게이션의 선택 상태 이미지(-a)를 상단 패널에서도 그대로 사용한다. */
const MAIN_CATEGORY_IMAGE = {
  character:  `images/core/buttons/nav_character-a.webp?v=${NAV_IMAGE_VERSION}`,
  narrative2: `images/core/buttons/nav_story-a.webp?v=${NAV_IMAGE_VERSION}`,
  world:      `images/core/buttons/nav_world-a.webp?v=${NAV_IMAGE_VERSION}`,
  compass:    `images/core/buttons/nav_compass-a.webp?v=${NAV_IMAGE_VERSION}`
};




function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getCardLocationInfo(subId, globalIdx) {
  const sub = getSubInfo(subId);
  const data = CARD_DATA[subId];
  const info = {
    categoryLabel: sub?.label || subId,
    categoryIcon: sub?.icon,
    categoryImg: sub?.img,
    pathLabels: []
  };

  if (!data || Array.isArray(data) || !data.groups) return info;

  for (let groupIdx = 0; groupIdx < data.groups.length; groupIdx++) {
    const grp = data.groups[groupIdx];
    if (!grp) continue;

    if (grp.subgroups) {
      for (let sgIdx = 0; sgIdx < grp.subgroups.length; sgIdx++) {
        const sg = grp.subgroups[sgIdx];
        const cardIdx = globalIdx - ((groupIdx + 1) * 1000000) - (sgIdx * 1000);
        if (Number.isInteger(cardIdx) && cardIdx >= 0 && cardIdx < (sg?.cards?.length || 0)) {
          info.pathLabels = [grp.label, sg.label].filter(Boolean);
          return info;
        }
      }
      continue;
    }

    const cardIdx = globalIdx - (groupIdx * 1000);
    if (Number.isInteger(cardIdx) && cardIdx >= 0 && cardIdx < (grp.cards?.length || 0)) {
      info.pathLabels = [grp.label].filter(Boolean);
      return info;
    }
  }

  return info;
}

function renderStatusCategoryMeta(subId, globalIdx) {
  const info = getCardLocationInfo(subId, globalIdx);
  const categoryIcon = info.categoryImg
    ? `<img class="status-category-img" src="${escapeHtml(info.categoryImg)}" alt="" draggable="false">`
    : `<span class="status-category-icon-text">${escapeHtml(info.categoryIcon || '◆')}</span>`;
  const pathHtml = info.pathLabels.length > 0
    ? `<span class="status-card-path">${info.pathLabels.map(label => `<span>${escapeHtml(label)}</span>`).join('')}</span>`
    : '';

  return `<div class="status-card-meta">
    <span class="status-category-mark">${categoryIcon}</span>
    <span class="status-category-name">${escapeHtml(info.categoryLabel)}</span>
    ${pathHtml}
  </div>`;
}


const CARD_GRID_LAYOUT_CLASS_BY_COLUMNS = {
  5: 'a',
  4: 'b',
  3: 'c',
  2: 'd',
};

const LEGACY_CARD_GRID_COLUMNS = {
  A: '5',
  B: '4',
  C: '3',
  D: '2',
};

function getCardGridLayoutType(group) {
  const layoutType = String(group?.layoutType ?? '3').toUpperCase();
  const columns = LEGACY_CARD_GRID_COLUMNS[layoutType] || layoutType;
  return CARD_GRID_LAYOUT_CLASS_BY_COLUMNS[columns] ? columns : '3';
}

function getCardGridLayoutClass(group) {
  return `card-grid-layout-${CARD_GRID_LAYOUT_CLASS_BY_COLUMNS[getCardGridLayoutType(group)]}`;
}

function getCardGridOpenTag(group) {
  return `<div class="card-grid ${getCardGridLayoutClass(group)}">`;
}

// Keep data/IDs intact and split every card section on complete rendered rows.
// The section stack has no perspective; each chunk owns its 3D/compositing scope.
function splitCardSectionGrids(page) {
  page.querySelectorAll('.card-grid:not(.card-grid-chunk)').forEach(grid => {
    const cards = Array.from(grid.children);
    if (!cards.length) return;
    const columns = getRenderedCardGridColumns(grid);
    const chunkSize = Math.max(columns, Math.floor(12 / columns) * columns);
    const section = document.createElement('div');
    section.className = grid.className.replace('card-grid', 'card-grid-section');
    for (let start = 0; start < cards.length; start += chunkSize) {
      const chunk = grid.cloneNode(false);
      chunk.classList.add('card-grid-chunk');
      chunk.append(...cards.slice(start, start + chunkSize));
      section.appendChild(chunk);
    }
    grid.replaceWith(section);
  });
}

// 실제 CSS 열 수: legacy d도 현재는 3열이다. 카드의 화면 좌표를 읽지 않는다.
function getRenderedCardGridColumns(grid) {
  if (grid.classList.contains('card-grid-layout-b')) return 4;
  if (grid.classList.contains('card-grid-layout-c') || grid.classList.contains('card-grid-layout-d')) return 3;
  return 5;
}

function markFirstCardRow(page) {
  // 빈 그리드/섹션을 건너뛰고 첫 실제 그리드의 첫 행만 표시한다.
  for (const grid of page.querySelectorAll('.card-grid')) {
    const cards = Array.from(grid.querySelectorAll('.data-card'));
    if (!cards.length) continue;
    const columns = getRenderedCardGridColumns(grid);
    cards.forEach((card, index) => card.classList.toggle('first-row-card', index < columns));
    break;
  }
}

function isSectionItem(item) {
  return item && item.type === 'section';
}

function getGroupCardGlobalIdx(groupIdx, cardIdx) {
  return groupIdx * 1000 + cardIdx;
}

function getSubgroupCardGlobalIdx(groupIdx, subgroupIdx, cardIdx) {
  return (groupIdx + 1) * 1000000 + subgroupIdx * 1000 + cardIdx;
}

function getCardByGlobalIdx(subId, globalIdx) {
  const data = CARD_DATA[subId];
  if (!data) return null;

  if (Array.isArray(data)) {
    const card = data[globalIdx];
    return isSectionItem(card) ? null : card;
  }

  if (!data.groups) return null;

  for (let groupIdx = 0; groupIdx < data.groups.length; groupIdx++) {
    const grp = data.groups[groupIdx];
    if (!grp) continue;

    if (grp.subgroups) {
      for (let sgIdx = 0; sgIdx < grp.subgroups.length; sgIdx++) {
        const sg = grp.subgroups[sgIdx];
        if (!sg?.cards) continue;
        const cardIdx = globalIdx - ((groupIdx + 1) * 1000000) - (sgIdx * 1000);
        if (Number.isInteger(cardIdx) && cardIdx >= 0 && cardIdx < sg.cards.length) {
          const card = sg.cards[cardIdx];
          if (!isSectionItem(card)) {
            return card;
          }
        }
      }
      continue;
    }

    if (grp.cards) {
      const cardIdx = globalIdx - (groupIdx * 1000);
      if (Number.isInteger(cardIdx) && cardIdx >= 0 && cardIdx < grp.cards.length) {
        const card = grp.cards[cardIdx];
        if (!isSectionItem(card)) {
          return card;
        }
      }

    }
  }
  return null;
}

function getGroupCardElement(subId, groupIdx, cardIdx) {
  const grp = CARD_DATA[subId]?.groups?.[groupIdx];
  const globalIdx = getGroupCardGlobalIdx(groupIdx, cardIdx);
  return document.querySelector(`#page-${subId}_${grp?.id} .data-card[data-global-idx="${globalIdx}"]`);
}

function getSubgroupCardElement(subId, groupIdx, sgIdx, cardIdx) {
  const grp = CARD_DATA[subId]?.groups?.[groupIdx];
  const sg = grp?.subgroups?.[sgIdx];
  const globalIdx = getSubgroupCardGlobalIdx(groupIdx, sgIdx, cardIdx);
  return document.querySelector(`#page-${subId}_sgc_${grp?.id}_${sg?.id} .data-card[data-global-idx="${globalIdx}"]`);
}

function getCardDescription(name) {
  const card = focusedCard ? getCardByGlobalIdx(focusedCard.subId, focusedCard.idx) : null;
  return card?.desc || `${name} — 설명&서사적 활용 예시 준비중`;
}

function getSubDescription(subId) {
  return getSubInfo(subId)?.description || '';
}

function getSubInfo(subId) {
  for (const nav of Object.values(NAV_DATA)) {
    const sub = nav.subs.find(s => s.id === subId);
    if (sub) return sub;
  }
  return null;
}

function setAddressTrail(trail) {
  addressTrail = trail.filter(item => item && item.label);
  renderAddressTrail();
}

function renderAddressTrail() {
  const address = document.getElementById('ctrl-address');
  if (!address) return;

  address.innerHTML = '';
  addressTrail.forEach((item, index) => {
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.className = 'address-tag';
    tag.dataset.pathType = item.type;
    const cardMode = document.getElementById('screen-create').classList.contains('card-controls-mode');
    const navId = item.navId || currentNav;
    if (item.type === 'nav') tag.dataset.navId = navId;
    const meta = item.type === 'nav' ? NAV_DATA[navId] : item.type === 'sub' ? getSubInfo(item.subId) : null;
    if (cardMode && meta) {
      const icon = document.createElement('span');
      icon.className = 'address-path-icon';
      icon.setAttribute('aria-hidden', 'true');
      setInfoVisual(icon, item.type === 'nav' ? MAIN_CATEGORY_IMAGE[navId] : meta.img,
        meta.icon || (item.type === 'nav' ? MAIN_CATEGORY_INFO[navId]?.icon : ''));
      tag.appendChild(icon);
    }
    const label = document.createElement('span');
    label.textContent = item.label;
    tag.appendChild(label);
    tag.title = item.label;
    tag.setAttribute('aria-label', `${item.label} 위치로 이동`);
    tag.addEventListener('click', () => navigateAddressTag(index));
    address.appendChild(tag);
  });

  requestAnimationFrame(() => {
    address.scrollLeft = address.scrollWidth;
  });
}


function canNavigateBackInTrail() {
  return addressTrail.length > 1;
}

function navigateAddressBack() {
  if (!canNavigateBackInTrail()) return false;
  retainCreativeBackgroundForSwipeBack();
  navigateAddressTag(addressTrail.length - 2);
  return true;
}

function initCenterBackSwipe() {
  const area = document.getElementById('center-area');
  if (!area) return;

  // 짧지만 의도가 분명한 동작과 빠른 플릭도 뒤로가기로 인식한다.
  // 고정된 90px 판정만 사용하던 때보다 손의 크기/숙련도 차이에 덜 민감하다.
  const DIRECTION_LOCK_DISTANCE = 6;
  const HORIZONTAL_BIAS = 1.05;
  const MIN_BACK_DISTANCE = 52;
  const BACK_DISTANCE_RATIO = 0.14;
  const FLICK_MIN_DISTANCE = 28;
  const FLICK_VELOCITY = 0.35;
  let startX = null;
  let startY = null;
  let startTime = 0;
  let lastX = null;
  let lastY = null;
  let furthestX = 0;
  let isDragging = false;
  let isVerticalGesture = false;
  let dragPage = null;
  let dragOffset = 0;
  let dragOrigin = 0;
  let gestureWidth = 0;
  let returnAnimation = null;
  let returnPage = null;
  let forwardRoute = null;
  let forwardDragging = false;
  let forwardPending = false;

  const activePage = () => area.querySelector('.center-page.active[data-chrome-view]')
    || area.querySelector('.center-page.active');
  // 좌표만 기억한다. 이전 페이지 DOM/이미지/선택 데이터는 캐시하지 않는다.
  const pageKeys = new WeakMap();
  const scrollMemory = new Map();
  const rememberPage = page => {
    if (!page) return;
    const key = `${currentNav}:${page.id}`;
    pageKeys.set(page, key);
    if (scrollMemory.has(key)) {
      if (APP_PERF) APP_PERF.measure('scroll.restore', () => { page.scrollTop = scrollMemory.get(key); }, { page: page.id });
      else page.scrollTop = scrollMemory.get(key);
    }
  };
  rememberPage(activePage());
  area.addEventListener('scroll', event => {
    const page = event.target;
    const key = pageKeys.get(page);
    if (key) scrollMemory.set(key, APP_PERF ? APP_PERF.measure('scroll.read', () => page.scrollTop, { page: page.id }) : page.scrollTop);
  }, { capture: true, passive: true });
  new MutationObserver(() => {
    const page = activePage();
    if (page && !pageKeys.has(page)) rememberPage(page);
  }).observe(area, { childList: true });

  function returnToRest(page, offset) {
    if (!page) return;
    page.style.removeProperty('transition');
    page.style.removeProperty('transform');
    if (!page.isConnected || !offset) return;
    returnAnimation?.cancel();
    returnPage = page;
    // 기존 취소 복귀의 180ms/ease를 재사용한다. 화면 교체는 즉시 완료한다.
    APP_PERF?.mark('swipe.return-start', { page: page.id, offset, durationMs: 180 });
    const animation = page.animate([
      { transform: `translateX(${offset}px)` }, { transform: 'translateX(0px)' }
    ], { duration: 180, easing: 'ease' });
    returnAnimation = animation;
    animation.onfinish = () => {
      APP_PERF?.mark('swipe.return-finished', { page: page.id });
      if (returnAnimation === animation) { returnAnimation = null; returnPage = null; }
    };
  }

  function resetDragStyles() {
    area.classList.remove('is-back-swiping', 'is-forward-swiping');
    returnToRest(dragPage, dragOffset);
    dragPage = null;
    dragOffset = 0;
    dragOrigin = 0;
  }

  function onTouchStart(e) {
    if (e.touches.length !== 1 || forwardPending) return;
    const page = activePage();
    forwardRoute = !isExtraMenuOpen() && !document.getElementById('screen-create').classList.contains('bottom-panel-visible')
      ? getGroupCardReentry(page) : null;
    forwardDragging = false;
    if (!canNavigateBackInTrail() && !forwardRoute) return;
    const touch = e.touches[0];
    dragPage = activePage();
    gestureWidth = area.clientWidth;
    dragOrigin = 0;
    if (returnAnimation && returnPage === dragPage && returnAnimation.playState === 'running') {
      dragOrigin = new DOMMatrixReadOnly(getComputedStyle(dragPage).transform).m41;
    }
    returnAnimation?.cancel();
    returnAnimation = null;
    returnPage = null;
    dragOffset = dragOrigin;
    if (dragPage) {
      dragPage.style.transition = 'none';
      if (dragOrigin) dragPage.style.transform = `translateX(${dragOrigin}px)`;
    }
    startX = touch.clientX;
    startY = touch.clientY;
    lastX = startX;
    lastY = startY;
    startTime = performance.now();
    furthestX = 0;
    isDragging = false;
    isVerticalGesture = false;
  }

  function onTouchMove(e) {
    if (startX === null || isVerticalGesture || e.touches.length !== 1) return;
    if (dragPage !== activePage()) { resetDragStyles(); startX = null; return; }

    const touch = e.touches[0];
    const dx = touch.clientX - startX;
    const dy = touch.clientY - startY;
    lastX = touch.clientX;
    lastY = touch.clientY;
    furthestX = Math.max(furthestX, forwardDragging ? -dx : dx);

    if (!isDragging) {
      if (Math.hypot(dx, dy) < DIRECTION_LOCK_DISTANCE) return;

      if (Math.abs(dy) > Math.abs(dx)) {
        isVerticalGesture = true;
        return;
      }

      if (dx < 0 && -dx > Math.abs(dy) * HORIZONTAL_BIAS && forwardRoute) {
        forwardDragging = true;
        isDragging = true;
        furthestX = -dx;
        area.classList.add('is-forward-swiping');
      } else if (dx > 0 && dx > Math.abs(dy) * HORIZONTAL_BIAS && canNavigateBackInTrail()) {
        isDragging = true;
        area.classList.add('is-back-swiping');
        APP_PERF?.mark('swipe.drag-start', { page: dragPage?.id });
      }
    }

    if (isDragging) {
      e.preventDefault();
      dragOffset = forwardDragging
        ? Math.max(-42, Math.min(0, dragOrigin + dx * 0.35))
        : Math.min(dragOrigin + dx * 0.35, 42);
      if (dragPage) dragPage.style.transform = `translateX(${dragOffset}px)`;
    }
  }

  function onTouchEnd(e) {
    if (startX === null || isVerticalGesture || dragPage !== activePage()) {
      resetDragStyles();
      startX = null;
      startY = null;
      isVerticalGesture = false;
      return;
    }

    const endTouch = e.changedTouches?.[0];
    const endX = endTouch?.clientX ?? lastX ?? startX;
    const endY = endTouch?.clientY ?? lastY ?? startY;
    const dy = endY - startY;
    const elapsed = Math.max(performance.now() - startTime, 1);
    const distanceThreshold = Math.max(
      MIN_BACK_DISTANCE,
      Math.min(80, gestureWidth * BACK_DISTANCE_RATIO)
    );
    const isFastFlick = furthestX >= FLICK_MIN_DISTANCE && furthestX / elapsed >= FLICK_VELOCITY;
    // 끝에서 손가락이 조금 되돌아와도 사용자가 도달한 최대 이동 거리를 인정한다.
    const shouldGoBack = isDragging && Math.abs(dy) < furthestX * 1.5 &&
      (furthestX >= distanceThreshold || isFastFlick);

    APP_PERF?.mark('swipe.decision', { back: shouldGoBack, distance: furthestX, elapsedMs: elapsed });
    const sourcePage = dragPage;
    const offset = dragOffset;
    if (!shouldGoBack) resetDragStyles();
    startX = null;
    startY = null;
    lastX = null;
    lastY = null;
    furthestX = 0;
    isDragging = false;
    isVerticalGesture = false;

    if (shouldGoBack) {
      area.classList.remove('is-back-swiping', 'is-forward-swiping');
      UI_SOUND.play(forwardDragging ? WORKSPACE_PAGE_SOUND : WORKSPACE_BACK_SOUND);
      const key = pageKeys.get(sourcePage);
      if (key) scrollMemory.set(key, APP_PERF ? APP_PERF.measure('scroll.read', () => sourcePage.scrollTop, { page: sourcePage.id }) : sourcePage.scrollTop);
      if (forwardDragging) {
        const route = forwardRoute;
        forwardPending = true;
        // Use the normal button-entry renderer. Animating the incoming scroll
        // page here adds an ancestor transform while its 3D card flips start.
        Promise.resolve(reenterGroupCards(route)).finally(() => { forwardPending = false; });
      } else navigateAddressBack();
      // 뒤로 가기는 기존 복귀 곡선을 유지한다. 재진입 목적지는 일반 버튼
      // 진입처럼 표시해 카드 뒤집기에 별도의 페이지 이동을 겹치지 않는다.
      sourcePage?.style.removeProperty('transform');
      sourcePage?.style.removeProperty('transition');
      dragPage = null;
      dragOffset = 0;
      dragOrigin = 0;
      if (!forwardDragging) returnToRest(activePage(), offset);
    }
  }

  function onTouchCancel() {
    resetDragStyles();
    startX = null;
    startY = null;
    lastX = null;
    lastY = null;
    furthestX = 0;
    isDragging = false;
    isVerticalGesture = false;
  }

  area.addEventListener('touchstart', onTouchStart, { passive: true });
  area.addEventListener('touchmove', onTouchMove, { passive: false });
  area.addEventListener('touchend', onTouchEnd, { passive: true });
  area.addEventListener('touchcancel', onTouchCancel, { passive: true });
}

function navigateAddressTag(index) {
  const item = addressTrail[index];
  if (!item) return;

  if (item.type === 'nav') {
    switchNav(item.navId, false, { force: true, restoreBackground: true });
    return;
  }

  if (item.type === 'sub') {
    selectSub(item.subId, item.navId, false, true);
    return;
  }

  if (item.type === 'group') {
    showSubgroupPage(item.subId, item.groupIdx);
    return;
  }

  if (item.type === 'groupCards') {
    showGroupCards(item.subId, item.groupIdx);
    return;
  }

  if (item.type === 'subgroup') {
    showSubgroupCards(item.subId, item.groupIdx, item.sgIdx);
  }
}

function buildBaseTrail(navId, subId) {
  const nav = NAV_DATA[navId];
  const trail = [];
  if (nav) trail.push({ type: 'nav', navId, label: nav.label });

  if (subId) {
    const sub = nav?.subs.find(s => s.id === subId) || getSubInfo(subId);
    trail.push({ type: 'sub', navId, subId, label: sub?.label || subId });
  }
  return trail;
}

function setNavAddress(navId) {
  setAddressTrail(buildBaseTrail(navId));
}

function setSubAddress(subId, navId) {
  setAddressTrail(buildBaseTrail(navId, subId));
}

function setGroupAddress(subId, groupIdx, includeCards = false) {
  const data = CARD_DATA[subId];
  const grp = data?.groups?.[groupIdx];
  if (!grp) return;

  const trail = buildBaseTrail(currentNav, subId);
  trail.push({
    type: includeCards ? 'groupCards' : 'group',
    subId,
    groupIdx,
    label: grp.label
  });
  setAddressTrail(trail);
}

function setSubgroupAddress(subId, groupIdx, sgIdx) {
  const data = CARD_DATA[subId];
  const grp = data?.groups?.[groupIdx];
  const sg = grp?.subgroups?.[sgIdx];
  if (!grp || !sg) return;

  const trail = buildBaseTrail(currentNav, subId);
  trail.push({ type: 'group', subId, groupIdx, label: grp.label });
  trail.push({ type: 'subgroup', subId, groupIdx, sgIdx, label: sg.label });
  setAddressTrail(trail);
}

/* ════════════════════════════════════════════════
   오프닝 애니메이션
════════════════════════════════════════════════ */
const FADE_MS_LAUNCH = 1400;       // 앱 시작: 흰 바탕에서 홈이 느긋하게 페이드인
const FADE_MS_FORWARD_WHITE = 280; // 홈 → 다음 화면: 흰빛이 빠르게 스쳐 지나가는 시간
const FADE_MS_FORWARD_SCREEN = 950;// 홈 → 다음 화면: 다음 화면이 부드럽게 완성되는 시간
const FADE_MS_BACK = 1100;         // 뒤로 → 홈: 흰 화면 없이 직접 디졸브
const FADE_MS = 300;               // 그 외 기본값
const WHITE_FADE_CLASS = 'route-fade-white';
const HOME_ANIMATE_CLASS = 'home-animate';
const TRANSITION_SOURCE_CLASS = 'transition-source';
const TRANSITION_TARGET_CLASS = 'transition-target';
let screenTransitionToken = 0;
const screenTransitionTimers = new Set();

function scheduleScreenTransitionTask(callback, delay) {
  const timerId = setTimeout(() => {
    screenTransitionTimers.delete(timerId);
    callback();
  }, delay);
  screenTransitionTimers.add(timerId);
  return timerId;
}

function cancelPendingScreenTransitionTasks() {
  screenTransitionTimers.forEach(timerId => clearTimeout(timerId));
  screenTransitionTimers.clear();
}

/* 개발 중 오프닝 비활성화 를 위해 주석 처리
window.addEventListener('load', () => {
  const content = document.getElementById('opening-content');
  const divider = document.getElementById('opening-divider');

  setTimeout(() => {
    content.classList.add('visible');
    divider.classList.add('expand');
  }, 130);

  setTimeout(() => content.classList.add('fade-out'), 1100);

  setTimeout(() => {
    switchScreen('screen-home', null, { type: 'launch', duration: FADE_MS_LAUNCH });
  }, 1300);
});
*/

// 앱 시작: 첫 프레임은 흰색으로 유지하고, 기다림 없이 홈 화면이 부드럽게 떠오르게 한다.
window.addEventListener('load', async () => {
  IMAGE_LOADER.watch();
  // 홈의 두 장만 첫 전환 전에 기다리고, 공통 UI는 홈을 보는 동안 준비한다.
  await Promise.race([
    IMAGE_LOADER.preload(CORE_IMAGE_SOURCES.slice(0, 2), { background: false, limit: 2 }),
    new Promise(resolve => setTimeout(resolve, 1200))
  ]);
  switchScreen('screen-home', null, { type: 'launch', duration: FADE_MS_LAUNCH });
  // 첫 화면 전환을 먼저 시작한 뒤 유휴 시간에 모든 창작 화면 배경을 준비한다.
  // 배경 선택/화면별 기억 로직에는 관여하지 않는다.
  preloadCreativeBackgrounds();
  void prepareTitlePlate();
  IMAGE_LOADER.preload(CORE_IMAGE_SOURCES.slice(2));
  preloadNavImages('character');
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js')
    .catch(error => console.warn('Service worker registration failed:', error)));
}



const CREATIVE_HUD_SLOTS = [
  { id: 'race' },
  { id: 'job' },
  { label: '결핍', icon: '💔' },
  { id: 'want' },
  { label: '내적 과제', icon: '🌱' },
  { id: 'obstacle' },
  { label: '대가', icon: '⚖️' },
  { label: '테마', icon: '✦' },
  { id: 'narrative_types' },
  { id: 'ending' }
];

const PANEL_OPEN_ZONE_SCALE = 1.15;
const creativeHudValues = new Map();
let creativeHudDetailTrigger = null;

function initCreativeHud() {
  const screen = document.getElementById('screen-create');
  const hud = document.getElementById('creative-hud');
  const frame = document.getElementById('creative-hud-frame');
  const toggle = document.getElementById('creative-hud-toggle');
  const slots = document.getElementById('creative-hud-slots');
  for (const entry of CREATIVE_HUD_SLOTS) {
    const sub = entry.id ? getSubInfo(entry.id) : null;
    const label = sub?.label || entry.label;
    const slot = document.createElement('div');
    slot.className = 'creative-hud-slot';
    slot.innerHTML = `
      <div class="creative-hud-slot-label">
        <span class="creative-hud-slot-icon" aria-hidden="true">${renderIcon(sub?.icon || entry.icon, sub?.img, 'creative-hud-icon-img')}</span>
        <span>${escapeHtml(label)}</span>
      </div>
      <button class="creative-hud-value pressable" type="button" aria-haspopup="dialog" disabled><span></span></button>
      <span class="creative-hud-badge" hidden></span>`;
    slots.appendChild(slot);
    if (!entry.id) continue;
    slot.dataset.hudCategory = entry.id;
    const value = slot.querySelector('.creative-hud-value');
    const title = value.firstElementChild;
    const badge = slot.querySelector('.creative-hud-badge');
    const state = { label, value, title, badge, idx: null };
    creativeHudValues.set(entry.id, state);
    value.addEventListener('click', () => {
      const { idx } = state;
      const card = getCardByGlobalIdx(entry.id, idx);
      if (!card || !selectedCards[entry.id]?.has(idx)) return;
      creativeHudDetailTrigger = value;
      openDetailSheet('card', 'softTouch1', { ...card, subId: entry.id, idx });
      document.querySelector('.detail-close').focus({ preventScroll: true });
    });
  }
  const isCollapsed = () => screen.classList.contains('creative-hud-collapsed');
  toggle.addEventListener('click', () => setCreativeHudCollapsed(!isCollapsed()));
  initPanelEdgeGestures(screen, {
    getDirection(target, y) {
      if (hud.contains(target)) return isCollapsed() ? 1 : -1;
      if (!isCollapsed() || !target.closest('#center-area')) return 0;
      const expandedHeight = frame.offsetHeight + frame.offsetTop
        + parseFloat(getComputedStyle(screen).getPropertyValue('--hud-tab-height'));
      return y < screen.getBoundingClientRect().top + expandedHeight * PANEL_OPEN_ZONE_SCALE ? 1 : 0;
    },
    onGesture: direction => setCreativeHudCollapsed(direction < 0),
  });
  updateCreativeHud();
}

function setCreativeHudCollapsed(collapsed) {
  const screen = document.getElementById('screen-create');
  const toggle = document.getElementById('creative-hud-toggle');
  screen.classList.toggle('creative-hud-collapsed', collapsed);
  toggle.setAttribute('aria-expanded', String(!collapsed));
  toggle.setAttribute('aria-label', collapsed ? '창작 상태창 펼치기' : '창작 상태창 접기');
  document.getElementById('creative-hud-frame').inert = collapsed;
  requestCardEdgePosition();
}

function initPanelEdgeGestures(screen, { getDirection, onGesture }) {
  const swipeDistance = 36;
  let gesture = null;
  let suppressClick = false;
  let wheelDistance = 0;
  let lastWheelTime = 0;
  let wheelDirection = 0;

  function begin(event, point, input) {
    suppressClick = false;
    const direction = getDirection(event.target, point.clientY);
    gesture = screen.classList.contains('active') && direction
      ? { x: point.clientX, y: point.clientY, direction, input, claimed: false }
      : null;
  }

  function move(event, point) {
    if (!gesture) return;
    const dx = point.clientX - gesture.x;
    const dy = point.clientY - gesture.y;
    if (!gesture.claimed && Math.hypot(dx, dy) < 6) return;
    const matches = Math.sign(dy) === gesture.direction && Math.abs(dy) > Math.abs(dx) * 1.25;
    if (!gesture.claimed && !matches) {
      gesture = null;
      return;
    }
    if (!gesture.claimed) {
      cancelLongPress();
      if (gesture.input === 'mouse') screen.setPointerCapture(event.pointerId);
    }
    gesture.claimed = true;
    if (event.cancelable) event.preventDefault();
    event.stopPropagation();
  }

  function end(event, point, input) {
    if (gesture?.input !== input) return;
    const { x, y, direction, claimed } = gesture;
    gesture = null;
    if (!claimed) return;
    suppressClick = true;
    if (event.cancelable) event.preventDefault();
    const dy = point.clientY - y;
    if (dy * direction >= swipeDistance && Math.abs(dy) > Math.abs(point.clientX - x) * 1.25) {
      onGesture(direction);
    }
  }

  screen.addEventListener('touchstart', event => {
    if (event.touches.length === 1) begin(event, event.touches[0], 'touch');
    else gesture = null;
  }, { capture: true, passive: true });
  screen.addEventListener('touchmove', event => {
    if (gesture?.input === 'touch' && event.touches.length === 1) move(event, event.touches[0]);
  }, { capture: true, passive: false });
  screen.addEventListener('touchend', event => {
    end(event, event.changedTouches[0], 'touch');
  }, { capture: true, passive: false });
  screen.addEventListener('touchcancel', () => { gesture = null; }, true);
  screen.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button === 0) begin(event, event, 'mouse');
  }, true);
  screen.addEventListener('pointermove', event => {
    if (gesture?.input === 'mouse' && event.buttons === 1) move(event, event);
  }, true);
  screen.addEventListener('pointerup', event => end(event, event, 'mouse'), true);
  screen.addEventListener('pointercancel', () => { gesture = null; }, true);
  screen.addEventListener('click', event => {
    if (!suppressClick || !event.detail) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  screen.addEventListener('wheel', event => {
    if (event.ctrlKey || Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const direction = getDirection(event.target, event.clientY);
    if (!direction || Math.sign(event.deltaY) !== direction) {
      wheelDistance = 0;
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (direction !== wheelDirection || event.timeStamp - lastWheelTime > 180) wheelDistance = 0;
    wheelDirection = direction;
    lastWheelTime = event.timeStamp;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1;
    wheelDistance += Math.abs(event.deltaY) * unit;
    if (wheelDistance >= swipeDistance) {
      wheelDistance = 0;
      onGesture(direction);
    }
  }, { capture: true, passive: false });
}

function updateCreativeHud() {
  for (const [subId, state] of creativeHudValues) {
    const { label, value, title, badge } = state;
    const selected = selectedCards[subId];
    let latestTitle = '';
    state.idx = null;
    for (const index of selected || []) {
      const card = getCardByGlobalIdx(subId, index);
      if (card?.name) {
        latestTitle = card.name;
        state.idx = index;
      }
    }
    const count = selected?.size ?? 0;
    if (title.textContent !== latestTitle) {
      title.textContent = latestTitle;
      value.title = latestTitle;
      value.disabled = !latestTitle;
    }
    if (badge.textContent !== String(count)) {
      badge.textContent = String(count);
      badge.hidden = count < 2;
    }
    const accessible = latestTitle ? `${label}: ${latestTitle}${count > 1 ? `, ${count}개 선택` : ''}` : label;
    if (value.getAttribute('aria-label') !== accessible) value.setAttribute('aria-label', accessible);
  }
}

function getCreativeHudBottom() {
  return document.getElementById('creative-hud').getBoundingClientRect().bottom;
}

initCenterBackSwipe();
const showMainBottomPanel = initScrollResponsiveChrome();
initCardMinimap();
initCreativeHud();
initUiSounds();

/* ════════════════════════════════════════════════
   카드 제목 자동 맞춤
   CSS는 각 레이아웃에 하나의 표준 크기를 제공한다. 자동 맞춤은 의도적으로 내용이
   넘칠 때를 대비한 안전장치일 뿐이며, 개별 짧은 제목을 확대하지 않는다.
════════════════════════════════════════════════ */
const CARD_TITLE_SIZE_STEP_PX = 0.5;
const CARD_TITLE_MIN_SCALE = 0.72;
const CARD_TITLE_COMPACT_LINE_HEIGHT_SCALE = 0.92;
let cardTitleFitFrame = 0;
let titleFontRevision = 0;
const cardTitleFitCache = new WeakMap();
function titleFitKey(container, text) {
  const style = getComputedStyle(container);
  const type = getComputedStyle(text);
  return [text.textContent, container.clientWidth, container.clientHeight,
    style.paddingTop, style.paddingBottom, style.paddingLeft, style.paddingRight,
    style.fontSize, style.lineHeight,
    type.fontFamily, type.fontWeight, type.fontStyle, type.letterSpacing,
    type.wordBreak, type.overflowWrap, titleFontRevision].join('|');
}

function getCardTitleAvailableSize(container) {
  const style = getComputedStyle(container);
  const width = container.clientWidth
    - parseFloat(style.paddingLeft)
    - parseFloat(style.paddingRight);
  const height = container.clientHeight
    - parseFloat(style.paddingTop)
    - parseFloat(style.paddingBottom);

  return { width, height };
}

function getCardTitleCandidates(standardSize) {
  const minimumSize = standardSize * CARD_TITLE_MIN_SCALE;
  const candidates = [];
  for (let size = standardSize; size >= minimumSize; size -= CARD_TITLE_SIZE_STEP_PX) {
    candidates.push(size);
  }
  if (candidates[candidates.length - 1] > minimumSize) {
    candidates.push(minimumSize);
  }
  return candidates;
}

function cardTitleFits(text, availableHeight) {
  return text.scrollWidth <= text.clientWidth + 0.5
    && text.scrollHeight <= availableHeight + 0.5;
}

function applyCardTitleSize(text, fontSize, lineHeight) {
  text.style.fontSize = `${fontSize}px`;
  text.style.lineHeight = String(lineHeight);
}

function fitCardTitle(container) {
  const text = container.querySelector('.card-name-text');
  if (!text || container.clientWidth <= 0 || container.clientHeight <= 0) return;

  const key = titleFitKey(container, text);
  if (cardTitleFitCache.get(container) === key) return;
  cardTitleFitCache.set(container, key);
  text.style.removeProperty('font-size');
  text.style.removeProperty('line-height');

  const { height } = getCardTitleAvailableSize(container);
  const standardStyle = getComputedStyle(container);
  const standardSize = parseFloat(standardStyle.fontSize);
  const standardLineHeightPx = parseFloat(standardStyle.lineHeight);
  if (!standardSize || !standardLineHeightPx) return;

  // 문구가 양피지 경계에 바로 닿게 두지 않고 적당한 세로 안전 영역을 유지한다.
  // 문구 레이어의 CSS 너비가 이에 맞는 가로 안전 영역을 제공한다.
  const availableHeight = height - Math.max(3, height * 0.1);
  const standardLineHeight = standardLineHeightPx / standardSize;
  const candidates = getCardTitleCandidates(standardSize);

  for (const size of candidates) {
    applyCardTitleSize(text, size, standardLineHeight);
    if (cardTitleFits(text, availableHeight)) return;
  }

  // 최소 크기에서도 여전히 넘치는 극단적으로 긴 제목에만 줄 간격을 조금 좁게 적용한다.
  // 일반적인 한 줄 및 여러 줄 카드는 레이아웃별로 같은 여유로운 간격을 공유한다.
  const minimumSize = candidates[candidates.length - 1];
  const compactLineHeight = standardLineHeight * CARD_TITLE_COMPACT_LINE_HEIGHT_SCALE;
  applyCardTitleSize(text, minimumSize, compactLineHeight);
  if (cardTitleFits(text, availableHeight)) return;

  // 극단적으로 긴 제목은 양피지 밖으로 벗어나지 않고 .card-name에서 잘린다.
  applyCardTitleSize(text, minimumSize, compactLineHeight);
}

function fitAllCardTitles() {
  if (!document.getElementById('screen-create').classList.contains('active')) return;
  const containers = Array.from(document.querySelectorAll('#center-area .center-page.active .card-name'));
  // Only two-column multiline screens showed consistent end-to-end gains.
  // Preserve small screens and every unproven layout's existing path.
  if (containers.length <= 4 || containers.some(container =>
    !container.closest('.card-grid-layout-d'))) {
    containers.forEach(fitCardTitle);
    return;
  }

  // The candidate sizes and fit checks are unchanged. Batch each write/read
  // phase so one card's style write does not force a whole-page layout for the
  // next card. Every title is completed synchronously before this RAF returns.
  const jobs = [];
  containers.forEach(container => {
    const text = container.querySelector('.card-name-text');
    if (!text || container.clientWidth <= 0 || container.clientHeight <= 0) return;
    const key = titleFitKey(container, text);
    if (cardTitleFitCache.get(container) === key) return;
    cardTitleFitCache.set(container, key);
    jobs.push({ container, text });
  });
  jobs.forEach(({ text }) => {
    text.style.removeProperty('font-size');
    text.style.removeProperty('line-height');
  });
  let pending = jobs.filter(job => {
    const { height } = getCardTitleAvailableSize(job.container);
    const style = getComputedStyle(job.container);
    const size = parseFloat(style.fontSize);
    const lineHeight = parseFloat(style.lineHeight);
    if (!size || !lineHeight) return false;
    job.height = height - Math.max(3, height * 0.1);
    job.lineHeight = lineHeight / size;
    job.candidates = getCardTitleCandidates(size);
    job.index = 0;
    return true;
  });
  while (pending.length) {
    pending.forEach(job => {
      const compact = job.index === job.candidates.length;
      const size = job.candidates[Math.min(job.index, job.candidates.length - 1)];
      applyCardTitleSize(job.text, size, job.lineHeight
        * (compact ? CARD_TITLE_COMPACT_LINE_HEIGHT_SCALE : 1));
    });
    pending = pending.filter(job => {
      const fits = cardTitleFits(job.text, job.height);
      if (fits || job.index === job.candidates.length) return false;
      job.index++;
      return true;
    });
  }
}

function requestCardTitleAutoFit() {
  if (cardTitleFitFrame) return;
  cardTitleFitFrame = requestAnimationFrame(() => {
    cardTitleFitFrame = 0;
    fitAllCardTitles();
  });
}

const cardTitleResizeObserver = new ResizeObserver(requestCardTitleAutoFit);
function initCardTitleAutoFit() {
  window.addEventListener('resize', requestCardTitleAutoFit, { passive: true });
  const area = document.getElementById('center-area');
  new MutationObserver(records => {
    let changed = false;
    const observe = node => {
      if (!(node instanceof Element)) return;
      const titles = node.matches('.card-name') ? [node] : node.querySelectorAll('.card-name');
      titles.forEach(title => { cardTitleResizeObserver.observe(title); changed = true; });
    };
    records.forEach(record => {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest('.card-name')) changed = true;
      record.removedNodes.forEach(node => {
        if (!(node instanceof Element)) return;
        if (node.matches('.card-name')) cardTitleResizeObserver.unobserve(node);
        node.querySelectorAll('.card-name').forEach(title => cardTitleResizeObserver.unobserve(title));
      });
      record.addedNodes.forEach(observe);
    });
    if (changed) requestCardTitleAutoFit();
  }).observe(area, { childList: true, subtree: true, characterData: true });
  requestCardTitleAutoFit();
}

// 맞춤 로직은 위에서 선언한 상태를 즉시 읽으므로, 해당 상태가 일시적 사각지대를
// 벗어난 뒤에만 초기화한다.
initCardTitleAutoFit();

if (document.fonts) {
  const fontChanged = () => {
    titleFontRevision++;
    requestCardTitleAutoFit();
    document.querySelectorAll(`#center-area .center-page.active ${verticalGroupTitleSelector}`)
      .forEach(fitVerticalGroupTitle);
  };
  document.fonts.ready.then(fontChanged);
  document.fonts.addEventListener('loadingdone', fontChanged);
}

/* ════════════════════════════════════════════════
   스크롤 반응형 창작 화면 장식
   빠르고 분명한 탐색 제스처만 받아 패널을 일정한 시간으로 끝까지 움직인다.
   wheel/touch를 직접 추적하므로 콘텐츠가 짧아도 같은 방식으로 동작한다.
   중앙 스크롤 영역의 크기와 위치는 절대 변경하지 않아 카드가 튀거나 늘어나지 않는다.
════════════════════════════════════════════════ */
function initScrollResponsiveChrome() {
  const screen = document.getElementById('screen-create');
  const area = document.getElementById('center-area');
  const bottomChrome = document.getElementById('create-chrome-bottom');
  if (!screen || !area || !bottomChrome) return;

  const panelToggle = document.getElementById('card-panel-toggle');
  const dock = document.getElementById('card-controls-dock');
  const row = dock.querySelector('.card-controls-row');
  const address = document.getElementById('ctrl-address');
  const originalMenu = document.getElementById('btn-extra-menu');
  const originalMenuHeight = originalMenu.style.height;
  let cardMenuSize = null;
  const addressHome = document.createComment('address original location');
  address.before(addressHome);
  const cardMenu = originalMenu.cloneNode(true);
  cardMenu.id = 'card-menu-toggle';
  cardMenu.querySelector('[id]')?.removeAttribute('id');
  cardMenu.setAttribute('aria-label', '메뉴 열기·닫기');
  cardMenu.setAttribute('aria-controls', 'card-extra-menu-panel');
  cardMenu.setAttribute('onclick', "toggleExtraMenu('dock')");
  const cardMenuPanel = document.getElementById('extra-menu-panel').cloneNode(true);
  cardMenuPanel.id = 'card-extra-menu-panel';
  cardMenuPanel.querySelectorAll('[id]').forEach(node => node.id = `card-${node.id}`);
  dock.appendChild(cardMenuPanel);
  cardMenu.setAttribute('aria-expanded', 'false');
  row.appendChild(document.getElementById('card-minimap-toggle'));
  row.appendChild(cardMenu);
  let dockMode = false;
  function measureDock() {
    if (!dockMode) return;
    const dockBottom = parseFloat(getComputedStyle(dock).bottom) || 0;
    const plateHeight = dock.offsetHeight + dockBottom;
    screen.style.setProperty('--card-dock-plate-height', `${plateHeight}px`);
    // Keep the previous scroll clearance while the 50px toggle leaves dock flow.
    screen.style.setProperty('--card-dock-height', `${plateHeight + 50 + 3}px`);
    const page = area.querySelector('.center-page.active[data-chrome-view="cards"]');
    const card = page?.querySelector('.data-card');
    // Reserve only the actual two-button row beneath the final card.
    const clearance = card ? Math.min(110, (card.offsetWidth - 6) / 2) + 12 : 6;
    page?.style.setProperty('--card-control-clearance', `${clearance}px`);
    requestCardEdgePosition();
  }
  function syncCardDock() {
    screen.classList.toggle('card-controls-mode', dockMode);
    dock.hidden = !dockMode;
    if (dockMode) {
      if (address.parentElement !== document.getElementById('card-address-slot')) {
        cardMenuSize = { width: originalMenu.offsetWidth, height: originalMenu.offsetHeight };
      }
      dock.style.setProperty('--card-menu-width', `${cardMenuSize.width}px`);
      originalMenu.style.height = cardMenu.style.height = `${cardMenuSize.height}px`;
      document.getElementById('card-address-slot').appendChild(address);
      measureDock();
    } else {
      addressHome.after(address);
      originalMenu.style.height = originalMenuHeight;
    }
    renderAddressTrail();
  }
  new ResizeObserver(measureDock).observe(dock);
  const GESTURE_GAP = 140;
  const ANIMATION_DURATION = 220;
  const scrollPositions = new WeakMap();
  let gestureDirection = 0;
  let gestureDistance = 0;
  let lastGestureAt = 0;
  let lastTouchX = null;
  let lastTouchY = null;
  let touchDirection = null;
  let menuSwipeSuppressClickUntil = 0;
  let targetBottomProgress = 0;
  let renderedBottomProgress = 0;
  let animationFrame = 0;
  let animationStartedAt = 0;
  let animationStartBottomProgress = 0;
  let lastDirectInputAt = -Infinity;
  let previousView = 'top';
  let ignoreLayoutScrollUntil = 0;
  area.querySelectorAll('.center-page').forEach(page => {
    scrollPositions.set(page, page.scrollTop);
  });

  function resetGesture() {
    gestureDirection = 0;
    gestureDistance = 0;
    lastGestureAt = 0;
  }

  function renderChrome() {
    const perfRender = APP_PERF?.begin('panel.renderChrome');
    // RAF의 프레임 시각은 같은 프레임에서 저장한 시작 시각보다 앞설 수 있다.
    // 시작과 갱신 모두 같은 현재 시각을 사용하고 진행률의 양끝을 제한한다.
    const elapsed = Math.max(0, performance.now() - animationStartedAt);
    const travelDistance = Math.abs(targetBottomProgress - animationStartBottomProgress);
    const duration = ANIMATION_DURATION * travelDistance;
    const timeProgress = duration ? Math.max(0, Math.min(1, elapsed / duration)) : 1;
    const easedProgress = 1 - Math.pow(1 - timeProgress, 3);
    renderedBottomProgress = Math.max(0, Math.min(1, animationStartBottomProgress
      + (targetBottomProgress - animationStartBottomProgress) * easedProgress));
    // transform는 상속되지 않으므로 패널 밖 카드의 스타일을 무효화하지 않는다.
    bottomChrome.style.transform = `translate3d(0, ${renderedBottomProgress * 100}%, 0)`;
    bottomChrome.classList.toggle('bottom-chrome-hidden', renderedBottomProgress > 0.98);
    screen.classList.toggle('bottom-panel-visible', dockMode
      && (targetBottomProgress < 1 || renderedBottomProgress < 1));
    if (timeProgress < 1) {
      animationFrame = requestAnimationFrame(renderChrome);
    } else {
      renderedBottomProgress = targetBottomProgress;
      animationFrame = 0;
      bottomChrome.classList.toggle('chrome-render-suspended', targetBottomProgress === 1);
      APP_PERF?.mark('panel.animation-finish', { bottom: targetBottomProgress });
    }
    APP_PERF?.end(perfRender);
  }

  function animateChrome(bottomProgress) {
    const nextBottomProgress = Math.max(0, Math.min(1, bottomProgress));
    screen.classList.toggle('bottom-panel-visible', dockMode
      && (nextBottomProgress < 1 || renderedBottomProgress < 1));
    if (nextBottomProgress === targetBottomProgress && animationFrame) return;
    if (nextBottomProgress === renderedBottomProgress && !animationFrame) return;
    // Restore painting at the existing offscreen transform before the two RAFs.
    if (nextBottomProgress < 1) bottomChrome.classList.remove('chrome-render-suspended');
    targetBottomProgress = nextBottomProgress;
    animationStartBottomProgress = renderedBottomProgress;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    // Start the clock after the initial route layout has had a paint opportunity.
    animationFrame = requestAnimationFrame(() => {
      animationFrame = requestAnimationFrame(() => {
        animationStartedAt = performance.now();
        APP_PERF?.mark('panel.animation-start', { bottom: nextBottomProgress, nominalDurationMs: ANIMATION_DURATION });
        renderChrome();
      });
    });
  }

  function setPanelToggleExpanded(expanded) {
    panelToggle.setAttribute('aria-expanded', String(expanded));
    panelToggle.inert = expanded;
  }

  function setMainBottomPanel(opening) {
    setPanelToggleExpanded(opening);
    resetGesture();
    if (!opening && isExtraMenuOpen()) closeExtraMenu();
    else if (opening && extraMenuState.dock) closeExtraMenu({ instant: true, scope: 'dock' });
    animateChrome(opening ? 0 : 1);
  }

  panelToggle.addEventListener('click', () => setMainBottomPanel(true));
  initPanelEdgeGestures(screen, {
    getDirection(target, y) {
      if (isExtraMenuOpen()) return 0;
      if (targetBottomProgress < 0.5) return bottomChrome.contains(target) ? 1 : 0;
      if (panelToggle.contains(target)) return -1;
      if (dockMode && dock.contains(target)) {
        return target.closest('button, [role="button"], .extra-menu-panel') ? 0 : -1;
      }
      if (!target.closest('#center-area')) return 0;
      const bottom = screen.getBoundingClientRect().bottom;
      const dockHeight = dockMode ? bottom - dock.getBoundingClientRect().top : 0;
      const openDepth = (dockHeight + 36) * PANEL_OPEN_ZONE_SCALE;
      return y >= bottom - openDepth ? -1 : 0;
    },
    onGesture: direction => setMainBottomPanel(direction < 0),
  });

  function trackGesture(delta, timestamp = performance.now()) {
    if (Math.abs(delta) < 0.5) return;
    const direction = Math.sign(delta);
    // 잠시 멈춘 뒤의 움직임은 이전의 느린 이동과 합산하지 않는다.
    if (direction !== gestureDirection || (lastGestureAt && timestamp - lastGestureAt > GESTURE_GAP)) {
      gestureDirection = direction;
      gestureDistance = 0;
    }
    lastGestureAt = timestamp;
    gestureDistance += Math.abs(delta);
    // Center gestures can still dismiss the utility menu.
    if (direction > 0 && gestureDistance >= 24 && isExtraMenuOpen()) {
      closeExtraMenu();
      resetGesture();
    }
  }

  function onScroll(event) {
    const page = event.target;
    if (!(page instanceof Element) || !page.classList.contains('center-page')) return;
    const currentTop = Math.max(0, APP_PERF ? APP_PERF.measure('scroll.read', () => page.scrollTop, { page: page.id }) : page.scrollTop);
    const previousTop = scrollPositions.get(page) ?? currentTop;
    scrollPositions.set(page, currentTop);
    // wheel/touch와 그 결과로 발생한 scroll 이벤트를 중복 계산하지 않는다.
    if (performance.now() < ignoreLayoutScrollUntil
        || performance.now() - lastDirectInputAt < 100
        || currentTop === previousTop) return;
    trackGesture(currentTop - previousTop, event.timeStamp);
  }

  area.addEventListener('scroll', onScroll, { capture: true, passive: true });
  area.addEventListener('wheel', event => {
    lastDirectInputAt = performance.now();
    trackGesture(event.deltaY);
  }, { passive: true });
  function onChromeTouchStart(event) {
    const touch = event.touches.length === 1 ? event.touches[0] : null;
    lastTouchX = touch?.clientX ?? null;
    lastTouchY = touch?.clientY ?? null;
    touchDirection = null;
    resetGesture();
  }

  function onChromeTouchMove(event) {
    if (lastTouchY === null || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const currentX = touch.clientX;
    const currentY = touch.clientY;
    const dx = currentX - lastTouchX;
    const dy = currentY - lastTouchY;

    // 설명 패널의 좌우 정보 전환과 상하 패널 제스처가 서로 간섭하지 않도록
    // 첫 방향을 잠근 뒤 세로 입력만 크롬 표시 상태에 전달한다.
    if (!touchDirection && Math.hypot(dx, dy) >= 6) {
      touchDirection = Math.abs(dx) > Math.abs(dy) ? 'horizontal' : 'vertical';
    }
    if (touchDirection === 'horizontal') return;
    lastTouchX = currentX;
    lastDirectInputAt = performance.now();
    const menuWasOpen = isExtraMenuOpen();
    trackGesture(lastTouchY - currentY);
    if (menuWasOpen && !isExtraMenuOpen()) menuSwipeSuppressClickUntil = performance.now() + 450;
    lastTouchY = currentY;
  }

  function onChromeTouchEnd() {
    lastTouchX = null;
    lastTouchY = null;
    touchDirection = null;
    resetGesture();
  }

  area.addEventListener('touchstart', onChromeTouchStart, { passive: true });
  area.addEventListener('touchmove', onChromeTouchMove, { passive: true });

  const chromeResizeObserver = new ResizeObserver(() => {
    const bottomHeight = bottomChrome.getBoundingClientRect().height;
    screen.style.setProperty('--bottom-chrome-height', `${bottomHeight}px`);
  });
  chromeResizeObserver.observe(bottomChrome);
  area.addEventListener('touchend', onChromeTouchEnd, { passive: true });
  area.addEventListener('touchcancel', onChromeTouchEnd, { passive: true });
  bottomChrome.addEventListener('touchstart', event => {
    if (isExtraMenuOpen()) onChromeTouchStart(event);
  }, { passive: true });
  bottomChrome.addEventListener('touchmove', onChromeTouchMove, { passive: true });
  bottomChrome.addEventListener('touchend', onChromeTouchEnd, { passive: true });
  bottomChrome.addEventListener('touchcancel', onChromeTouchEnd, { passive: true });
  let dockMenuTouch = false;
  dock.addEventListener('touchstart', event => {
    dockMenuTouch = extraMenuState.dock;
    if (dockMenuTouch) onChromeTouchStart(event);
  }, { passive: true });
  dock.addEventListener('touchmove', event => {
    if (dockMenuTouch) onChromeTouchMove(event);
  }, { passive: true });
  const endDockMenuTouch = () => {
    if (dockMenuTouch) onChromeTouchEnd();
    dockMenuTouch = false;
  };
  dock.addEventListener('touchend', endDockMenuTouch, { passive: true });
  dock.addEventListener('touchcancel', endDockMenuTouch, { passive: true });
  // Closing a moving drawer must not activate the button under the released finger.
  document.addEventListener('pointerdown', () => { menuSwipeSuppressClickUntil = 0; }, true);
  document.addEventListener('keydown', () => { menuSwipeSuppressClickUntil = 0; }, true);
  document.addEventListener('click', event => {
    if (performance.now() >= menuSwipeSuppressClickUntil) return;
    menuSwipeSuppressClickUntil = 0;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  // 같은 스크롤/애니메이션 상태를 화면 종류별 기본 정책에도 사용한다.
  const pageObserver = new MutationObserver(() => {
    const activePage = area.querySelector('.center-page.active[data-chrome-view]')
      || area.querySelector('.center-page.active');
    if (activePage) scrollPositions.set(activePage, APP_PERF ? APP_PERF.measure('scroll.read', () => activePage.scrollTop, { page: activePage.id }) : activePage.scrollTop);
    const view = activePage?.dataset.chromeView || 'top';
    ignoreLayoutScrollUntil = performance.now() + ANIMATION_DURATION + 80;
    const hierarchyView = view === 'group' || view === 'subgroup' || view === 'cards';
    // Groups hide on entry; subgroups retain the intended state except on card return.
    const hideOnEntry = view === 'cards' || view === 'group'
      || (view === 'subgroup' && (previousView === 'cards'
        || targetBottomProgress === 1));
    dockMode = hierarchyView;
    syncCardDock();
    // Suppress route-level CSS intros throughout the hierarchy. Explicit panel
    // calls and scroll gestures still use the existing chrome animation.
    screen.classList.toggle('card-panels-mode', hierarchyView);
    if (hideOnEntry) {
      // Set entry/return state before paint, including when the button had opened chrome.
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = 0;
      targetBottomProgress = renderedBottomProgress = animationStartBottomProgress = 1;
      animationStartedAt = performance.now();
      if (isExtraMenuOpen()) closeExtraMenu({ instant: true });
      setPanelToggleExpanded(false);
      renderChrome();
    } else if (view !== 'subgroup') setMainBottomPanel(true);
    screen.classList.toggle('bottom-panel-visible', dockMode
      && (targetBottomProgress < 1 || renderedBottomProgress < 1));
    previousView = view;
    resetGesture();
  });
  pageObserver.observe(area, { childList: true });
  return () => setMainBottomPanel(true);
}

/* ════════════════════════════════════════════════
   화면 전환
════════════════════════════════════════════════ */
function restartHomeIntro() {
  const home = document.getElementById('screen-home');
  if (!home) return;

  home.classList.remove(HOME_ANIMATE_CLASS);
  void home.offsetWidth;
  home.classList.add(HOME_ANIMATE_CLASS);
}

function restartCreateIntro() {
  const createScreen = document.getElementById('screen-create');
  if (!createScreen) return;

  createScreen.classList.remove('entering');
  void createScreen.offsetWidth;
  createScreen.classList.add('entering');
}

function clearScreenTransitionState(screens) {
  document.body.classList.remove(WHITE_FADE_CLASS);
  document.body.style.removeProperty('--route-fade-ms');
  document.body.style.removeProperty('--route-fade-ease');
  document.body.style.removeProperty('--route-fade-opacity');
  document.body.style.removeProperty('--screen-fade-ms');
  document.body.style.removeProperty('--screen-fade-ease');
  screens.forEach(screen => {
    screen.classList.remove('no-transition', TRANSITION_SOURCE_CLASS, TRANSITION_TARGET_CLASS);
  });
}

 function setActiveScreen(target, screens) {
  screens.forEach(screen => {
    if (screen === target) screen.classList.add('active');
    else screen.classList.remove('active');
  });
}

function switchScreen(targetId, callback, options = {}) {
  const transitionToken = ++screenTransitionToken;
  cancelPendingScreenTransitionTasks();
  // 이전 호출부 호환: switchScreen(id, cb, true, 'white', 280)
  if (typeof options === 'boolean') {
    const useFade = options;
    const fadeColor = arguments[3] || 'white';
    const fadeMs = arguments[4] || FADE_MS;
    options = useFade
      ? { type: fadeColor === 'white' ? 'whiteDissolve' : 'dissolve', whiteDuration: fadeMs, duration: fadeMs }
      : { type: 'instant' };
  }

    const screens = Array.from(document.querySelectorAll('.screen'));
  const target = document.getElementById(targetId);
  if (!target) return;

  clearScreenTransitionState(screens);

  const current = document.querySelector('.screen.active');
  const type = options.type || 'dissolve';
  const duration = options.duration ?? FADE_MS;
  const easing = options.easing || 'cubic-bezier(0.16, 1, 0.3, 1)';

  if (type === 'instant' || !current || current === target) {
    screens.forEach(screen => screen.classList.add('no-transition'));
    setActiveScreen(target, screens);
    if (targetId === 'screen-home' && !options.skipHomeIntro) restartHomeIntro();
    if (callback) callback();
    requestAnimationFrame(() => {
      if (transitionToken === screenTransitionToken) clearScreenTransitionState(screens);
    });
    return;
  }

    document.body.style.setProperty('--screen-fade-ms', `${duration}ms`);
  document.body.style.setProperty('--screen-fade-ease', easing);

  current.classList.add(TRANSITION_SOURCE_CLASS);
  target.classList.add(TRANSITION_TARGET_CLASS);
  target.classList.add('active');
  if (targetId === 'screen-home' && !options.skipHomeIntro) restartHomeIntro();
  if (callback) callback();

  requestAnimationFrame(() => {
    if (transitionToken !== screenTransitionToken) return;
    current.classList.remove('active');
  });

  if (type === 'whiteDissolve') {
    const whiteDuration = options.whiteDuration ?? FADE_MS_FORWARD_WHITE;
    document.body.style.setProperty('--route-fade-ms', `${whiteDuration}ms`);
    document.body.style.setProperty('--route-fade-ease', 'cubic-bezier(0.4, 0, 0.2, 1)');
    document.body.style.setProperty('--route-fade-opacity', String(options.whiteOpacity ?? 0.82));
    document.body.classList.add(WHITE_FADE_CLASS);
    scheduleScreenTransitionTask(() => {
    if (transitionToken !== screenTransitionToken) return;
      document.body.classList.remove(WHITE_FADE_CLASS);
    }, Math.max(16, whiteDuration * 0.72));
  }

  scheduleScreenTransitionTask(() => {
    if (transitionToken !== screenTransitionToken) return;
    setActiveScreen(target, screens);
    clearScreenTransitionState(screens);
  }, duration + 40);
}

/* ════════════════════════════════════════════════
   내비게이션
════════════════════════════════════════════════ */
function goHome({ instant = false, playSound = true, focusId } = {}) {
  if (playSound && !document.getElementById('screen-home').classList.contains('active')) playReturnSound();
  closeCardInfo();
  closeDetailSheet(null, true);
  closeStatusOverlay(null, true);
  closeExtraMenu({ instant: true });
  
  const createScreen = document.getElementById('screen-create');
  if (createScreen) createScreen.classList.remove('entering');
  resetCreativeBackgroundActivation();

  const fromSecretRoom = document.getElementById('screen-secret-room').classList.contains('active');
  const focusTarget = focusId ?? (fromSecretRoom ? 'btn-secret-room' : null);
  switchScreen('screen-home', focusTarget ? () => {
    document.getElementById(focusTarget).focus({ preventScroll: true });
  } : null, {
    type: instant ? 'instant' : 'dissolve',
    skipHomeIntro: instant,
    duration: FADE_MS_BACK,
    easing: 'cubic-bezier(0.22, 0.61, 0.36, 1)'
  });
}
function goToSecretRoom() {
  switchScreen('screen-secret-room', () => {
    document.getElementById('secret-room-title').focus({ preventScroll: true });
  }, { type: 'dissolve' });
}

function returnToSecretRoom(entryId, { playSound = true } = {}) {
  if (playSound) playReturnSound();
  switchScreen('screen-secret-room', () => {
    document.getElementById(entryId).focus({ preventScroll: true });
  }, { type: 'dissolve', duration: FADE_MS_BACK });
}

// Books flow onto shelves in this order. Each new book gets its own screen.
const CREATOR_NOTEBOOK_BOOKS = [
  { title: '스토리 구조', cover: 'burgundy', screenId: 'screen-narrative' },
  { title: '창작 개념', cover: 'navy', screenId: 'screen-notebook-concepts' },
  { title: '창작 이론', cover: 'green', screenId: 'screen-notebook-theory' },
  { title: '창작 용어 사전', cover: 'ochre', screenId: 'screen-notebook-dictionary' },
  { title: '창작 지침서', cover: 'purple', screenId: 'screen-notebook-guide' },
  { title: '작품 분석', cover: 'slate', screenId: 'screen-notebook-analysis' },
];

const notebookScreen = document.getElementById('screen-creator-notebook');
const notebookShelves = document.getElementById('notebook-shelves');
const notebookTitle = document.getElementById('creator-notebook-title');
let notebookBook = null;
let notebookScroll = 0;

for (const { title, cover, screenId } of CREATOR_NOTEBOOK_BOOKS) {
  let volumeTitle;
  if (!document.getElementById(screenId)) {
    const volume = document.createElement('main');
    volume.id = screenId;
    volume.className = 'screen notebook-volume';
    volume.setAttribute('aria-labelledby', screenId + '-title');

    const room = document.createElement('div');
    room.className = 'notebook-room';
    const header = document.createElement('header');
    header.className = 'notebook-header';
    const back = document.createElement('button');
    back.type = 'button';
    back.className = 'notebook-back pressable';
    back.textContent = '← 서고로';
    back.addEventListener('click', () => returnToNotebook());
    volumeTitle = document.createElement('h1');
    volumeTitle.id = screenId + '-title';
    volumeTitle.tabIndex = -1;
    volumeTitle.textContent = title;
    header.append(back, volumeTitle);
    room.appendChild(header);
    volume.appendChild(room);
    notebookScreen.after(volume);
  }

  const book = document.createElement('button');
  book.type = 'button';
  book.className = 'notebook-book pressable';
  book.dataset.cover = cover;
  book.dataset.sound = 'card';
  book.textContent = title;
  book.addEventListener('click', () => {
    notebookBook = book;
    notebookScroll = notebookScreen.scrollTop;
    if (screenId === 'screen-narrative') goToNarrative();
    else {
      switchScreen(screenId, null, { type: 'instant' });
      volumeTitle?.focus({ preventScroll: true });
    }
  });
  notebookShelves.appendChild(book);
}

function goToCreatorNotebook() {
  switchScreen('screen-creator-notebook', null, { type: 'instant' });
  notebookScreen.scrollTop = 0;
  notebookTitle.focus({ preventScroll: true });
}

function returnToNotebook({ playSound = true } = {}) {
  if (playSound) playReturnSound();
  switchScreen('screen-creator-notebook', null, { type: 'instant' });
  notebookScreen.scrollTop = notebookScroll;
  (notebookBook || notebookTitle).focus({ preventScroll: true });
}

function goToNarrative() {
  const fromNotebook = notebookScreen.classList.contains('active');
  document.querySelector('.narrative-back-btn').textContent = fromNotebook ? '← 서고로' : '← 홈으로';
  if (!fromNotebook) notebookBook = null;
  switchScreen('screen-narrative', null, { type: 'instant' });
  if (fromNotebook) document.getElementById('narrative-title').focus({ preventScroll: true });
}

function leaveNarrative(options = {}) {
  if (!notebookBook) return goHome(options);
  returnToNotebook(options);
}
function goToCreate() {

  // 이전 방문에서 열린 메뉴가 닫히는 애니메이션이 첫 프레임에 보이지 않도록 즉시 초기화
  closeExtraMenu({ instant: true });

  switchScreen('screen-create', () => {
    switchNav('character', true, { silentAddress: true });
    setAddressTrail([]);
    updateCreativeHud();
    restartCreateIntro();
  }, { type: 'instant' });
}

function setBottomNavState(navId) {
  const bottomNav = document.getElementById('bottom-nav');
  if (bottomNav) bottomNav.dataset.activeNav = navId;

  const activeButtonMap = {
    character: 'nav-character',
    narrative2: 'nav-narrative2',
    idea: 'nav-idea',
    world: 'nav-world',
    compass: 'nav-compass'
  };
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  const activeButton = document.getElementById(activeButtonMap[navId]);
  if (activeButton) activeButton.classList.add('active');
}

/* ════════════════════════════════════════════════
   주 내비게이션 전환
════════════════════════════════════════════════ */
function switchNav(navId, skipAnimation, options = {}, backgroundPrepared = false) {
  const prev = currentNav;
  if (!backgroundPrepared) {
    // Explicit NAV entry starts a new exploration; ancestor navigation restores
    // the current one. Reset only chosen routes, never decoded image caches.
    if (!options.restoreBackground) {
      groupCardReentries.clear();
      creativeBackgroundMemory.clear();
      backgroundSessionSubId = null;
    }
    return applyCreativeBackground({ navId, stage: 'top', screenKey: 'top' },
      () => switchNav(navId, skipAnimation, options, true));
  }
  currentNav = navId;
  currentSubId = null;
  if (prev !== navId) backgroundSessionSubId = null;

    // 버튼 상태 (인스타그램식 선택 배경 이동 — CSS transition)
  setBottomNavState(navId);

  // 부분 초기화 버튼은 이미지로만 표시합니다.  텍스트 표기 하려면 NAV부분 추가해야함 →　if → .textContent = NAV_DATA[navId].resetLabel;
  const partialResetLabel = document.querySelector('#btn-partial-reset .extra-btn-label');
  if (partialResetLabel) partialResetLabel.textContent = '';

  // 서브 메뉴 렌더
  renderSubnav(navId, !skipAnimation && prev !== navId);
  preloadNavImages(navId);

  // 중앙 기본 상태로
  closeCardInfo();
  const backgroundReady = showDefaultCenter(true);
   if (!options.silentAddress) setNavAddress(navId);
  return backgroundReady;
}

// Session-only positions, keyed by the owner of the currently rendered strip.
const categoryScrollPositions = new Map();
function renderSubnav(navId, animate) {
  const scroll = document.getElementById('subnav-scroll');
  const previousNav = scroll.dataset.navId;
  if (previousNav) {
    categoryScrollPositions.set(previousNav, Math.max(0, Math.min(scroll.scrollLeft,
      scroll.scrollWidth - scroll.clientWidth)));
  }
  const savedPosition = categoryScrollPositions.get(navId) || 0;
  scroll.dataset.navId = navId;
  scroll.innerHTML = '';

  const subs = NAV_DATA[navId].subs;
  subs.forEach((sub, i) => {
    const item = document.createElement('div');
    item.className = 'subnav-item pressable' + (animate ? ' reveal' : '');
    item.style.animationDelay = animate ? (i * 0.08) + 's' : '0s';    /* 마름모 등장 속도 05빠름,높으면 느림 0.10 밑에 i0.0에도 적용해야함*/
    item.setAttribute('data-sub-id', sub.id);
    item.onclick = () => selectSub(sub.id, navId);

    const count = selectedCards[sub.id] ? selectedCards[sub.id].size : 0;

    item.innerHTML = `
      <div class="diamond-btn" style="animation-delay:${animate ? i*0.08 : 0}s">  
    <span class="diamond-btn-icon">${renderIcon(sub.icon, sub.img, 'diamond-img')}</span>
  </div>
  ${count > 0 ? `<div class="selection-badge">${count}</div>` : ''}
  <div class="subnav-label">${sub.label}</div>
    `;
    scroll.appendChild(item);
  });
  // Reading the completed strip's range resolves layout. Restore before paint,
  // with no smooth scroll and no frame in the previous owner's position.
  const previousBehavior = scroll.style.scrollBehavior;
  scroll.style.scrollBehavior = 'auto';
  scroll.scrollTo({ left: Math.max(0, Math.min(savedPosition,
    scroll.scrollWidth - scroll.clientWidth)), behavior: 'instant' });
  scroll.style.scrollBehavior = previousBehavior;
}

/* ════════════════════════════════════════════════
   하위 메뉴 선택
════════════════════════════════════════════════ */
function selectSub(subId, navId, backgroundPrepared = false, restoreBackground = false) {
  if (!backgroundPrepared) {
    if (!restoreBackground) {
      groupCardReentries.clear();
      beginBackgroundCategorySession(subId, navId || currentNav);
    }
    const grouped = Boolean(CARD_DATA[subId]?.groups);
    return applyCreativeBackground({ navId: navId || currentNav, stage: grouped ? 'group' : 'card',
      screenKey: `${grouped ? 'group' : 'cards'}:${subId}` }, () => selectSub(subId, navId, true, restoreBackground));
  }
  closeCardInfo();
  // 이전 active 제거
  document.querySelectorAll('.subnav-item').forEach(el => el.classList.remove('active'));
  // 현재 active
  const el = document.querySelector(`[data-sub-id="${subId}"]`);
  if (el) el.classList.add('active');

  const same = currentSubId === subId;
  currentSubId = subId;
  showCardPage(subId, !same, true);
  const data = CARD_DATA[subId];
  if (data?.groups) preloadGroupDestinations(subId);
  else preloadCards(data);
    setSubAddress(subId, navId || currentNav);
}

/* ════════════════════════════════════════════════
   중앙 표시 영역
════════════════════════════════════════════════ */
function showDefaultCenter(backgroundPrepared = false) {
  if (!backgroundPrepared) return applyCreativeBackground({ navId: currentNav, stage: 'top', screenKey: 'top' }, () => showDefaultCenter(true));
  closeCardInfo();
  const area = document.getElementById('center-area');


  // 기존 동적 페이지 제거
  area.querySelectorAll('.center-page:not(#page-default)').forEach(p => p.remove());

  const def = document.getElementById('page-default');
  def.classList.add('active');
  setCreativeHudCollapsed(false);
  showMainBottomPanel?.();
  return true;
}




const groupScrollObserver = new ResizeObserver(entries => {
  entries.forEach(({ target }) => {
    const page = target.closest('.center-page.group-scrollable');
    if (!page?.isConnected) { groupScrollObserver.unobserve(target); return; }
    page.style.setProperty('--group-content-bottom', `${target.offsetTop + target.offsetHeight}px`);
  });
});
function setupGroupVerticalScroll(page, count) {
  if (count !== 5 && count < 7) return;
  page.classList.add('group-scrollable');
  const wrap = page.querySelector('.group-select-wrap');
  page.style.setProperty('--group-content-bottom', `${wrap.offsetTop + wrap.offsetHeight}px`);
  groupScrollObserver.observe(wrap);
}

function getGroupLayoutClass(count) {
  if (count === 2) return 'group-layout-two';
  if (count === 4) return 'group-layout-four';
  if (count === 6) return 'group-layout-six';
  if (count >= 6) return 'group-layout-grid';
  return 'group-layout-list';
}

function renderGroupTitle(group, descriptionId) {
  const description = group.buttonDescription?.trim();
  const tooltip = description ? `${group.label} — ${description}` : group.label;
  return `<span class="group-title-overlay" title="${escapeHtml(tooltip)}">
    <span class="group-title-text">${escapeHtml(group.label)}</span>
    ${description ? `<span class="group-title-description" id="${descriptionId}">${escapeHtml(description)}</span>` : ''}
  </span>`;
}

const CARD_REVEAL_DURATION_MS = 450;
const CARD_REVEAL_WAVE_GAP_MS = 80;
// 13개(욕망)의 리듬을 기준으로 작은 그리드도 끝부분의 가속까지 경험하게 한다.
// 13개 이상은 기존 간격을 그대로 사용한다.
const GROUP_REVEAL_ACCELERATING_GAPS_MS = [80, 65, 55, 48, 42, 38, 32, 25, 18];
const GROUP_REVEAL_TAIL_GAP_MS = 12;
const GROUP_REVEAL_REFERENCE_COUNT = 13;

function getGroupRevealClass(count) {
  return count === 4 || count >= 6 ? ' group-reveal-flow group-reveal-accelerating' : '';
}

function getGroupRevealDelayMs(index, count) {
  const groupIndex = Math.max(0, Number(index) || 0);
  const groupCount = Math.max(0, Number(count) || 0);

  // 두 개짜리 및 세로 목록(3/5개)은 기존 연출을 유지한다.
  if (!getGroupRevealClass(groupCount)) return groupIndex * 140;

  let delay = 0;
  for (let step = 0; step < groupIndex; step++) {
    const referenceStep = groupCount < GROUP_REVEAL_REFERENCE_COUNT
      ? step * (GROUP_REVEAL_REFERENCE_COUNT - 2) / (groupCount - 2)
      : step;
    const lower = Math.floor(referenceStep);
    const fraction = referenceStep - lower;
    const startGap = GROUP_REVEAL_ACCELERATING_GAPS_MS[lower] ?? GROUP_REVEAL_TAIL_GAP_MS;
    const endGap = GROUP_REVEAL_ACCELERATING_GAPS_MS[lower + 1] ?? GROUP_REVEAL_TAIL_GAP_MS;
    delay += startGap + (endGap - startGap) * fraction;
  }
  return Math.round(delay * 10) / 10;
}

function getCardRevealDelayStyle() {
  return `--card-reveal-duration:${CARD_REVEAL_DURATION_MS}ms`;
}

function setupCardRevealAnimations(page) {
  // All three card renderers pass through here, including non-animated visits.
  splitCardSectionGrids(page);
  if (APP_PERF && page.id === 'page-race_race_fantasy') {
    if (PERF_FANTASY_NO_FLIP) page.dataset.perfFantasyFlip = 'off';
    APP_PERF.mark('experiment.fantasy-flip', { enabled: !PERF_FANTASY_NO_FLIP });
  }
  // Keep title fitting, image preparation, reveal geometry and observers on
  // both paths; the experiment overrides only card reveal styling.

  const cards = Array.from(page.querySelectorAll('.card-deal'));
  if (cards.length) scopeCardRevealAnimations(page, cards);
}

function scopeCardRevealAnimations(page, cards) {
  const area = document.getElementById('center-area');
  // Prevent CSS animation objects before mounting and scroll restoration.
  cards.forEach(card => card.classList.add('card-reveal-suspended'));
  const mountObserver = new MutationObserver(changes => {
    if (!page.isConnected) {
      if (changes.some(change => Array.from(change.removedNodes).includes(page))) {
        mountObserver.disconnect();
        cards.forEach(card => card.classList.remove('card-deal', 'card-reveal-suspended'));
      }
      return;
    }
    mountObserver.disconnect();
    // The existing scroll-memory observer runs first. Read geometry once,
    // before any animation writes, using the restored viewport.
    const perfGeometry = APP_PERF?.begin('cardReveal.measureGeometry');
    const view = page.getBoundingClientRect();
    // Chrome overlays the scroll area; cards fully behind it are not visible.
    const bottomPanel = document.getElementById('create-chrome-bottom')?.getBoundingClientRect();
    const top = Math.max(view.top + page.clientTop, 0, getCreativeHudBottom());
    const bottom = Math.min(view.top + page.clientTop + page.clientHeight, window.innerHeight,
      bottomPanel?.top ?? window.innerHeight);
    const left = Math.max(view.left + page.clientLeft, 0);
    const right = Math.min(view.left + page.clientLeft + page.clientWidth, window.innerWidth);
    const visible = new Set(cards.filter(card => {
      const rect = card.getBoundingClientRect();
      return rect.bottom > top && rect.top < bottom && rect.right > left && rect.left < right;
    }));
    APP_PERF?.end(perfGeometry);

    const waves = new Map();
    let rowOffset = 0;
    // Treat chunks as one logical grid so a partially visible row at a chunk
    // boundary keeps exactly the original reveal wave and section row offset.
    const revealGrids = page.querySelectorAll('.card-grid-section, .card-grid:not(.card-grid-chunk)');
    revealGrids.forEach(grid => {
      const gridCards = Array.from(grid.querySelectorAll('.card-deal')).filter(card => visible.has(card));
      const columns = getRenderedCardGridColumns(grid);
      gridCards.forEach((card, index) => {
        waves.set(card, rowOffset + Math.floor(index / columns) + index % columns);
      });
      rowOffset += Math.ceil(gridCards.length / columns);
    });
    cards.forEach(card => {
      if (!visible.has(card)) {
        card.classList.remove('card-deal', 'card-interactive', 'card-reveal-suspended');
        return;
      }
      card.style.animationDelay = `${waves.get(card) * CARD_REVEAL_WAVE_GAP_MS}ms`;
      card.addEventListener('animationstart', () => card.classList.add('card-interactive'), { once: true });
      card.addEventListener('animationend', () => card.classList.remove('card-deal', 'card-interactive'), { once: true });
      card.addEventListener('animationcancel', () => card.classList.remove('card-deal', 'card-interactive'), { once: true });
      card.classList.remove('card-reveal-suspended');
    });
  });
  mountObserver.observe(area, { childList: true });
}

/* ════════════════════════════════════════════════
   그룹 선택 화면 렌더
   ─ type:'group' 인 카테고리를 클릭했을 때 열리는 화면
   ─ groups 배열에 항목 추가만 하면 버튼 자동 생성
   ─ 그룹 안에 subgroups 배열이 있으면 → 2단계(서브그룹) 구조로 동작
════════════════════════════════════════════════ */
function showGroupPage(subId, animate = true, backgroundPrepared = false) {
  if (!backgroundPrepared) return applyCreativeBackground({ navId: currentNav, stage: 'group', screenKey: `group:${subId}` }, () => showGroupPage(subId, animate, true));
  closeCardInfo();
  const area = document.getElementById('center-area');

  const data = CARD_DATA[subId];
  if (!data || !data.groups) return;
  document.querySelectorAll('.center-page:not(#page-default)').forEach(p => p.remove());

  const page = document.createElement('div');
  page.className = 'center-page active';
  page.dataset.chromeView = 'group';
  page.dataset.reentryKey = `${currentNav}:group:${subId}`;
  page.id = 'page-' + subId;

  const groupLayoutClass = getGroupLayoutClass(data.groups.length);
  const groupRevealClass = getGroupRevealClass(data.groups.length);
  let html = `<div class="group-select-wrap ${groupLayoutClass}${groupRevealClass}">`;
  data.groups.forEach((grp, i) => {
    // This page is rebuilt whenever it becomes visible. Always restoring the
    // delay makes re-entry (including the same category and swipe-back) replay
    // only the reveal animation without touching selection/UI state.
    const delay = `style="animation-delay:${getGroupRevealDelayMs(i, data.groups.length)}ms"`;
    const descriptionId = `${page.id}-description-${i}`;

    // 배지 카운트 — subgroups 있으면 하위 모든 카드, 없으면 직속 카드
    let grpCount = 0;
    if (grp.subgroups) {
      grp.subgroups.forEach((sg, sgIdx) => {
sg.cards.forEach((card, cIdx) => {
          if (isSectionItem(card)) return;
          const globalIdx = getSubgroupCardGlobalIdx(i, sgIdx, cIdx);
          if (selectedCards[subId]?.has(globalIdx)) grpCount++;
        });
      });
    } else if (grp.cards) {
    grp.cards.forEach((card, cIdx) => {
        if (isSectionItem(card)) return;
        if (selectedCards[subId]?.has(getGroupCardGlobalIdx(i, cIdx))) grpCount++;
      });
    }

   html += `
      <button
      type="button"
        class="group-select-btn pressable"
        ${delay}
        aria-label="${escapeHtml(grp.label)}"
        ${grp.buttonDescription?.trim() ? `aria-describedby="${descriptionId}"` : ''}
        data-group-action="${grp.subgroups ? 'subgroups' : 'cards'}"
        data-sub-id="${subId}"
        data-group-idx="${i}"
      >
        <span class="group-btn-icon">${renderIcon(grp.icon, grp.img, 'group-btn-img')}</span>
        ${renderGroupTitle(grp, descriptionId)}
        ${grpCount > 0 ? `<div class="group-badge">${grpCount}</div>` : ''}
      </button>
    `;
  });
  html += '</div>';

  page.innerHTML = html;
  const category = getSubInfo(subId);
  if (category?.guide) {
    const guide = category.guide;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'location-guide-button pressable';
    button.textContent = guide.label;
    button.addEventListener('click', () => openLocationInfo({
      item: { label: guide.label, img: category.img },
      description: guide.description,
      detail: guide.detail,
      isGuide: true,
    }));
    page.classList.add('has-location-guide');
    page.appendChild(button);
  }
  setCreativeHudCollapsed(true);
  area.appendChild(page);

 setupGroupButtonActions(page);
 setupGroupVerticalScroll(page, data.groups.length);
}

/* ════════════════════════════════════════════════
   서브그룹 선택 화면 렌더 (2단계)
   ─ 그룹 안에 subgroups 배열이 있을 때 그룹 버튼 클릭 시 열림
════════════════════════════════════════════════ */
function showSubgroupPage(subId, groupIdx, backgroundPrepared = false) {
  if (!backgroundPrepared) return applyCreativeBackground({ navId: currentNav, stage: 'group', screenKey: `subgroup:${subId}:${groupIdx}` }, () => showSubgroupPage(subId, groupIdx, true));
  closeCardInfo();
  const area = document.getElementById('center-area');
  const data = CARD_DATA[subId];
  if (!data || !data.groups) return;

  const grp = data.groups[groupIdx];
  if (!grp || !grp.subgroups) return;
  groupCardReentries.set(`${currentNav}:group:${subId}`, { type: 'subgroup', subId, groupIdx });
  IMAGE_LOADER.preload(imageSources(grp.subgroups));
  grp.subgroups.forEach(sg => preloadCards(sg.cards));

  document.querySelectorAll('.center-page:not(#page-default)').forEach(p => p.remove());

  const page = document.createElement('div');
  page.className = 'center-page active';
  page.dataset.chromeView = 'subgroup';
  page.dataset.reentryKey = `${currentNav}:subgroup:${subId}:${groupIdx}`;
  page.id = 'page-' + subId + '_sg_' + grp.id;

   const subgroupLayoutClass = getGroupLayoutClass(grp.subgroups.length);
  let html = `<div class="group-select-wrap ${subgroupLayoutClass}${getGroupRevealClass(grp.subgroups.length)}">`;

  grp.subgroups.forEach((sg, sgIdx) => {
  // 서브그룹 배지: globalIdx = (groupIdx + 1) * 1000000 + sgIdx * 1000 + cIdx
    let sgCount = 0;
   sg.cards.forEach((card, cIdx) => {
      if (isSectionItem(card)) return;
      if (selectedCards[subId]?.has(getSubgroupCardGlobalIdx(groupIdx, sgIdx, cIdx))) sgCount++;
    });

    const delay = `style="animation-delay:${getGroupRevealDelayMs(sgIdx, grp.subgroups.length)}ms"`;
    const descriptionId = `${page.id}-description-${sgIdx}`;
     
    html += `
      <button
      type="button"
        class="group-select-btn pressable"
        ${delay}
        aria-label="${escapeHtml(sg.label)}"
        ${sg.buttonDescription?.trim() ? `aria-describedby="${descriptionId}"` : ''}
        data-group-action="subgroup-cards"
        data-sub-id="${subId}"
        data-group-idx="${groupIdx}"
        data-subgroup-idx="${sgIdx}"
      >
        <span class="group-btn-icon">${renderIcon(sg.icon, sg.img, 'group-btn-img')}</span>
        ${renderGroupTitle(sg, descriptionId)}
        ${sgCount > 0 ? `<div class="group-badge">${sgCount}</div>` : ''}
      </button>
    `;
  });
  html += '</div>';

  page.innerHTML = html;
  setCreativeHudCollapsed(true);
  area.appendChild(page);

  setupGroupButtonActions(page);
  setupGroupVerticalScroll(page, grp.subgroups.length);
   setGroupAddress(subId, groupIdx);
}

/* ════════════════════════════════════════════════
   서브그룹 카드 목록 렌더 (2단계 → 카드)
════════════════════════════════════════════════ */
function showSubgroupCards(subId, groupIdx, sgIdx, backgroundPrepared = false, titleAssets = null) {
  if (!backgroundPrepared) return applyCreativeBackground({ navId: currentNav, stage: 'card', screenKey: `subgroup-cards:${subId}:${groupIdx}:${sgIdx}` }, assets => showSubgroupCards(subId, groupIdx, sgIdx, true, assets), CARD_DATA[subId]?.groups?.[groupIdx]?.subgroups?.[sgIdx]);
  closeCardInfo();
  const area = document.getElementById('center-area');
  const data = CARD_DATA[subId];
  if (!data || !data.groups) return;

  const grp = data.groups[groupIdx];
  if (!grp || !grp.subgroups) return;

  const sg = grp.subgroups[sgIdx];
  if (!sg) return;
  preloadCards(sg.cards);
  const titleCard = createPageTitleCard(sg, subId, titleAssets, grp.subgroups.length);
  rememberGroupCardReentry(subId, groupIdx, sgIdx);

  document.querySelectorAll('.center-page:not(#page-default)').forEach(p => p.remove());

  const page = document.createElement('div');
  page.className = 'center-page active';
  page.dataset.chromeView = 'cards';
  page.id = `page-${subId}_sgc_${grp.id}_${sg.id}`;

  if (!selectedCards[subId]) selectedCards[subId] = new Set();

 let html = getCardGridOpenTag(grp);

  page.minimapCards = sg.cards;
  page.minimapGroup = sg;
  sg.cards.forEach((card, rawIdx) => {
    if (card.type === 'section') {
      html += `</div><div class="card-section-header">${formatSectionHeaderLabel(card.label)}</div>${getCardGridOpenTag(grp)}`;
      return;
    }
    const idx = rawIdx;
   // globalIdx = (groupIdx + 1) * 1000000 + sgIdx * 1000 + idx
    const globalIdx = getSubgroupCardGlobalIdx(groupIdx, sgIdx, idx);
    const sel = selectedCards[subId].has(globalIdx) ? ' selected' : '';
    const locked = lockedCards[subId]?.has(globalIdx) ? ' locked' : '';
    html += `
      <div class="data-card pressable card-deal${sel}${locked}"
        style="${getCardRevealDelayStyle()}"
         data-global-idx="${globalIdx}"
        onclick="subgroupCardClick('${subId}', ${groupIdx}, ${sgIdx}, ${idx})"
        onmousedown="startLongPress(event,this,'subgroup','${subId}',${groupIdx},${sgIdx},${idx})"
        ontouchstart="startLongPress(event,this,'subgroup','${subId}',${groupIdx},${sgIdx},${idx})"
        onmouseup="cancelLongPress()" ontouchend="cancelLongPress()"
        onmouseleave="cancelLongPress()" ontouchcancel="cancelLongPress()">
        <span class="card-highlight-frame" aria-hidden="true"></span>
        <img class="card-lock-mark" src="images/core/buttons/lock.webp" alt="잠금됨" draggable="false">
        ${renderCardImageFrame(card)}
        <div class="card-name"><span class="card-name-text">${card.name}</span></div>
      </div>
    `;
  });
  html += '</div>';

  page.innerHTML = html;
  page.prepend(titleCard);
  markFirstCardRow(page);
  setupCardRevealAnimations(page);
  area.appendChild(page);
   setSubgroupAddress(subId, groupIdx, sgIdx);
}

/* 서브그룹 카드 클릭 — info 패널 */
function subgroupCardClick(subId, groupIdx, sgIdx, idx) {
  const sg = CARD_DATA[subId].groups[groupIdx].subgroups[sgIdx];
  const card = sg.cards[idx];
  const globalIdx = getSubgroupCardGlobalIdx(groupIdx, sgIdx, idx);
  toggleCardInfo({ subId, idx: globalIdx, path: { type: 'subgroup', groupIdx, sgIdx, cardIdx: idx }, name: card.name, icon: card.icon, img: card.img, desc: card.desc });
}

/* 서브그룹 카드 선택/해제 */
function subgroupCardDblClick(subId, groupIdx, sgIdx, idx) {
  const globalIdx = getSubgroupCardGlobalIdx(groupIdx, sgIdx, idx);
  if (!selectedCards[subId]) selectedCards[subId] = new Set();

  if (selectedCards[subId].has(globalIdx)) {
    if (isCardLocked(subId, globalIdx)) return;
    selectedCards[subId].delete(globalIdx);
    clearCardDetailSelection(subId, globalIdx);
  } else {
    selectCardWithDefaults(subId, globalIdx);
  }

  const grp = CARD_DATA[subId].groups[groupIdx];
  const sg  = grp.subgroups[sgIdx];
  const pageEl = document.getElementById(`page-${subId}_sgc_${grp.id}_${sg.id}`);
  if (pageEl) {
    const cardEl = getSubgroupCardElement(subId, groupIdx, sgIdx, idx);
    if (cardEl) {
      cardEl.classList.remove('card-deal');
      cardEl.classList.toggle('selected', selectedCards[subId].has(globalIdx));
    }
  }

  // 서브그룹 페이지 배지 갱신
  const sgPageEl = document.getElementById('page-' + subId + '_sg_' + grp.id);
  if (sgPageEl) updateSubgroupBadges(subId, groupIdx);

  // 그룹 페이지 배지 갱신
  const groupPageEl = document.getElementById('page-' + subId);
  if (groupPageEl) updateGroupBadges(subId);

  refreshCardInfo();

  renderSubnav(currentNav, false);
  const el = document.querySelector(`[data-sub-id="${subId}"]`);
  if (el) el.classList.add('active');
  updateNavBadges();
  refreshStatusIfOpen();
}


/* 서브그룹 페이지 배지 갱신 */
function updateSubgroupBadges(subId, groupIdx) {
  const grp = CARD_DATA[subId]?.groups[groupIdx];
  if (!grp || !grp.subgroups) return;

  const pageEl = document.getElementById('page-' + subId + '_sg_' + grp.id);
  if (!pageEl) return;

  grp.subgroups.forEach((sg, sgIdx) => {
    const btn = pageEl.querySelectorAll('.group-select-btn')[sgIdx];
    if (!btn) return;
    let count = 0;
    sg.cards.forEach((card, cIdx) => {
      if (isSectionItem(card)) return;
      if (selectedCards[subId]?.has(getSubgroupCardGlobalIdx(groupIdx, sgIdx, cIdx))) count++;
    });
    let badge = btn.querySelector('.group-badge');
    if (count > 0) {
      if (!badge) { badge = document.createElement('div'); badge.className = 'group-badge'; btn.appendChild(badge); }
      badge.textContent = count;
    } else {
      if (badge) badge.remove();
    }
  });
}

/* ════════════════════════════════════════════════
   그룹 버튼 클릭 → 해당 그룹의 카드 목록 열기 (1단계 그룹용)
════════════════════════════════════════════════ */
function showGroupCards(subId, groupIdx, backgroundPrepared = false, titleAssets = null) {
  if (!backgroundPrepared) return applyCreativeBackground({ navId: currentNav, stage: 'card', screenKey: `group-cards:${subId}:${groupIdx}` }, assets => showGroupCards(subId, groupIdx, true, assets), CARD_DATA[subId]?.groups?.[groupIdx]);
  closeCardInfo();
  const area = document.getElementById('center-area');
  const data = CARD_DATA[subId];
  if (!data || !data.groups) return;

  const grp = data.groups[groupIdx];
  if (!grp) return;
  preloadCards(grp.cards);
  const titleCard = createPageTitleCard(grp, subId, titleAssets);
  rememberGroupCardReentry(subId, groupIdx);

  document.querySelectorAll('.center-page:not(#page-default)').forEach(p => p.remove());

  const page = document.createElement('div');
  page.className = 'center-page active';
  page.dataset.chromeView = 'cards';
  page.id = 'page-' + subId + '_' + grp.id;

  if (!selectedCards[subId]) selectedCards[subId] = new Set();

  // 카드 idx = groupIdx * 1000 + cardIdx
  const offset = groupIdx * 1000;

  let html = getCardGridOpenTag(grp);
  page.minimapCards = grp.cards;
  page.minimapGroup = grp;
  grp.cards.forEach((card, rawIdx) => {
    if (card.type === 'section') {
      html += `</div><div class="card-section-header">${formatSectionHeaderLabel(card.label)}</div>${getCardGridOpenTag(grp)}`;
      return;
    }
    const idx = rawIdx;
    const globalIdx = getGroupCardGlobalIdx(groupIdx, idx);
    const sel = selectedCards[subId].has(globalIdx) ? ' selected' : '';
    const locked = lockedCards[subId]?.has(globalIdx) ? ' locked' : '';
    html += `
  <div class="data-card pressable card-deal${sel}${locked}"
    style="${getCardRevealDelayStyle()}"
    data-global-idx="${globalIdx}"
    onclick="groupCardClick('${subId}', ${groupIdx}, ${idx})"
    onmousedown="startLongPress(event,this,'group','${subId}',${groupIdx},${idx})"
    ontouchstart="startLongPress(event,this,'group','${subId}',${groupIdx},${idx})"
    onmouseup="cancelLongPress()" ontouchend="cancelLongPress()"
    onmouseleave="cancelLongPress()" ontouchcancel="cancelLongPress()">
        <span class="card-highlight-frame" aria-hidden="true"></span>
        <img class="card-lock-mark" src="images/core/buttons/lock.webp" alt="잠금됨" draggable="false">
        ${renderCardImageFrame(card)}
        <div class="card-name"><span class="card-name-text">${card.name}</span></div>
      </div>
    `;
  });
  html += '</div>';
  page.innerHTML = html;
  page.prepend(titleCard);
  markFirstCardRow(page);
  setupCardRevealAnimations(page);
  area.appendChild(page);
   setGroupAddress(subId, groupIdx, true);
}

/* 그룹 카드 클릭 — info 패널 업데이트 */
function groupCardClick(subId, groupIdx, idx) {
  const grp = CARD_DATA[subId].groups[groupIdx];
  const card = grp.cards[idx];
  const globalIdx = getGroupCardGlobalIdx(groupIdx, idx);
  toggleCardInfo({ subId, idx: globalIdx, path: { type: 'group', groupIdx, cardIdx: idx }, name: card.name, icon: card.icon, img: card.img, desc: card.desc });
}

/* 그룹 카드 선택/해제 */
function groupCardDblClick(subId, groupIdx, idx) {
  const globalIdx = getGroupCardGlobalIdx(groupIdx, idx);
  if (!selectedCards[subId]) selectedCards[subId] = new Set();
  if (selectedCards[subId].has(globalIdx)) {
    if (isCardLocked(subId, globalIdx)) return;
    selectedCards[subId].delete(globalIdx);
    clearCardDetailSelection(subId, globalIdx);
  } else {
    selectCardWithDefaults(subId, globalIdx);
  }

  const page = document.getElementById('page-' + subId + '_' + CARD_DATA[subId].groups[groupIdx].id);
  if (page) {
    const cardEl = getGroupCardElement(subId, groupIdx, idx);
    if (cardEl) {
      cardEl.classList.remove('card-deal');
      cardEl.classList.toggle('selected', selectedCards[subId].has(globalIdx));
    }
  }

  const groupPageEl = document.getElementById('page-' + subId);
  if (groupPageEl) updateGroupBadges(subId);

  refreshCardInfo();

  renderSubnav(currentNav, false);
  const el = document.querySelector(`[data-sub-id="${subId}"]`);
  if (el) el.classList.add('active');
  updateNavBadges();
  refreshStatusIfOpen();
}


function updateGroupBadges(subId) {
  const data = CARD_DATA[subId];
  if (!data || !data.groups) return;
  data.groups.forEach((grp, gIdx) => {
    const btn = document.querySelector(`#page-${subId} .group-select-btn:nth-child(${gIdx + 1})`);
    if (!btn) return;

    let count = 0;
    if (grp.subgroups) {
      // 서브그룹 구조: globalIdx = (gIdx + 1) * 1000000 + sgIdx * 1000 + cIdx
      grp.subgroups.forEach((sg, sgIdx) => {
        sg.cards.forEach((card, cIdx) => {
          if (isSectionItem(card)) return;
          if (selectedCards[subId]?.has(getSubgroupCardGlobalIdx(gIdx, sgIdx, cIdx))) count++;
        });
      });
    } else if (grp.cards) {
      // 일반 그룹: globalIdx = gIdx * 1000 + cIdx
       grp.cards.forEach((card, cIdx) => {
        if (isSectionItem(card)) return;
        if (selectedCards[subId]?.has(getGroupCardGlobalIdx(gIdx, cIdx))) count++;
      });
    }

    let badge = btn.querySelector('.group-badge');
    if (count > 0) {
      if (!badge) {
        badge = document.createElement('div');
        badge.className = 'group-badge';
        btn.appendChild(badge);
      }
      badge.textContent = count;
    } else {
      if (badge) badge.remove();
    }
  });
}


function showCardPage(subId, animate = true, backgroundPrepared = false) {

  // type:'group' 인 경우 그룹 선택 화면을 열고 종료
  const navInfo2 = Object.values(NAV_DATA).find(n => n.subs.find(s => s.id === subId));
  const subCheck = navInfo2 ? navInfo2.subs.find(s => s.id === subId) : null;
  if (subCheck && subCheck.type === 'group') {
    return showGroupPage(subId, animate, backgroundPrepared);
  }

  const area = document.getElementById('center-area');
  if (!backgroundPrepared) return applyCreativeBackground({ navId: currentNav, stage: 'card', screenKey: `cards:${subId}` },
    () => showCardPage(subId, animate, true));
  closeCardInfo();

  // default 숨기기
  document.getElementById('page-default').classList.remove('active');

  // 기존 페이지 제거
  area.querySelectorAll('.center-page:not(#page-default)').forEach(p => p.remove());

  const page = document.createElement('div');
  page.className = 'center-page active';
  page.dataset.chromeView = 'cards';
  page.id = 'page-' + subId;

  const cards = CARD_DATA[subId] || [];
  const navInfo = Object.values(NAV_DATA).find(n => n.subs.find(s => s.id === subId));
  const subInfo = navInfo ? navInfo.subs.find(s => s.id === subId) : null;
  const label = subInfo ? subInfo.label : subId;

  let html = getCardGridOpenTag();

  if (!selectedCards[subId]) selectedCards[subId] = new Set();

  page.minimapCards = cards;
  page.minimapGroup = subInfo || { label };
  cards.forEach((card, rawIdx) => {
    if (card.type === 'section') {
      html += `</div><div class="card-section-header">${formatSectionHeaderLabel(card.label)}</div>${getCardGridOpenTag()}`;
      return;
    }
    const idx = rawIdx;       // ← 배열 원본 인덱스
    const sel = selectedCards[subId].has(idx) ? ' selected' : '';
    const locked = lockedCards[subId]?.has(idx) ? ' locked' : '';
    const deal = animate ? ' card-deal' : '';
    const delay = animate ? ` style="${getCardRevealDelayStyle()}"` : '';
   html += `
  <div class="data-card pressable${sel}${locked}${deal}"${delay}
    data-global-idx="${idx}"
    onclick="cardClick('${subId}', ${idx})"
    onmousedown="startLongPress(event,this,'card','${subId}',${idx})"
    ontouchstart="startLongPress(event,this,'card','${subId}',${idx})"
    onmouseup="cancelLongPress()"  ontouchend="cancelLongPress()"
    onmouseleave="cancelLongPress()" ontouchcancel="cancelLongPress()">
        <span class="card-highlight-frame" aria-hidden="true"></span>
        <img class="card-lock-mark" src="images/core/buttons/lock.webp" alt="잠금됨" draggable="false">
        ${renderCardImageFrame(card)}
        <div class="card-name"><span class="card-name-text">${card.name}</span></div>
      </div>
    `;
  });

  html += '</div>';
  page.innerHTML = html;
  markFirstCardRow(page);
  // card-deal 애니메이션 끝난 뒤 클래스 제거 → pressable 눌림효과 항상 작동
  setupCardRevealAnimations(page);
  area.appendChild(page);
}



/* ════════════════════════════════════════════════
════════════════════════════════════════════════ */
function cardClick(subId, idx) {
  const card = CARD_DATA[subId][idx];
  toggleCardInfo({ subId, idx, name: card.name, icon: card.icon, img: card.img, desc: card.desc });
}


let cardEdgeActions = null;
let cardEdgePositionFrame = 0;

function requestCardEdgePosition() {
  if (!focusedCard || cardEdgePositionFrame) return;
  cardEdgePositionFrame = requestAnimationFrame(() => {
    cardEdgePositionFrame = 0;
    positionCardEdgeActions();
  });
}

/* Read card geometry once; actions remain in the page's scrolling coordinates. */
function measureCardGeometry(card) {
  const page = card.closest('.center-page');
  let left = 0, top = 0;
  for (let node = card; node && node !== page; node = node.offsetParent) {
    left += node.offsetLeft;
    top += node.offsetTop;
  }
  const dock = document.getElementById('card-controls-dock');
  const pageRect = page.getBoundingClientRect();
  const grid = card.closest('.card-grid-section') || card.closest('.card-grid');
  const gridStyle = getComputedStyle(grid);
  const chunkStyle = getComputedStyle(card.closest('.card-grid'));
  const columns = Math.max((gridStyle.gridTemplateColumns.match(/[\d.]+px/g) || []).length,
    (chunkStyle.gridTemplateColumns.match(/[\d.]+px/g) || []).length);
  // Match the three-column layout's 12px side margins and 8px column gap.
  const threeColumnWidth = Math.round((grid.clientWidth + parseFloat(gridStyle.marginLeft)
    + parseFloat(gridStyle.marginRight) - 24 - 2 * 8) / 3);
  return { card, page, left, top, width: card.offsetWidth, height: card.offsetHeight,
    actionReferenceWidth: columns > 3 ? Math.max(card.offsetWidth, threeColumnWidth) : card.offsetWidth,
    cardRect: card.getBoundingClientRect(), pageRect,
    scrollTop: page.scrollTop, scrollLeft: page.scrollLeft,
    pageWidth: page.clientWidth, scrollWidth: page.scrollWidth,
    bottom: Math.min(pageRect.bottom, dock.hidden ? pageRect.bottom : dock.getBoundingClientRect().top - 4) };
}

function positionCardEdgeActions({ ensureVisible = false, geometry = null } = {}) {
  const card = getFocusedCardElement();
  const group = cardEdgeActions?.group;
  if (!card || !group) return;
  const g = geometry || measureCardGeometry(card);
  const width = g.actionReferenceWidth;
  const size = Math.min(110, (width - Math.min(6, width / 12)) / 2);
  // Keep at least one pixel between the scaled artwork as well as hit boxes.
  const gap = Math.max(1, (size - 6) * 1.1 - size + 1);
  const key = [card, g.left, g.top, g.width, g.height];
  const previous = cardEdgeActions.geometry;
  if (!previous || key.some((value, index) => value !== previous[index])) {
    if (group.parentElement !== g.page) g.page.appendChild(group);
    group.style.setProperty('--card-action-size', `${size}px`);
    group.style.gap = `${gap}px`;
    group.style.width = `${size * 2 + gap}px`;
    group.style.left = `${Math.max(0, Math.min(g.pageWidth - size * 2 - gap, g.left + (g.width - size * 2 - gap) / 2))}px`;
    group.style.top = `${g.top + g.height + 6}px`;
    cardEdgeActions.geometry = key;
  }
  if (ensureVisible) {
    const overflow = g.pageRect.top - g.scrollTop + g.top + g.height + 6 + size - g.bottom;
    if (overflow > 0) g.page.scrollTop = g.scrollTop + overflow;
  }
}

function setCardActionImage(button, source, fallback) {
  if (button.dataset.actionImage === source) return;
  button.dataset.actionImage = source;
  // Keep the current artwork until the new state is decoded; replacing it with
  // a loading/transparent img produces a flash while the button is moving.
  const image = new Image();
  image.className = 'card-action-icon image-ready';
  image.alt = '';
  image.setAttribute('aria-hidden', 'true');
  image.draggable = false;
  const commit = loaded => {
    if (button.dataset.actionImage !== source) return;
    button.classList.toggle('image-failed', !loaded);
    button.innerHTML = fallback;
    if (loaded) button.prepend(image);
  };
  image.addEventListener('load', () => {
    // Register readiness with the shared loader too, so retiring clones do not
    // fade the same already-decoded artwork a second time.
    IMAGE_LOADER.load(source).then(() => {
      if (image.decode) image.decode().then(() => commit(true), () => commit(true));
      else commit(true);
    });
  }, { once: true });
  image.addEventListener('error', () => commit(false), { once: true });
  image.src = source;
}

function updateCardEdgeActions({ immediate = false, deferPosition = false } = {}) {
  const cardEl = getFocusedCardElement();
  const active = Boolean(focusedCard && cardEl?.closest('[data-chrome-view="cards"]'));
  if (!cardEdgeActions && !active) return;
  if (!cardEdgeActions) {
    const screen = document.getElementById('screen-create');
    const group = document.createElement('div');
    group.className = 'card-edge-actions is-suspended';
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', '카드 잠금 및 선택');
    group.setAttribute('aria-hidden', 'true');
    screen.appendChild(group);
    const makeButton = (className, action) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `card-edge-button pressable ${className}`;
      button.addEventListener('click', event => { event.stopPropagation(); action(); });
      group.appendChild(button);
      return button;
    };
    cardEdgeActions = { group, retiring: new Map(),
      lock: makeButton('card-info-lock', toggleCurrentCardLock),
      select: makeButton('card-info-select', selectCurrentCard) };
    const area = document.getElementById('center-area');
    // Card/action image loads and transform transitions do not change layout.
    area.addEventListener('load', event => {
      if (event.target.closest?.('.page-title-card')) requestCardEdgePosition();
    }, true);
    window.addEventListener('resize', requestCardEdgePosition, { passive: true });
    document.fonts?.addEventListener('loadingdone', requestCardEdgePosition);
    const observer = new ResizeObserver(entries => {
      const previous = cardEdgeActions.geometry;
      const box = entries[0]?.borderBoxSize?.[0];
      if (!previous || !box || Math.abs(box.inlineSize - previous[3]) > 1
          || Math.abs(box.blockSize - previous[4]) > 1) requestCardEdgePosition();
    });
    cardEdgeActions.observer = observer;
    new MutationObserver(() => {
      if (!focusedCard || !getFocusedCardElement()) updateCardEdgeActions({ immediate: true });
    }).observe(area, { childList: true });
  }
  const selected = active && Boolean(selectedCards[focusedCard.subId]?.has(focusedCard.idx));
  const locked = active && isCardLocked(focusedCard.subId, focusedCard.idx);
  const { group, select, lock, observer } = cardEdgeActions;
  if (active && cardEdgeActions.card !== cardEl) {
    if (group.classList.contains('is-visible')) retireCardActions(group.cloneNode(true));
    group.classList.remove('is-visible');
    observer.disconnect();
    if (cardEl) observer.observe(cardEl);
    cardEdgeActions.card = cardEl;
  }
  select.disabled = Boolean(locked);
  select.setAttribute('aria-pressed', String(Boolean(selected)));
  select.setAttribute('aria-label', selected ? '선택 취소' : '선택');
  select.title = locked ? '잠금을 해제한 뒤 선택을 취소할 수 있습니다.' : '';
  setCardActionImage(select, `images/core/buttons/${selected ? 'close' : 'select'}.webp`, selected
    ? '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>'
    : '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 12 5 5L20 6"/></svg>');
  lock.disabled = !selected;
  lock.setAttribute('aria-pressed', String(Boolean(locked)));
  lock.setAttribute('aria-label', locked ? '잠금 해제' : '잠금');
  setCardActionImage(lock, `images/core/buttons/${locked ? 'lock-off' : 'lock-on2'}.webp`, `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="${locked ? 'M8 10V7a4 4 0 0 1 8 0' : 'M8 10V7a4 4 0 0 1 8 0v3'}"/><path d="M12 14v3"/></svg>`);
  if (active && !deferPosition) positionCardEdgeActions({ ensureVisible: true });
  // A deferred card switch must position the new row before testing reentry.
  if (!active || !deferPosition) setCardEdgeVisibility(group, active, immediate);
}

function retireCardActions(group) {
  // A cloned row must leave from the current presentation, even mid-entry.
  const source = cardEdgeActions.group;
  [...group.children].forEach((button, index) => {
    const style = getComputedStyle(source.children[index]);
    button.style.transform = style.transform;
    button.style.opacity = style.opacity;
  });
  const card = cardEdgeActions.card;
  cardEdgeActions.retiring.set(card, group);
  if (!group.parentElement) cardEdgeActions.group.parentElement.appendChild(group);
  group.inert = true;
  group.setAttribute('aria-hidden', 'true');
  group.style.pointerEvents = 'none';
  const animations = [...group.children].map(button => button.animate([
    { transform: button.style.transform },
    { transform: 'translateY(calc(-100% - 12px))' }
  ], { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 190, easing: 'ease-in', fill: 'forwards' }));
  Promise.allSettled(animations.map(animation => animation.finished)).then(() => {
    group.remove();
    if (cardEdgeActions.retiring.get(card) === group) cardEdgeActions.retiring.delete(card);
  });
}

function setCardEdgeVisibility(group, visible, immediate) {
  group.setAttribute('aria-hidden', String(!visible));
  group.inert = !visible;
  if (!visible) {
    if (!immediate && group.classList.contains('is-visible')) retireCardActions(group.cloneNode(true));
    if (immediate) {
      cardEdgeActions.retiring.forEach(row => row.remove());
      cardEdgeActions.retiring.clear();
    }
    cardEdgeActions.animations?.forEach(animation => animation.cancel());
    group.classList.remove('is-visible');
    group.classList.add('is-suspended');
    return;
  }
  if (group.classList.contains('is-visible')) return;
  // Reopening the same card reverses its current presentation instead of
  // drawing a second row over the one still retreating behind the card.
  const retiring = cardEdgeActions.retiring.get(cardEdgeActions.card);
  let entryStart = null;
  if (retiring?.parentElement === group.parentElement
      && retiring.style.left === group.style.left && retiring.style.top === group.style.top) {
    entryStart = [...retiring.children].map(button => {
      const style = getComputedStyle(button);
      return { transform: style.transform, opacity: style.opacity };
    });
    retiring.remove();
    cardEdgeActions.retiring.delete(cardEdgeActions.card);
  }
  group.classList.remove('is-suspended');
  group.classList.add('is-visible');
  cardEdgeActions.animations?.forEach(animation => animation.cancel());
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  cardEdgeActions.animations = [...group.children].map((button, index) => {
    return button.animate([
      entryStart?.[index] || { transform: 'translateY(calc(-100% - 12px))', opacity: 0 },
      { transform: 'translateY(5px)', opacity: 1, offset: .5 },
      { transform: 'translateY(-4px)', offset: .72 },
      { transform: 'translateY(2px)', offset: .88 },
      { transform: 'translateY(0)', opacity: 1 }
    ], { duration: 350, delay: button.classList.contains('card-info-select') ? 0 : 70,
      easing: 'ease-out', fill: 'backwards' });
  });
}

function closeCardInfo() {
  const panel = document.querySelector('.card-info-popover:not(.is-closing)');
  const cardEl = getFocusedCardElement();

  if (!panel || !cardEl) {
    panel?.remove();
    document.querySelectorAll('.data-card.card-info-active').forEach(card => card.classList.remove('card-info-active'));
    focusedCard = null;
    updateCardEdgeActions();
    return;
  }

  // 패널을 스크롤 페이지에서 분리해 고정 좌표에 둔다. 축소의 원점은 카드가
  // 아니라 패널에 붙은 마름모 꼬리의 중심으로 잡아 몸체가 꼬리 안으로 접히게 한다.
  const panelRect = panel.getBoundingClientRect();
  const isBelowCard = panel.classList.contains('is-below-card');
  const anchorX = Number.parseFloat(getComputedStyle(panel).getPropertyValue('--card-anchor-x'))
    || panelRect.width / 2;
  // ::before의 16px 마름모는 위/아래 경계에서 10px만큼 바깥에 놓인다.
  // 그 중심은 아래 꼬리에서는 height - 2px, 위 꼬리에서는 2px 지점이다.
  const tailCenterY = isBelowCard ? 2 : panelRect.height - 2;
  const screen = document.getElementById('screen-create');

  // 꼬리가 위에 달린 첫 행 패널도 닫히는 동안 방향을 그대로 유지한다.
  panel.classList.remove('is-positioned', 'is-body-pressing');
  panel.classList.add('is-closing');
  panel.style.left = `${panelRect.left}px`;
  panel.style.top = `${panelRect.top}px`;
  panel.style.width = `${panelRect.width}px`;
  panel.style.height = `${panelRect.height}px`;
  panel.style.setProperty('--card-tail-origin-x', `${anchorX}px`);
  panel.style.setProperty('--card-tail-origin-y', `${tailCenterY}px`);
  screen.appendChild(panel);

  cardEl.classList.remove('card-info-active');
  focusedCard = null;
  updateCardEdgeActions();

  let removed = false;
  const removePanel = () => {
    if (removed) return;
    removed = true;
    panel.remove();
  };
  panel.addEventListener('animationend', removePanel, { once: true });
  // background tabs can suppress animation events, so never leave a stale panel behind.
  setTimeout(removePanel, 300);
}

function getFocusedCardElement() {
  if (!focusedCard) return null;
  return document.querySelector(`.center-page.active .data-card[data-global-idx="${focusedCard.idx}"]`);
}

function positionCardInfo(panel, cardEl, geometry = null) {
  const page = cardEl.closest('.center-page');
  if (!page) return;

  const g = geometry || measureCardGeometry(cardEl);
  const { pageRect, cardRect } = g;
  const panelWidth = Math.min(440, g.pageWidth - 24);

  const centeredLeft = cardRect.left - pageRect.left + g.scrollLeft
    + (cardRect.width - panelWidth) / 2;
  const left = Math.max(12, Math.min(centeredLeft, g.scrollWidth - panelWidth - 12));
  const cardTop = cardRect.top - pageRect.top + g.scrollTop;
  const visibleTop = Math.max(0, g.scrollTop + page.clientTop);
  const spaceAbove = cardTop - visibleTop - 14;
  const belowTop = cardTop + cardRect.height + 10;
  const spaceBelow = g.bottom - pageRect.top + g.scrollTop - belowTop;
  let panelHeight = panel.offsetHeight;
  const below = panelHeight > spaceAbove && spaceBelow > spaceAbove;
  panel.classList.toggle('is-below-card', below);
  const available = Math.max(40, below ? spaceBelow : spaceAbove);
  if (panelHeight > available) {
    panel.style.minHeight = '0';
    const copy = panel.querySelector('.card-info-copy');
    copy.style.maxHeight = `${Math.max(10, available - 33)}px`;
    copy.style.overflowY = 'auto';
    panelHeight = panel.offsetHeight;
  }
  const top = below ? belowTop : cardTop - panelHeight - 10;
  panel.style.left = `${left}px`;
  panel.style.top = `${Math.max(4, top)}px`;
  panel.style.setProperty('--card-anchor-x', `${Math.max(18, Math.min(panelWidth - 18, cardRect.left - pageRect.left + g.scrollLeft + cardRect.width / 2 - left))}px`);
  panel.classList.add('is-positioned');
}

function renderCardInfo() {
  document.querySelectorAll('.card-info-popover:not(.is-closing)').forEach(panel => panel.remove());
  document.querySelectorAll('.data-card.card-info-active').forEach(card => card.classList.remove('card-info-active'));
  updateCardEdgeActions({ deferPosition: true });
  if (!focusedCard) return;

  const cardEl = getFocusedCardElement();
  const page = cardEl?.closest('.center-page');
  if (!cardEl || !page) {
    focusedCard = null;
    return;
  }

  cardEl.classList.add('card-info-active');
  const panel = document.createElement('section');
  panel.className = 'card-info-popover';
  // Resolve width with CSS before the shared geometry read.
  panel.style.width = 'min(440px, calc(100% - 24px))';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', `${focusedCard.name} 카드 정보`);
  panel.setAttribute('tabindex', '0');
  panel.innerHTML = `
    <div class="card-info-copy card-info-open-area">
      <h3 class="card-info-title">${escapeHtml(focusedCard.name)}</h3>
      <p class="card-info-desc">${escapeHtml(focusedCard.desc || '설명 없음')}</p>
    </div>
`;
  page.appendChild(panel);
  const openFocusedCardDetail = () => openDetailSheet('card', CARD_INFO_OPEN_SOUND);
  const isPanelAction = target => Boolean(target.closest('button'));
  panel.addEventListener('click', event => {
    if (!isPanelAction(event.target)) openFocusedCardDetail();
  });
  const releaseBodyPress = () => panel.classList.remove('is-body-pressing');
  panel.addEventListener('pointerdown', event => {
    if (!isPanelAction(event.target)) panel.classList.add('is-body-pressing');
  });
  panel.addEventListener('pointerup', releaseBodyPress);
  panel.addEventListener('pointercancel', releaseBodyPress);
  panel.addEventListener('pointerleave', releaseBodyPress);
  panel.addEventListener('keydown', event => {
    if (event.target !== panel || (event.key !== 'Enter' && event.key !== ' ')) return;
    event.preventDefault();
    openFocusedCardDetail();
  });
  const geometry = measureCardGeometry(cardEl);
  positionCardInfo(panel, cardEl, geometry);
  positionCardEdgeActions({ ensureVisible: true, geometry });
  setCardEdgeVisibility(cardEdgeActions.group, true, false);
}

function toggleCardInfo(card) {
  if (focusedCard?.subId === card.subId && focusedCard.idx === card.idx) {
    closeCardInfo();
    return;
  }
  focusedCard = card;
  renderCardInfo();
}

function refreshCardInfo() {
  if (focusedCard) renderCardInfo();
}

// 가장 깊은 현재 위치를 표시하고, 설명이 비어 있을 때만 상위 설명을 사용한다.
// 카드/focusedCard와 무관한 NAV → 카테고리 → 그룹 → 서브그룹 경로이다.
function getInfoPanelContext(includeTitleGroup = false) {
  const nav = NAV_DATA[currentNav];
  const sub = currentSubId ? getSubInfo(currentSubId) : null;
  const items = [nav, sub].filter(Boolean);
  const location = addressTrail[addressTrail.length - 1];
  // 랜덤/초기화가 카테고리 목록을 다시 그려도 이전 그룹 경로를 설명하지 않는다.
  const activePage = document.querySelector('#center-area .center-page.active[data-chrome-view]')
    || document.querySelector('#center-area .center-page.active');
  const isCategoryPage = sub && activePage?.id === `page-${sub.id}`;
  let group = null;
  // Group information now lives in its scrolling title; fixed chrome keeps the category context.
  const hasTitleCard = Boolean(activePage?.querySelector('.page-title-card'));
  if (sub && !isCategoryPage && (!hasTitleCard || includeTitleGroup) && location?.subId === currentSubId) {
    group = CARD_DATA[currentSubId]?.groups?.[location.groupIdx];
    if (group) items.push(group);
    if (location.type === 'subgroup') {
      const subgroup = group?.subgroups?.[location.sgIdx];
      if (subgroup) items.push(subgroup);
    }
  }
  const description = [...items].reverse().find(item => item.description?.trim())?.description || '';
  const detail = [...items].reverse().find(item => item.detail?.trim())?.detail || '';
  return { item: items[items.length - 1], group, description, detail };
}

function openLocationInfo(context) {
  configureDetailMainImage();
  const { item, description, detail } = context;
  if (!item) return;
  const image = item === NAV_DATA[currentNav] ? MAIN_CATEGORY_IMAGE[currentNav] : item.img;
  const icon = item.icon || MAIN_CATEGORY_INFO[currentNav]?.icon;
  document.getElementById('detail-icon').innerHTML = renderIcon(icon, image, 'detail-card-img');
  document.getElementById('detail-name').textContent = item.label;
  document.getElementById('detail-desc').textContent = description;
  configureDetailDescSelection();
  document.getElementById('detail-desc').classList.toggle('detail-static-desc', Boolean(context.isTitleCard));
  document.querySelector('.detail-sheet').dataset.cardKey = '';
  document.getElementById('detail-divider').style.display = detail ? '' : 'none';
  const body = document.getElementById('detail-body');
  body.replaceChildren();
  const content = document.createElement('div');
  content.className = 'location-info-detail';
  if (context.isGuide) content.classList.add('location-guide-detail');
  if (context.isTitleCard && detail?.trim()) content.classList.add('detail-idea-block');
  content.textContent = detail;
  if (!context.isTitleCard || detail?.trim()) body.appendChild(content);
  showDetailOverlay(context.isTitleCard ? 'detailItem' : 'touchNew1');
}

function selectCurrentCard() {
  if (!focusedCard) return;
  const wasSelected = Boolean(selectedCards[focusedCard.subId]?.has(focusedCard.idx));
  const data = CARD_DATA[focusedCard.subId];
  if (data && data.groups) {
    const path = focusedCard.path;
    if (path?.type === 'subgroup') {
      subgroupCardDblClick(focusedCard.subId, path.groupIdx, path.sgIdx, path.cardIdx);
    } else if (path?.type === 'group') {
      groupCardDblClick(focusedCard.subId, path.groupIdx, path.cardIdx);
    } else if (focusedCard.idx >= 1000000) {
      const groupIdx = Math.floor(focusedCard.idx / 1000000) - 1;
      const sgIdx    = Math.floor((focusedCard.idx % 1000000) / 1000);
      const cardIdx  = focusedCard.idx % 1000;
      subgroupCardDblClick(focusedCard.subId, groupIdx, sgIdx, cardIdx);
    } else {
      const groupIdx = Math.floor(focusedCard.idx / 1000);
      const cardIdx = focusedCard.idx % 1000;
      groupCardDblClick(focusedCard.subId, groupIdx, cardIdx);
    }
  } else {
    toggleCardSelect(focusedCard.subId, focusedCard.idx);
  }
  UI_SOUND.play(wasSelected ? 'cancel1' : 'select6');
}

function isCardLocked(subId, idx) {
  return Boolean(lockedCards[subId]?.has(idx));
}

function toggleCurrentCardLock() {
  if (focusedCard) toggleCardLock(focusedCard.subId, focusedCard.idx);
}

function toggleCardLock(subId, idx) {
  if (!selectedCards[subId]?.has(idx)) return;
  if (!lockedCards[subId]) lockedCards[subId] = new Set();
  if (lockedCards[subId].has(idx)) {
    lockedCards[subId].delete(idx);
    if (lockedCards[subId].size === 0) delete lockedCards[subId];
  } else {
    lockedCards[subId].add(idx);
  }

  _syncCardSelectedDOM(subId, idx);
  if (focusedCard?.subId === subId && focusedCard.idx === idx) refreshCardInfo();
  syncDetailDescSelection(subId, idx);
  // Synchronize the existing disabled presentation without changing any choices.
  document.querySelectorAll('#detail-body button[onclick]').forEach(button => {
    const action = button.getAttribute('onclick');
    if (action.includes(`toggleDetailCheck('${subId}', ${idx},`)
        || action.includes(`toggleSubImageCheck('${subId}', ${idx})`)) {
      button.disabled = isCardLocked(subId, idx);
    }
  });
  refreshStatusIfOpen();
}

function clearCardDetailSelection(subId, idx, { resetExclusions = false } = {}) {
  autoSelectedCardKeys.delete(`${subId}__${idx}`);
  const key = `${subId}__${idx}`;
  delete selectedDetails[key];
  delete selectedSubImages[key];
  // Selection and output exclusions have independent lifetimes.
  if (resetExclusions) {
    delete selectedDescs[key];
    delete excludedMainImages[key];
  }
  syncDetailDescSelection(subId, idx);
  document.querySelectorAll('#detail-body [onclick]').forEach(block => {
    if (block.getAttribute('onclick').includes(`('${subId}', ${idx},`) || block.getAttribute('onclick').includes(`('${subId}', ${idx})`)) {
      block.classList.remove('checked');
      block.setAttribute('aria-pressed', 'false');
    }
  });
}

function clearDeselectedDetails(subId, { resetExclusions = false } = {}) {
  const prefix = `${subId}__`;
  new Set([...Object.keys(selectedDetails), ...Object.keys(selectedSubImages), ...Object.keys(selectedDescs), ...Object.keys(excludedMainImages)])
    .forEach(key => {
      if (key.startsWith(prefix)) {
        const idx = Number(key.slice(prefix.length));
        if (!selectedCards[subId]?.has(idx)) clearCardDetailSelection(subId, idx, { resetExclusions });
      }
    });
}

function includeCardDefaults(subId, idx) {
  // Missing exclusion entries already mean included; selecting a card must not
  // overwrite the user's image or description preferences.
  syncDetailDescSelection(subId, idx);
}

function selectCardWithDefaults(subId, idx, automatic = false) {
  const key = `${subId}__${idx}`;
  if (!automatic) autoSelectedCardKeys.delete(key);
  else if (!selectedCards[subId]?.has(idx)) autoSelectedCardKeys.add(key);
  if (!selectedCards[subId]) selectedCards[subId] = new Set();
  if (selectedCards[subId].has(idx)) return;
  selectedCards[subId].add(idx);
  includeCardDefaults(subId, idx);
}

function toggleCardSelect(subId, idx) {
  if (!selectedCards[subId]) selectedCards[subId] = new Set();
  if (selectedCards[subId].has(idx)) {
    if (isCardLocked(subId, idx)) return;
    selectedCards[subId].delete(idx);
    clearCardDetailSelection(subId, idx);
  } else {
    selectCardWithDefaults(subId, idx);
  }

  _syncCardSelectedDOM(subId, idx);

  // 서브메뉴 배지 업데이트
  renderSubnav(currentNav, false);
  if (currentSubId) {
    const el = document.querySelector(`[data-sub-id="${currentSubId}"]`);
    if (el) el.classList.add('active');
  }

  // 설명창 선택 버튼 업데이트
  if (focusedCard && focusedCard.subId === subId && focusedCard.idx === idx) {
    refreshCardInfo();
  }
  refreshStatusIfOpen();
   updateNavBadges();  /* ← 여기 추가, 선택한 카드 총량 표시 추가*/
}


// Section markers occupy their own line; blank lines still delimit ideas.
// Legacy heading lines only affect presentation, never item text or indices.
function parseDetailSections(detail) {
  const chunks = String(detail || '')
    .replace(/\r\n?/g, '\n')
    .replace(/^[ \t]*(\[\[section:.+\]\]|\[\[\/section\]\])[ \t]*$/gm, '\n\n$1\n\n')
    .split(/\n{2,}/).map(item => item.trim()).filter(Boolean);
  const explicit = chunks.some(item => /^\[\[section:(.+)\]\]$/.test(item));
  const sections = [];
  let current = null;
  const start = title => {
    current = { title, items: [] };
    sections.push(current);
  };
  chunks.forEach(text => {
    const marker = text.match(/^\[\[section:(.+)\]\]$/);
    if (marker) { start(marker[1].trim()); return; }
    if (explicit && text === '[[/section]]') { current = null; return; }
    const heading = !explicit && text.match(/^【([^】]+)】[ \t]*\n([\s\S]+)$/);
    if (heading) start(heading[1].trim());
    if (!current) start('');
    current.items.push({ text, display: heading ? heading[2].trim() : text });
  });
  return sections.filter(section => section.items.length);
}

function parseDetailItems(detail) {
  return parseDetailSections(detail).flatMap(section => section.items.map(item => item.text));
}

function getDetailDisplayMode(card) {
  const mode = String(card?.detailLayout || card?.detailMode || '').toUpperCase();
  const hasRightColumn = Boolean(card?.detailB || card?.detailRight);
  return (mode === 'AB' || mode === 'A/B' || hasRightColumn) ? 'AB' : 'C';
}

function getCardDetailColumns(card) {
  const mode = getDetailDisplayMode(card);
  const column = (key, label, detail) => {
    const sections = parseDetailSections(detail);
    return { key, label, sections, items: sections.flatMap(section => section.items.map(item => item.text)) };
  };
  if (mode !== 'AB') return [column('c', 'C', card?.detail)];
  return [
    column('a', 'A', card?.detailA ?? card?.detailLeft ?? card?.detail ?? ''),
    column('b', 'B', card?.detailB ?? card?.detailRight ?? '')
  ];
}

function getCardDetailItems(card) {
  return getCardDetailColumns(card).flatMap(column => column.items);
}

function renderDetailIdeaBlock(subId, globalIdx, itemIdx, item, isChecked) {
  return `
    <button
      type="button"
      class="detail-idea-block pressable${isChecked ? ' checked' : ''}"
      ${isCardLocked(subId, globalIdx) ? 'disabled' : ''}
      onclick="toggleDetailCheck('${subId}', ${globalIdx}, ${itemIdx})"
      aria-pressed="${isChecked ? 'true' : 'false'}"
    >${escapeHtml(item)}</button>`;
}

function openDetailSheet(mode, openingSound = 'touchNew1', cardTarget = focusedCard) {
  document.querySelector('.detail-sheet').dataset.cardKey = mode === 'card' && cardTarget ? `${cardTarget.subId}__${cardTarget.idx}` : '';
  configureDetailMainImage();
  if (mode === 'card' && !cardTarget) return;
  if (mode === 'category' && !currentSubId) return;

  const iconEl   = document.getElementById('detail-icon');
  const nameEl   = document.getElementById('detail-name');
  const descEl   = document.getElementById('detail-desc');
  const divEl    = document.getElementById('detail-divider');
  const bodyEl   = document.getElementById('detail-body');

  if (mode === 'card' && cardTarget) {
    // 카드 데이터 꺼내기
    const card = getCardByGlobalIdx(cardTarget.subId, cardTarget.idx);
    // 아이콘 / 이미지 렌더링
    if (cardTarget.img) {
      iconEl.innerHTML = `<img class="detail-card-img" src="${cardTarget.img}" alt="${cardTarget.name}">`;
    } else {
      iconEl.innerHTML = `<div style="font-size:2.4rem;text-align:center;">${cardTarget.icon || '✦'}</div>`;
    }
    nameEl.textContent = cardTarget.name;
    descEl.textContent = card?.desc || '';
    configureDetailDescSelection(cardTarget.subId, cardTarget.idx);
    configureDetailMainImage(cardTarget.subId, cardTarget.idx);

    // 세부정보(detail) 파싱 및 선택 블록 렌더
    const detailKey = `${cardTarget.subId}__${cardTarget.idx}`;
    const detailColumns = getCardDetailColumns(card);
    const hasDetailItems = detailColumns.some(column => column.items.length > 0);
    const hasSubImage = Boolean(card?.subImg);

    if (hasDetailItems || hasSubImage) {
      divEl.style.display = '';
      const checkedSet = selectedDetails[detailKey] || new Set();

      let bodyHtml = '';
      let globalItemIdx = 0;
      const renderColumn = column => column.sections.map(section => {
        const itemsHtml = section.items.map(item => {
          const itemIdx = globalItemIdx++;
          return renderDetailIdeaBlock(cardTarget.subId, cardTarget.idx, itemIdx, item.display, checkedSet.has(itemIdx));
        }).join('');
        if (!section.title) return `<div class="detail-section-items">${itemsHtml}</div>`;
        return `<section class="detail-section">
          <h3 class="detail-section-title">${escapeHtml(section.title)}</h3>
          <div class="detail-section-items">${itemsHtml}</div>
        </section>`;
      }).join('');

      if (hasDetailItems) {
        if (getDetailDisplayMode(card) === 'AB') {
          const columnHtml = detailColumns.map(column =>
            `<div class="detail-column detail-column-${column.key}" aria-label="${column.label} 열">${renderColumn(column)}</div>`
          ).join('');
          bodyHtml += `<div class="detail-columns detail-columns-ab">${columnHtml}</div>`;
        } else {
          bodyHtml += `<div class="detail-column detail-column-c">${renderColumn(detailColumns[0])}</div>`;
        }
      }

      if (hasSubImage) {
        const subImageChecked = !!selectedSubImages[detailKey];
        bodyHtml += `
          <button
            type="button"
            class="detail-sub-image-row pressable${subImageChecked ? ' checked' : ''}"
            ${isCardLocked(cardTarget.subId, cardTarget.idx) ? 'disabled' : ''}
            onclick="toggleSubImageCheck('${cardTarget.subId}', ${cardTarget.idx})"
            aria-pressed="${subImageChecked ? 'true' : 'false'}"
          >
            <span class="detail-image-selection-frame">
            <img
              class="detail-sub-img"
              src="${card.subImg}"
              alt="${cardTarget.name} 서브 이미지"
              draggable="false"
            >
            </span>
          </button>`;
      }
      bodyEl.innerHTML = bodyHtml;
    } else {
divEl.style.display = 'none';
      bodyEl.innerHTML = '';
    }

  } else if (mode === 'category') {
    configureDetailDescSelection();
    const navInfo = Object.values(NAV_DATA).find(n => n.subs.find(s => s.id === currentSubId));
    const sub = navInfo ? navInfo.subs.find(s => s.id === currentSubId) : null;
    iconEl.innerHTML   = sub ? renderIcon(sub.icon, sub.img, 'detail-card-img') : '✦';
    nameEl.textContent = sub ? sub.label : currentSubId;
    descEl.textContent = getSubDescription(currentSubId);
    divEl.style.display = 'none';
    bodyEl.textContent  = '';
  }

  showDetailOverlay(openingSound);
}

function syncDetailCardState(subId, idx) {
  const sheet = document.querySelector('.detail-sheet');
  if (sheet.dataset.cardKey !== `${subId}__${idx}`) return;
  const locked = isCardLocked(subId, idx);
  const selected = Boolean(selectedCards[subId]?.has(idx));
  sheet.classList.toggle('card-locked', locked);
  sheet.classList.toggle('card-selected', selected);
  const button = sheet.querySelector('.detail-state-action');
  button.hidden = button.disabled = !selected;
  button.setAttribute('aria-label', locked ? '카드 잠금 해제' : '카드 선택 해제');
}

function activateDetailStateAction(event) {
  event.stopPropagation();
  const sheet = event.currentTarget.closest('.detail-sheet');
  const key = sheet.dataset.cardKey;
  if (!key) return;
  const [subId, rawIdx] = key.split('__');
  const idx = Number(rawIdx);
  if (!selectedCards[subId]?.has(idx)) return;
  if (isCardLocked(subId, idx)) {
    toggleCardLock(subId, idx);
  } else {
    const hadFocus = document.activeElement === event.currentTarget;
    toggleCardSelect(subId, idx);
    if (hadFocus) sheet.querySelector('.detail-close').focus({ preventScroll: true });
  }
}

function showDetailOverlay(openingSound = 'touchNew1') {
  const sheet = document.querySelector('.detail-sheet');
  const key = sheet.dataset.cardKey;
  sheet.classList.toggle('detail-modern', Boolean(key) || document.getElementById('detail-desc').classList.contains('detail-static-desc'));
  sheet.classList.remove('card-locked', 'card-selected');
  const stateAction = sheet.querySelector('.detail-state-action');
  stateAction.hidden = stateAction.disabled = true;
  if (key) { const [subId, idx] = key.split('__'); syncDetailCardState(subId, Number(idx)); }
  const content = document.getElementById('detail-content');
  const behavior = content.style.scrollBehavior;
  content.style.scrollBehavior = 'auto';
  content.scrollTop = 0;
  content.style.scrollBehavior = behavior;
  if (!document.getElementById('detail-overlay').classList.contains('active')) UI_SOUND.play(openingSound);
  document.getElementById('detail-overlay').classList.add('active');
  attachSwipeToClose(
    document.querySelector('.detail-overlay .popup-swipe-frame'),
    (silent = false) => closeDetailSheet(null, silent),
    { lockDirection: true, suppressSwipeClick: true, nativeVerticalScroll: true }
  );
}

function syncDetailMainImageSelection(subId, idx) {
  const element = document.getElementById('detail-icon');
  if (element.dataset.mainImageKey !== `${subId}__${idx}`) return;
  const included = !excludedMainImages[`${subId}__${idx}`];
  const locked = isCardLocked(subId, idx);
  element.classList.toggle('checked', included);
  element.setAttribute('aria-pressed', String(included));
  element.setAttribute('aria-disabled', String(locked));
  element.tabIndex = locked ? -1 : 0;
}

function configureDetailMainImage(subId = null, idx = null) {
  const element = document.getElementById('detail-icon');
  element.onclick = null;
  element.onkeydown = null;
  delete element.dataset.mainImageKey;
  element.classList.remove('main-image-selectable', 'checked', 'pressable');
  ['role', 'aria-pressed', 'aria-disabled', 'tabindex', 'aria-label'].forEach(name => element.removeAttribute(name));
  if (!subId || !getCardByGlobalIdx(subId, idx)?.img) return;
  const image = element.querySelector('.detail-card-img');
  if (image && !image.parentElement.classList.contains('detail-image-selection-frame')) {
    const frame = document.createElement('span');
    frame.className = 'detail-image-selection-frame';
    image.replaceWith(frame);
    frame.appendChild(image);
  }
  element.dataset.mainImageKey = `${subId}__${idx}`;
  element.classList.add('main-image-selectable', 'pressable');
  element.setAttribute('role', 'button');
  element.setAttribute('aria-label', '아이디어 통합창에 메인 이미지 포함');
  element.onclick = () => toggleMainImageCheck(subId, idx);
  element.onkeydown = event => {
    if (!['Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (!event.repeat) toggleMainImageCheck(subId, idx);
  };
  syncDetailMainImageSelection(subId, idx);
}

function toggleMainImageCheck(subId, idx) {
  if (isCardLocked(subId, idx) || !getCardByGlobalIdx(subId, idx)?.img) return;
  const key = `${subId}__${idx}`;
  if (excludedMainImages[key]) delete excludedMainImages[key];
  else excludedMainImages[key] = true;
  syncDetailMainImageSelection(subId, idx);
  _syncCardSelectedDOM(subId, idx);
  refreshStatusIfOpen();
}

function syncDetailDescSelection(subId, idx) {
  syncDetailCardState(subId, idx);
  syncDetailMainImageSelection(subId, idx);
  const element = document.getElementById('detail-desc');
  const key = `${subId}__${idx}`;
  if (element.dataset.descKey !== key) return;
  const locked = isCardLocked(subId, idx);
  const included = selectedDescs[key] !== false;
  element.classList.toggle('checked', included);
  element.parentElement.classList.toggle('desc-excluded', !included);
  element.setAttribute('aria-pressed', String(included));
  element.setAttribute('aria-disabled', String(locked));
  element.tabIndex = locked ? -1 : 0;
}

function configureDetailDescSelection(subId = null, idx = null) {
  const element = document.getElementById('detail-desc');
  element.onclick = null;
  element.onkeydown = null;
  delete element.dataset.descKey;
  element.parentElement.classList.remove('desc-excluded');
  element.classList.remove('card-desc-selectable', 'checked', 'pressable', 'detail-static-desc');
  ['role', 'aria-pressed', 'aria-disabled', 'tabindex'].forEach(name => element.removeAttribute(name));
  if (subId === null || !getCardByGlobalIdx(subId, idx)?.desc) return;
  element.dataset.descKey = `${subId}__${idx}`;
  element.classList.add('card-desc-selectable', 'pressable');
  element.setAttribute('role', 'button');
  element.onclick = () => toggleDescCheck(subId, idx);
  element.onkeydown = event => {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    if (!event.repeat) toggleDescCheck(subId, idx);
  };
  syncDetailDescSelection(subId, idx);
}

function toggleDescCheck(subId, idx) {
  if (isCardLocked(subId, idx) || !getCardByGlobalIdx(subId, idx)?.desc) return;
  const key = `${subId}__${idx}`;
  selectedDescs[key] = selectedDescs[key] === false;
  syncDetailDescSelection(subId, idx);
  _syncCardSelectedDOM(subId, idx);
  refreshStatusIfOpen();
}

function toggleDetailCheck(subId, globalIdx, lineIdx) {
  if (isCardLocked(subId, globalIdx)) return;
  const detailKey = `${subId}__${globalIdx}`;

  // selectedDetails 초기화
  if (!selectedDetails[detailKey]) selectedDetails[detailKey] = new Set();
  const set = selectedDetails[detailKey];

  if (set.has(lineIdx)) {
    set.delete(lineIdx);
  } else {
    set.add(lineIdx);
    // 카드도 자동 선택 상태로
    if (!selectedCards[subId]) selectedCards[subId] = new Set();
    selectCardWithDefaults(subId, globalIdx, true);
    renderSubnav(currentNav, false);
    const el = document.querySelector(`[data-sub-id="${subId}"]`);
    if (el) el.classList.add('active');
    updateNavBadges();
  }

 // 선택 블록 UI 토글
  const block = document.querySelector(
    `.detail-idea-block[onclick*="toggleDetailCheck('${subId}', ${globalIdx}, ${lineIdx})"]`
  );
  if (block) {
    const isChecked = set.has(lineIdx);
    block.classList.toggle('checked', isChecked);
    block.setAttribute('aria-pressed', isChecked ? 'true' : 'false');
  }

  // 세부정보가 하나도 없으면 selectedDetails 키 삭제
  if (set.size === 0) delete selectedDetails[detailKey];

  reconcileAutoSelectedCard(subId, globalIdx);
  _syncCardSelectedDOM(subId, globalIdx);

  // 아이디어 통합 창 갱신
  refreshStatusIfOpen();
}


function toggleSubImageCheck(subId, globalIdx) {
  if (isCardLocked(subId, globalIdx)) return;
  const detailKey = `${subId}__${globalIdx}`;

  if (selectedSubImages[detailKey]) {
    delete selectedSubImages[detailKey];
  } else {
    selectedSubImages[detailKey] = true;
    if (!selectedCards[subId]) selectedCards[subId] = new Set();
    selectCardWithDefaults(subId, globalIdx, true);
    renderSubnav(currentNav, false);
    const el = document.querySelector(`[data-sub-id="${subId}"]`);
    if (el) el.classList.add('active');
    updateNavBadges();
  }

  document
    .querySelectorAll(`.detail-sub-image-row[onclick*="toggleSubImageCheck('${subId}', ${globalIdx})"]`)
    .forEach(block => {
      const isChecked = !!selectedSubImages[detailKey];
      block.classList.toggle('checked', isChecked);
      block.setAttribute('aria-pressed', isChecked ? 'true' : 'false');
    });

  reconcileAutoSelectedCard(subId, globalIdx);
  _syncCardSelectedDOM(subId, globalIdx);
  refreshStatusIfOpen();
}

function reconcileAutoSelectedCard(subId, idx) {
  const key = `${subId}__${idx}`;
  if (!autoSelectedCardKeys.has(key) || selectedDetails[key]?.size || selectedSubImages[key] || isCardLocked(subId, idx)) return;
  selectedCards[subId]?.delete(idx);
  clearCardDetailSelection(subId, idx);
  renderSubnav(currentNav, false);
  document.querySelector(`[data-sub-id="${subId}"]`)?.classList.add('active');
  updateNavBadges();
}

function _syncCardSelectedDOM(subId, globalIdx) {
  if (CARD_DATA[subId]?.groups) {
    updateGroupBadges(subId);
    if (globalIdx >= 1000000) updateSubgroupBadges(subId, Math.floor(globalIdx / 1000000) - 1);
  }
  syncDetailMainImageSelection(subId, globalIdx);
  syncDetailCardState(subId, globalIdx);
  const cardEl = currentSubId === subId
    ? document.querySelector(`.center-page.active .data-card[data-global-idx="${globalIdx}"]`)
    : null;
  if (cardEl) {
    cardEl.classList.remove('card-deal');
    cardEl.classList.toggle('selected', Boolean(selectedCards[subId]?.has(globalIdx)));
    cardEl.classList.toggle('locked', isCardLocked(subId, globalIdx));
  }
   
  if (focusedCard && focusedCard.subId === subId && focusedCard.idx === globalIdx) {
    // Sync existing controls without moving the row or replaying its animation.
    updateCardEdgeActions({ deferPosition: true });
  }
}

function closeDetailSheet(e, silent = false) {
  if (e && e.target !== document.getElementById('detail-overlay')) return;
  if (!silent && document.getElementById('detail-overlay').classList.contains('active')) {
    if (e) playRandomSound(['softPage3', 'softPage1']);
    else playDetailCloseSound();
  }
  document.getElementById('detail-overlay').classList.remove('active');
  restoreStatusAfterDetail();
  if (creativeHudDetailTrigger) {
    const trigger = creativeHudDetailTrigger;
    creativeHudDetailTrigger = null;
    const fallback = document.getElementById('creative-hud-toggle');
    (trigger.disabled || trigger.closest('[inert]') ? fallback : trigger).focus({ preventScroll: true });
  }
}


/* ════════════════════════════════════════════════
   상태 오버레이
════════════════════════════════════════════════ */
const statusBody = document.getElementById('status-body');
const statusOverlay = document.getElementById('status-overlay');
const detailOverlay = document.getElementById('detail-overlay');
const detailSheet = detailOverlay.querySelector('.detail-sheet');
let statusDetailOrigin = null;

function openStatusCardDetail(chip) {
  if (!chip || !statusOverlay.classList.contains('active') || statusOverlay.inert) return;
  const subId = chip.dataset.statusCardSub;
  const idx = Number(chip.dataset.statusCardIndex);
  const card = getCardByGlobalIdx(subId, idx);
  if (!card) return;

  statusDetailOrigin = { subId, idx, scrollTop: statusBody.scrollTop, chip };
  statusOverlay.inert = true;
  detailOverlay.classList.add('above-status');
  detailSheet.setAttribute('role', 'dialog');
  detailSheet.setAttribute('aria-modal', 'true');
  detailSheet.setAttribute('aria-labelledby', 'detail-name');
  openDetailSheet('card', 'softTouch1', { ...card, subId, idx });
  detailSheet.querySelector('.detail-close').focus({ preventScroll: true });
}

function restoreStatusAfterDetail() {
  if (!statusDetailOrigin) return;
  const { subId, idx, scrollTop, chip } = statusDetailOrigin;
  statusDetailOrigin = null;
  detailOverlay.classList.remove('above-status');
  for (const attribute of ['role', 'aria-modal', 'aria-labelledby']) detailSheet.removeAttribute(attribute);
  statusOverlay.inert = false;
  statusBody.scrollTo({ top: scrollTop, behavior: 'instant' });
  const target = chip.isConnected ? chip
    : statusBody.querySelector(`[data-status-card-sub="${CSS.escape(subId)}"][data-status-card-index="${idx}"]`);
  (target || statusOverlay.querySelector('.status-close')).focus({ preventScroll: true });
}

// Keep native scrolling and inertia. A cancelled pointer or a moved contact
// cannot open a card through the click synthesized at the end of a gesture.
let statusCardPointer = null;
statusBody.addEventListener('pointerdown', event => {
  if (!event.isPrimary) {
    cancelStatusCardPress();
    return;
  }
  event.target.closest('.status-chip')?.classList.remove('status-pan-cancelled');
  statusCardPointer = {
    id: event.pointerId, x: event.clientX, y: event.clientY,
    scrollTop: statusBody.scrollTop, moved: false, chip: event.target.closest('.status-chip')
  };
}, { passive: true });
function cancelStatusCardPress() {
  if (!statusCardPointer) return;
  statusCardPointer.moved = true;
  statusCardPointer.chip?.classList.remove('is-pressing');
  statusCardPointer.chip?.classList.add('status-pan-cancelled');
}
function trackStatusCardPointer(event) {
  if (statusCardPointer?.id !== event.pointerId) return;
  if (event.type === 'pointercancel'
      || Math.hypot(event.clientX - statusCardPointer.x, event.clientY - statusCardPointer.y) > 8) {
    cancelStatusCardPress();
  }
}
for (const type of ['pointermove', 'pointerup', 'pointercancel']) {
  statusBody.addEventListener(type, trackStatusCardPointer, { passive: true });
}
statusBody.addEventListener('click', event => {
  const pointer = statusCardPointer;
  statusCardPointer = null;
  if (event.detail && pointer && (pointer.moved || Math.abs(statusBody.scrollTop - pointer.scrollTop) > 2)) return;
  openStatusCardDetail(event.target.closest('[data-status-card-index]'));
});
statusBody.addEventListener('keydown', event => {
  if (!event.target.matches('[data-status-card-index]') || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  if (!event.repeat) openStatusCardDetail(event.target);
});
detailOverlay.addEventListener('keydown', event => {
  if (!statusDetailOrigin && !creativeHudDetailTrigger) return;
  if (event.key === 'Escape') {
    event.preventDefault();
    closeDetailSheet();
  } else if (event.key === 'Tab') {
    const focusable = Array.from(detailSheet.querySelectorAll('button:not(:disabled), [tabindex="0"]'));
    const edge = event.shiftKey ? focusable[0] : focusable[focusable.length - 1];
    if (document.activeElement === edge) {
      event.preventDefault();
      (event.shiftKey ? focusable[focusable.length - 1] : focusable[0]).focus();
    }
  }
});

function openStatusOverlay() {
  setBottomNavState('idea');
  renderStatusContent();
  const body = document.getElementById('status-body');
  const behavior = body.style.scrollBehavior;
  body.style.scrollBehavior = 'auto';
  body.scrollTop = 0;
  body.style.scrollBehavior = behavior;
  if (!document.getElementById('status-overlay').classList.contains('active')) UI_SOUND.play('touch2');
  document.getElementById('status-overlay').classList.add('active');
  attachSwipeToClose(
    document.querySelector('.status-overlay .popup-swipe-frame'),
     (silent = false) => closeStatusOverlay(null, silent)
  );
}

function closeStatusOverlay(e, silent = false) {
  if (statusDetailOrigin || (e && e.target !== statusOverlay)) return;
  if (!silent && document.getElementById('status-overlay').classList.contains('active')) {
    if (e) playRandomSound(['softPage3', 'softPage1']);
    else playPaperSound();
  }
  document.getElementById('status-overlay').classList.remove('active');
    setBottomNavState(currentNav);
}

// Resolve selected indices through the same sections used by the detail sheet.
// Group order follows the first selected idea; order within each group stays intact.
function renderStatusDetailIdeas(card, checkedLines) {
  if (!checkedLines?.size) return '';
  const entries = getCardDetailColumns(card).flatMap(column =>
    column.sections.flatMap((section, sectionIdx) => section.items.map(item => ({
      key: `${column.key}:${sectionIdx}`, title: section.title, text: item.display
    })))
  );
  const groups = new Map();
  checkedLines.forEach(itemIdx => {
    const entry = entries[itemIdx];
    if (!entry) return;
    if (!groups.has(entry.key)) groups.set(entry.key, { title: entry.title, items: [] });
    groups.get(entry.key).items.push(entry.text);
  });
  if (!groups.size) return '';
  return `<div class="status-chip-details">${Array.from(groups.values()).map(group =>
    `<section class="status-idea-section">
      ${group.title ? `<h4 class="status-idea-section-title">${escapeHtml(group.title)}</h4>` : ''}
      <div class="status-idea-plates">${group.items.map(item =>
        `<span class="status-chip-detail-line">${escapeHtml(item)}</span>`
      ).join('')}</div>
    </section>`
  ).join('')}</div>`;
}

function renderStatusContent() {
  const body = document.getElementById('status-body');

  // 제목 변경
  const titleEl = document.getElementById('status-title');
  if (titleEl) titleEl.textContent = '선택된 아이디어';

  // 각 nav 섹션 렌더링 헬퍼
  function renderSection(navKey) {
    const nav = NAV_DATA[navKey];
    if (!nav) return '';
    let itemsHtml = '';
    let hasAny = false;

    nav.subs.forEach(sub => {
      const set = selectedCards[sub.id];
      if (!set || set.size === 0) return;
      hasAny = true;
      itemsHtml += `<div class="status-sub"><div class="status-sub-label">${sub.label}</div><div class="status-chips">`;

      set.forEach(globalIdx => {
       const card = getCardByGlobalIdx(sub.id, globalIdx);
        if (card) {
          // 선택된 세부정보 줄 수집
          const detailKey = `${sub.id}__${globalIdx}`;
          const checkedLines = selectedDetails[detailKey];
          const detailHtml = renderStatusDetailIdeas(card, checkedLines);
          const chipImgHtml = card.img && !excludedMainImages[detailKey]
            ? `<img class="status-chip-img" src="${card.img}" alt="" draggable="false">`
            : '';
                  const subImageHtml = card.subImg && selectedSubImages[detailKey]
            ? `<img class="status-chip-sub-img" src="${card.subImg}" alt="" draggable="false">`
            : '';
          const metaHtml = renderStatusCategoryMeta(sub.id, globalIdx);
          const chipDescHtml = card.desc && selectedDescs[detailKey] !== false
            ? `<span class="status-chip-desc">${card.desc}</span>`
            : '';
          const extraHtml = (detailHtml || subImageHtml)
            ? `<div class="status-chip-extra">${detailHtml}${subImageHtml}</div>`
            : '';
          itemsHtml += `<div class="status-chip-wrap">
            <div class="status-chip pressable" role="button" tabindex="0" aria-haspopup="dialog"
                 aria-label="${escapeHtml(card.name)} 상세 정보" data-status-card-sub="${escapeHtml(sub.id)}" data-status-card-index="${globalIdx}">
              ${metaHtml}
              ${chipImgHtml}
              <div class="status-chip-text">
                <span class="status-chip-name">${formatLabel(card.name, card.icon)}</span>
                ${chipDescHtml}
              </div>
               ${extraHtml}
            </div>
          </div>`;
        }
      });

      itemsHtml += '</div></div>';
    });

    const content = hasAny ? itemsHtml : '<div class="status-empty">  </div>';  /* 선택 없음 */
    const navImage = MAIN_CATEGORY_IMAGE[navKey];
    const navIcon = navImage
      ? `<img class="status-nav-icon" src="${escapeHtml(navImage)}" alt="" aria-hidden="true" draggable="false">`
      : `<span aria-hidden="true">${escapeHtml(MAIN_CATEGORY_INFO[navKey]?.icon || '')}</span>`;
    return `<div class="status-section"><div class="status-section-title">${navIcon}<span>${escapeHtml(nav.label)}</span></div>${content}</div>`;
  }

  // 2컬럼: 왼쪽 = 캐릭터 + 세계관 / 오른쪽 = 스토리 + 나침반
  body.innerHTML = `
    <div class="status-two-col">
      <div class="status-col status-col-left">
        ${renderSection('character')}
        ${renderSection('world')}
      </div>
      <div class="status-col status-col-right">
        ${renderSection('narrative2')}
        ${renderSection('compass')}
      </div>
    </div>
  `;
}

async function shareStatus() {
  const format = await showAppDialog('선택된 아이디어를 어떻게 저장할까요?', [
    { label: '이미지로 저장', className: 'app-dialog-btn-confirm', value: 'png' },
    { label: 'PDF로 저장', className: 'app-dialog-btn-confirm', value: 'pdf' },
    { label: '취소', className: 'app-dialog-btn-cancel', value: false }
  ]);
  if (format === 'png') exportStatusAsPng();
  if (format === 'pdf') exportStatusAsPdf();
}

function statusExportFilename(extension) {
  const now = new Date();
  const date = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
  return `아이디어통합_${date}.${extension}`;
}

function createStatusExportClone() {
  const source = document.querySelector('.status-panel');
  const clone = source.cloneNode(true);
  clone.removeAttribute('style');
  clone.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
  clone.querySelectorAll('[data-status-card-index]').forEach(chip => {
    chip.classList.remove('pressable', 'is-pressing', 'status-pan-cancelled');
    for (const attribute of ['role', 'tabindex', 'aria-haspopup', 'aria-label', 'data-status-card-sub', 'data-status-card-index']) {
      chip.removeAttribute(attribute);
    }
  });
  clone.classList.add('status-export-panel');
  clone.style.width = `${source.getBoundingClientRect().width}px`;
  clone.style.height = 'auto';
  clone.style.maxHeight = 'none';
  clone.style.opacity = '1';
  clone.style.transform = 'none';
  clone.style.overflow = 'visible';
  const body = clone.querySelector('.status-body');
  body.style.height = 'auto';
  body.style.overflow = 'visible';
  body.style.flex = 'none';
  return clone;
}

function createStatusPngBoard() {
  const board = createStatusExportClone();
  board.classList.add('status-png-board');
  board.style.removeProperty('width');
  board.querySelector('.status-header-actions')?.remove();

  const layout = board.querySelector('.status-two-col');
  const stacks = Array.from(layout.children);
  const sections = [];
  for (const stack of stacks) {
    for (const section of Array.from(stack.children)) {
      const cards = Array.from(section.querySelectorAll('.status-chip-wrap'));
      if (!cards.length) {
        section.remove();
        continue;
      }
      section.querySelectorAll('.status-sub').forEach(sub => sub.remove());
      const grid = document.createElement('div');
      grid.className = 'status-png-cards';
      grid.append(...cards);
      section.appendChild(grid);
      sections.push({ section, grid, cards });
    }
  }
  // Keep established quadrants when both sides have content. Two sections on
  // the same side can sit next to each other when the other side is empty.
  if (sections.length === 2 && stacks.some(stack => !stack.childElementCount)) {
    const [first, second] = sections;
    stacks[0].appendChild(first.section);
    stacks[1].appendChild(second.section);
  }
  stacks.filter(stack => !stack.childElementCount).forEach(stack => stack.remove());
  return { board, sections };
}

async function waitForStatusPngAssets(board) {
  await Promise.all(Array.from(board.querySelectorAll('img'), async img => {
    try {
      await img.decode();
    } catch (_) {
      // A missing source should leave no broken icon or empty image frame.
      img.remove();
    }
  }));
  // Resolve the fonts requested by the board, including its section headings.
  board.getBoundingClientRect();
  await document.fonts?.ready;
}

function arrangeStatusPngCards({ grid, cards }) {
  const bounds = cards.map(card => card.getBoundingClientRect());
  const gap = parseFloat(getComputedStyle(grid).rowGap);
  const totalHeight = bounds.reduce((total, card) => total + card.height + gap, 0);
  // Choose a compact section width based on actual content height, then
  // distribute tall and short cards without stretching their neighbors.
  const idealColumns = Math.round(Math.sqrt(totalHeight / (bounds[0].width + gap)));
  const count = Math.min(cards.length, 12, Math.max(2, idealColumns));
  grid.style.setProperty('--status-card-columns', count);
  const columns = Array.from({ length: count }, () => {
    const node = document.createElement('div');
    node.className = 'status-png-card-column';
    return { node, height: 0 };
  });
  cards.forEach((card, index) => {
    const shortest = columns.reduce((first, next) => next.height < first.height ? next : first);
    shortest.node.appendChild(card);
    shortest.height += bounds[index].height + gap;
  });
  grid.replaceChildren(...columns.map(column => column.node));
}

let statusPngRenderer;
function loadStatusPngRenderer() {
  if (!statusPngRenderer) {
    statusPngRenderer = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'js/vendor/html2canvas.min.js';
      script.onload = () => resolve(window.html2canvas);
      script.onerror = () => {
        script.remove();
        reject(new Error('이미지 출력 모듈을 불러오지 못했습니다.'));
      };
      document.head.appendChild(script);
    }).catch(error => {
      statusPngRenderer = null;
      throw error;
    });
  }
  return statusPngRenderer;
}

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => canvas.toBlob(
    blob => blob ? resolve(blob) : reject(new Error('PNG 이미지를 만들지 못했습니다.')),
    'image/png'
  ));
}

async function deliverExportFiles(files) {
  if (navigator.share && navigator.canShare) {
    const shareFiles = files.map(item => new File([item.blob], item.name, { type: item.blob.type }));
    if (navigator.canShare({ files: shareFiles })) {
      try {
        await navigator.share({ files: shareFiles, title: '선택된 아이디어' });
        return;
      } catch (error) {
        if (error.name === 'AbortError') return;
      }
    }
  }
  files.forEach((item, index) => setTimeout(() => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(item.blob);
    link.download = item.name;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }, index * 250));
}

async function exportStatusAsPng() {
  const button = document.querySelector('.status-share-btn');
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = '준비 중…';
  const stage = document.createElement('div');
  stage.className = 'status-export-stage';
  let canvas;
  try {
    const { board, sections } = createStatusPngBoard();
    if (!sections.length) {
      showAppNotice('저장할 아이디어를 먼저 선택해 주세요.');
      return;
    }
    stage.appendChild(board);
    document.body.appendChild(stage);
    const [render] = await Promise.all([loadStatusPngRenderer(), waitForStatusPngAssets(board)]);
    sections.forEach(arrangeStatusPngCards);

    const bounds = board.getBoundingClientRect();
    const width = Math.ceil(bounds.width);
    const height = Math.ceil(bounds.height);
    // Keep a single PNG. Bound both dimensions and backing-store memory on mobile.
    const scale = Math.min(2, 8192 / width, 8192 / height, Math.sqrt(12000000 / (width * height)));
    canvas = await render(board, {
      width,
      height,
      scale,
      backgroundColor: '#102439',
      logging: false,
      ignoreElements: node => node.parentNode === document.body && node !== stage
    });
    const blob = await canvasToBlob(canvas);
    canvas.width = 0;
    canvas.height = 0;
    canvas = null;
    stage.remove();
    const isAppleTouchDevice = /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    if (isAppleTouchDevice && navigator.share && navigator.canShare) {
      // Rendering consumes the original click's transient user activation.
      // A final tap gives Safari/PWA a fresh activation for the native share sheet.
      await showAppDialog('이미지가 준비되었습니다.', [
        { label: '공유 시트 열기', className: 'app-dialog-btn-single', value: true }
      ]);
    }
    await deliverExportFiles([{ blob, name: statusExportFilename('png') }]);
  } catch (error) {
    console.error(error);
    showAppNotice('이미지 저장에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  } finally {
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
    stage.remove();
    button.disabled = false;
    button.textContent = originalLabel;
  }
}

function exportStatusAsPdf() {
  const printRoot = document.createElement('div');
  printRoot.id = 'status-print-export';
  printRoot.appendChild(createStatusExportClone());
  printRoot.querySelector('.status-header-actions')?.remove();
  document.body.appendChild(printRoot);
  const previousTitle = document.title;
  document.title = statusExportFilename('pdf').replace(/\.pdf$/, '');
  document.body.classList.add('status-printing');
  const cleanup = () => {
    document.body.classList.remove('status-printing');
    printRoot.remove();
    document.title = previousTitle;
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  // Some iOS/PWA versions do not dispatch afterprint.
  setTimeout(() => {
    if (document.body.contains(printRoot) && !window.matchMedia('print').matches) cleanup();
  }, 60000);
}

/* ════════════════════════════════════════════════
   APP DIALOG (confirm / notice)
════════════════════════════════════════════════ */
let appDialogResolve = null;

function showAppDialog(msg, buttons) {
  return new Promise((resolve) => {
    appDialogResolve = resolve;
    const overlay = document.getElementById('app-dialog-overlay');
    const actions = document.getElementById('app-dialog-actions');
    document.getElementById('app-dialog-msg').textContent = msg;
    actions.innerHTML = '';
    buttons.forEach((b) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'app-dialog-btn pressable ' + b.className;
      btn.textContent = b.label;
      if (b.sound) btn.dataset.sound = b.sound;
      btn.onclick = () => closeAppDialog(b.value);
      actions.appendChild(btn);
    });
    overlay.classList.add('active');
  });
}

// Custom overlays use their real panel, not the full swipe frame, as the
// inside boundary. Native dialogs are handled by the same shared module.
for (const [id, selector, dismiss] of [
  ['app-dialog-overlay', '.app-dialog', () => closeAppDialog(false)],
  ['detail-overlay', '.detail-sheet', () => closeDetailSheet(null)],
  ['status-overlay', '.status-panel', () => closeStatusOverlay(null)]
]) {
  const overlay = document.getElementById(id);
  registerPopupOutside(overlay, overlay?.querySelector(selector), dismiss);
}

function closeAppDialog(value) {
  document.getElementById('app-dialog-overlay').classList.remove('active');
  if (appDialogResolve) {
    const r = appDialogResolve;
    appDialogResolve = null;
    r(value);
  }
}

function showAppNotice(msg) {
  return showAppDialog(msg, [
    { label: '확인', className: 'app-dialog-btn-single', value: true }
  ]);
}

function showAppConfirm(msg, confirmSound, destructiveLabel = null) {
  return showAppDialog(msg, [
    { label: '아니오', className: 'app-dialog-btn-cancel', value: false },
    { label: destructiveLabel || '예', className: destructiveLabel ? 'app-dialog-btn-danger' : 'app-dialog-btn-confirm', value: true, sound: confirmSound }
  ]);
}

function refreshStatusIfOpen() {
  if (!statusOverlay.classList.contains('active')) return;
  renderStatusContent();
  if (statusDetailOrigin) {
    statusBody.scrollTo({ top: statusDetailOrigin.scrollTop, behavior: 'instant' });
  }
}

/* ════════════════════════════════════════════════
   초기화
════════════════════════════════════════════════ */
async function partialReset() {
  const label = NAV_DATA[currentNav].label;
  const ok = await showAppConfirm(`${label} 탭의 선택을 모두 초기화하시겠습니까?`, undefined, '초기화');
  if (!ok) return;
  UI_SOUND.play('delete2');
  const subs = NAV_DATA[currentNav].subs;
  subs.forEach(sub => {
    const locks = lockedCards[sub.id];
    if (locks?.size) {
      selectedCards[sub.id] = getLockedSelections(sub.id);
    } else {
      delete selectedCards[sub.id];
    }
    clearDeselectedDetails(sub.id, { resetExclusions: true });

  });
  if (currentSubId) showCardPage(currentSubId, false);
  renderSubnav(currentNav, false);
  if (currentSubId) {
    const el = document.querySelector(`[data-sub-id="${currentSubId}"]`);
    if (el) el.classList.add('active');
  }
   updateNavBadges();  // ← 여기 추가,  선택한 총량 표시 배지 추가
  refreshStatusIfOpen();
}

async function fullReset() {
  const ok = await showAppConfirm('모든 선택을 초기화하시겠습니까?\n잠금된 카드의 선택 및 잠금 상태도 모두 초기화됩니다.', undefined, '모두 초기화');
  if (!ok) return;
  UI_SOUND.play('delete');
  selectedCards = {};
  lockedCards = {};
  Object.keys(selectedDetails).concat(Object.keys(selectedSubImages), Object.keys(selectedDescs), Object.keys(excludedMainImages)).forEach(key => {
    const [subId, idx] = key.split('__');
    clearCardDetailSelection(subId, Number(idx), { resetExclusions: true });
  });
  selectedDetails = {};
   selectedSubImages = {};
  selectedDescs = {};
  excludedMainImages = {};
  if (currentSubId) showCardPage(currentSubId, false);
  renderSubnav(currentNav, false);
  if (currentSubId) {
    const el = document.querySelector(`[data-sub-id="${currentSubId}"]`);
    if (el) el.classList.add('active');
  }
   updateNavBadges();  // ← 여기 추가,  선택한 총량 표시 배지 추가
  refreshStatusIfOpen();
}


    // 해당 탭 전체 선택 수 합산 하단 탭 배지 렌더 함수
function updateNavBadges() {
  updateCreativeHud();
  Object.keys(NAV_DATA).forEach(navId => {
    const navMap = {
      character: 'nav-character',
      narrative2: 'nav-narrative2',
      world: 'nav-world',
      compass: 'nav-compass'
    };
    const btn = document.getElementById(navMap[navId]);
    if (!btn) return;

    // 해당 탭 전체 선택 수 합산 
    const total = NAV_DATA[navId].subs.reduce((sum, sub) => {
      return sum + (selectedCards[sub.id] ? selectedCards[sub.id].size : 0);
    }, 0);

    // 기존 배지 제거 후 다시 렌더
    const existing = btn.querySelector('.nav-badge');
    if (existing) existing.remove();
    if (total > 0) {
      const badge = document.createElement('div');
      badge.className = 'nav-badge';
      badge.textContent = total;
      btn.appendChild(badge);
    }
  });
}

/* ════════════════════════════════════════════════
   아이콘 렌더링(이모지 또는 이미지 자동 분기)
════════════════════════════════════════════════ */
function renderIcon(icon, img, className) {
  if (img) {
    return `<img src="${img}" class="${className} managed-image" alt="" decoding="async">`;
  }
  return icon || '';
}

function renderCardImageFrame(card) {
  const img = card.img?.trim();
  const icon = card.icon?.trim();
  if (!img && !icon) return '';
  return `<div class="card-img-frame ${img ? 'has-image' : 'has-icon'}">${renderIcon(card.icon, img, 'card-img')}</div>`;
}

/* 같은 이미지의 DOM을 유지하고, 변경 시에는 준비된 이미지만 한 번에 교체한다. */
const infoVisualRequests = new WeakMap();

function setInfoVisual(container, img, icon) {
  if (!container) return;
  const previous = infoVisualRequests.get(container);
  if (previous?.img === img && previous?.icon === icon && previous.status !== 'failed') return;
  const request = { img, icon, status: 'pending' };
  infoVisualRequests.set(container, request);
  const isCurrent = () => infoVisualRequests.get(container) === request;

  const showIcon = () => {
    if (!isCurrent()) return;
    const iconElement = document.createElement('span');
    iconElement.className = 'info-icon-text';
    iconElement.textContent = icon || '';
    container.replaceChildren(iconElement);
    container.classList.remove('has-image');
    container.classList.add('has-icon');
  };

  if (!img) {
    request.status = 'ready';
    showIcon();
    return;
  }

  const image = new Image();
  image.className = 'info-icon-img';
  image.alt = '';
  image.draggable = false;
  image.addEventListener('load', async () => {
    try { await image.decode(); } catch (_) { /* load 이벤트가 성공한 이미지 사용 */ }
    if (!isCurrent()) return;
    request.status = 'ready';
    // 공통 이미지 감시기가 이미 디코딩한 패널 이미지를 다시 숨기지 않게 한다.
    image.classList.add('image-ready');
    container.replaceChildren(image);
    container.classList.remove('has-icon');
    container.classList.add('has-image');
  }, { once: true });
  image.addEventListener('error', () => {
    if (!isCurrent()) return;
    request.status = 'failed';
    showIcon();
  }, { once: true });
  image.src = img;
}

function formatLabel(label, icon) {
  return [icon, label].filter(value => value !== undefined && value !== null && value !== '').join(' ');
}


function formatSectionHeaderLabel(label) {
  const text = String(label ?? '').trim();
  if (!text) return '';

  const separatorMatch = text.match(/\s*(—|\|)\s*/);
  if (!separatorMatch) {
    return `<span class="card-section-title">${escapeHtml(text)}</span>`;
  }

  const separatorIndex = separatorMatch.index;
  const title = text.slice(0, separatorIndex).trim();
  const detail = text.slice(separatorIndex).trim();

  if (!title) {
    return `<span class="card-section-detail">${escapeHtml(detail)}</span>`;
  }
  if (!detail) {
    return `<span class="card-section-title">${escapeHtml(title)}</span>`;
  }

  return `<span class="card-section-title">${escapeHtml(title)}</span><span class="card-section-detail">${escapeHtml(detail)}</span>`;
}


/* ════════════════════════════════════════════════
   유틸리티
════════════════════════════════════════════════ */
function escHtml(s) {
  return s.replace(/'/g, "\\'");
}

/* ════════════════════════════════════════════════
   추가 메뉴 전환
════════════════════════════════════════════════ */
const extraMenuState = { main: false, dock: false };
function isExtraMenuOpen() {
  return extraMenuState.main || extraMenuState.dock;
}
function setExtraMenuOpen(scope, open, instant = false) {
  extraMenuState[scope] = open;
  document.getElementById('screen-create').classList.toggle('extra-menu-active', isExtraMenuOpen());
  const panel = document.getElementById(scope === 'dock' ? 'card-extra-menu-panel' : 'extra-menu-panel');
  const button = document.getElementById(scope === 'dock' ? 'card-menu-toggle' : 'btn-extra-menu');
  if (instant) panel?.classList.add('menu-resetting');
  panel?.classList.toggle('open', open);
  if (button) {
    button.classList.toggle('open', open);
    button.setAttribute('aria-expanded', String(open));
    button.querySelector('.ctrl-menu-icon').textContent = open ? '▼' : '☰';
  }
  if (instant && panel) requestAnimationFrame(() => panel.classList.remove('menu-resetting'));
}
function closeExtraMenu(options = {}) {
  (options.scope ? [options.scope] : ['main', 'dock']).forEach(scope => {
    setExtraMenuOpen(scope, false, options.instant);
  });
}
function toggleExtraMenu(scope = 'main') {
  setExtraMenuOpen(scope, !extraMenuState[scope]);
}

/* ════════════════════════════════════════════════
   무작위 선택
════════════════════════════════════════════════ */

function getCurrentRandomScope(subId) {
  const location = addressTrail[addressTrail.length - 1];

  if (!location || location.subId !== subId) {
    return {};
  }

  if (location.type === 'subgroup') {
    return {
      groupIdx: location.groupIdx,
      sgIdx: location.sgIdx
    };
  }

  if (location.type === 'group' || location.type === 'groupCards') {
    return {
      groupIdx: location.groupIdx
    };
  }

  return {};
}

function getLockedSelections(subId) {
  const locks = lockedCards[subId];
  if (!locks?.size) return new Set();
  const ordered = new Set();
  for (const index of selectedCards[subId] || []) {
    if (locks.has(index)) ordered.add(index);
  }
  for (const index of locks) ordered.add(index);
  return ordered;
}

function getRandomCandidates(subId, scope = {}) {
  const data = CARD_DATA[subId];
  let candidates = [];

  if (data && data.groups) {
    data.groups.forEach((group, groupIdx) => {
      if (
        scope.groupIdx !== undefined &&
        groupIdx !== scope.groupIdx
      ) {
        return;
      }

      if (group.subgroups) {
        group.subgroups.forEach((subgroup, subgroupIdx) => {
          if (
            scope.sgIdx !== undefined &&
            subgroupIdx !== scope.sgIdx
          ) {
            return;
          }

          subgroup.cards.forEach((card, cardIdx) => {
            if (isSectionItem(card)) {
              return;
            }

            candidates.push({
              globalIdx: getSubgroupCardGlobalIdx(
                groupIdx,
                subgroupIdx,
                cardIdx
              ),
              path: {
                type: 'subgroup',
                groupIdx,
                sgIdx: subgroupIdx,
                cardIdx
              },
              ...card
            });
          });
        });

        return;
      }

      if (group.cards) {
        group.cards.forEach((card, cardIdx) => {
          if (isSectionItem(card)) {
            return;
          }

          candidates.push({
            globalIdx: getGroupCardGlobalIdx(groupIdx, cardIdx),
            path: {
              type: 'group',
              groupIdx,
              cardIdx
            },
            ...card
          });
        });
      }
    });

    return candidates;
  }

  if (Array.isArray(data)) {
    candidates = data
      .map((card, cardIdx) => {
        if (isSectionItem(card)) {
          return null;
        }

        return {
          globalIdx: cardIdx,
          ...card
        };
      })
      .filter(Boolean);
  }

  return candidates;
}

// 현재 사용자가 들어가 있는 가장 깊은 범위에서 카드 1개 랜덤 선택
async function randomSelectCurrent() {
  if (!currentSubId) {
    showAppNotice('먼저 카테고리를 선택해주세요.');
    return;
  }

  const navLabel = NAV_DATA[currentNav].label;
  const subLabel =
    NAV_DATA[currentNav].subs.find(
      sub => sub.id === currentSubId
    )?.label || currentSubId;

  const ok = await showAppConfirm(
    `[${navLabel} — ${subLabel}]\n랜덤 선택을 하시겠습니까?`,
    'selectYes'
  );

  if (!ok) {
    return;
  }

  const scope = getCurrentRandomScope(currentSubId);
  const allCards = getRandomCandidates(currentSubId, scope)
    .filter(card => !isCardLocked(currentSubId, card.globalIdx));

  if (allCards.length === 0) {
    return;
  }

  const pick =
    allCards[Math.floor(Math.random() * allCards.length)];

  selectedCards[currentSubId] = getLockedSelections(currentSubId);
  selectedCards[currentSubId].add(pick.globalIdx);
  autoSelectedCardKeys.delete(`${currentSubId}__${pick.globalIdx}`);
  includeCardDefaults(currentSubId, pick.globalIdx);
  clearDeselectedDetails(currentSubId);

  // UI 갱신
  showCardPage(currentSubId, false);
  renderSubnav(currentNav, false);

  const currentSubElement = document.querySelector(
    `[data-sub-id="${currentSubId}"]`
  );

  if (currentSubElement) {
    currentSubElement.classList.add('active');
  }

  // 설명창 갱신
  focusedCard = {
    subId: currentSubId,
    idx: pick.globalIdx,
    path: pick.path,
    name: pick.name,
    icon: pick.icon,
    img: pick.img
  };

  refreshStatusIfOpen();
  updateNavBadges();
}

// 현재 탭의 모든 서브(마름모) 각 1개씩 랜덤 선택
async function randomSelectAll() {
  const navLabel = NAV_DATA[currentNav].label;
  const ok = await showAppConfirm(`[${navLabel}]\n모든 카테고리에서 각 1개씩\n랜덤 선택을 하시겠습니까?`, 'selectOk');
  if (!ok) return;

  const subs = NAV_DATA[currentNav].subs;
subs.forEach(sub => {
  const allCards = getRandomCandidates(sub.id)
    .filter(card => !isCardLocked(sub.id, card.globalIdx));
  if (allCards.length === 0) return;
  const pick = allCards[Math.floor(Math.random() * allCards.length)];
  selectedCards[sub.id] = getLockedSelections(sub.id);
  selectedCards[sub.id].add(pick.globalIdx);
  autoSelectedCardKeys.delete(`${sub.id}__${pick.globalIdx}`);
  includeCardDefaults(sub.id, pick.globalIdx);
  clearDeselectedDetails(sub.id);
});
   

  // UI 갱신
  if (currentSubId) showCardPage(currentSubId, false);
  renderSubnav(currentNav, false);
  if (currentSubId) {
    const el = document.querySelector(`[data-sub-id="${currentSubId}"]`);
    if (el) el.classList.add('active');
  }
  refreshStatusIfOpen();
   updateNavBadges();  // ← 여기 추가,  선택한 총량 표시 배지 추가
}


/* ════════════════════════════════════════════════
   MOBILE TOUCH — pressable 눌림 효과
   iOS Safari는 :active가 터치에서 작동 안 함
   → touchstart/touchend로 직접 클래스 제어
════════════════════════════════════════════════ */
(function () {
  function onTouchStart(e) {
    const el = e.target.closest('.pressable');
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    el.classList.add('is-pressing');
  }

  function onTouchEnd(e) {
    // 현재 누르고 있는 모든 pressable에서 클래스 제거
    document.querySelectorAll('.is-pressing').forEach(el => {
      el.classList.remove('is-pressing');
    });
  }

  document.addEventListener('touchstart', onTouchStart, { passive: true });
  document.addEventListener('touchend',   onTouchEnd,   { passive: true });
  document.addEventListener('touchcancel',onTouchEnd,   { passive: true });
})();

/* ════════════════════════════════════════════════
   그룹/서브그룹 버튼 동작
   ─ 눌림 효과는 다른 버튼과 동일하게 .pressable 공통 처리에 맡긴다.
   ─ 클릭 동작만 연결해서 손을 뗀 뒤 별도 팝/스프링 애니메이션이 끼어들지 않도록 한다.
════════════════════════════════════════════════ */

const verticalGroupTitleSelector = '.group-layout-two .group-title-text';

function fitVerticalGroupTitle(title) {
  if (!title.isConnected || title.clientWidth === 0) return;
  const minSize = 19;
  const maxSize = 28;
  const available = title.clientWidth - 6;
  const range = document.createRange();
  range.selectNodeContents(title);
  title.style.fontSize = `${maxSize}px`;
  title.style.whiteSpace = 'nowrap';
  const fullWidth = range.getBoundingClientRect().width;
  const fitted = Math.floor(maxSize * available / Math.max(1, fullWidth));
  title.style.fontSize = `${Math.max(minSize, Math.min(maxSize, fitted))}px`;
  title.style.removeProperty('white-space');
}

const verticalGroupTitleObserver = new ResizeObserver(entries => {
  entries.forEach(({ target }) => fitVerticalGroupTitle(target.querySelector('.group-title-text')));
});

function setupGroupButtonActions(containerEl) {
  verticalGroupTitleObserver.disconnect();
  containerEl.querySelectorAll(verticalGroupTitleSelector).forEach(title => {
    verticalGroupTitleObserver.observe(title.closest('.group-select-btn'));
  });
  containerEl.querySelectorAll('.group-select-btn').forEach(btn => {
    const usesFastReveal = btn.closest('.group-reveal-flow');
    const finishReveal = (event) => {
      // 다수 그룹의 이동은 fade보다 먼저 끝나므로 fade가 완료될 때까지 기존
      // opacity 애니메이션을 제거하지 않는다.
      if (usesFastReveal && event.animationName !== 'groupBtnFadeIn') return;
      btn.classList.add('group-appear-done');
      btn.removeEventListener('animationend', finishReveal);
    };
    btn.addEventListener('animationend', finishReveal);

    if (btn._groupActionAttached) return;
    btn._groupActionAttached = true;

     btn.addEventListener('click', (e) => {
      e.preventDefault();
    runGroupButtonAction(btn);
    });
  });
}

function runGroupButtonAction(btn) {
  const subId = btn.dataset.subId;
  const groupIdx = Number(btn.dataset.groupIdx);
  const subgroupIdx = Number(btn.dataset.subgroupIdx);

  if (btn.dataset.groupAction === 'subgroups') {
    showSubgroupPage(subId, groupIdx);
    return;
  }

  if (btn.dataset.groupAction === 'subgroup-cards') {
    showSubgroupCards(subId, groupIdx, subgroupIdx);
    return;
  }

  showGroupCards(subId, groupIdx);
}


/* ════════════════════════════════════════════════
   길게 누르기 → 카드 상세정보
════════════════════════════════════════════════ */
let _lpTimer = null;
let _lpStartX = 0;
let _lpStartY = 0;
let _lpDidFire = false;
const LONG_PRESS_MS = 480; // 꾹 누르는 시간 (ms)

// A new physical gesture must work even if the previous release emitted no click.
document.addEventListener('pointerdown', () => { _lpDidFire = false; }, { capture: true });

// The sheet/action row may appear under the finger: consume retargeted clicks too.
document.addEventListener('click', event => {
  if (!_lpDidFire) return;
  _lpDidFire = false;
  event.preventDefault();
  event.stopImmediatePropagation();
}, { capture: true });

function startLongPress(evt, el, type, subId, a, b, c) {
  cancelLongPress();
  _lpDidFire = false;
  const point = evt.touches ? evt.touches[0] : evt;
  _lpStartX = point.clientX;
  _lpStartY = point.clientY;
   
  _lpTimer = setTimeout(() => {
    _lpTimer = null;
    _lpDidFire = true;
    let globalIdx;
    if (type === 'subgroup') globalIdx = getSubgroupCardGlobalIdx(a, b, c);
    else if (type === 'group') globalIdx = getGroupCardGlobalIdx(a, b);
    else globalIdx = a;
    const card = getCardByGlobalIdx(subId, globalIdx);
    const path = type === 'subgroup'
      ? { type, groupIdx: a, sgIdx: b, cardIdx: c }
      : type === 'group' ? { type, groupIdx: a, cardIdx: b } : undefined;
    // Establish the target directly: clicking an already focused card would close it.
    focusedCard = { subId, idx: globalIdx, path,
      name: card.name, icon: card.icon, img: card.img, desc: card.desc };
    renderCardInfo();
    openDetailSheet('card');
  }, LONG_PRESS_MS);
}

function cancelLongPress() {
  if (_lpTimer) { clearTimeout(_lpTimer); _lpTimer = null; }
}


/* ════════════════════════════════════════════════
   컨텍스트 메뉴 / 텍스트 선택 차단 (앱처럼)  꾸욱 눌렀을때 전체선택되며뜨는거 차단
════════════════════════════════════════════════ */
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('selectstart', (e) => e.preventDefault());

// 스크롤 중 long press 취소
document.addEventListener('touchmove', (e) => {
  if (_lpTimer) {
    const dx = e.touches[0].clientX - _lpStartX;
    const dy = e.touches[0].clientY - _lpStartY;
    if (Math.abs(dx) > 8 || Math.abs(dy) > 8) cancelLongPress();
  }
}, { passive: true });

/* ════════════════════════════════════════════════
   스와이프로 닫기(왼쪽 스와이프로 패널 닫기)
════════════════════════════════════════════════ */
function popupBackdropOpacity(offset, exitDistance) {
  return 1 - Math.min(1, Math.abs(offset) / Math.max(1, exitDistance));
}

function setPopupBackdrop(surface, opacity, motion = '0s') {
  surface.style.setProperty('--popup-backdrop-motion', motion);
  surface.style.setProperty('--popup-backdrop-opacity', opacity);
}

function resetPopupBackdrop(surface) {
  surface.style.removeProperty('--popup-backdrop-motion');
  surface.style.removeProperty('--popup-backdrop-opacity');
}

function attachSwipeToClose(panelEl, closeFn, {
  lockDirection = false, suppressSwipeClick = false, nativeVerticalScroll = false,
  overlayEl = panelEl?.parentElement, canStart = () => true, exitToViewport = false, rightOnly = false
} = {}) {
  if (!panelEl) return;

  // 이전에 붙인 리스너 제거 (중복 방지)
  if (panelEl._swipeCleanup) panelEl._swipeCleanup();

  const CLOSE_THRESHOLD = 80;
  const CLOSE_DURATION = 220;
  let startX = null;
  let startY = null;
  let isDragging = false;
  let axis = null;
  let pressTarget = null;
  let suppressClickUntil = 0;
  let closeTimer = null;
  let resetTimer = null;
  let leftExit = 1, rightExit = 1;
  const exitDistance = offset => offset < 0 ? leftExit : rightExit;
  const backdrop = panelEl instanceof HTMLDialogElement ? panelEl : overlayEl;

  function resetInlineStyles() {
    panelEl.style.transition = '';
    panelEl.style.transform = '';
    panelEl.style.opacity = '';
    if (backdrop) resetPopupBackdrop(backdrop);
  }

  function settle(offset, duration) {
    const motion = duration + 'ms ease';
    const opacity = popupBackdropOpacity(offset, exitDistance(offset));
    panelEl.style.transition = `transform ${motion}, opacity ${motion}`;
    panelEl.style.transform = `translateX(${offset}px)`;
    panelEl.style.opacity = String(opacity);
    if (backdrop) setPopupBackdrop(backdrop, opacity, motion);
  }

  function restore() {
    settle(0, 200);
    resetTimer = setTimeout(() => {
      resetTimer = null;
      resetInlineStyles();
    }, 200);
  }

  function clearPanFeedback() {
    panelEl.querySelectorAll('.detail-pan-cancelled').forEach(node => {
      if (!node.classList.contains('is-pressing')) node.classList.remove('detail-pan-cancelled');
    });
  }

  function onTouchStart(e) {
    if (e.target.closest('[data-popup-swipe-ignore]') || !canStart(e)) return;
    if (e.touches.length !== 1) return onTouchCancel();
    if (closeTimer !== null || resetTimer !== null) return;
    const rect = panelEl.getBoundingClientRect();
    // Backdrop taps belong to light dismissal, not a swipe of the dialog.
    if (panelEl instanceof HTMLDialogElement) {
      const { clientX, clientY } = e.touches[0];
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    }
    const defaultExit = Math.max(1, rect.width * 1.1);
    leftExit = exitToViewport ? Math.max(1, rect.right + 1) : defaultExit;
    rightExit = exitToViewport ? Math.max(1, document.documentElement.clientWidth - rect.left + 1) : defaultExit;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    isDragging = false;
    axis = null;
    suppressClickUntil = 0;
    if (nativeVerticalScroll) {
      clearPanFeedback();
      pressTarget = e.target.closest('.pressable');
    }
    if (!nativeVerticalScroll) {
      panelEl.style.transition = 'none';
    }
  }

  function onTouchMove(e) {
    if (startX === null) return;
    if (e.touches.length !== 1) return onTouchCancel();
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;

    // Scrolling cancels pressed paint, not the browser's native pan or click rules.
    if (nativeVerticalScroll && pressTarget && Math.hypot(dx, dy) > 8) {
      pressTarget.classList.add('detail-pan-cancelled');
      pressTarget.classList.remove('is-pressing');
      pressTarget = null;
    }

    if (lockDirection) {
      if (!axis && Math.max(Math.abs(dx), Math.abs(dy)) > 12) {
        axis = Math.abs(dx) > Math.abs(dy) * 1.5 ? 'horizontal' : 'vertical';
      }
      if (axis !== 'horizontal') return;
    }
    if (rightOnly && dx <= 0 && !isDragging) return;
    // 수평 스와이프 판정 (세로 스크롤과 구분)
    if (!isDragging && Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 8) {
      isDragging = true;
      if (nativeVerticalScroll) panelEl.style.transition = 'none';
    }
    if (isDragging) {
      if (suppressSwipeClick) {
        suppressClickUntil = performance.now() + 500;
        if (!nativeVerticalScroll && e.cancelable) e.preventDefault();
        panelEl.querySelectorAll('.is-pressing').forEach(node => node.classList.remove('is-pressing'));
      }
      const offset = Math.max(rightOnly ? 0 : -leftExit, Math.min(rightExit, dx));
      const opacity = popupBackdropOpacity(offset, exitDistance(offset));
      panelEl.style.transform = `translateX(${offset}px)`;
      panelEl.style.opacity = String(opacity);
      if (backdrop) setPopupBackdrop(backdrop, opacity);
    }
  }

  function onTouchEnd(e) {
    if (startX === null) return;
    if (nativeVerticalScroll) requestAnimationFrame(() => { if (startX === null) clearPanFeedback(); });
    pressTarget = null;
    if (!isDragging) {
      if (!nativeVerticalScroll) resetInlineStyles();
      startX = null;
      return;
    }

    if (lockDirection || suppressSwipeClick) suppressClickUntil = performance.now() + 500;
    const dx = e.changedTouches[0].clientX - startX;
    const shouldClose = (rightOnly ? dx : Math.abs(dx)) > CLOSE_THRESHOLD;
    const closeDirection = dx < 0 ? -1 : 1;

    if (shouldClose) {
      // Overlay-specific swipe feedback wins in either supported direction.
      const dedicatedClose = ['detail-overlay', 'status-overlay'].includes(overlayEl?.id);
      if (overlayEl?.id === 'detail-overlay' && document.getElementById('screen-create').classList.contains('active')) playRandomSound([WORKSPACE_PAGE_SOUND, 'softPage1']);
      else if (dedicatedClose) playOverlaySwipeSound();
      else UI_SOUND.play(dx > 0 ? 'paper3' : 'page');
      settle(closeDirection * exitDistance(dx), CLOSE_DURATION);
      closeTimer = setTimeout(() => {
        closeTimer = null;
        closeFn(dx > 0 || dedicatedClose);
        resetInlineStyles();
      }, CLOSE_DURATION);
    } else {
      restore();
    }
    startX = null;
    isDragging = false;
  }

  function onTouchCancel() {
    if (startX === null) return;
    if (nativeVerticalScroll) requestAnimationFrame(() => { if (startX === null) clearPanFeedback(); });
    pressTarget = null;
    if (isDragging) restore();
    else if (!nativeVerticalScroll) resetInlineStyles();
    startX = null; isDragging = false;
  }
  function onClick(event) {
    if ((lockDirection || suppressSwipeClick) && (isDragging || performance.now() < suppressClickUntil)) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }
  panelEl.addEventListener('click', onClick, true);
  panelEl.addEventListener('touchcancel', onTouchCancel, { passive: true });
  panelEl.addEventListener('touchstart', onTouchStart, { passive: true });
  panelEl.addEventListener('touchmove',  onTouchMove,  { passive: nativeVerticalScroll || !suppressSwipeClick });
  panelEl.addEventListener('touchend',   onTouchEnd,   { passive: true });

  panelEl._swipeCleanup = () => {
    pressTarget = null;
    clearPanFeedback();
    clearTimeout(closeTimer);
    clearTimeout(resetTimer);
    closeTimer = resetTimer = null;
    resetInlineStyles();
    panelEl.removeEventListener('click', onClick, true);
    panelEl.removeEventListener('touchcancel', onTouchCancel);
    panelEl.removeEventListener('touchstart', onTouchStart);
    panelEl.removeEventListener('touchmove',  onTouchMove);
    panelEl.removeEventListener('touchend',   onTouchEnd);
  };
}

// All declarations are initialized before diagnostic function wrapping.
APP_PERF?.install(() => ({
  nav: currentNav, sub: currentSubId,
  page: document.querySelector('.center-page.active[data-chrome-view]')?.id || 'page-default',
  trail: addressTrail.map(item => ({ type: item.type, label: item.label }))
}));


/* Independent outline: reuse the exact ordered array rendered by each card page.
   Section markers apply to subsequent cards, rather than a card.section field. */
function buildCardMinimapGroups(cards) {
  const groups = [];
  let current = null;
  let sectioned = false;
  for (const [startIndex, card] of cards.entries()) {
    if (isSectionItem(card)) {
      const formatted = document.createElement('template');
      formatted.innerHTML = formatSectionHeaderLabel(card.label);
      const label = formatted.content.querySelector('.card-section-title')?.textContent || '';
      current = label ? { label, cards: [], startIndex } : null;
      if (current) { groups.push(current); sectioned = true; }
    } else {
      if (!current) {
        const last = groups[groups.length - 1];
        current = last?.unclassified ? last : { label: '미분류', cards: [], unclassified: true, startIndex };
        if (current !== last) groups.push(current);
      }
      current.cards.push(card);
    }
  }
  return { sectioned, groups };
}

function initCardMinimap() {
  const area = document.getElementById('center-area');
  const toggle = document.getElementById('card-minimap-toggle');
  const panel = document.getElementById('card-minimap');
  const content = document.getElementById('card-minimap-content');
  const overlay = document.getElementById('card-minimap-overlay');
  const swipeFrame = overlay?.querySelector('.popup-swipe-frame');
  const title = document.getElementById('card-minimap-title');
  const expand = document.getElementById('card-minimap-expand');
  const collapse = document.getElementById('card-minimap-collapse');
  if (!area || !toggle || !panel || !content || !overlay || !swipeFrame || !title || !expand || !collapse) return;
  expand.dataset.sound = 'cardList';
  collapse.dataset.sound = 'softTouch4';
  expand.addEventListener('click', () => content.querySelectorAll('details').forEach(section => { section.open = true; }));
  collapse.addEventListener('click', () => content.querySelectorAll('details').forEach(section => { section.open = false; }));
  toggle.classList.add('pressable');
  const activePage = () => area.querySelector('.center-page.active[data-chrome-view="cards"]');
  function syncToggle() {
    const view = area.querySelector('.center-page.active[data-chrome-view]')?.dataset.chromeView;
    toggle.hidden = !['group', 'subgroup', 'cards'].includes(view);
    toggle.disabled = view !== 'cards';
  }
  let sectionEntries = [];
  let tagEntries = [];
  function updateOutlineSelection() {
    if (overlay.hidden) return;
    for (const { tag, card } of tagEntries) {
      tag.classList.toggle('is-selected', card.classList.contains('selected'));
      tag.classList.toggle('is-locked', card.classList.contains('locked'));
    }
    for (const { section, cards } of sectionEntries) {
      const count = new Set(cards.filter(card => card.classList.contains('selected'))
        .map(card => card.dataset.globalIdx)).size;
      section.classList.toggle('has-chosen-cards', cards.some(card => card.classList.contains('selected') || card.classList.contains('locked')));
      const badge = section.querySelector('.card-minimap-count');
      badge.hidden = count === 0;
      badge.textContent = String(count);
      badge.setAttribute('aria-label', `선택 카드 ${count}개`);
    }
  }
  new MutationObserver(updateOutlineSelection).observe(area,
    { subtree: true, attributes: true, attributeFilter: ['class'] });
  let currentSection = -1;
  let sectionFrame = 0;
  function updateCurrentSection(initial = false) {
    const page = activePage();
    if (overlay.hidden || !page || !sectionEntries.length) return;
    const view = page.getBoundingClientRect();
    const visibleTop = Math.max(0, view.top + page.clientTop, getCreativeHudBottom());
    // Use fractional screen coordinates: offsetTop rounds nested grid rows.
    const boundaries = sectionEntries.map(entry => {
      const rows = [];
      for (const card of entry.cards) {
        const top = card.getBoundingClientRect().top;
        if (!rows.some(row => Math.abs(row - top) < 1)) rows.push(top);
      }
      rows.sort((a, b) => a - b);
      return rows.length ? rows[Math.max(0, rows.length - 3)] : entry.anchor.getBoundingClientRect().top;
    });
    let next = 0;
    for (let i = 0; i < boundaries.length - 1; i++) {
      if (boundaries[i] <= visibleTop) next = i + 1;
    }
    // Forward changes happen at clipping onset; a 2px return band prevents jitter.
    if (!initial && next < currentSection && currentSection > 0
        && boundaries[currentSection - 1] < visibleTop + 2) next = currentSection;
    currentSection = next;
    sectionEntries.forEach((entry, index) => {
      const active = index === next;
      entry.section.classList.toggle('is-current-section', active);
      const heading = entry.section.querySelector('summary');
      if (active) heading.setAttribute('aria-current', 'location');
      else heading.removeAttribute('aria-current');
    });
  }
  function requestSectionUpdate() {
    if (overlay.hidden || sectionFrame) return;
    sectionFrame = requestAnimationFrame(() => {
      sectionFrame = 0;
      updateCurrentSection();
    });
  }
  area.addEventListener('scroll', event => {
    if (event.target === activePage()) requestSectionUpdate();
  }, { capture: true, passive: true });
  area.addEventListener('load', requestSectionUpdate, true);
  window.addEventListener('resize', requestSectionUpdate, { passive: true });
  let scrollJob = null;
  function cancelSectionScroll() {
    if (!scrollJob) return;
    cancelAnimationFrame(scrollJob.frame);
    scrollJob.popupObserver?.disconnect();
    scrollJob.page.style.scrollBehavior = scrollJob.behavior;
    scrollJob = null;
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
      document.removeEventListener(type, cancelSectionScroll, true);
    }
  }
  function scrollToSection(page, card) {
    cancelSectionScroll();
    if (activePage() !== page || !card?.isConnected) return;
    const grid = card.closest('.card-grid-section') || card.closest('.card-grid');
    if (!grid) return;
    let heading = grid.previousElementSibling;
    while (heading && !heading.classList.contains('card-section-header')) heading = heading.previousElementSibling;
    const target = heading || grid;
    const view = page.getBoundingClientRect();
    const visibleTop = Math.max(0, view.top + page.clientTop, getCreativeHudBottom());
    const from = page.scrollTop;
    const to = Math.max(0, Math.min(page.scrollHeight - page.clientHeight,
      from + target.getBoundingClientRect().top - visibleTop - 8));
    scrollToPosition(page, to);
  }
  function scrollToPosition(page, to) {
    cancelSectionScroll();
    if (activePage() !== page || !page.isConnected) return;
    const from = page.scrollTop;
    if (Math.abs(to - from) < 1 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      page.scrollTop = to;
      return;
    }
    const job = { page, behavior: page.style.scrollBehavior, frame: 0, lastTop: from };
    scrollJob = job;
    job.popupObserver = new MutationObserver(records => {
      if (scrollJob !== job) return;
      if (records.some(record => Array.from(record.addedNodes).some(node =>
        node instanceof Element && node.classList.contains('card-info-popover')))) cancelSectionScroll();
    });
    job.popupObserver.observe(page, { childList: true });
    page.style.scrollBehavior = 'auto';
    const started = performance.now();
    // Retain the short-distance quartic glide and its bounded finish.
    const distance = Math.abs(to - from);
    const duration = Math.min(2600, 220 + Math.sqrt(distance) * 30);
    // Compress the approach only. The original final 30% keeps its timing and curve.
    const range = Math.max(0, Math.min(1, (distance - 800) / 2200));
    const compression = range * range * (3 - 2 * range);
    const approach = .7 - .35 * compression;
    const initialSpeed = 1.4 / approach - 1;
    for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown']) {
      document.addEventListener(type, cancelSectionScroll, { capture: true, passive: true });
    }
    const step = () => {
      if (scrollJob !== job) return;
      if (activePage() !== page || !page.isConnected || Math.abs(page.scrollTop - job.lastTop) > 1.5) {
        cancelSectionScroll();
        return;
      }
      const elapsed = (performance.now() - started) / duration;
      const phase = Math.min(1, elapsed / approach);
      const t = elapsed < approach
        ? approach * (initialSpeed * phase - (initialSpeed - 1) * Math.pow(phase, 3)
          + .5 * (initialSpeed - 1) * Math.pow(phase, 4))
        : Math.min(1, .7 + elapsed - approach);
      page.scrollTop = from + (to - from) * (1 - Math.pow(1 - t, 4));
      job.lastTop = page.scrollTop;
      if (t < 1) job.frame = requestAnimationFrame(step);
      else cancelSectionScroll();
    };
    job.frame = requestAnimationFrame(step);
  }
  const popupObserver = new MutationObserver(() => {
    if (!document.getElementById('screen-create').classList.contains('active')
      || document.querySelector('.detail-overlay.active, .status-overlay.active, .app-dialog-overlay.active, .extra-menu-panel.open')
      || !overlay.hidden) cancelSectionScroll();
  });
  for (const node of [document.getElementById('screen-create'), overlay,
    document.getElementById('detail-overlay'), document.getElementById('status-overlay'),
    document.getElementById('app-dialog-overlay'), document.getElementById('extra-menu-panel'),
    document.getElementById('card-extra-menu-panel')]) {
    popupObserver.observe(node, { attributes: true, attributeFilter: ['class', 'hidden'] });
  }
  window.addEventListener('resize', cancelSectionScroll, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancelSectionScroll(); });
  let pageMotion = null;
  let backdropMotion = null;
  function cancelOutlineMotion() {
    pageMotion?.cancel();
    backdropMotion?.cancel();
    pageMotion = backdropMotion = null;
  }
  let closing = false;
  let fullyOpen = false;
  const offscreen = () => swipeFrame.getBoundingClientRect().width;
  const offset = () => new DOMMatrixReadOnly(getComputedStyle(swipeFrame).transform).m41;
  function settle(to, finish) {
    const from = offset();
    cancelOutlineMotion();
    swipeFrame.style.transform = `translateX(${to}px)`;
    const timing = { duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 220,
      easing: 'cubic-bezier(.2,.75,.25,1)' };
    const motion = swipeFrame.animate([
      { transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }
    ], timing);
    const backdropFrom = popupBackdropOpacity(from, offscreen());
    const backdropTo = popupBackdropOpacity(to, offscreen());
    setPopupBackdrop(overlay, backdropTo);
    backdropMotion = overlay.animate([backdropFrom, backdropTo].map(opacity => ({
      backgroundColor: `rgb(0 0 0 / calc(var(--popup-dim-alpha) * ${opacity}))`
    })), timing);
    pageMotion = motion;
    motion.onfinish = () => {
      if (pageMotion !== motion) return;
      cancelOutlineMotion();
      finish?.();
    };
  }
  function opened() {
    if (!fullyOpen) playRandomSound(['paper1', 'paper2', 'paper5']);
    fullyOpen = true;
    closing = false;
    expand.focus({ preventScroll: true });
  }
  function hide(restoreFocus = false, immediate = false, onClosed = null, silent = false) {
    if (!overlay.hidden && !immediate) {
      if (closing) return;
      closing = true;
      settle(offscreen(), () => {
        hide(restoreFocus, true, onClosed, silent);
      });
      return;
    }
    cancelOutlineMotion();
    resetPopupBackdrop(overlay);
    closing = false;
    if (fullyOpen && !silent) playPaperSound();
    fullyOpen = false;
    gesture = null;
    swipeFrame.style.removeProperty('transform');
    overlay.hidden = true;
    panel.hidden = true;
    syncToggle();
    toggle.setAttribute('aria-expanded', 'false');
    content.replaceChildren();
    sectionEntries = [];
    tagEntries = [];
    currentSection = -1;
    if (sectionFrame) cancelAnimationFrame(sectionFrame);
    sectionFrame = 0;
    if (restoreFocus && !toggle.hidden) toggle.focus({ preventScroll: true });
    onClosed?.();
  }
  let list = null;
  let scrollAllowance = 0;
  function measureList(initial = false) {
    if (overlay.hidden || !list?.isConnected) return;
    const height = content.clientHeight - 24;
    const short = list.offsetHeight < height;
    const travel = short ? Math.min(140, height * .22) : 0;
    const padding = short ? (height - list.offsetHeight) / 2 + travel : 0;
    const previous = scrollAllowance;
    scrollAllowance = travel;
    content.style.setProperty('--outline-scroll-space', `${Math.max(0, padding)}px`);
    content.style.setProperty('--outline-bottom-space', `${short ? 0 : Math.max(0, height / 2)}px`);
    content.scrollTop = initial ? travel : Math.max(0, content.scrollTop + travel - previous);
  }
  const listObserver = new ResizeObserver(() => measureList());
  listObserver.observe(content);
  function tags(cards, page, renderedCards, nextIndex) {
    const list = document.createElement('div');
    list.className = 'card-minimap-tags';
    cards.forEach(card => {
      const tag = document.createElement('button');
      tag.type = 'button';
      tag.className = 'card-minimap-tag pressable';
      tag.dataset.sound = 'softTouch1';
      tag.textContent = String(card.name ?? '');
      const target = renderedCards[nextIndex.value++];
      tagEntries.push({ tag, card: target });
      tag.addEventListener('click', () => {
        hide(true, false, () => scrollToSection(page, target), true);
      });
      list.appendChild(tag);
    });
    return list;
  }
  function setOutlineLabel(element, label, count) {
    const name = document.createElement('span');
    name.className = 'card-minimap-label';
    name.textContent = label;
    element.append(name);
    if (count === undefined) return;
    const separator = document.createElement('span');
    separator.className = 'card-minimap-separator';
    separator.textContent = ' — ';
    const total = document.createElement('span');
    total.className = 'card-minimap-total';
    total.textContent = String(count);
    element.append(separator, total);
  }
  function show(preview = false) {
    if (!overlay.hidden) return;
    cancelSectionScroll();
    const page = activePage();
    if (!page) return;
    if (isExtraMenuOpen()) closeExtraMenu({ instant: true });
    const cards = page.minimapCards || [];
    const hideCardTotals = CARD_DATA[currentSubId]?.hideCardTotals;
    const outline = buildCardMinimapGroups(cards);
    const renderedCards = page.querySelectorAll('.data-card');
    const renderedItems = page.querySelectorAll('.card-section-header, .data-card');
    const nextIndex = { value: 0 };
    title.textContent = '전체 목록';
    title.hidden = true;
    listObserver.disconnect();
    listObserver.observe(content);
    list = document.createElement('div');
    list.className = 'card-minimap-list';
    content.replaceChildren(list);
    tagEntries = [];
    const groupShortcut = document.createElement('button');
    groupShortcut.type = 'button';
    groupShortcut.className = 'card-minimap-group pressable';
    setOutlineLabel(groupShortcut, page.minimapGroup?.label || getSubInfo(currentSubId)?.label || '카드',
      hideCardTotals ? undefined : cards.filter(card => !isSectionItem(card)).length);
    groupShortcut.addEventListener('click', () => {
      hide(true, false, () => scrollToPosition(page, 0));
    });
    list.appendChild(groupShortcut);
    sectionEntries = [];
    currentSection = -1;
    outline.groups.forEach((group, sectionIndex) => {
      if (!outline.sectioned) { list.appendChild(tags(group.cards, page, renderedCards, nextIndex)); return; }
      const groupCards = Array.from(renderedCards).slice(nextIndex.value, nextIndex.value + group.cards.length);
      const section = document.createElement('details');
      section.open = !!group.unclassified || outline.groups.filter(entry => !entry.unclassified).length <= 3;
      const heading = document.createElement('summary');
      heading.classList.add('pressable');
      heading.dataset.sound = 'softTouch5';
      setOutlineLabel(heading, hideCardTotals ? group.label : `${sectionIndex + 1}. ${group.label}`,
        hideCardTotals ? undefined : group.cards.length);
      const badge = document.createElement('span');
      badge.className = 'card-minimap-count';
      badge.hidden = true;
      heading.appendChild(badge);
      section.append(heading, tags(group.cards, page, renderedCards, nextIndex));
      list.appendChild(section);
      const anchor = renderedItems[group.startIndex];
      if (anchor) sectionEntries.push({ section, anchor, cards: groupCards });
    });
    toggle.setAttribute('aria-expanded', 'true');
    overlay.hidden = false;
    panel.hidden = false;
    updateCurrentSection(true);
    updateOutlineSelection();
    fullyOpen = false;
    scrollAllowance = 0;
    measureList(true);
    listObserver.observe(list);
    swipeFrame.style.transform = `translateX(${offscreen()}px)`;
    setPopupBackdrop(overlay, 0);
    if (!preview) settle(0, opened);
  }
  toggle.addEventListener('click', () => show());
  // Direction lock keeps vertical scrolling and existing right-swipe back intact.
  let gesture = null;
  let suppressClickUntil = 0;
  document.addEventListener('touchstart', event => {
    if (gesture?.locked) {
      if (gesture.inPage) settle(0, opened);
      else hide(false);
    }
    gesture = null;
    if (event.touches.length !== 1) return;
    const inPage = !overlay.hidden && panel.contains(event.target);
    if (!inPage && (!activePage()?.contains(event.target)
      || document.querySelector('.detail-overlay.active, .status-overlay.active, .app-dialog-overlay.active')
      || event.target.closest('button, .card-info-popover, input, textarea, [data-horizontal-scroll]'))) return;
    // Respect any nested horizontal scroller.
    for (let node = event.target; node && node !== area; node = node.parentElement) {
      if (node.scrollWidth > node.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return;
    }
    const touch = event.touches[0];
    gesture = { x: touch.clientX, y: touch.clientY, page: activePage(), inPage, locked: false, lastX: touch.clientX, lastTime: performance.now(), velocity: 0 };
  }, { capture: true, passive: true });
  document.addEventListener('touchmove', event => {
    if (!gesture) return;
    if (event.touches.length !== 1) {
      if (gesture.locked) {
        if (gesture.inPage) settle(0, opened);
        else hide(false);
      }
      gesture = null; return;
    }
    const touch = event.touches[0], dx = touch.clientX - gesture.x, dy = touch.clientY - gesture.y;
    if (!gesture.locked) {
      if (Math.hypot(dx, dy) < (gesture.inPage ? 8 : 10)) return;
      if (Math.abs(dy) >= Math.abs(dx) / 1.3 || (gesture.inPage ? dx <= 0 : dx >= 0)) {
        gesture = null; return;
      }
      gesture.locked = true;
      cancelLongPress();
      if (!gesture.inPage) show(true);
      gesture.origin = offset();
      cancelOutlineMotion();
      closing = false;
    }
    const now = performance.now();
    gesture.velocity = (touch.clientX - gesture.lastX) / Math.max(1, now - gesture.lastTime);
    gesture.lastX = touch.clientX;
    gesture.lastTime = now;
    gesture.position = Math.max(0, Math.min(offscreen(), gesture.origin + dx));
    swipeFrame.style.transform = `translateX(${gesture.position}px)`;
    setPopupBackdrop(overlay, popupBackdropOpacity(gesture.position, offscreen()));
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, passive: false });
  document.addEventListener('touchend', event => {
    const current = gesture;
    gesture = null;
    if (!current?.locked) return;
    // Allow the original back gesture to clean up without navigating.
    event.minimapSwipe = true;
    if (current.inPage) event.stopImmediatePropagation();
    if (event.cancelable) event.preventDefault();
    cancelLongPress();
    suppressClickUntil = performance.now() + 450;
    const width = offscreen();
    const position = current.position ?? current.origin;
    const recent = performance.now() - current.lastTime < 100;
    const velocity = recent ? current.velocity : 0;
    const travel = current.inPage ? position : width - position;
    let open;
    if (current.inPage) {
      const closingFlick = travel >= 10 && velocity > .2;
      const reversed = velocity < -.2;
      open = reversed || (!closingFlick && travel < Math.min(28, width * .08));
    } else {
      // Opening retains its original distance and velocity thresholds.
      const flick = travel >= 28 && Math.abs(velocity) > .45;
      open = flick ? velocity < 0 : position < width * .65;
    }
    if (open) settle(0, opened);
    else {
      if (current.inPage && fullyOpen) UI_SOUND.play('paper4');
      hide(true, false, null, current.inPage);
    }
  }, { capture: true, passive: false });
  document.addEventListener('touchcancel', () => {
    const current = gesture;
    gesture = null;
    if (!current?.locked) return;
    if (current.inPage) settle(0, opened);
    else hide(false);
  }, { capture: true, passive: true });
  document.addEventListener('click', event => {
    if (performance.now() < suppressClickUntil) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  }, true);
  // Capture the complete outside interaction before card/long-press/chrome handlers.
  // Close on click (after release), so the same gesture cannot hit the restored UI.
  function consumeOutside(event) {
    if (event.minimapSwipe || panel.hidden || panel.contains(event.target)) return;
    event.stopImmediatePropagation();
    if (event.type !== 'touchstart' && event.type !== 'touchend' && event.cancelable) event.preventDefault();
    if (event.type === 'click') hide(true);
  }
  for (const type of ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'touchend', 'click', 'contextmenu']) {
    document.addEventListener(type, consumeOutside, { capture: true, passive: false });
  }
  panel.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); hide(true); }
    if (event.key === 'Tab') {
      const controls = Array.from(panel.querySelectorAll('button, summary')).filter(node => node.getClientRects().length);
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus({ preventScroll: true }); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus({ preventScroll: true }); }
    }
  });
  // Only page changes close the outline. Selection/locks never rebuild it or cards.
  new MutationObserver(() => { cancelSectionScroll(); hide(false, true); }).observe(area, { childList: true });
  hide();
}


/* A scrolling group introduction, separate from selectable cards and section data.
   Frame, media and copy are independent hooks for later artwork replacements. */
// Round the visible artwork, including letterboxing and the portrait crop,
// rather than only the img element's (sometimes larger) rectangular box.
function updateTitleImageClip(image) {
  const frame = image.closest('.page-title-card');
  if (!frame?.isConnected || !image.naturalWidth) return;
  if (!['portrait', 'wide'].includes(frame.dataset.imageLayout)) return;
  const media = image.parentElement;
  const style = getComputedStyle(image);
  const width = parseFloat(style.width), height = parseFloat(style.height);
  if (!width || !height) return;
  const fit = style.objectFit === 'cover' ? Math.max : Math.min;
  const scale = fit(width / image.naturalWidth, height / image.naturalHeight);
  const horizontal = (width - image.naturalWidth * scale) / 2;
  const vertical = (height - image.naturalHeight * scale) / 2;
  if (frame.dataset.imageLayout === 'wide' && ['3', '5'].includes(frame.dataset.groupCount)) {
    // Scale around the visible artwork's bottom, including contain letterboxing.
    // The grid and copy never move; round the artwork without clipping its expansion.
    image.style.setProperty('--title-image-letterbox', `${vertical}px`);
    image.style.clipPath = `inset(${vertical}px ${horizontal}px round 12px)`;
    return;
  }
  const imageRect = image.getBoundingClientRect(), mediaRect = media.getBoundingClientRect();
  const scaleX = imageRect.width / width, scaleY = imageRect.height / height;
  if (!scaleX || !scaleY) return;
  const left = Math.max(0, horizontal, (mediaRect.left - imageRect.left) / scaleX);
  const right = Math.max(0, horizontal, (imageRect.right - mediaRect.right) / scaleX);
  const top = Math.max(0, vertical, (mediaRect.top - imageRect.top) / scaleY);
  const bottom = Math.max(0, vertical, (imageRect.bottom - mediaRect.bottom) / scaleY);
  image.style.clipPath = `inset(${top}px ${right}px ${bottom}px ${left}px round 12px)`;
}
const titleImageClipObserver = new ResizeObserver(entries => {
  entries.forEach(({ target }) => {
    if (!target.isConnected) titleImageClipObserver.unobserve(target);
    else updateTitleImageClip(target);
  });
});

// Keep the actual decoded plate element alive; CSS URL readiness is not paint readiness.
let titlePlate = null;
let titlePlateJob = null;
let titleRepresentative = null;
function decodeTitleImage(source, className) {
  return new Promise(resolve => {
    const image = new Image();
    image.className = `${className} image-ready`;
    image.alt = '';
    image.draggable = false;
    image.decoding = 'sync';
    image.onload = async () => {
      try { if (image.decode) await image.decode(); }
      catch (_) { resolve(null); return; }
      resolve(image.naturalWidth ? image : null);
    };
    image.onerror = () => resolve(null);
    image.src = source;
  });
}
function prepareTitlePlate() {
  if (titlePlate) return Promise.resolve(titlePlate);
  if (!titlePlateJob) {
    titlePlateJob = decodeTitleImage('images/core/sub-nav/title_card.webp', 'page-title-plate')
      .then(image => {
        titlePlate = image;
        if (!image) titlePlateJob = null;
        return image;
      });
  }
  return titlePlateJob;
}
function getPreparedTitleAssets(group) {
  if (!titlePlate || titleRepresentative?.group !== group || !titleRepresentative.ready) return null;
  return { plate: titlePlate, image: titleRepresentative.image };
}
function prepareTitleAssets(group) {
  if (titleRepresentative?.group !== group
      || (titleRepresentative.ready && !titleRepresentative.image && group.img)) {
    const entry = { group, ready: false, image: null };
    entry.job = (group.img ? decodeTitleImage(group.img, 'page-title-image') : Promise.resolve(null))
      .then(image => { entry.image = image; entry.ready = true; return image; });
    titleRepresentative = entry;
  }
  return Promise.all([prepareTitlePlate(), titleRepresentative.job])
    .then(([plate, image]) => ({ plate, image }));
}

function createPageTitleCard(group, subId, preparedAssets = null, groupCount = CARD_DATA[subId]?.groups?.length || 0) {
  const frame = document.createElement('button');
  frame.type = 'button';
  frame.className = 'page-title-card pressable';
  frame.dataset.bannerReady = 'false';
  frame.dataset.groupCount = String(groupCount);
  frame.setAttribute('aria-hidden', 'true');
  frame.dataset.imageLayout = 'square';
  frame.setAttribute('aria-label', `${group.label || ''} 상세 정보 보기`);
  const media = document.createElement('span');
  media.className = 'page-title-media';
  const fallback = () => {
    const icon = document.createElement('span');
    icon.className = 'page-title-icon';
    icon.textContent = group.icon || '◆';
    media.replaceChildren(icon);
    frame.dataset.imageLayout = 'square';
  };
  fallback();
  const mountAssets = ({ plate, image }) => {
    if (!plate) return; // Failure never exposes content without its plate.
    const previousFrame = plate.closest('.page-title-card');
    if (previousFrame && previousFrame !== frame) {
      previousFrame.dataset.bannerReady = 'false';
      previousFrame.setAttribute('aria-hidden', 'true');
    }
    frame.prepend(plate);
    if (image) {
      const ratio = image.naturalWidth / image.naturalHeight;
      frame.dataset.imageLayout = ratio < 0.9 ? 'portrait'
        : ratio > 1.6 ? 'wide' : ratio > 1.1 ? 'landscape' : 'square';
      media.replaceChildren(image);
      if (['portrait', 'wide'].includes(frame.dataset.imageLayout)) {
        titleImageClipObserver.observe(image);
        updateTitleImageClip(image);
      }
    }
    frame.dataset.bannerReady = 'true';
    frame.setAttribute('aria-hidden', 'false');
  };
  const copy = document.createElement('span');
  copy.className = 'page-title-copy';
  const title = document.createElement('span');
  title.className = 'page-title-heading';
  title.textContent = group.label || '';
  copy.appendChild(title);
  if (group.description?.trim()) {
    const description = document.createElement('span');
    description.className = 'page-title-description';
    description.textContent = group.description;
    copy.appendChild(description);
  }
  const footer = document.createElement('span');
  footer.className = 'page-title-footer';
  const hint = document.createElement('span');
  hint.className = 'page-title-hint';
  hint.textContent = '터치하여 상세 정보 보기';
  if (!CARD_DATA[subId]?.hideCardTotals) {
    const count = document.createElement('span');
    count.className = 'page-title-count';
    count.textContent = String((group.cards || []).filter(card => !isSectionItem(card)).length);
    footer.appendChild(count);
  }
  frame.append(hint, media, copy, footer);
  const assets = preparedAssets || getPreparedTitleAssets(group);
  if (assets) mountAssets(assets);
  else prepareTitleAssets(group).then(assets => {
    if (frame.isConnected) mountAssets(assets);
  });
  frame.addEventListener('click', () => {
    const parent = getInfoPanelContext(true);
    closeCardInfo();
    openLocationInfo({ item: group, isTitleCard: true,
      description: group.description?.trim() ? group.description : parent.description,
      detail: group.detail?.trim() ? group.detail : parent.detail });
  });
  return frame;
}


// Interactive back previews are isolated in a shadow root: no duplicate document IDs,
// event handlers, or app state are introduced by visual copies of previous screens.
window.BackSwipeMotion=(()=> {
  let busy=false, css=null;
  function snapshot(source) {
    const clone=source.cloneNode(true), originals=[source,...source.querySelectorAll('*')], copies=[clone,...clone.querySelectorAll('*')];
    const index=new Map(originals.map((node,i)=>[node,i]));
    source.getAnimations({subtree:true}).forEach(animation=> {
      const node=animation.effect?.target, copy=copies[index.get(node)];
      if(!copy || !(node instanceof Element))return;
      const paint=getComputedStyle(node);
      copy.style.animation='none';
      for(const property of ['opacity','transform','filter','visibility'])copy.style[property]=paint[property];
    });
    originals.forEach((node,i)=> {
      if(node.matches('input, textarea, select'))copies[i].value=node.value;
      const top=node.dataset.backScrollTop??node.scrollTop,left=node.dataset.backScrollLeft??node.scrollLeft;
      if(Number(top))copies[i].dataset.backScrollTop=top;
      if(Number(left))copies[i].dataset.backScrollLeft=left;
    });
    clone.classList.remove('back-motion-source','is-home-swiping');
    clone.style.removeProperty('transform');clone.style.removeProperty('transition');clone.style.removeProperty('clip-path');
    clone.querySelectorAll('.center-page').forEach(n=>{n.style.removeProperty('transform');n.style.removeProperty('transition');});
    return clone;
  }
  function begin(source,previous) {
    if(busy||!previous)return null;
    busy=true;
    const rect=source.getBoundingClientRect(), host=document.createElement('div');
    host.dataset.backPreview=previous.id;
    host.setAttribute('aria-hidden','true');host.inert=true;
    Object.assign(host.style,{position:'fixed',left:rect.left+'px',top:rect.top+'px',width:rect.width+'px',height:rect.height+'px',overflow:'hidden',zIndex:'149',pointerEvents:'none'});
    const shadow=host.attachShadow({mode:'open'}), style=document.createElement('style');
    if(css===null)css=Array.from(document.styleSheets).map(sheet=> {
      try {
        return Array.from(sheet.cssRules,rule=>rule.cssText.replace(/url\(\s*(["']?)(.*?)\1\s*\)/g,(match,quote,url)=> {
          if(url.startsWith('data:')||url.startsWith('#'))return match;
          return 'url("'+new URL(url,sheet.href||document.baseURI).href+'")';
        })).join('\n');
      } catch { return ''; }
    }).join('\n');
    style.textContent=css+'\n.screen{position:absolute!important;inset:0!important;width:100%!important;max-width:none!important;height:100%!important;margin:0!important;opacity:1!important;visibility:visible!important;transform:none!important;transition:none!important;pointer-events:none!important}.home-return-cue{display:none!important}';
    const visual=snapshot(previous);visual.classList.add('active');
    shadow.append(style,visual);document.body.appendChild(host);
    visual.querySelectorAll('[data-back-scroll-top], [data-back-scroll-left]').forEach(n=>{n.scrollTop=Number(n.dataset.backScrollTop||0);n.scrollLeft=Number(n.dataset.backScrollLeft||0);});
    const inline=source.getAttribute('style');
    source.classList.add('back-motion-source');source.style.transition='none';
    let offset=0,settling=false;
    function move(value) { if(settling)return;offset=Math.max(0,Math.min(value,rect.width));source.style.transform=`translate3d(${offset}px,0,0)`;source.style.clipPath=`inset(0 ${offset}px 0 0)`; }
    move(0);
    async function finish(commit,action) {
      if(settling)return;settling=true;
      const end=commit?rect.width:0;
      const duration=matchMedia('(prefers-reduced-motion: reduce)').matches?0:Math.max(140,Math.min(260,Math.abs(end-offset)*.7));
      const animation=source.animate([{transform:`translate3d(${offset}px,0,0)`,clipPath:`inset(0 ${offset}px 0 0)`},{transform:`translate3d(${end}px,0,0)`,clipPath:`inset(0 ${end}px 0 0)`}],{duration,easing:'cubic-bezier(.22,.61,.36,1)',fill:'forwards'});
      try { await animation.finished; if(commit)await action?.(); }
      finally { animation.cancel();if(inline===null)source.removeAttribute('style');else source.setAttribute('style',inline);source.classList.remove('back-motion-source');host.remove();busy=false; }
    }
    return {move,finish};
  }
  return {begin,snapshot,get busy(){return busy;}};
})();

// Entry screens and mining reuse the stationary hierarchy arrow. Refinery and
// storage alone reveal the previous screen, without an additional arrow.
(()=> {
  let gesture=null, suppressClickUntil=0;
  for(const screen of document.querySelectorAll('#screen-secret-room, #screen-idea-mine, #screen-create, #screen-narrative, #screen-creator-notebook, .notebook-volume')) {
    const cue=document.createElement('span');cue.className='home-return-cue';cue.setAttribute('aria-hidden','true');screen.appendChild(cue);
  }
  function route() {
    if(document.querySelector('.app-dialog-overlay.active, .detail-overlay.active, .status-overlay.active') || isExtraMenuOpen())return null;
    const screen=document.querySelector('.screen.active');
    if(screen?.id==='screen-idea-mine') {
      const back=window.IdeaMineBackRoute?.();
      if(back) {
        if(back.kind==='arrow')return {screen,kind:'arrow',commit:back.commit};
        const previous=BackSwipeMotion.snapshot(screen);
        previous.querySelectorAll('.mine-page').forEach(n=>n.hidden=n.id!=='mine-page-'+back.target);
        return {screen,previous,kind:'screen',commit:back.commit};
      }
      if(document.getElementById('mine-page-main').hidden)return null;
      return {screen,kind:'arrow',homeReturn:true,commit:()=>returnToSecretRoom('btn-idea-mine',{playSound:false})};
    } else if(screen?.id==='screen-create') {
      if(currentSubId||!document.getElementById('page-default').classList.contains('active')||canNavigateBackInTrail())return null;
    } else if(screen?.id==='screen-narrative') {
      return {screen,kind:'arrow',homeReturn:true,commit:()=>leaveNarrative({playSound:false})};
    } else if(screen?.classList.contains('notebook-volume')) {
      return {screen,kind:'arrow',homeReturn:true,commit:()=>returnToNotebook({playSound:false})};
    } else if(screen?.id==='screen-creator-notebook') {
      return {screen,kind:'arrow',homeReturn:true,commit:()=>returnToSecretRoom('btn-creator-notebook',{playSound:false})};
    } else if(screen?.id!=='screen-secret-room')return null;
    return {screen,kind:'arrow',homeReturn:true,commit:()=>goHome({playSound:false})};
  }
  function resetGesture() {
    gesture?.screen.classList.remove('is-home-swiping');
    gesture=null;
  }
  function horizontalControl(target,screen) {
    if(target.closest('a, input, textarea, select, [contenteditable], .subnav-scroll, #bottom-nav'))return true;
    for(let node=target;node&&node!==screen;node=node.parentElement)if(node.scrollWidth>node.clientWidth+1 && /^(auto|scroll)$/.test(getComputedStyle(node).overflowX))return true;
    return false;
  }
  document.addEventListener('touchstart',e=> {
    if(gesture?.motion)gesture.motion.finish(false);
    resetGesture();if(e.touches.length!==1||BackSwipeMotion.busy)return;
    const back=route();if(!back||!back.screen.contains(e.target)||horizontalControl(e.target,back.screen))return;
    const t=e.touches[0],rect=back.screen.getBoundingClientRect();if(t.clientX-rect.left<16)return;
    gesture={...back,x:t.clientX,y:t.clientY,time:performance.now(),horizontal:false,furthest:0,motion:null};
  },{passive:true});
  document.addEventListener('touchmove',e=> {
    if(!gesture)return;
    if(e.touches.length!==1||!gesture.screen.classList.contains('active')) {gesture.motion?.finish(false);resetGesture();return;}
    const dx=e.touches[0].clientX-gesture.x,dy=e.touches[0].clientY-gesture.y;
    if(!gesture.horizontal) {
      if(Math.hypot(dx,dy)<6)return;
      if(dx<=0||dx<Math.abs(dy)*1.15) {resetGesture();return;}
      gesture.horizontal=true;
      if(gesture.kind==='screen')gesture.motion=BackSwipeMotion.begin(gesture.screen,gesture.previous);
      if(gesture.kind==='arrow')gesture.screen.classList.add('is-home-swiping');
      gesture.screen.querySelectorAll('.is-pressing').forEach(n=>n.classList.remove('is-pressing'));
    }
    gesture.furthest=Math.max(gesture.furthest,dx);
    gesture.motion?.move(dx);
    if(e.cancelable)e.preventDefault();
  },{passive:false});
  document.addEventListener('touchend',e=> {
    const g=gesture;resetGesture();if(!g||!g.horizontal)return;
    suppressClickUntil=performance.now()+400;
    const t=e.changedTouches[0],elapsed=Math.max(1,performance.now()-g.time);
    const threshold=Math.max(52,Math.min(80,g.screen.clientWidth*.14)),fast=g.furthest>=28&&g.furthest/elapsed>=.35;
    const commit=Boolean(t&&!e.touches.length&&Math.abs(t.clientY-g.y)<g.furthest*1.5&&(g.furthest>=threshold||fast));
    if(commit) {
      if(g.screen.id==='screen-create')UI_SOUND.play(WORKSPACE_BACK_SOUND);
      else if(g.homeReturn)playReturnSound();
      else UI_SOUND.play('paper3');
    }
    if(g.motion)g.motion.finish(commit,g.commit);else if(commit)g.commit();
  },{passive:true});
  function cancel(){gesture?.motion?.finish(false);resetGesture();}
  document.addEventListener('touchcancel',cancel,{passive:true});window.addEventListener('blur',cancel);
  document.addEventListener('click',e=>{if(BackSwipeMotion.busy||performance.now()<suppressClickUntil){e.preventDefault();e.stopImmediatePropagation();}},true);
})();

// The character studio entry retains its existing availability notice.
async function openCharacterShop() {
  await showAppNotice('인물 조각실은 준비 중입니다.');
  document.getElementById('btn-character-shop').focus({preventScroll:true});
}

// Mirror the label for the decorative gradient. The visible text remains a
// normal, opaque text node and supplies the button's accessible name.
document.querySelectorAll('#screen-home .home-menu-label').forEach(label => {
  const finish = document.createElement('span');
  finish.className = 'home-menu-metallic';
  finish.setAttribute('aria-hidden', 'true');
  finish.dataset.label = label.textContent;
  label.appendChild(finish);
});

// Track the original hit area so scaling the button does not cancel a press.
{
  const home = document.getElementById('screen-home');
  let press = null;

  function release() {
    press?.button.classList.remove('is-pressing');
    press = null;
  }

  home.addEventListener('pointerdown', event => {
    const button = event.target.closest('.home-link');
    if (!button || !event.isPrimary || event.button !== 0) return;
    release();
    press = { button, id: event.pointerId, bounds: button.getBoundingClientRect() };
    button.classList.add('is-pressing');
  }, { passive: true });

  document.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId) return;
    const { left, right, top, bottom } = press.bounds;
    if (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom) release();
  }, { passive: true });

  function endPress(event) {
    if (press?.id === event.pointerId) release();
  }

  document.addEventListener('pointerup', endPress, { passive: true });
  document.addEventListener('pointercancel', endPress, { passive: true });
  window.addEventListener('blur', release);
}
