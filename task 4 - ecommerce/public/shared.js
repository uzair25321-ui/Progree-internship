const navbarHost = document.querySelector('#navbar');

function money(cents) {
  return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(Number(cents || 0) / 100);
}
function statusKey(status) {
  return String(status || 'pending').toLowerCase().replace(/[^a-z]/g, '');
}
function countdownText(endAt) {
  const remaining = new Date(endAt).getTime() - Date.now();
  if (remaining <= 0) return 'Ended';
  const total = Math.floor(remaining / 1000);
  const d = Math.floor(total / 86400), h = Math.floor((total % 86400) / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
  const pad = n => String(n).padStart(2, '0');
  return d > 0 ? `${d}d ${pad(h)}h ${pad(m)}m ${pad(s)}s` : `${pad(h)}h ${pad(m)}m ${pad(s)}s`;
}

function showToast(message, isError = false) {
  let toast = document.querySelector('#globalToast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'globalToast';
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.className = `toast show${isError ? ' error' : ''}`;
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => { toast.className = 'toast'; }, 2800);
}

function setLoading(button, loading, label = 'Please wait...') {
  if (!button) return;
  if (loading) {
    button.dataset.label = button.dataset.label || button.textContent;
    button.disabled = true;
    button.classList.add('is-loading');
    button.innerHTML = '<span class="spinner" aria-hidden="true"></span><span class="btn-label"></span>';
  } else {
    button.disabled = false;
    button.classList.remove('is-loading');
    button.textContent = button.dataset.label || label;
  }
}

function iconSvg(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const paths = {
    menu: [['path', { d: 'M4 6h16M4 12h16M4 18h16' }]],
    cart: [['path', { d: 'M3 4h2l2.2 10h10l2-7H6' }], ['circle', { cx: 9, cy: 19, r: 1 }], ['circle', { cx: 17, cy: 19, r: 1 }]]
  };
  (paths[name] || []).forEach(([tag, attrs]) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
    svg.appendChild(el);
  });
  return svg;
}

async function currentUser() {
  try {
    const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
    if (!response.ok) return null;
    return (await response.json()).user;
  } catch { return null; }
}

async function logout() {
  try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
  location.href = '/';
}

function logoutButton(className) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = className;
  button.textContent = 'Logout';
  button.addEventListener('click', logout);
  return button;
}

function countUpStats(root = document) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.querySelectorAll('.stat-card strong, .admin-stat-card strong').forEach(el => {
    if (el.dataset.counted) return;
    const match = el.textContent.match(/^([^0-9]*)(\d[\d,]*(?:\.\d+)?)(.*)$/);
    if (!match) return;
    const [, prefix, raw, suffix] = match;
    const original = el.textContent;
    const target = Number(raw.replace(/,/g, ''));
    if (!Number.isFinite(target) || target <= 0) return;
    el.dataset.counted = '1';
    const decimals = raw.includes('.') ? raw.split('.')[1].length : 0;
    const format = value => prefix + (decimals ? value.toFixed(decimals) : Math.round(value).toLocaleString()) + suffix;
    const start = performance.now();
    const step = now => {
      const progress = Math.min(1, (now - start) / 420);
      el.textContent = format(target * (1 - Math.pow(1 - progress, 3)));
      if (progress < 1) requestAnimationFrame(step);
      else el.textContent = original;
    };
    requestAnimationFrame(step);
  });
}

function linkEl(label, href, className) {
  const link = document.createElement('a');
  link.href = href;
  link.textContent = label;
  if (className) link.className = className;
  if (location.pathname === href) link.classList.add('active');
  return link;
}

function searchForm(className, inputClass = 'input') {
  const form = document.createElement('form');
  form.className = className;
  form.action = '/shop.html';
  const input = document.createElement('input');
  input.className = inputClass;
  input.name = 'search';
  input.type = 'search';
  input.placeholder = 'Search products';
  input.setAttribute('aria-label', 'Search products');
  form.appendChild(input);
  form.addEventListener('submit', event => {
    event.preventDefault();
    location.href = `/shop.html?search=${encodeURIComponent(input.value.trim())}`;
  });
  return form;
}

