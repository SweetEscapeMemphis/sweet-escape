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
  const stockStore = window.SweetEscapeStock;
  const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

  let baseButton;
  let baseReady = false;
  let clip;
  let clipTimeout;
  let flavors = [];
  let selectedFlavor;
  let selectedPhoto;
  let loadingStock = false;

  function removeClip() {
    clearTimeout(clipTimeout);
    if (!clip) return;
    const old = clip;
    clip = null;
    old.pause();
    old.removeAttribute('src');
    old.load();
  }

  function finishBase() {
    if (!baseButton || baseReady) return;
    removeClip();
    const cup = new Image();
    cup.alt = '';
    cup.src = assets + baseButton.dataset.base + '-cup.webp';
    cupLayer.replaceChildren(cup);
    baseReady = true;
    placeScoop();
  }

  function showBase(button) {
    baseButton = button;
    baseReady = false;
    clearScoop();
    art.dataset.base = button.dataset.base;
    document.querySelector('#base-name').textContent = button.textContent.trim();
    baseStep.hidden = true;
    scoopStep.hidden = false;
    search.value = '';
    filterFlavors();
    document.querySelector('#scoop-heading').focus({preventScroll: true});
    scoopStep.scrollIntoView({block: 'start'});

    if (motion.matches) {
      finishBase();
    } else {
      const video = document.createElement('video');
      clip = video;
      video.muted = true;
      video.playsInline = true;
      video.disablePictureInPicture = true;
      video.src = assets + button.dataset.base + '.mp4';
      const complete = () => { if (clip === video) finishBase(); };
      video.addEventListener('ended', complete, {once: true});
      video.addEventListener('error', complete, {once: true});
      cupLayer.replaceChildren(video);
      clipTimeout = setTimeout(complete, 8000);
      video.play().catch(complete);
    }
    refreshStock();
  }

  function clearScoop() {
    selectedFlavor = null;
    selectedPhoto = null;
    scoopSeat.replaceChildren();
    result.textContent = '';
    grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
  }

  function scoopImage(flavor, lazy = false) {
    const image = new Image();
    image.alt = '';
    image.decoding = 'async';
    if (lazy) image.loading = 'lazy';
    image.addEventListener('error', () => {
      // Newly cataloged flavors can use the same photo as In Stock Today immediately.
      image.src = flavor.image;
    }, {once: true});
    image.src = assets + 'scoops/' + encodeURIComponent(flavor.id) + '.webp';
    return image;
  }

  function placeScoop() {
    if (!baseReady || !selectedPhoto?.complete || !selectedPhoto.naturalWidth || scoopSeat.firstChild === selectedPhoto) return;
    scoopSeat.replaceChildren(selectedPhoto);
    result.textContent = selectedFlavor.name + ' scoop';
  }

  function chooseFlavor(flavor, button) {
    clearScoop();
    selectedFlavor = flavor;
    button.setAttribute('aria-pressed', 'true');
    const photo = scoopImage(flavor);
    selectedPhoto = photo;
    const placeIfCurrent = () => { if (selectedPhoto === photo) placeScoop(); };
    photo.addEventListener('load', placeIfCurrent, {once: true});
    photo.addEventListener('error', () => {
      if (selectedPhoto === photo && photo.complete && !photo.naturalWidth) {
        result.textContent = 'The scoop photo couldn’t load. Choose the flavor again to retry.';
      }
    });
    placeIfCurrent();
  }

  function renderFlavors() {
    const buttons = flavors.map(flavor => {
      const button = document.createElement('button');
      button.type = 'button';
      button.dataset.flavor = flavor.id;
      button.setAttribute('aria-pressed', String(selectedFlavor?.id === flavor.id));
      button.append(scoopImage(flavor, true), document.createTextNode(flavor.name));
      return button;
    });
    grid.replaceChildren(...buttons);
  }

  function filterFlavors() {
    const query = search.value.trim().toLocaleLowerCase();
    let matches = 0;
    for (const button of grid.children) {
      button.hidden = !button.textContent.toLocaleLowerCase().includes(query);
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
    removeClip();
    clearScoop();
    cupLayer.replaceChildren();
    scoopStep.hidden = true;
    baseStep.hidden = false;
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
  motion.addEventListener('change', () => { if (motion.matches && clip) finishBase(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshStock(); });
  window.addEventListener('pageshow', event => { if (event.persisted) refreshStock(); });
  setInterval(() => { if (!document.hidden) refreshStock(); }, 60000);
})();
