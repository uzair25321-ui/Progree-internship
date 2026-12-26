adminShell('Overview', 'Your store at a glance.', 'index.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const loading = document.createElement('div');
  loading.className = 'admin-stats';
  host.appendChild(loading);
  skeletonStats(loading, 7);
  try {
    const [products, categories, orders, offers, banners] = await Promise.all([
      api('/api/admin/products'), api('/api/categories/all'), api('/api/admin/orders'),
      api('/api/admin/offers'), api('/api/admin/banners')
    ]);
    const all = orders.orders || [];
    const paid = all.filter(o => o.paymentStatus === 'Paid');
    const today = new Date().toISOString().slice(0, 10);
    const ordersToday = all.filter(o => o.createdAt.slice(0, 10) === today).length;
    const pending = all.filter(o => !['Delivered', 'Cancelled'].includes(o.deliveryStatus || 'Pending'));
    const lowStock = (products.products || []).filter(p => p.stock <= 5).length;
    const stats = [
      ['Products', products.products.length, `${categories.categories.length} categories`],
      ['Paid revenue', money(paid.reduce((s, o) => s + o.totalCents, 0)), `${paid.length} paid orders`],
      ['Total orders', all.length, 'All checkouts'],
      ['Orders today', ordersToday, 'Placed today'],
      ['Pending orders', pending.length, 'Awaiting delivery'],
      ['Low stock', lowStock, '5 or fewer left'],
      ['Live content', offers.offers.length + banners.banners.length, `${offers.offers.length} offers · ${banners.banners.length} banners`]
    ];
    const recent = all.slice(0, 5).map(o => `<div class="overview-row"><span>${o.orderNumber} · ${o.customerName}</span><span class="pill ${statusKey(o.deliveryStatus)}">${o.deliveryStatus || 'Pending'}</span><strong>${money(o.totalCents)}</strong></div>`).join('');
    host.innerHTML = `<div class="admin-stats">${stats.map(([l, v, h]) => `<article class="stat-card admin-stat-card fade-up"><span>${l}</span><strong>${v}</strong><small>${h}</small></article>`).join('')}</div>
      <div class="panel-block fade-up" id="stockAlertsPanel"><h2>Stock alerts</h2><div id="stockAlerts" class="admin-list"></div></div>
      <div class="panel-block fade-up"><h2>Quick actions</h2><div style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px">
        <a class="btn" href="/admin/products.html">Add product</a><a class="btn btn--outline" href="/admin/offers.html">Create offer</a><a class="btn btn--outline" href="/admin/banners.html">Edit banner</a><a class="btn btn--outline" href="/admin/reviews.html">Moderate reviews</a></div></div>
      <div class="panel-block fade-up"><h2>Sales</h2><div class="filter-strip" style="padding:12px 0 0"><button type="button" class="btn btn--sm" data-days="7">7 days</button><button type="button" class="btn btn--outline btn--sm" data-days="30">30 days</button></div><div id="salesChart"></div><div id="chartLabels" class="admin-chart__labels"></div></div>
      <div class="admin-grid-2">
        <div class="panel-block fade-up"><h2>Best sellers</h2><div id="bestSellers" class="admin-list"></div></div>
        <div class="panel-block fade-up"><h2>Low stock alerts</h2><div id="lowStock" class="admin-list"></div></div>
      </div>
      <div class="admin-grid-2">
        <div class="panel-block fade-up"><h2>Latest orders</h2>${recent || '<p class="state">No orders yet.</p>'}</div>
        <div class="panel-block fade-up"><h2>Recent reviews</h2><div id="recentReviews" class="admin-list"></div></div>
      </div>`;
    observeFadeUp();
    countUpStats();

    async function loadAnalytics(days) {
      host.querySelectorAll('[data-days]').forEach(btn => btn.classList.toggle('btn--outline', Number(btn.dataset.days) !== days));
      const chart = document.querySelector('#salesChart');
      chart.innerHTML = '<div class="skeleton" style="height:170px"></div>';
      const data = await api(`/api/admin/analytics?days=${days}`);
      const max = Math.max(1, ...data.sales.map(d => d.revenue));
      chart.className = 'admin-chart';
      chart.innerHTML = data.sales.map(d => `<div class="admin-chart__bar" style="height:${Math.max(2, Math.round(d.revenue / max * 100))}%"><span>${d.label}: ${money(d.revenue)} (${d.orders})</span></div>`).join('');
      const labels = document.querySelector('#chartLabels');
      labels.innerHTML = `<span>${data.sales[0].label}</span><span>${data.sales[Math.floor(data.sales.length / 2)].label}</span><span>${data.sales[data.sales.length - 1].label}</span>`;
      document.querySelector('#bestSellers').innerHTML = data.bestSellers.length
        ? data.bestSellers.map(p => `<div class="admin-list__row"><img src="${p.image}" alt=""><div><strong>${p.name.replace(/</g, '&lt;')}</strong><div class="muted">${p.qty} sold</div></div><strong>${money(p.revenue)}</strong></div>`).join('')
        : '<p class="state">No sales yet.</p>';
      document.querySelector('#lowStock').innerHTML = data.lowStock.length
        ? data.lowStock.map(p => `<div class="admin-list__row"><img src="${p.image}" alt=""><div><strong>${p.name.replace(/</g, '&lt;')}</strong><div class="muted">${p.stock} left</div></div><strong>${p.stock === 0 ? 'Out' : 'Low'}</strong></div>`).join('')
        : '<p class="state">All products are well stocked.</p>';
      document.querySelector('#recentReviews').innerHTML = data.recentReviews.length
        ? data.recentReviews.map(r => `<div class="admin-list__row"><div><strong>${r.author.replace(/</g, '&lt;')}</strong> <span class="muted">on ${r.productName.replace(/</g, '&lt;')}</span><div class="stars">${'★'.repeat(r.rating)}${'<span class="off">★</span>'.repeat(5 - r.rating)}</div><div class="muted">${r.comment.replace(/</g, '&lt;').slice(0, 120)}${r.hidden ? ' · Hidden' : ''}</div></div></div>`).join('')
        : '<p class="state">No reviews yet.</p>';
    }
    async function loadAlerts() {
      const data = await api('/api/admin/alerts');
      const host2 = document.querySelector('#stockAlerts');
      if (!data.alerts.length) {
        host2.innerHTML = '<p class="state">No stock alerts. Everything is in stock.</p>';
      } else {
        host2.innerHTML = `<div class="admin-list">${data.alerts.map(a => `<div class="admin-list__row"><div><strong>${a.productName.replace(/</g, '&lt;')}</strong><div class="muted">${a.type === 'sold_out' ? 'Sold out — 0 in stock' : a.message}</div></div><span class="pill ${a.type === 'sold_out' ? 'cancelled' : 'pending'}">${a.type === 'sold_out' ? 'Sold out' : 'Low stock'}</span><button class="btn btn--outline btn--sm" data-dismiss-alert="${a.id}">Dismiss</button></div>`).join('')}</div>
          <div style="margin-top:10px"><button class="btn btn--outline btn--sm" data-dismiss-all>Dismiss all</button></div>`;
        host2.querySelectorAll('[data-dismiss-alert]').forEach(btn => btn.addEventListener('click', async () => {
          try { await api(`/api/admin/alerts/${btn.dataset.dismissAlert}/dismiss`, { method: 'POST' }); await loadAlerts(); } catch (e) { showToast(e.message, true); }
        }));
        host2.querySelector('[data-dismiss-all]').addEventListener('click', async () => {
          try { await api('/api/admin/alerts/dismiss-all', { method: 'POST' }); await loadAlerts(); } catch (e) { showToast(e.message, true); }
        });
      }
      document.dispatchEvent(new CustomEvent('stock-alerts', { detail: data }));
    }
    host.querySelectorAll('[data-days]').forEach(btn => btn.addEventListener('click', () => loadAnalytics(Number(btn.dataset.days)).catch(e => showToast(e.message, true))));
    await Promise.all([loadAnalytics(7), loadAlerts()]);
  } catch (error) { host.innerHTML = `<p class="error-state">${error.message}</p>`; }
})();
