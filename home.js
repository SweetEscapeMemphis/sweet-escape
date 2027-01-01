(function () {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const revealItems = Array.from(document.querySelectorAll("[data-reveal]"));
  const reviewCarousel = document.querySelector("[data-review-carousel]");
  initializeSundaeFilm();

  const menu = document.querySelector(".shop-menu");
  if (menu) {
    document.addEventListener("click", (event) => {
      if (!menu.contains(event.target)) menu.open = false;
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && menu.open) {
        menu.open = false;
        menu.querySelector("summary").focus();
      }
    });
    menu.addEventListener("focusout", (event) => {
      if (event.relatedTarget && !menu.contains(event.relatedTarget)) menu.open = false;
    });
  }

  initializeSpecialtyCarousel();
  initializeHomeStock();
  createReviewCarousel(reviewCarousel, reduceMotion);

  if (reduceMotion || !("IntersectionObserver" in window)) {
    revealItems.forEach((item) => item.classList.add("is-visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        }
      }
    },
    { rootMargin: "0px", threshold: 0.01 }
  );

  revealItems.forEach((item) => observer.observe(item));

  function initializeSpecialtyCarousel() {
    const carousel = document.querySelector("[data-specialty-carousel]");
    const items = window.SWEET_ESCAPE_SPECIALTIES?.items || [];
    if (!carousel || items.length < 2) return;

    const stage = carousel.querySelector(".specialty-photos");
    const link = carousel.querySelector(".specialty-caption");
    const name = carousel.querySelector("[data-specialty-name]");
    const playback = carousel.querySelector("[data-playback]");
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let index = 0;
    let playing = !motion.matches;
    let timer;

    const images = items.map((item, position) => {
      const image = position === 0 ? stage.querySelector("img") : new Image();
      image.src = item.image;
      image.alt = item.alt || item.name;
      image.width = item.width;
      image.height = item.height;
      if (position > 0) {
        image.decoding = "async";
        image.setAttribute("aria-hidden", "true");
        stage.append(image);
      }
      return image;
    });

    function show(next) {
      images[index].classList.remove("current-photo");
      images[index].setAttribute("aria-hidden", "true");
      index = (next + items.length) % items.length;
      images[index].classList.add("current-photo");
      images[index].removeAttribute("aria-hidden");
      name.textContent = items[index].name;
      link.href = `/specialties/${items[index].id}/`;
    }

    function updatePlayback() {
      clearInterval(timer);
      const action = playing ? "Pause" : "Play";
      playback.textContent = action;
      playback.setAttribute("aria-label", `${action} specialty carousel`);
      if (playing && !document.hidden) {
        timer = setInterval(() => show(index + 1), 2000);
      }
    }

    function step(direction) {
      playing = false;
      updatePlayback();
      show(index + direction);
    }

    playback.addEventListener("click", () => {
      playing = !playing;
      updatePlayback();
    });
    carousel.querySelector("[data-previous]").addEventListener("click", () => step(-1));
    carousel.querySelector("[data-next]").addEventListener("click", () => step(1));
    link.addEventListener("focus", () => {
      playing = false;
      updatePlayback();
    });
    motion.addEventListener("change", () => {
      if (motion.matches) {
        playing = false;
        updatePlayback();
      }
    });
    document.addEventListener("visibilitychange", updatePlayback);
    carousel.querySelector(".specialty-controls").hidden = false;
    show(0);
    updatePlayback();
  }

  async function initializeHomeStock() {
    const store = window.SweetEscapeStock;
    if (!store) return;
    const items = store.availableItems(await store.load());
    if (!items) return;

    const total = items.length;
    const noun = total === 1 ? "treat" : "treats";
    const stockTitle = document.querySelector("#menu-band-title");
    if (stockTitle) {
      const count = document.createElement("strong");
      count.textContent = String(total);
      stockTitle.replaceChildren(count, ` ${noun} on the menu`);
    }
    const section = document.querySelector(".case-today");
    if (!section || !total) return;
    const template = section.querySelector("#case-card-template");
    const grid = section.querySelector("[data-case-items]");
    const labels = { Scoops: "Super premium scoop", Yogurt: "Frozen yogurt", Gelato: "Gelato", Specialties: "Specialty" };
    const available = items.filter((item) => item.image);
    const featured = [];
    for (const type of Object.keys(labels)) {
      const item = available.find((candidate) => candidate.type === type);
      if (item) featured.push(item);
    }
    const picks = [...new Set([...featured, ...available])].slice(0, 3);
    for (const item of picks) {
      const card = template.content.firstElementChild.cloneNode(true);
      card.href = item.href;
      const photo = card.querySelector("img");
      photo.src = item.image;
      if (item.srcset) {
        photo.sizes = "(max-width: 640px) 100px, 240px";
        photo.srcset = item.srcset;
      }
      card.querySelector(".case-type").textContent = item.type === "Gelato" ? item.category : labels[item.type];
      card.querySelector("h3").textContent = item.name;
      grid.append(card);
    }
    section.querySelector("[data-stock-cta]").textContent = `See all ${total} ${noun}`;
    section.hidden = !picks.length;
  }

  function initializeSundaeFilm() {
    const story = document.querySelector(".sundae-film");
    if (!story) return;
    const stage = story.querySelector(".sundae-film-stage");
    const video = story.querySelector("video");
    let failed = Boolean(video.error);
    const header = document.querySelector(".home-topbar");

    function updateHeaderHeight() {
      const height = header && getComputedStyle(header).position === "sticky" ? header.offsetHeight : 0;
      story.style.setProperty("--film-header-height", `calc(${height}px + var(--welcome-height, 0px))`);
    }
    updateHeaderHeight();
    if (header && "ResizeObserver" in window) new ResizeObserver(updateHeaderHeight).observe(header);
    else window.addEventListener("resize", updateHeaderHeight);

    if (!("IntersectionObserver" in window) || navigator.connection?.saveData) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let inView = false;
    let scheduled = 0;

    function syncWithScroll() {
      scheduled = 0;
      const distance = story.offsetHeight - stage.offsetHeight;
      if (distance <= 0 || !Number.isFinite(video.duration) || video.seeking) return;
      const top = parseFloat(getComputedStyle(stage).top) || 0;
      const progress = Math.min(1, Math.max(0, (top - story.getBoundingClientRect().top) / distance));
      const lastFrame = Math.max(0, Math.round(video.duration * 60) - 1);
      const time = Math.round(progress * lastFrame) / 60;
      if (Math.abs(time - video.currentTime) > 1 / 120) video.currentTime = time;
    }

    function scheduleSync() {
      if (inView && !motion.matches && !scheduled) {
        scheduled = requestAnimationFrame(syncWithScroll);
      }
    }

    function updateCupVisibility() {
      // Frame 28 is the first 60 fps frame with the entire cup inside the picture.
      const entering = !motion.matches && !failed && Math.round(video.currentTime * 60) < 28;
      story.classList.toggle("cup-entering", entering);
    }

    function updateMode() {
      const enabled = !motion.matches && !failed;
      story.classList.toggle("scroll-enabled", enabled);
      story.classList.toggle("film-frame-ready", video.readyState >= video.HAVE_CURRENT_DATA);
      updateCupVisibility();
      scheduleSync();
    }

    video.addEventListener("play", () => video.pause());
    video.addEventListener("loadedmetadata", updateMode);
    video.addEventListener("loadeddata", updateMode);
    video.addEventListener("canplay", updateMode);
    video.addEventListener("error", () => {
      failed = true;
      updateMode();
    }, true);
    video.addEventListener("seeked", () => {
      updateCupVisibility();
      scheduleSync();
    });
    motion.addEventListener("change", updateMode);
    new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      scheduleSync();
    }).observe(story);
    window.addEventListener("scroll", scheduleSync, { passive: true });
    window.addEventListener("resize", scheduleSync);
    updateMode();
  }

  function createReviewCarousel(root, prefersReducedMotion) {
    if (!root) return;

    const track = root.querySelector("[data-review-track]");
    const previousButton = root.querySelector("[data-review-prev]");
    const nextButton = root.querySelector("[data-review-next]");
    const currentLabel = root.querySelector("[data-review-current]");
    const cards = Array.from(root.querySelectorAll(".google-review-card"));

    if (!track || !previousButton || !nextButton || !currentLabel || !cards.length) return;

    let activeIndex = 0;
    let carouselFrame = 0;

    previousButton.addEventListener("click", () => moveTo(activeIndex - 1));
    nextButton.addEventListener("click", () => moveTo(activeIndex + 1));
    track.addEventListener("scroll", scheduleCarouselUpdate, { passive: true });
    track.addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") {
        event.preventDefault();
        moveTo(activeIndex - 1);
      }

      if (event.key === "ArrowRight") {
        event.preventDefault();
        moveTo(activeIndex + 1);
      }
    });

    if ("ResizeObserver" in window) {
      const resizeObserver = new ResizeObserver(scheduleCarouselUpdate);
      resizeObserver.observe(track);
    } else {
      window.addEventListener("resize", scheduleCarouselUpdate);
    }

    updateControls();

    function moveTo(index) {
      activeIndex = Math.min(cards.length - 1, Math.max(0, index));
      const firstOffset = cards[0].offsetLeft;
      const maximumScroll = Math.max(0, track.scrollWidth - track.clientWidth);
      const destination = Math.min(maximumScroll, cards[activeIndex].offsetLeft - firstOffset);

      track.scrollTo({
        left: destination,
        behavior: prefersReducedMotion ? "auto" : "smooth",
      });
      updateControls();
    }

    function scheduleCarouselUpdate() {
      if (carouselFrame) return;
      carouselFrame = requestAnimationFrame(() => {
        carouselFrame = 0;
        updateActiveIndex();
        updateControls();
      });
    }

    function updateActiveIndex() {
      const maximumScroll = Math.max(0, track.scrollWidth - track.clientWidth);

      if (maximumScroll - track.scrollLeft <= 3) {
        activeIndex = cards.length - 1;
        return;
      }

      const firstOffset = cards[0].offsetLeft;
      let nearestDistance = Infinity;

      cards.forEach((card, index) => {
        const distance = Math.abs(card.offsetLeft - firstOffset - track.scrollLeft);
        if (distance < nearestDistance) {
          nearestDistance = distance;
          activeIndex = index;
        }
      });
    }

    function updateControls() {
      currentLabel.textContent = String(activeIndex + 1);
      previousButton.disabled = activeIndex === 0;
      nextButton.disabled = activeIndex === cards.length - 1;
    }
  }

})();
