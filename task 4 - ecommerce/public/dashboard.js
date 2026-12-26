function statCard(label, value, hint) {
  const card = document.createElement('article');
  card.className = 'stat-card fade-up';
  const span = document.createElement('span'); span.textContent = label;
  const strong = document.createElement('strong'); strong.textContent = String(value);
  const small = document.createElement('small'); small.textContent = hint;
  card.append(span, strong, small);
  return card;
}

async function init() {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) return location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
  const user = (await auth.json()).user;
  document.querySelector('#greeting').textContent = `Hello, ${user.name.split(' ')[0]}`;
  const host = document.querySelector('#dashboardContent');
  skeletonStats(host, 4);
  const response = await fetch('/api/dashboard', { credentials: 'same-origin' });
  const data = await response.json();
  host.replaceChildren();
  if (!response.ok) {
    document.querySelector('#pageError').textContent = data.error || 'Unable to load dashboard.';
    document.querySelector('#pageError').hidden = false;
    return;
  }
  const stats = document.createElement('div');
  stats.className = 'stats-row';
  [
    ['Total orders', data.orderCount, 'Paid orders'],
    ['Total spent', money(data.totalSpentCents), 'Paid only'],
    ['In progress', data.pendingOrders, 'Awaiting delivery'],
    ['Delivered', data.deliveredOrders, 'Orders received']
  ].forEach(([l, v, h]) => stats.appendChild(statCard(l, v, h)));
  host.appendChild(stats);

  const panel = document.createElement('section');
  panel.className = 'panel-block fade-up';
  const row = document.createElement('div');
  row.className = 'section-head';
  row.innerHTML = '<h2>Recent orders</h2><a href="/orders.html">View all orders</a>';
  panel.appendChild(row);
  if (!data.recentOrders.length) {
    const empty = document.createElement('p');
    empty.className = 'state';
    empty.textContent = 'No paid orders yet.';
    panel.appendChild(empty);
  } else {
    data.recentOrders.forEach(order => {
      const link = document.createElement('a');
      link.className = 'recent-order';
      link.href = '/orders.html';
      const left = document.createElement('div');
      left.innerHTML = `<strong>${order.orderNumber}</strong><div class="muted" style="font-size:12px">${new Date(order.createdAt).toLocaleDateString()}</div>`;
      const delivery = document.createElement('span');
      delivery.className = `pill ${statusKey(order.deliveryStatus)}`;
      delivery.textContent = order.deliveryStatus || 'Pending';
      const total = document.createElement('strong');
      total.textContent = money(order.totalCents);
      link.append(left, delivery, total);
      panel.appendChild(link);
    });
  }
  host.appendChild(panel);
  observeFadeUp();
  countUpStats();
}
init();
