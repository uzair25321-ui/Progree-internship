const STAGES = ['Pending', 'Processing', 'Shipped', 'Delivered'];
let productImages = {};

function pill(label, status, prefix) {
  const group = document.createElement('div');
  group.style.cssText = 'display:flex;align-items:center;gap:8px';
  if (prefix) {
    const text = document.createElement('span');
    text.className = 'muted'; text.style.fontSize = '11px'; text.textContent = prefix;
    group.appendChild(text);
  }
  const el = document.createElement('span');
  el.className = `pill ${statusKey(status)}`;
  el.textContent = label;
  group.appendChild(el);
  return group;
}

function tracker(status) {
  const cancelled = status === 'Cancelled';
  const current = cancelled ? -1 : Math.max(0, STAGES.indexOf(status));
  const wrap = document.createElement('div');
  wrap.className = 'tracker';
  STAGES.forEach((stage, index) => {
    const step = document.createElement('div');
    step.className = 'tracker__step';
    if (cancelled) {
      if (index === 0) step.classList.add('cancelled');
    } else if (index < current) step.classList.add('done');
    else if (index === current) step.classList.add('current');
    const dot = document.createElement('div');
    dot.className = 'tracker__dot';
    dot.textContent = step.classList.contains('done') ? '✓' : String(index + 1);
    const text = document.createElement('div');
    text.textContent = cancelled ? (index === 0 ? 'Cancelled' : stage) : stage;
    step.append(dot, text);
    wrap.appendChild(step);
  });
  return wrap;
}

function orderCard(order) {
  const delivery = order.deliveryStatus || 'Pending';
  const payment = order.paymentStatus || (order.status === 'paid' ? 'Paid' : 'Pending');
  const article = document.createElement('article');
  article.className = 'order-card fade-up';
  const head = document.createElement('div');
  head.className = 'order-card__head';
  head.innerHTML = `<div><strong>${order.orderNumber}</strong><div class="order-card__meta">Placed ${new Date(order.createdAt).toLocaleString()}</div></div><div style="font-weight:600">${money(order.totalCents)}</div>`;
  const statusRow = document.createElement('div');
  statusRow.style.cssText = 'display:flex;flex-wrap:wrap;gap:16px;margin-top:14px';
  statusRow.append(pill(payment, payment, 'Payment'), pill(delivery, delivery, 'Delivery'));
  const items = document.createElement('div');
  items.className = 'order-items';
  order.items.forEach(item => {
    const row = document.createElement('div');
    row.className = 'order-item';
    const left = document.createElement('div');
    left.className = 'order-item__left';
    const img = document.createElement('img');
    img.src = productImages[item.product_id] || '/assets/placeholder.svg';
    img.alt = item.name; img.loading = 'lazy';
    const info = document.createElement('div');
    info.innerHTML = `<a href="/product.html?id=${encodeURIComponent(item.product_id)}">${item.name.replace(/</g, '&lt;')}</a><br><small>Qty ${item.quantity}</small>`;
    left.append(img, info);
    const actions = document.createElement('div');
    actions.className = 'order-item__actions';
    if (delivery === 'Delivered' && item.product_id) {
      const review = document.createElement('a');
      review.className = 'review-link';
      review.href = `/product.html?id=${encodeURIComponent(item.product_id)}#reviewsSection`;
      review.textContent = 'Write a review';
      actions.appendChild(review);
    }
    const price = document.createElement('strong');
    price.textContent = money(item.unit_price_cents * item.quantity);
    actions.appendChild(price);
    row.append(left, actions);
    items.appendChild(row);
  });
  article.append(head, statusRow, tracker(delivery), items);
  return article;
}

function filterOrders(orders, key) {
  if (key === 'active') return orders.filter(o => o.paymentStatus === 'Paid' && !['Delivered', 'Cancelled'].includes(o.deliveryStatus || 'Pending'));
  if (key === 'delivered') return orders.filter(o => o.deliveryStatus === 'Delivered');
  if (key === 'cancelled') return orders.filter(o => o.deliveryStatus === 'Cancelled');
  if (key === 'unpaid') return orders.filter(o => (o.paymentStatus || 'Pending') !== 'Paid');
  return orders;
}

async function init() {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) return location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
  const host = document.querySelector('#ordersContent');
  const filterBar = document.querySelector('#filterBar');
  skeletonRows(host, 3);
  const [ordersRes, productsRes] = await Promise.all([
    fetch('/api/orders', { credentials: 'same-origin' }),
    fetch('/api/products?limit=24')
  ]);
  const data = await ordersRes.json();
  if (productsRes.ok) {
    const pdata = await productsRes.json();
    pdata.products.forEach(p => { productImages[p.id] = p.image; });
  }
  host.replaceChildren();
  if (!ordersRes.ok) {
    document.querySelector('#pageError').textContent = data.error || 'Unable to load orders.';
    document.querySelector('#pageError').hidden = false;
    return;
  }
  const orders = data.orders || [];
  let active = 'all';
  const filters = [['all', 'All orders', orders.length], ['active', 'In progress', filterOrders(orders, 'active').length], ['delivered', 'Delivered', filterOrders(orders, 'delivered').length], ['cancelled', 'Cancelled', filterOrders(orders, 'cancelled').length], ['unpaid', 'Unpaid', filterOrders(orders, 'unpaid').length]];
  filterBar.replaceChildren();
  filters.forEach(([key, label, count]) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = `btn btn--sm ${key === active ? '' : 'btn--outline'}`;
    chip.textContent = `${label} (${count})`;
    chip.addEventListener('click', () => {
      active = key;
      [...filterBar.children].forEach(b => b.classList.add('btn--outline'));
      chip.classList.remove('btn--outline');
      render();
    });
    filterBar.appendChild(chip);
  });
  function render() {
    const visible = filterOrders(orders, active);
    host.replaceChildren();
    if (!visible.length) {
      const empty = document.createElement('p');
      empty.className = 'state';
      empty.textContent = orders.length ? 'No orders match this filter.' : 'No orders yet.';
      host.appendChild(empty);
      return;
    }
    visible.forEach(order => host.appendChild(orderCard(order)));
    observeFadeUp();
  }
  render();
}
init();
