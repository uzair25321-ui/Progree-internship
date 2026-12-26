const params = new URLSearchParams(location.search);
const host = document.querySelector('#successDetails');
const sessionId = params.get('session_id');

async function verify() {
  if (!sessionId) {
    host.textContent = 'Payment completed. Your order confirmation is available in order history.';
    return;
  }
  const response = await fetch(`/api/payments/verify-stripe?session_id=${encodeURIComponent(sessionId)}`, { credentials: 'same-origin' });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Unable to verify payment.');
  host.textContent = `Order ${data.orderNumber} is confirmed and paid.`;
}

verify().catch(error => { host.textContent = error.message; });
