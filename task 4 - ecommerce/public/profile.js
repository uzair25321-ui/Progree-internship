function showFeedback(el, message, ok) {
  el.textContent = message;
  el.className = `form-feedback ${ok ? 'success-state' : 'error-state'}`;
  el.hidden = false;
}
function setAvatar(name) {
  document.querySelector('#avatar').textContent = name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]).join('').toUpperCase() || '?';
  document.querySelector('#profileDisplayName').textContent = name;
}
function statCard(label, value, hint) {
  const card = document.createElement('article');
  card.className = 'stat-card';
  card.innerHTML = `<span>${label}</span><strong>${value}</strong><small>${hint}</small>`;
  return card;
}
document.querySelectorAll('[data-password-toggle]').forEach(button => {
  button.addEventListener('click', () => {
    const input = document.getElementById(button.dataset.passwordToggle);
    const reveal = input.type === 'password';
    input.type = reveal ? 'text' : 'password';
    button.textContent = reveal ? 'Hide' : 'Show';
  });
});
const newPassword = document.querySelector('#newPassword');
const bars = [...document.querySelectorAll('.strength-bars span')];
const strengthText = document.querySelector('#strengthText');
newPassword.addEventListener('input', () => {
  const v = newPassword.value;
  let score = 0;
  if (v.length >= 8) score++;
  if (/[a-z]/.test(v) && /[A-Z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;
  bars.forEach((bar, i) => bar.className = i < score ? 'on' : '');
  strengthText.textContent = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score];
});

async function init() {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) return location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
  const { user } = await auth.json();
  document.querySelector('#profileName').value = user.name;
  document.querySelector('#profileEmail').textContent = user.email;
  setAvatar(user.name);
  skeletonStats(document.querySelector('#profileMetrics'), 4);
  const [dashRes, ordersRes] = await Promise.all([
    fetch('/api/dashboard', { credentials: 'same-origin' }),
    fetch('/api/orders', { credentials: 'same-origin' })
  ]);
  const [dashboard, ordersData] = await Promise.all([dashRes.json(), ordersRes.json()]);
  if (!dashRes.ok) {
    document.querySelector('#pageError').textContent = dashboard.error || 'Unable to load metrics.';
    document.querySelector('#pageError').hidden = false;
    return;
  }
  document.querySelector('#memberSince').textContent = dashboard.memberSince ? `Member since ${new Date(dashboard.memberSince).toLocaleDateString()}` : 'Store member';
  const host = document.querySelector('#profileMetrics');
  host.replaceChildren(
    statCard('Paid orders', dashboard.orderCount, 'Completed checkouts'),
    statCard('In progress', dashboard.pendingOrders, 'Awaiting delivery'),
    statCard('Delivered', dashboard.deliveredOrders, 'Orders received'),
    statCard('Total spent', money(dashboard.totalSpentCents), 'Lifetime spend')
  );
  observeFadeUp();
  const recent = document.querySelector('#profileRecent');
  const row = document.createElement('div');
  row.className = 'section-head';
  row.innerHTML = '<h2>Recent orders</h2><a href="/orders.html">View all orders</a>';
  recent.replaceChildren(row);
  if (!ordersRes.ok || !ordersData.orders?.length) {
    const empty = document.createElement('p'); empty.className = 'state'; empty.textContent = 'No orders yet.';
    recent.appendChild(empty);
  } else {
    ordersData.orders.slice(0, 5).forEach(order => {
      const a = document.createElement('a');
      a.className = 'recent-order';
      a.href = '/orders.html';
      const left = document.createElement('div');
      left.innerHTML = `<strong>${order.orderNumber}</strong><div class="muted" style="font-size:12px">${new Date(order.createdAt).toLocaleDateString()}</div>`;
      const pill = document.createElement('span');
      pill.className = `pill ${statusKey(order.deliveryStatus)}`;
      pill.textContent = order.deliveryStatus || 'Pending';
      const total = document.createElement('strong');
      total.textContent = money(order.totalCents);
      a.append(left, pill, total);
      recent.appendChild(a);
    });
  }
  countUpStats();
}

document.querySelector('#nameForm').addEventListener('submit', async event => {
  event.preventDefault();
  const feedback = document.querySelector('#nameError');
  const button = event.currentTarget.querySelector('button[type=submit]');
  setLoading(button, true);
  try {
    const response = await fetch('/api/profile', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: document.querySelector('#profileName').value }) });
    const data = await response.json();
    if (!response.ok) return showFeedback(feedback, data.error || 'Unable to save.', false);
    setAvatar(data.user.name); document.querySelector('#profileName').value = data.user.name;
    showFeedback(feedback, 'Name saved.', true); showToast('Name saved');
  } catch { showFeedback(feedback, 'Network error.', false); }
  finally { setLoading(button, false); }
});

document.querySelector('#passwordForm').addEventListener('submit', async event => {
  event.preventDefault();
  const feedback = document.querySelector('#passwordError');
  const form = new FormData(event.currentTarget);
  if (form.get('newPassword') !== form.get('confirmPassword')) return showFeedback(feedback, 'New passwords do not match.', false);
  const button = event.currentTarget.querySelector('button[type=submit]');
  setLoading(button, true);
  try {
    const response = await fetch('/api/profile/password', { method: 'PUT', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ currentPassword: form.get('currentPassword'), newPassword: form.get('newPassword') }) });
    const data = await response.json();
    if (!response.ok) return showFeedback(feedback, data.error || 'Unable to change password.', false);
    showFeedback(feedback, 'Password changed. Other devices have been signed out.', true);
    showToast('Password updated'); event.currentTarget.reset();
    bars.forEach(b => b.className = ''); strengthText.textContent = 'Use 8+ characters with mixed case, numbers and symbols';
  } catch { showFeedback(feedback, 'Network error.', false); }
  finally { setLoading(button, false); }
});

document.querySelector('#revokeButton').addEventListener('click', async event => {
  const button = event.currentTarget;
  const feedback = document.querySelector('#securityFeedback');
  setLoading(button, true);
  try {
    const response = await fetch('/api/profile/revoke-sessions', { method: 'POST', credentials: 'same-origin' });
    const data = await response.json();
    if (!response.ok) return showFeedback(feedback, data.error || 'Unable to revoke sessions.', false);
    showFeedback(feedback, 'Other devices signed out.', true); showToast('Other sessions revoked');
  } catch { showFeedback(feedback, 'Network error.', false); }
  finally { setLoading(button, false); }
});
init();