async function renderOfferBar() {
  const host = document.querySelector('#offerBar');
  if (!host || sessionStorage.getItem('offerBarDismissed')) return;
  try {
    const response = await fetch('/api/offer-bar');
    const data = await response.json();
    if (!response.ok || !data.offer) return;
    const { title, percentage, endAt } = data.offer;
    host.hidden = false;
    host.replaceChildren();
    const inner = document.createElement('div');
    inner.className = 'container offer-bar__inner';
    const text = document.createElement('span');
    text.className = 'offer-bar__text';
    text.textContent = `${title} — ${percentage}% off`;
    const timer = document.createElement('span');
    timer.className = 'offer-bar__timer';
    timer.textContent = countdownText(endAt);
    const shop = document.createElement('a');
    shop.className = 'offer-bar__link';
    shop.href = '/shop.html';
    shop.textContent = 'Shop now';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'offer-bar__close';
    close.setAttribute('aria-label', 'Dismiss offer');
    close.textContent = '×';
    close.addEventListener('click', () => {
      sessionStorage.setItem('offerBarDismissed', '1');
      host.hidden = true;
    });
    inner.append(text, timer, shop, close);
    host.appendChild(inner);
    setInterval(() => {
      if (!host.hidden) timer.textContent = countdownText(endAt);
    }, 1000);
  } catch {}
}

// All category-driven UI (footer, navbar dropdown, mobile drawer) is populated from
// /api/categories and kept in sync so admin edits appear immediately, with no hardcoding.
let lastCategorySignature = '';
function categorySignature(categories) {
  return JSON.stringify(categories.map(c => [c.id, c.name, c.slug]));
}
function applyCategories(categories) {
  const links = () => categories.map(c => linkEl(c.name, `/category.html?slug=${encodeURIComponent(c.slug)}`));
  const drawerLinks = () => categories.map(c => linkEl(c.name, `/category.html?slug=${encodeURIComponent(c.slug)}`, 'drawer__link'));

  const footerList = document.querySelector('#footerCategories');
  if (footerList) {
    footerList.replaceChildren();
    const all = document.createElement('li');
    all.appendChild(linkEl('All products', '/shop.html'));
    footerList.appendChild(all);
    links().forEach(a => { const li = document.createElement('li'); li.appendChild(a); footerList.appendChild(li); });
  }
  const catMenu = document.querySelector('#catDropdownMenu');
  if (catMenu) catMenu.replaceChildren(...links());
  const catGroup = document.querySelector('#drawerCatGroup');
  if (catGroup) {
    catGroup.replaceChildren();
    const label = document.createElement('div');
    label.className = 'drawer__label';
    label.textContent = 'Categories';
    catGroup.append(label, ...drawerLinks());
  }
}
async function syncCategories() {
  try {
    const response = await fetch('/api/categories');
    if (!response.ok) return;
    const categories = (await response.json()).categories || [];
    const signature = categorySignature(categories);
    if (signature === lastCategorySignature) return;
    lastCategorySignature = signature;
    applyCategories(categories);
  } catch {}
}
function startCategorySync() {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) syncCategories(); });
  window.addEventListener('focus', syncCategories);
  setInterval(syncCategories, 4000);
}

async function renderFooter() {
  const host = document.querySelector('#footer');
  if (!host) return;
  host.className = 'footer';
  host.innerHTML = `
    <div class="container footer__grid">
      <div class="footer__brand"><strong>Storefront</strong><p>Simple products for everyday living.</p></div>
      <div><h3>Shop</h3><ul id="footerCategories"><li><a href="/shop.html">All products</a></li></ul></div>
      <div><h3>Account</h3><ul><li><a href="/dashboard.html">Dashboard</a></li><li><a href="/orders.html">Orders</a></li><li><a href="/profile.html">Profile</a></li></ul></div>
      <div><h3>Help</h3><ul><li><a href="/cart.html">Cart</a></li><li><a href="/checkout.html">Checkout</a></li></ul></div>
      <div class="footer__bottom">&copy; Storefront. All rights reserved.</div>
    </div>`;
  try {
    const response = await fetch('/api/categories');
    if (!response.ok) return;
    const categories = (await response.json()).categories || [];
    lastCategorySignature = categorySignature(categories);
    applyCategories(categories);
  } catch {}
}

