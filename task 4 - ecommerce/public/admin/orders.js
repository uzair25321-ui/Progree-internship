adminShell('Orders', 'Review payments, edit orders and update delivery progress.', 'orders.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const STATUSES = ['Pending', 'Processing', 'Shipped', 'Delivered', 'Cancelled'];
  const toolbar = document.createElement('div');
  toolbar.className = 'admin-toolbar';
  toolbar.innerHTML = `<input id="orderSearch" class="input admin-search" type="search" placeholder="Search order or customer">
    <select id="deliveryFilter" class="select"><option value="">All delivery statuses</option>${STATUSES.map(s => `<option>${s}</option>`).join('')}</select>
    <select id="paymentFilter" class="select"><option value="">All payment statuses</option><option>Paid</option><option>Pending</option></select>
    <div class="admin-table-actions" style="align-self:center"><a class="btn btn--outline btn--sm" href="/api/admin/orders/export.csv" download="orders.csv" id="exportCsv">Export CSV</a></div>`;
  document.querySelector('#adminContent').before(toolbar);
  let orders = [];
  async function load() {
    skeletonRows(host, 5);
    orders = (await api('/api/admin/orders')).orders || [];
    render();
  }
  function invoiceHtml(o) {
    const items = o.items.map(i => `<tr><td>${i.name.replace(/</g, '&lt;')}</td><td>${i.quantity}</td><td>${money(i.unit_price_cents)}</td><td>${money(i.unit_price_cents * i.quantity)}</td></tr>`).join('');
    const s = o.shipping || {};
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${o.orderNumber}</title>
      <link rel="stylesheet" href="/retail.css"><style>body{padding:32px}.inv-head{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;border-bottom:1px solid var(--border);padding-bottom:20px;margin-bottom:20px}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:10px;border-bottom:1px solid var(--border)}th{background:var(--section)}</style></head>
      <body><div class="invoice-sheet"><div class="inv-head"><div><h1>Storefront</h1><p class="muted">Invoice</p></div><div><strong>${o.orderNumber}</strong><div class="muted">${new Date(o.createdAt).toLocaleString()}</div><div>Payment: ${o.paymentStatus} · Delivery: ${o.deliveryStatus}</div></div></div>
      <div class="admin-detail-grid" style="margin-bottom:20px"><div><h3>Bill to</h3><p>${o.customerName}<br>${o.customerEmail}</p></div><div><h3>Ship to</h3><p>${[s.fullName, s.address, s.city, s.postalCode, s.country].filter(Boolean).map(v => v.replace(/</g, '&lt;')).join('<br>')}</p></div></div>
      <table><thead><tr><th>Item</th><th>Qty</th><th>Unit</th><th>Total</th></tr></thead><tbody>${items}</tbody></table>
      <div class="summary-total" style="justify-content:flex-end;gap:20px"><span>Total</span><strong>${money(o.totalCents)}</strong></div>
      <p class="no-print" style="margin-top:20px"><button class="btn" onclick="window.print()">Print invoice</button></p></div></body></html>`;
  }
  function showDetails(o) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    const items = o.items.map(i => `<div class="admin-list__row"><div><strong>${i.name.replace(/</g, '&lt;')}</strong><div class="muted">Qty ${i.quantity} × ${money(i.unit_price_cents)}</div></div><strong>${money(i.unit_price_cents * i.quantity)}</strong></div>`).join('');
    const s = o.shipping || {};
    backdrop.innerHTML = `<div class="modal" style="width:min(560px,100%);max-height:90vh;overflow:auto" role="dialog" aria-modal="true">
      <div class="admin-form-drawer__head"><h2>${o.orderNumber}</h2><button class="icon-btn" data-close type="button" aria-label="Close">×</button></div>
      <div class="admin-detail-grid"><div><h3>Customer</h3><p>${o.customerName}<br><span class="muted">${o.customerEmail}</span></p></div><div><h3>Status</h3><p><span class="pill ${statusKey(o.paymentStatus)}">${o.paymentStatus}</span> <span class="pill ${statusKey(o.deliveryStatus)}">${o.deliveryStatus}</span></p></div></div>
      <h3 style="margin-top:16px">Shipping address</h3><p class="muted">${[s.fullName, s.address, s.city, s.postalCode, s.country].filter(Boolean).map(v => v.replace(/</g, '&lt;')).join(', ')}</p>
      <h3 style="margin-top:16px">Items</h3><div class="admin-list">${items}</div>
      <div class="summary-total"><span>Total</span><strong>${money(o.totalCents)}</strong></div>
      <div class="modal__actions"><button class="btn btn--outline" data-print type="button">Print invoice</button><button class="btn" data-close type="button">Close</button></div></div>`;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });
    backdrop.querySelector('[data-print]').addEventListener('click', () => {
      const win = window.open('', '_blank');
      if (!win) return showToast('Allow pop-ups to print the invoice.', true);
      win.document.write(invoiceHtml(o));
      win.document.close();
      win.onload = () => win.print();
    });
  }
  function showEdit(o) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    const s = o.shipping || {};
    const itemRows = o.items.map(i => `<div class="admin-list__row" data-item-row data-product-id="${i.product_id ?? ''}">
      <input class="input" data-name placeholder="Item name" value="${(i.name || '').replace(/"/g, '&quot;').replace(/</g, '&lt;')}" style="flex:2;min-width:120px">
      <input class="input" data-qty type="number" min="1" max="999" value="${i.quantity}" style="width:72px" aria-label="Quantity">
      <input class="input" data-price type="number" min="0" step="0.01" value="${(i.unit_price_cents / 100).toFixed(2)}" style="width:100px" aria-label="Unit price USD">
      <button class="icon-btn" data-remove-item type="button" aria-label="Remove item">×</button>
    </div>`).join('');
    backdrop.innerHTML = `<div class="modal" style="width:min(680px,100%);max-height:92vh;overflow:auto" role="dialog" aria-modal="true">
      <div class="admin-form-drawer__head"><h2>Edit ${o.orderNumber}</h2><button class="icon-btn" data-close type="button" aria-label="Close">×</button></div>
      <form id="editOrderForm" style="display:grid;gap:14px">
        <div class="form-grid">
          <label>Delivery status<select class="select" name="deliveryStatus">${STATUSES.map(v => `<option value="${v}"${(o.deliveryStatus || 'Pending') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
          <label>Payment status<select class="select" name="paymentStatus"><option value="Paid"${o.paymentStatus === 'Paid' ? ' selected' : ''}>Paid</option><option value="Pending"${o.paymentStatus !== 'Paid' ? ' selected' : ''}>Pending</option></select></label>
        </div>
        <h3 style="margin:0">Shipping address</h3>
        <div class="form-grid">
          <label>Full name<input class="input" name="fullName" value="${(s.fullName || o.customerName || '').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></label>
          <label>Address<input class="input" name="address" value="${(s.address || '').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></label>
          <label>City<input class="input" name="city" value="${(s.city || '').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></label>
          <label>Postal code<input class="input" name="postalCode" value="${(s.postalCode || '').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></label>
          <label>Country<input class="input" name="country" value="${(s.country || '').replace(/"/g, '&quot;').replace(/</g, '&lt;')}"></label>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px"><h3 style="margin:0">Items</h3><button class="btn btn--outline btn--sm" data-add-item type="button">+ Add item</button></div>
        <div class="admin-list" id="editOrderItems">${itemRows}</div>
        <div class="summary-total"><span>New total</span><strong id="editOrderTotal">${money(o.totalCents)}</strong></div>
        <p id="editOrderError" class="error-state" hidden></p>
        <div class="modal__actions"><button class="btn btn--outline" data-close type="button">Cancel</button><button class="btn" id="saveOrderBtn" type="submit">Save changes</button></div>
      </form>
    </div>`;
    document.body.appendChild(backdrop);
    const close = () => backdrop.remove();
    backdrop.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });

    const itemsHost = backdrop.querySelector('#editOrderItems');
    const totalEl = backdrop.querySelector('#editOrderTotal');
    const recalc = () => {
      const sum = [...itemsHost.querySelectorAll('[data-item-row]')].reduce((acc, row) => {
        const qty = Number(row.querySelector('[data-qty]').value) || 0;
        const price = Math.round((Number(row.querySelector('[data-price]').value) || 0) * 100);
        return acc + qty * price;
      }, 0);
      totalEl.textContent = money(sum);
    };
    const bindRow = row => {
      row.querySelector('[data-qty]').addEventListener('input', recalc);
      row.querySelector('[data-price]').addEventListener('input', recalc);
      row.querySelector('[data-remove-item]').addEventListener('click', () => { row.remove(); recalc(); });
    };
    itemsHost.querySelectorAll('[data-item-row]').forEach(bindRow);
    backdrop.querySelector('[data-add-item]').addEventListener('click', () => {
      const row = document.createElement('div');
      row.className = 'admin-list__row';
      row.setAttribute('data-item-row', '');
      row.innerHTML = `<input class="input" data-name placeholder="Item name" style="flex:2;min-width:120px"><input class="input" data-qty type="number" min="1" max="999" value="1" style="width:72px" aria-label="Quantity"><input class="input" data-price type="number" min="0" step="0.01" value="0.00" style="width:100px" aria-label="Unit price USD"><button class="icon-btn" data-remove-item type="button" aria-label="Remove item">×</button>`;
      itemsHost.appendChild(row);
      bindRow(row);
      recalc();
    });
    backdrop.querySelector('#editOrderForm').addEventListener('submit', async event => {
      event.preventDefault();
      const form = event.currentTarget;
      const errEl = backdrop.querySelector('#editOrderError');
      errEl.hidden = true;
      const fd = new FormData(form);
      const items = [...itemsHost.querySelectorAll('[data-item-row]')].map(row => ({
        product_id: row.dataset.productId ? Number(row.dataset.productId) : null,
        name: row.querySelector('[data-name]').value.trim(),
        quantity: Number(row.querySelector('[data-qty]').value),
        unit_price_cents: Math.round((Number(row.querySelector('[data-price]').value) || 0) * 100)
      }));
      const payload = {
        deliveryStatus: fd.get('deliveryStatus'),
        paymentStatus: fd.get('paymentStatus'),
        shipping: {
          fullName: fd.get('fullName'), address: fd.get('address'), city: fd.get('city'),
          postalCode: fd.get('postalCode'), country: fd.get('country')
        },
        items
      };
      const saveBtn = backdrop.querySelector('#saveOrderBtn');
      setLoading(saveBtn, true, 'Save changes');
      try {
        await api(`/api/admin/orders/${o.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        close();
        showToast(`${o.orderNumber} updated`);
        await load();
      } catch (e) {
        errEl.textContent = e.message;
        errEl.hidden = false;
        setLoading(saveBtn, false);
      }
    });
  }
  function render() {
    const q = document.querySelector('#orderSearch').value.trim().toLowerCase();
    const df = document.querySelector('#deliveryFilter').value;
    const pf = document.querySelector('#paymentFilter').value;
    const visible = orders.filter(o => {
      if (df && (o.deliveryStatus || 'Pending') !== df) return false;
      if (pf && (o.paymentStatus || 'Pending') !== pf) return false;
      if (q && ![o.orderNumber, o.customerName, o.customerEmail].some(v => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
    const paid = orders.filter(o => o.paymentStatus === 'Paid');
    const active = paid.filter(o => !['Delivered', 'Cancelled'].includes(o.deliveryStatus || 'Pending'));
    const delivered = paid.filter(o => o.deliveryStatus === 'Delivered');
    const stats = [['Total orders', orders.length], ['Paid revenue', money(paid.reduce((s, o) => s + o.totalCents, 0))], ['In progress', active.length], ['Delivered', delivered.length]];
    const rowActions = o => `<div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-view="${o.id}">Details</button><button class="btn btn--outline btn--sm" data-edit="${o.id}">Edit</button></div>`;
    const rows = visible.map(o => `<tr><td><strong>${o.orderNumber}</strong><div class="muted" style="font-size:12px">${new Date(o.createdAt).toLocaleDateString()}</div></td><td>${o.customerName}<div class="muted" style="font-size:12px">${o.customerEmail}</div></td><td><span class="pill ${statusKey(o.paymentStatus)}">${o.paymentStatus || 'Pending'}</span></td><td><select class="select admin-select" data-delivery="${o.id}" aria-label="Delivery status">${STATUSES.map(s => `<option value="${s}"${(o.deliveryStatus || 'Pending') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></td><td>${money(o.totalCents)}</td><td>${rowActions(o)}</td></tr>`).join('');
    const cards = visible.map(o => `<article class="admin-card"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap"><strong>${o.orderNumber}</strong><strong>${money(o.totalCents)}</strong></div><div class="muted" style="font-size:12px;margin:4px 0">${o.customerName} · Payment ${o.paymentStatus || 'Pending'} · ${new Date(o.createdAt).toLocaleString()}</div><label style="display:block;margin-top:12px">Delivery status<select class="select" data-delivery="${o.id}">${STATUSES.map(s => `<option value="${s}"${(o.deliveryStatus || 'Pending') === s ? ' selected' : ''}>${s}</option>`).join('')}</select></label><div class="admin-table-actions" style="margin-top:12px">${rowActions(o)}</div></article>`).join('');
    host.innerHTML = `<div class="admin-stats">${stats.map(([l, v]) => `<article class="stat-card admin-stat-card"><span>${l}</span><strong>${v}</strong></article>`).join('')}</div>
      ${visible.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Order</th><th>Customer</th><th>Payment</th><th>Delivery</th><th>Total</th><th>Details</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>` : '<p class="state">No orders match your filters.</p>'}`;
    countUpStats();
    host.querySelectorAll('[data-view]').forEach(btn => btn.addEventListener('click', () => showDetails(orders.find(x => x.id === Number(btn.dataset.view)))));
    host.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => showEdit(orders.find(x => x.id === Number(btn.dataset.edit)))));
    host.querySelectorAll('[data-delivery]').forEach(select => select.addEventListener('change', async () => {
      const o = orders.find(x => x.id === Number(select.dataset.delivery));
      select.disabled = true;
      try {
        await api(`/api/admin/orders/${o.id}/delivery-status`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ deliveryStatus: select.value }) });
        showToast(`${o.orderNumber} → ${select.value}`);
        await load();
      } catch (e) {
        select.value = o.deliveryStatus || 'Pending';
        errorState.textContent = e.message; errorState.hidden = false;
        select.disabled = false;
      }
    }));
  }
  document.querySelector('#orderSearch').addEventListener('input', render);
  document.querySelector('#deliveryFilter').addEventListener('change', render);
  document.querySelector('#paymentFilter').addEventListener('change', render);
  try { await load(); } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
