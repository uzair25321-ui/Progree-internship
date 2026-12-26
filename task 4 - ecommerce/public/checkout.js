const form = document.querySelector('#shippingForm');
const errorState = document.querySelector('#checkoutError');
const payButton = document.querySelector('#payButton');

async function loadSummary() {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) return location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
  const response = await fetch('/api/cart', { credentials: 'same-origin' });
  const cart = await response.json();
  if (!response.ok) throw new Error(cart.error || 'Unable to load cart.');
  if (!cart.items.length) return location.replace('/cart.html');
  const items = document.querySelector('#summaryItems');
  items.replaceChildren();
  cart.items.forEach(item => {
    const row = document.createElement('div');
    row.className = 'summary-line';
    row.innerHTML = `<span>${item.name.replace(/</g, '&lt;')} × ${item.quantity}</span><strong>${money(item.priceCents * item.quantity)}</strong>`;
    items.appendChild(row);
  });
  const savings = cart.items.reduce((s, item) => s + (item.discountPercent ? (item.originalCents - item.priceCents) * item.quantity : 0), 0);
  document.querySelector('#summarySavings').innerHTML = savings > 0 ? `<div class="summary-save">Discount savings: ${money(savings)}</div>` : '';
  document.querySelector('#summaryTotal').textContent = money(cart.totalCents);
}

form.addEventListener('submit', async event => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  errorState.hidden = true;
  setLoading(payButton, true);
  const shipping = Object.fromEntries(new FormData(form).entries());
  try {
    const response = await fetch('/api/checkout/create', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shipping })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to start payment.');
    if (!result.url) throw new Error('Stripe did not return a payment link.');
    location.assign(result.url);
  } catch (error) {
    errorState.textContent = error.message;
    errorState.hidden = false;
    setLoading(payButton, false);
  }
});

loadSummary().catch(error => { errorState.textContent = error.message; errorState.hidden = false; });
