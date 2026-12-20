(() => {
  const assets = 'assets/sundae-builder/';
  const baseStep = document.querySelector('#base-step');
  const scoopStep = document.querySelector('#scoop-step');
  const art = document.querySelector('#assembly-art');
  const cupLayer = document.querySelector('#cup-layer');
  const scoopSeat = document.querySelector('#scoop-seat');
  const result = document.querySelector('#result');
  const grid = document.querySelector('#flavors');
  const search = document.querySelector('#find-flavor');
  const message = document.querySelector('#stock-message');
  const retry = document.querySelector('#retry-stock');
  const pickup = document.querySelector('#pickup');
  const pickupLink = document.querySelector('#continue-pickup');
  const stockStore = window.SweetEscapeStock;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let baseButton;
  let baseReady = false;
  let baseStill;
  let clip;
  let clipTimeout;
  let flavors = [];
  let selectedFlavor;
  let selectedPhoto;
  let scoopReady = false;
  let loadingStock = false;

  function removeClip() {
    clearTimeout(clipTimeout);
    if (!clip) return;
    const old = clip;
    clip = null;
    old.remove();
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  function finishBase() {
    clearTimeout(clipTimeout);
    baseReady = true;
    placeScoop();
  }

  async function showBaseStill() {
    const still = baseStill;
    if (!still || baseReady || still.hasAttribute('src')) return;
    still.src = assets + baseButton.dataset.base + '-cup.webp';
    try {
      await still.decode();
    } catch {
      if (still === baseStill && !baseReady) result.textContent = 'The cup couldn’t load. Choose your base again to retry.';
      return;
    }
    if (still !== baseStill || baseReady) return;
    cupLayer.replaceChildren(still);
    removeClip();
    finishBase();
  }

  function showBase(button) {
    baseButton = button;
    baseReady = false;
    baseStill = new Image();
    baseStill.alt = '';
    clearScoop();
    art.dataset.base = button.dataset.base;
    pickupLink.href = `https://www.doordash.com/store/52781043/item/${button.dataset.doordashItem}?should_navigate_to_store=true&utm_source=in_app_share`;
    document.querySelector('#base-name').textContent = button.textContent.trim();
    baseStep.hidden = true;
    scoopStep.hidden = false;
    search.value = '';
    filterFlavors();
    document.querySelector('#scoop-heading').focus({preventScroll: true});
    scoopStep.scrollIntoView({block: 'start'});

    if (motion.matches) {
      showBaseStill();
    } else {
      const video = document.createElement('video');
      clip = video;
      video.muted = true;
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.src = assets + button.dataset.base + '.mp4';
      const reveal = () => video.classList.add('has-frame');
      video.addEventListener('loadeddata', reveal, {once: true});
      video.addEventListener('playing', reveal, {once: true});
      // A naturally ended inline video keeps its last frame under the scoop.
      video.addEventListener('ended', () => { if (clip === video) finishBase(); }, {once: true});
      const fallback = () => { if (clip === video) showBaseStill(); };
      video.addEventListener('error', fallback, {once: true});
      cupLayer.replaceChildren(video);
      clipTimeout = setTimeout(fallback, 8000);
      video.play().catch(fallback);
    }
    refreshStock();
  }

  function clearScoop() {
    pickup.hidden = true;
    selectedFlavor = null;
    selectedPhoto = null;
    scoopReady = false;
    scoopSeat.replaceChildren();
    result.textContent = '';
    grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  }

  function scoopUrl(flavor) {
    return assets + 'scoops/' + encodeURIComponent(flavor.id) + '.webp';
  }

  function scoopThumbnail(flavor) {
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    image.loading = 'lazy';
    image.addEventListener('error', () => { image.src = flavor.image; }, {once: true});
    image.src = scoopUrl(flavor);
    return image;
  }

  function placeScoop() {
    if (!baseReady || !scoopReady || scoopSeat.firstChild === selectedPhoto) return;
    scoopSeat.replaceChildren(selectedPhoto);
    result.textContent = selectedFlavor.name + ' scoop';
    const photo = selectedPhoto;
    const showPickup = () => { if (selectedPhoto === photo) pickup.hidden = false; };
    const drop = photo.getAnimations().find(animation => animation.animationName === 'scoop-drop');
    if (drop) drop.finished.then(showPickup, showPickup);
    else showPickup();
  }

  async function chooseFlavor(flavor, button) {
    if (selectedFlavor?.id === flavor.id) return;
    pickup.hidden = true;
    grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
    button.setAttribute('aria-pressed', 'true');
    selectedFlavor = flavor;
    const photo = new Image();
    photo.alt = '';
    selectedPhoto = photo;
    scoopReady = false;
    // Keep the previous scoop on screen until the replacement is ready to paint.
    for (const url of [scoopUrl(flavor), flavor.image]) {
      photo.src = url;
      try {
        await photo.decode();
      } catch {
        if (selectedPhoto !== photo) return;
        continue;
      }
      if (selectedPhoto !== photo) return;
      scoopReady = true;
      placeScoop();
      return;
    }
    clearScoop();
    result.textContent = 'The scoop photo couldn’t load. Choose the flavor again to retry.';
  }

  function renderFlavors() {
    const buttons = flavors.map(flavor => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.flavor = flavor.id;
      button.setAttribute('aria-pressed', String(selectedFlavor?.id === flavor.id));
      button.append(scoopThumbnail(flavor), document.createTextNode(flavor.name));
      return button;
    });
    grid.replaceChildren(...buttons);
  }

  function normalizeSearch(value) {
    return value.toLowerCase().replace(/['‘’]/g, "").replace(/&/g, " and ").replace(/[-‐‑‒–—(),]/g, " ").replace(/\s+/g, " ").trim();
  }

  function filterFlavors() {
    const query = normalizeSearch(search.value);
    let matches = 0;
    for (const button of grid.children) {
      button.hidden = !normalizeSearch(button.textContent).includes(query);
      if (!button.hidden) matches++;
    }
    if (flavors.length) message.textContent = matches ? '' : 'No in-stock scoops match your search.';
  }

  async function refreshStock() {
    if (loadingStock || !baseButton) return;
    loadingStock = true;
    retry.hidden = true;
    if (!flavors.length) message.textContent = 'Checking today’s scoop flavors…';
    try {
      const stock = await stockStore.load({fresh: true});
      const next = stockStore.availableScoops(stock);
      if (!next) throw new Error('Stock unavailable');
      const changed = next.length !== flavors.length || next.some((f,i) => f.id !== flavors[i].id);
      flavors = next;
      if (selectedFlavor && !flavors.some(f => f.id === selectedFlavor.id)) {
        clearScoop();
        result.textContent = 'That scoop is no longer in stock.';
      }
      if (changed) renderFlavors();
      search.disabled = !flavors.length;
      message.textContent = flavors.length ? '' : 'No scoop flavors are in stock right now.';
      filterFlavors();
    } catch {
      flavors = [];
      clearScoop();
      grid.replaceChildren();
      search.disabled = true;
      message.textContent = 'Today’s scoop flavors couldn’t load.';
      retry.hidden = false;
    } finally {
      loadingStock = false;
    }
  }

  baseStep.addEventListener('click', event => {
    const button = event.target.closest('button[data-base]');
    if (button) showBase(button);
  });
  document.querySelector('#change-base').addEventListener('click', () => {
    const previous = baseButton;
    baseButton = null;
    baseStill = null;
    removeClip();
    clearScoop();
    cupLayer.replaceChildren();
    scoopStep.hidden = true;
    baseStep.hidden = false;
    const url = new URL(window.location.href);
    if (url.searchParams.has('base')) {
      url.searchParams.delete('base');
      window.history.replaceState(window.history.state, '', url);
    }
    previous.focus();
  });
  grid.addEventListener('click', event => {
    const button = event.target.closest('button[data-flavor]');
    if (!button) return;
    const flavor = flavors.find(f => f.id === button.dataset.flavor);
    if (flavor) chooseFlavor(flavor, button);
  });
  search.addEventListener('input', filterFlavors);
  retry.addEventListener('click', refreshStock);
  motion.addEventListener('change', () => { if (motion.matches && clip && !baseReady) { clip.pause(); showBaseStill(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshStock(); });
  window.addEventListener('pageshow', event => { if (event.persisted) refreshStock(); });
  setInterval(() => { if (!document.hidden) refreshStock(); }, 60000);

  // Product links may select only an existing base with its own pickup item.
  const requestedBase = new URLSearchParams(window.location.search).get('base');
  const initialBase = Array.from(baseStep.querySelectorAll('button[data-base]'))
    .find(button => button.dataset.base === requestedBase);
  if (initialBase) showBase(initialBase);
})();
