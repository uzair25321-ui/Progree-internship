async function loadHero() {
  const host = document.querySelector('#hero');
  if (!host) return;
  let banners = [];
  try {
    const response = await fetch('/api/banners');
    if (response.ok) banners = (await response.json()).banners || [];
  } catch {}
  if (!banners.length) return;
  host.hidden = false;
  host.replaceChildren();
  const countdowns = [];
  const slides = banners.map((banner, index) => {
    const slide = document.createElement('div');
    slide.className = `hero__slide${index === 0 ? ' active' : ''}`;
    const media = document.createElement('div');
    media.className = 'hero__media';
    const img = document.createElement('img');
    img.src = banner.image;
    img.alt = banner.title;
    img.classList.add('img-fade');
    img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
    media.appendChild(img);
    const scrim = document.createElement('div');
    scrim.className = 'hero__scrim';
    const content = document.createElement('div');
    content.className = 'hero__content';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'hero__eyebrow';
    eyebrow.textContent = 'Featured offer';
    content.appendChild(eyebrow);
    const title = document.createElement('h1');
    title.className = 'hero__title';
    title.textContent = banner.title;
    content.appendChild(title);
    if (banner.text) {
      const text = document.createElement('p');
      text.className = 'hero__text';
      text.textContent = banner.text;
      content.appendChild(text);
    }
    if (banner.end_at) {
      const timer = document.createElement('div');
      timer.className = 'hero__countdown';
      timer.textContent = `⏱ Ends in ${countdownText(banner.end_at)}`;
      countdowns.push({ timer, endAt: banner.end_at });
      content.appendChild(timer);
    }
    const cta = document.createElement('div');
    cta.className = 'hero__cta';
    const btn = document.createElement('a');
    btn.className = 'hero__btn';
    btn.href = banner.link || '/shop.html';
    btn.innerHTML = 'Shop now <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 5l7 7-7 7"/></svg>';
    cta.appendChild(btn);
    content.appendChild(cta);
    slide.append(media, scrim, content);
    host.appendChild(slide);
    return slide;
  });
  if (countdowns.length) setInterval(() => countdowns.forEach(({ timer, endAt }) => { timer.textContent = `⏱ Ends in ${countdownText(endAt)}`; }), 1000);

  if (slides.length > 1) {
    const nav = document.createElement('div');
    nav.className = 'hero__nav';
    const dots = document.createElement('div');
    dots.className = 'hero__dots';
    const arrows = document.createElement('div');
    arrows.className = 'hero__arrows';
    const prev = document.createElement('button');
    prev.type = 'button'; prev.className = 'hero__arrow'; prev.textContent = '‹'; prev.setAttribute('aria-label', 'Previous slide');
    const next = document.createElement('button');
    next.type = 'button'; next.className = 'hero__arrow'; next.textContent = '›'; next.setAttribute('aria-label', 'Next slide');
    arrows.append(prev, next);
    nav.append(dots, arrows);
    host.appendChild(nav);
    let current = 0;
    const dotButtons = slides.map((_, i) => {
      const dot = document.createElement('button');
      dot.type = 'button'; dot.className = `hero__dot${i === 0 ? ' active' : ''}`; dot.setAttribute('aria-label', `Go to slide ${i + 1}`);
      dots.appendChild(dot);
      return dot;
    });
    const show = i => {
      current = (i + slides.length) % slides.length;
      slides.forEach((slide, n) => slide.classList.toggle('active', n === current));
      dotButtons.forEach((dot, n) => dot.classList.toggle('active', n === current));
    };
    let timer = null;
    const stopAuto = () => { if (timer) { clearInterval(timer); timer = null; } };
    const startAuto = () => {
      stopAuto();
      if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        timer = setInterval(() => { if (!document.hidden) show(current + 1); }, 5500);
      }
    };
    dotButtons.forEach((dot, i) => dot.addEventListener('click', () => { show(i); startAuto(); }));
    prev.addEventListener('click', () => { show(current - 1); startAuto(); });
    next.addEventListener('click', () => { show(current + 1); startAuto(); });
    let startX = null;
    host.addEventListener('touchstart', e => { startX = e.touches[0].clientX; }, { passive: true });
    host.addEventListener('touchend', e => {
      if (startX === null) return;
      const dx = e.changedTouches[0].clientX - startX;
      if (Math.abs(dx) > 40) { show(current + (dx < 0 ? 1 : -1)); startAuto(); }
      startX = null;
    }, { passive: true });
    host.addEventListener('mouseenter', stopAuto);
    host.addEventListener('mouseleave', startAuto);
    startAuto();
  }
}

async function loadHome() {
  const categoriesHost = document.querySelector('#categories');
  const featuredHost = document.querySelector('#featured');
  skeletonCards(4, categoriesHost);
  skeletonCards(4, featuredHost);
  try {
    const [categoriesResponse, productsResponse] = await Promise.all([
      fetch('/api/categories'),
      fetch('/api/products?limit=4&sort=recommended')
    ]);
    const categoriesData = await categoriesResponse.json();
    const productsData = await productsResponse.json();
    categoriesHost.replaceChildren();
    categoriesData.categories.forEach(category => {
      const tile = document.createElement('a');
      tile.className = 'category-tile fade-up';
      tile.href = `/category.html?slug=${encodeURIComponent(category.slug)}`;
      const media = document.createElement('div');
      media.className = 'category-tile__media';
      const img = document.createElement('img');
      img.src = category.profile_image || '/assets/placeholder.svg';
      img.alt = category.name;
      img.loading = 'lazy';
      img.classList.add('img-fade');
      img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
      media.appendChild(img);
      const name = document.createElement('div');
      name.className = 'category-tile__name';
      name.textContent = category.name;
      tile.append(media, name);
      categoriesHost.appendChild(tile);
    });
    featuredHost.replaceChildren();
    productsData.products.forEach((product, i) => featuredHost.appendChild(productCard(product, i)));
    observeFadeUp();
    countUpStats();
  } catch {
    categoriesHost.textContent = 'Unable to load categories.';
    featuredHost.textContent = 'Unable to load products.';
  }
}

loadHero();
loadHome();