async function renderNavbar() {
  if (!navbarHost) return;
  const [user, categoriesResponse] = await Promise.all([
    currentUser(),
    fetch('/api/categories')
  ]);
  const categories = categoriesResponse.ok ? (await categoriesResponse.json()).categories : [];
  const header = document.createElement('header');
  header.className = 'site-header';
  const inner = document.createElement('div');
  inner.className = 'container header-top';

  const menuBtn = document.createElement('button');
  menuBtn.type = 'button';
  menuBtn.className = 'icon-btn';
  menuBtn.setAttribute('aria-label', 'Open menu');
  menuBtn.appendChild(iconSvg('menu'));
  const logo = linkEl('Storefront', '/', 'logo');

  const desktopNav = document.createElement('nav');
  desktopNav.className = 'header-nav';
  desktopNav.append(linkEl('Home', '/'), linkEl('Shop', '/shop.html'));
  const catDropdown = document.createElement('div');
  catDropdown.className = 'dropdown';
  const catButton = document.createElement('button');
  catButton.type = 'button';
  catButton.textContent = 'Categories ▾';
  const catMenu = document.createElement('div');
  catMenu.className = 'dropdown-menu';
  catMenu.id = 'catDropdownMenu';
  catButton.addEventListener('click', () => catMenu.classList.toggle('open'));
  catDropdown.append(catButton, catMenu);
  desktopNav.appendChild(catDropdown);
  document.addEventListener('click', e => { if (!e.target.closest('.dropdown')) catMenu.classList.remove('open'); });

  const searchDesktop = searchForm('header-search-desktop');
  const searchMobile = searchForm('header-search');

  const accountWrap = document.createElement('div');
  accountWrap.className = 'header-account dropdown';
  const accountBtn = document.createElement('button');
  accountBtn.type = 'button';
  accountBtn.className = 'account-trigger';
  accountBtn.textContent = user ? user.name : 'Account ▾';
  const accountMenu = document.createElement('div');
  accountMenu.className = 'dropdown-menu account-menu';
  if (user) {
    accountMenu.append(linkEl('Dashboard', '/dashboard.html'), linkEl('Orders', '/orders.html'), linkEl('Profile', '/profile.html'));
    if (user.role === 'admin') accountMenu.append(linkEl('Admin Panel', '/admin/index.html'));
    accountMenu.appendChild(logoutButton('dropdown-menu__action'));
  } else {
    accountMenu.append(linkEl('Login', '/login.html'), linkEl('Create account', '/signup.html'));
  }
  accountBtn.addEventListener('click', () => accountMenu.classList.toggle('open'));
  accountWrap.append(accountBtn, accountMenu);
  document.addEventListener('click', e => { if (!e.target.closest('.header-account')) accountMenu.classList.remove('open'); });

  const cartWrap = document.createElement('div');
  cartWrap.className = 'cart-wrap';
  const cart = document.createElement('a');
  cart.className = 'icon-btn';
  cart.href = '/cart.html';
  cart.setAttribute('aria-label', 'Cart');
  cart.appendChild(iconSvg('cart'));
  const cartCount = document.createElement('span');
  cartCount.className = 'cart-count';
  cartCount.textContent = '0';
  cart.appendChild(cartCount);
  cartWrap.appendChild(cart);

  inner.append(menuBtn, logo, desktopNav, searchDesktop, searchMobile, accountWrap, cartWrap);
  header.appendChild(inner);
  navbarHost.replaceChildren(header);

  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('nav');
  drawer.className = 'drawer';
  drawer.setAttribute('aria-label', 'Main menu');
  const head = document.createElement('div');
  head.className = 'drawer__head';
  const title = document.createElement('span');
  title.className = 'drawer__title';
  title.textContent = 'Storefront';
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'icon-btn';
  close.setAttribute('aria-label', 'Close menu');
  close.textContent = '×';
  head.append(title, close);
  drawer.appendChild(head);
  const mainGroup = document.createElement('div');
  mainGroup.className = 'drawer__group';
  mainGroup.append(linkEl('Home', '/', 'drawer__link'), linkEl('Shop all', '/shop.html', 'drawer__link'));
  const catGroup = document.createElement('div');
  catGroup.className = 'drawer__group';
  catGroup.id = 'drawerCatGroup';
  const accGroup = document.createElement('div');
  accGroup.className = 'drawer__group';
  const accLabel = document.createElement('div');
  accLabel.className = 'drawer__label';
  accLabel.textContent = user ? `Account · ${user.name}` : 'Account';
  accGroup.appendChild(accLabel);
  if (user) {
    accGroup.append(linkEl('Dashboard', '/dashboard.html', 'drawer__link'), linkEl('Orders', '/orders.html', 'drawer__link'), linkEl('Profile', '/profile.html', 'drawer__link'));
    if (user.role === 'admin') accGroup.appendChild(linkEl('Admin Panel', '/admin/index.html', 'drawer__link'));
    accGroup.appendChild(logoutButton('drawer__link drawer__logout'));
  } else {
    accGroup.append(linkEl('Login', '/login.html', 'drawer__link'), linkEl('Create account', '/signup.html', 'drawer__link'));
  }
  drawer.append(mainGroup, catGroup, accGroup);
  document.body.append(backdrop, drawer);
  const closeDrawer = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };
  menuBtn.addEventListener('click', () => { drawer.classList.add('open'); backdrop.classList.add('open'); });
  close.addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', closeDrawer));

  lastCategorySignature = categorySignature(categories);
  applyCategories(categories);

  if (user) {
    fetch('/api/cart', { credentials: 'same-origin' })
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) cartCount.textContent = String(data.itemCount); })
      .catch(() => {});
  }
}

