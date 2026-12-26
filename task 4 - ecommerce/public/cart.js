const content = document.querySelector('#cartContent');
const errorState = document.querySelector('#cartError');

async function api(url, options = {}) {
  const response = await fetch(url, {
    credentials: 'same-origin', ...options,
    headers: options.body ? { 'Content-Type': 'application/json', ...options.headers } : options.headers
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to update cart.');
  return data;
}

async function requireLogin() {
  const response = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (response.status === 401) {
    location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
    return false;
  }
  return response.ok;
}

function cartRow(item, reload) {
  const row = document.createElement('article');
  row.className = 'cart-row';
  const img = document.createElement('img');
  img.src = item.image; img.alt = item.name; img.loading = 'lazy';
  const info = document.createElement('div');
  const name = document.createElement('a');
  name.href = `/product.html?id=${encodeURIComponent(item.productId)}`;
  name.textContent = item.name;
  const unit = document.createElement('div');
  unit.className = 'cart-row__unit';
  if (item.discountPercent) {
    const del = document.createElement('del');
    del.textContent = money(item.originalCents);
    unit.append(del, document.createTextNode(money(item.priceCents)));
  } else unit.textContent = money(item.priceCents);
  const controls = document.createElement('div');
  controls.className = 'cart-row__controls';
  const stepper = document.createElement('div');
  stepper.className = 'stepper';
  const minus = document.createElement('button');
  minus.type = 'button'; minus.textContent = '−'; minus.setAttribute('aria-label', 'Decrease');
  const qty = document.createElement('input');
  qty.type = 'number'; qty.min = '1'; qty.max = String(item.stock); qty.value = String(item.quantity);
  qty.setAttribute('aria-label', `Quantity for ${item.name}`);
  const plus = document.createElement('button');
  plus.type = 'button'; plus.textContent = '+'; plus.setAttribute('aria-label', 'Increase');
  minus.addEventListener('click', () => { qty.value = String(Math.max(1, Number(qty.value) - 1)); qty.dispatchEvent(new Event('change')); });
  plus.addEventListener('click', () => { qty.value = String(Math.min(item.stock, Number(qty.value) + 1)); qty.dispatchEvent(new Event('change')); });
  qty.addEventListener('change', async () => {
    try {
      await api(`/api/cart/items/${item.productId}`, { method: 'PUT', body: JSON.stringify({ quantity: Number(qty.value) }) });
      reload();
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; qty.value = String(item.quantity); }
  });
  stepper.append(minus, qty, plus);
  const remove = document.createElement('button');
  remove.type = 'button'; remove.className = 'btn btn--quiet btn--sm'; remove.textContent = 'Remove';
  remove.addEventListener('click', async () => {
    try { await api(`/api/cart/items/${item.productId}`, { method: 'DELETE' }); showToast('Removed from cart'); reload(); }
    catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
  });
  controls.append(stepper, remove);
  info.append(name, unit, controls);
  const total = document.createElement('div');
  total.className = 'cart-row__total';
  total.textContent = money(item.priceCents * item.quantity);
  row.append(img, info, total);
  return row;
}

async function loadCart() {
  errorState.hidden = true;
  skeletonCart(content);
  try {
    const cart = await api('/api/cart');
    setCartBadge(cart.itemCount);
    if (!cart.items.length) {
      content.innerHTML = '<div class="empty-box"><h2>Your cart is empty</h2><p>Browse the shop and add something you like.</p><a class="btn" href="/shop.html">Continue shopping</a></div>';
      return;
    }
    const wrap = document.createElement('div');
    wrap.className = 'two-col';
    const list = document.createElement('div');
    list.className = 'cart-list';
    cart.items.forEach(item => list.appendChild(cartRow(item, loadCart)));
    const savings = cart.items.reduce((s, item) => s + (item.discountPercent ? (item.originalCents - item.priceCents) * item.quantity : 0), 0);
    const summary = document.createElement('aside');
    summary.className = 'summary-box';
    summary.innerHTML = `<h2 style="margin-bottom:12px">Order summary</h2>
      <div class="summary-line"><span>Items</span><strong>${cart.itemCount}</strong></div>
      ${savings > 0 ? `<div class="summary-save">You save ${money(savings)} with discounts</div>` : ''}
      <div class="summary-total"><span>Total</span><strong>${money(cart.totalCents)}</strong></div>
      <a class="btn btn--block" href="/checkout.html">Proceed to checkout</a>`;
    wrap.append(list, summary);
    content.replaceChildren(wrap);
  } catch (error) {
    content.replaceChildren();
    errorState.textContent = error.message;
    errorState.hidden = false;
  }
}

(async () => { if (await requireLogin()) loadCart(); })();
