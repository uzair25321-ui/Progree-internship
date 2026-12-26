adminShell('Customers', 'View buyers and manage account access.', 'customers.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const toolbar = document.createElement('div');
  toolbar.className = 'admin-toolbar';
  toolbar.innerHTML = '<input id="customerSearch" class="input admin-search" type="search" placeholder="Search name or email"><select id="customerFilter" class="select"><option value="all">All customers</option><option value="active">Active</option><option value="blocked">Blocked</option></select>';
  document.querySelector('#adminContent').before(toolbar);
  let customers = [];
  async function load() {
    skeletonRows(host, 4);
    customers = (await api('/api/admin/customers')).customers || [];
    render();
  }
  function render() {
    const q = document.querySelector('#customerSearch').value.trim().toLowerCase();
    const f = document.querySelector('#customerFilter').value;
    const visible = customers.filter(c =>
      (f === 'all' || (f === 'blocked') === c.blocked) &&
      (!q || `${c.name} ${c.email}`.toLowerCase().includes(q)));
    const actionButtons = c => `<button class="btn btn--outline btn--sm" data-block="${c.id}">${c.blocked ? 'Unblock' : 'Block'}</button><button class="btn btn--danger btn--sm" data-delete="${c.id}">Delete</button>`;
    const rows = visible.map(c => `<tr><td><strong>${c.name.replace(/</g, '&lt;')}</strong><div class="muted" style="font-size:12px">${c.email.replace(/</g, '&lt;')}</div></td><td>${c.orderCount}</td><td>${money(c.totalSpentCents)}</td><td><span class="admin-badge">${c.blocked ? 'Blocked' : 'Active'}</span></td><td><div class="admin-table-actions">${actionButtons(c)}</div></td></tr>`).join('');
    const cards = visible.map(c => `<article class="admin-card"><div><strong>${c.name.replace(/</g, '&lt;')}</strong> <span class="admin-badge">${c.blocked ? 'Blocked' : 'Active'}</span><div class="muted" style="font-size:12px">${c.email.replace(/</g, '&lt;')}</div><div style="font-size:13px;margin-top:6px">${c.orderCount} order${c.orderCount === 1 ? '' : 's'} · ${money(c.totalSpentCents)} spent</div></div><div class="admin-table-actions" style="margin-top:12px">${actionButtons(c)}</div></article>`).join('');
    host.innerHTML = `<div class="muted" style="font-size:13px;margin-bottom:10px">${visible.length} customer${visible.length === 1 ? '' : 's'}</div>
      ${visible.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Customer</th><th>Orders</th><th>Total spent</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>` : '<p class="state">No customers match.</p>'}`;
    host.querySelectorAll('[data-block]').forEach(btn => btn.addEventListener('click', async () => {
      const c = customers.find(x => x.id === Number(btn.dataset.block));
      if (!c.blocked && !await confirmDialog(`Block ${c.name}? They will not be able to sign in or place orders.`, 'Block customer')) return;
      try {
        await api(`/api/admin/users/${c.id}/blocked`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ blocked: !c.blocked }) });
        showToast(c.blocked ? 'Customer unblocked' : 'Customer blocked'); await load();
      } catch (e) { showToast(e.message, true); }
    }));
    host.querySelectorAll('[data-delete]').forEach(btn => btn.addEventListener('click', async () => {
      const c = customers.find(x => x.id === Number(btn.dataset.delete));
      if (!await confirmDialog(`Permanently delete ${c.name} (${c.email}) and all their orders, reviews and cart items? This cannot be undone.`, 'Delete customer')) return;
      try {
        await api(`/api/admin/users/${c.id}`, { method: 'DELETE' });
        showToast('Customer deleted'); await load();
      } catch (e) { showToast(e.message, true); }
    }));
  }
  document.querySelector('#customerSearch').addEventListener('input', render);
  document.querySelector('#customerFilter').addEventListener('change', render);
  try { await load(); } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