function enhanceImages(root = document) {
  root.querySelectorAll('img').forEach(img => {
    if (img.dataset.fadeBound) return;
    img.dataset.fadeBound = '1';
    img.loading = 'lazy';
    img.classList.add('img-fade');
    if (img.complete) img.classList.add('loaded');
    else {
      img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
      img.addEventListener('error', () => img.classList.add('loaded'), { once: true });
    }
  });
}

function observeFadeUp(root = document) {
  const elements = root.querySelectorAll('.fade-up');
  if (!elements.length) return;
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    elements.forEach(el => el.classList.add('visible'));
    return;
  }
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
    });
  }, { threshold: 0.08 });
  elements.forEach(el => observer.observe(el));
}

function skeletonCards(count = 4, host) {
  const wrap = document.createDocumentFragment();
  for (let i = 0; i < count; i++) {
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = '<div class="skeleton skeleton-card__media"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line short"></div><div class="skeleton skeleton-line btn"></div>';
    wrap.appendChild(card);
  }
  host.replaceChildren(wrap);
}

function skeletonProduct(host) {
  host.innerHTML = '<div><div class="skeleton" style="aspect-ratio:4/5"></div></div><div><div class="skeleton skeleton-line" style="height:28px;width:60%"></div><div class="skeleton skeleton-line" style="height:36px;width:35%"></div><div class="skeleton skeleton-line btn" style="width:180px"></div></div>';
}

function skeletonCart(host) {
  host.innerHTML = '<div class="two-col"><div class="cart-list"><div class="cart-row skeleton" style="height:120px"></div><div class="cart-row skeleton" style="height:120px"></div></div><div class="summary-box skeleton" style="height:220px"></div></div>';
}

function skeletonStats(host, count = 4) {
  host.innerHTML = Array.from({ length: count }, () => '<div class="skeleton skeleton-stat"></div>').join('');
}

function skeletonRows(host, count = 5) {
  host.innerHTML = Array.from({ length: count }, () => '<div class="skeleton skeleton-row"></div>').join('');
}

