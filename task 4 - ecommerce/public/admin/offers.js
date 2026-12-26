adminShell('Offers', 'Create discounts with dates and product or category targets.', 'offers.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const headingActions = document.querySelector('#headingActions');
  headingActions.innerHTML = '<button class="btn" id="openDrawer" type="button">+ Create offer</button>';
  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('aside');
  drawer.className = 'admin-form-drawer';
  drawer.innerHTML = `<div class="admin-form-drawer__head"><h2 id="formTitle">Create offer</h2><button class="icon-btn" id="closeDrawer" type="button" aria-label="Close">×</button></div>
    <form id="offerForm">
      <input id="offerId" type="hidden">
      <label>Title<input id="offerTitle" maxlength="120" required></label>
      <label>Percentage (1–90)<input id="offerPercentage" type="number" min="1" max="90" required></label>
      <label>Start<input id="offerStart" type="datetime-local" required></label>
      <label>End<input id="offerEnd" type="datetime-local" required></label>
      <label>Applies to<select id="offerScope"><option value="products">Selected products</option><option value="categories">Selected categories</option></select></label>
      <label>Targets<select id="offerTargets" multiple required style="min-height:140px"></select></label>
      <label class="switch"><input id="offerActive" type="checkbox" checked><span class="switch__track"></span> Active</label>
      <label class="switch"><input id="offerTopBar" type="checkbox"><span class="switch__track"></span> Show in top bar</label>
      <div style="display:flex;gap:10px"><button class="btn" type="submit">Save offer</button><button class="btn btn--outline" id="cancel" type="button">Cancel</button></div>
    </form>`;
  document.body.append(backdrop, drawer);
  const closeDrawer = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };
  document.querySelector('#openDrawer').addEventListener('click', () => { drawer.classList.add('open'); backdrop.classList.add('open'); });
  document.querySelector('#closeDrawer').addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  let products = [], categories = [];
  async function loadTargets(selected = []) {
    const scope = document.querySelector('#offerScope').value;
    const items = scope === 'products' ? products : categories;
    const select = document.querySelector('#offerTargets');
    select.replaceChildren();
    items.forEach(item => {
      const option = document.createElement('option');
      option.value = String(item.id); option.textContent = item.name;
      option.selected = selected.includes(Number(item.id));
      select.appendChild(option);
    });
  }
  function resetForm() {
    document.querySelector('#offerForm').reset();
    document.querySelector('#offerId').value = '';
    document.querySelector('#formTitle').textContent = 'Create offer';
    document.querySelector('#offerActive').checked = true;
    document.querySelector('#offerTopBar').checked = false;
    loadTargets();
  }
  function statusOf(o) {
    const now = Date.now();
    if (!o.active) return 'Inactive';
    if (new Date(o.end_at).getTime() < now) return 'Expired';
    if (new Date(o.start_at).getTime() > now) return 'Scheduled';
    return 'Active';
  }
  async function load() {
    skeletonRows(host, 4);
    const data = await api('/api/admin/offers');
    const offers = data.offers;
    const targetNames = (o) => {
      const items = o.scope === 'products' ? products : categories;
      return o.targets.map(t => items.find(i => i.id === t.target_id)?.name).filter(Boolean).join(', ');
    };
    const rows = offers.map(o => `<tr><td><strong>${o.title.replace(/</g,'&lt;')}</strong><div class="muted" style="font-size:12px">${targetNames(o)}</div></td><td>${o.percentage}%</td><td style="font-size:12px">${new Date(o.start_at).toLocaleDateString()} – ${new Date(o.end_at).toLocaleDateString()}</td><td><span class="pill ${statusOf(o).toLowerCase()}">${statusOf(o)}</span>${o.show_in_top_bar ? ' <span class="admin-badge">Top bar</span>' : ''}</td><td><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${o.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${o.id}">Delete</button></div></td></tr>`).join('');
    const cards = offers.map(o => `<article class="admin-card"><strong>${o.title.replace(/</g,'&lt;')} — ${o.percentage}%</strong><div class="muted" style="font-size:12px;margin:4px 0">${targetNames(o)} · ${statusOf(o)}${o.show_in_top_bar ? ' · Top bar' : ''}</div><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${o.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${o.id}">Delete</button></div></article>`).join('');
    host.innerHTML = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Offer / Targets</th><th>Discount</th><th>Dates</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>`;
    host.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => {
      const o = offers.find(x => x.id === Number(btn.dataset.edit));
      document.querySelector('#offerId').value = o.id;
      document.querySelector('#formTitle').textContent = 'Edit offer';
      document.querySelector('#offerTitle').value = o.title;
      document.querySelector('#offerPercentage').value = o.percentage;
      document.querySelector('#offerStart').value = o.start_at.slice(0, 16);
      document.querySelector('#offerEnd').value = o.end_at.slice(0, 16);
      document.querySelector('#offerScope').value = o.scope;
      document.querySelector('#offerActive').checked = Boolean(o.active);
      document.querySelector('#offerTopBar').checked = Boolean(o.show_in_top_bar);
      loadTargets(o.targets.map(t => t.target_id)).then(() => { drawer.classList.add('open'); backdrop.classList.add('open'); });
    }));
    host.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
      const o = offers.find(x => x.id === Number(btn.dataset.del));
      if (!await confirmDialog(`Delete offer "${o.title}"?`)) return;
      try { await api(`/api/admin/offers/${o.id}`, { method: 'DELETE' }); showToast('Offer deleted'); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
  }
  document.querySelector('#offerScope').addEventListener('change', () => loadTargets());
  document.querySelector('#cancel').addEventListener('click', () => { resetForm(); closeDrawer(); });
  document.querySelector('#offerForm').addEventListener('submit', async event => {
    event.preventDefault(); errorState.hidden = true;
    const id = document.querySelector('#offerId').value;
    const body = {
      title: document.querySelector('#offerTitle').value, percentage: Number(document.querySelector('#offerPercentage').value),
      startAt: document.querySelector('#offerStart').value, endAt: document.querySelector('#offerEnd').value,
      scope: document.querySelector('#offerScope').value,
      targets: [...document.querySelector('#offerTargets').selectedOptions].map(o => Number(o.value)),
      active: document.querySelector('#offerActive').checked,
      showInTopBar: document.querySelector('#offerTopBar').checked
    };
    const submit = event.currentTarget.querySelector('button[type=submit]');
    setLoading(submit, true);
    try {
      await api(id ? `/api/admin/offers/${id}` : '/api/admin/offers', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      resetForm(); closeDrawer(); showToast('Offer saved'); await load();
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    finally { setLoading(submit, false); }
  });
  try {
    [products, categories] = await Promise.all([api('/api/admin/products'), api('/api/categories/all')]).then(([p, c]) => [p.products, c.categories]);
    await loadTargets(); await load();
  } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
