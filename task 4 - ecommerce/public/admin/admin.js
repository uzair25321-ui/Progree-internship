const ADMIN_ICONS = {
  'index.html': '<path d="M3 10l9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1z"/>',
  'products.html': '<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5M9 13h7M9 17h5"/>',
  'categories.html': '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  'offers.html': '<path d="M20.6 13.4L13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  'banners.html': '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14l5-5 4 4 3-3 6 6"/>',
  'orders.html': '<path d="M6 2h9l4 4v16H6z"/><path d="M14 2v5h5M9 11h7M9 15h7"/>',
  'reviews.html': '<path d="M12 2l3 6 6 .9-4.5 4.3 1.1 6L12 16.9 6.4 19.2l1.1-6L3 8.9 9 8z"/>',
  'customers.html': '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 11a3 3 0 1 0 0-6M18 20a5 5 0 0 0-2-4"/>',
  'logout': '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>'
};

async function requireAdmin() {
  const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
  let user = null;
  if (response.ok) user = (await response.json()).user;
  if (user && user.role === 'admin') return true;
  const main = document.querySelector('.admin-main') || document.body;
  const box = document.createElement('section');
  box.className = 'admin-access';
  box.innerHTML = `<h1>Administrator access required</h1>
    <p class="admin-subtitle"></p>
    <div class="admin-access-actions">
      <a class="btn" href="/login.html?redirect=${encodeURIComponent(location.pathname)}">Sign in as admin</a>
      <a class="btn btn--outline" href="/">Back to storefront</a>
    </div>`;
  box.querySelector('.admin-subtitle').textContent = user
    ? `You are signed in as ${user.name}. Sign out and log in with an administrator account.`
    : 'Please sign in with an administrator account to open this panel.';
  main.replaceChildren(box);
  return false;
}

async function api(url, options = {}) {
  const response = await fetch(url, { credentials: 'same-origin', ...options });
  if (response.status === 401) {
    location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
    throw new Error('Session expired.');
  }
  if (response.status === 204) return null;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}
function money(cents) { return new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(Number(cents || 0) / 100); }
function statusKey(status) { return String(status || 'pending').toLowerCase().replace(/[^a-z]/g, ''); }
function showToast(message, isError = false) {
  let toast = document.querySelector('#globalToast');
  if (!toast) { toast = document.createElement('div'); toast.id = 'globalToast'; toast.className = 'toast'; document.body.appendChild(toast); }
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
function skeletonStats(host, count = 4) {
  host.innerHTML = Array.from({ length: count }, () => '<div class="skeleton skeleton-stat"></div>').join('');
}
function skeletonRows(host, count = 5) {
  host.innerHTML = Array.from({ length: count }, () => '<div class="skeleton skeleton-row"></div>').join('');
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
function confirmDialog(message, title = 'Confirm delete') {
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

function adminShell(title, subtitle, active) {
  const navItems = [
    ['index.html', 'Overview'], ['products.html', 'Products'], ['categories.html', 'Categories'],
    ['offers.html', 'Offers'], ['banners.html', 'Banners'], ['orders.html', 'Orders'], ['reviews.html', 'Reviews'],
    ['customers.html', 'Customers']
  ];
  const logoutHtml = `<button type="button" class="admin-nav__logout" id="adminLogoutBtn"><svg viewBox="0 0 24 24" aria-hidden="true">${ADMIN_ICONS.logout}</svg>Logout</button>`;
  const navHtml = navItems.map(([href, label]) => `<a href="/admin/${href}"${href === active ? ' class="active"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ADMIN_ICONS[href] || ''}</svg>${label}${href === 'index.html' ? '<span class="admin-alert-badge" data-alert-badge hidden>0</span>' : ''}</a>`).join('') + logoutHtml;
  document.body.innerHTML = `<div class="admin-shell">
    <aside class="admin-sidebar"><a class="admin-brand" href="/">Storefront</a><nav class="admin-nav">${navHtml}</nav></aside>
    <div class="drawer-backdrop" id="adminNavBackdrop"></div>
    <aside class="admin-sidebar-mobile" id="adminNavDrawer"><a class="admin-brand" href="/">Storefront <button class="icon-btn" id="adminNavClose" type="button" aria-label="Close">×</button></a><nav class="admin-nav">${navHtml}</nav></aside>
    <main class="admin-main">
      <button class="admin-menu-btn" id="adminMenuBtn" type="button" aria-label="Open menu"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button>
      <div class="admin-heading"><div><h1>${title}</h1><p class="admin-subtitle">${subtitle}</p></div><div id="headingActions"></div></div>
      <div id="error" class="error-state" hidden></div>
      <div id="adminContent"></div>
    </main>
  </div>`;
  const drawer = document.querySelector('#adminNavDrawer');
  const backdrop = document.querySelector('#adminNavBackdrop');
  const open = () => { drawer.classList.add('open'); backdrop.classList.add('open'); };
  const close = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };
  document.querySelector('#adminMenuBtn').addEventListener('click', open);
  document.querySelector('#adminNavClose').addEventListener('click', close);
  backdrop.addEventListener('click', close);
  drawer.querySelectorAll('a').forEach(a => a.addEventListener('click', close));
  document.querySelectorAll('.admin-nav__logout').forEach(btn => btn.addEventListener('click', async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' }); } catch {}
    location.href = '/';
  }));
  const updateAlertBadge = count => {
    document.querySelectorAll('[data-alert-badge]').forEach(badge => {
      badge.textContent = String(count);
      badge.hidden = !count;
    });
  };
  document.addEventListener('stock-alerts', e => updateAlertBadge(e.detail?.count || 0));
  fetch('/api/admin/alerts', { credentials: 'same-origin' })
    .then(r => r.ok ? r.json() : null)
    .then(data => { if (data) updateAlertBadge(data.count || 0); })
    .catch(() => {});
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