function confirmDialog(message, title = 'Confirm action') {
  return new Promise(resolve => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.innerHTML = `<div class="modal" role="dialog" aria-modal="true"><h2>${title}</h2><p>${String(message).replace(/</g, '&lt;')}</p><div class="modal__actions"><button class="btn btn--outline" data-no>Cancel</button><button class="btn btn--danger" data-yes>Delete</button></div></div>`;
    document.body.appendChild(backdrop);
    const close = result => { backdrop.remove(); resolve(result); };
    backdrop.querySelector('[data-no]').addEventListener('click', () => close(false));
    backdrop.querySelector('[data-yes]').addEventListener('click', () => close(true));
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(false); });
  });
}

function setCartBadge(count) {
  const badge = document.querySelector('.cart-count');
  if (!badge) return;
  badge.textContent = String(count);
  badge.classList.remove('bounce');
  void badge.offsetWidth;
  badge.classList.add('bounce');
}

async function quickAdd(productId, button) {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) {
    location.href = `/login.html?redirect=${encodeURIComponent(location.pathname + location.search)}`;
    return;
  }
  if (button) button.disabled = true;
  try {
    const response = await fetch('/api/cart/items', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId, quantity: 1 })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to add to cart.');
    setCartBadge(data.itemCount);
    showToast('Added to cart');
    if (button) {
      button.classList.add('added');
      const original = button.dataset.label || 'Add to cart';
      button.textContent = 'Added ✓';
      clearTimeout(button.feedbackTimer);
      button.feedbackTimer = setTimeout(() => { button.classList.remove('added'); button.textContent = original; }, 900);
    }
  } catch (error) {
    showToast(error.message, true);
  } finally {
    if (button) button.disabled = false;
  }
}

function productCard(product, index = 0) {
  const card = document.createElement('article');
  card.className = 'card fade-up';
  card.style.setProperty('--delay', `${Math.min(index, 7) * 45}ms`);
  const media = document.createElement('div');
  media.className = 'card__media';
  const img = document.createElement('img');
  img.src = product.image;
  img.alt = product.name;
  img.loading = 'lazy';
  img.classList.add('img-fade');
  img.addEventListener('load', () => img.classList.add('loaded'), { once: true });
  img.addEventListener('error', () => img.classList.add('loaded'), { once: true });
  media.appendChild(img);
  if (product.stock <= 0) {
    const badge = document.createElement('span');
    badge.className = 'badge-soldout';
    badge.textContent = 'Sold out';
    media.appendChild(badge);
  } else if (product.discountPercent) {
    const badge = document.createElement('span');
    badge.className = 'badge-sale';
    badge.textContent = `${product.discountPercent}% OFF`;
    media.appendChild(badge);
  }
  const link = document.createElement('a');
  link.href = `/product.html?id=${encodeURIComponent(product.id)}`;
  link.appendChild(media);
  const name = document.createElement('h3');
  name.className = 'card__name';
  const nameLink = document.createElement('a');
  nameLink.href = link.href;
  nameLink.textContent = product.name;
  name.appendChild(nameLink);
  const price = document.createElement('div');
  price.className = 'card__price';
  if (product.discountPercent) {
    const del = document.createElement('del');
    del.textContent = money(product.originalCents);
    price.appendChild(del);
  }
  price.appendChild(document.createTextNode(money(product.discountedCents ?? product.price_cents)));
  const add = document.createElement('button');
  add.type = 'button';
  add.className = 'btn btn--block card__add';
  add.textContent = product.stock > 0 ? 'Add to cart' : 'Sold out';
  add.disabled = product.stock < 1;
  add.addEventListener('click', () => quickAdd(product.id, add));
  const meta = document.createElement('div');
  meta.className = 'card__meta';
  const rating = document.createElement('span');
  rating.className = 'card__rating';
  rating.textContent = product.reviewCount ? `★ ${product.rating.toFixed(1)} (${product.reviewCount})` : '★ —';
  const sold = document.createElement('span');
  sold.className = 'card__sold';
  sold.textContent = product.soldCount > 0 ? `${product.soldCount} sold` : 'New';
  meta.append(rating, sold);
  card.append(link, name, price, meta, add);
  return card;
}

renderOfferBar();
renderNavbar();
renderFooter();
startCategorySync();
