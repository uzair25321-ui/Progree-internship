adminShell('Banners', 'Manage home-page hero banners and countdowns.', 'banners.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const headingActions = document.querySelector('#headingActions');
  headingActions.innerHTML = '<button class="btn" id="openDrawer" type="button">+ Add banner</button>';
  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('aside');
  drawer.className = 'admin-form-drawer';
  drawer.innerHTML = `<div class="admin-form-drawer__head"><h2 id="formTitle">Add banner</h2><button class="icon-btn" id="closeDrawer" type="button" aria-label="Close">×</button></div>
    <form id="bannerForm">
      <input id="bannerId" type="hidden">
      <label>Title<input id="bannerTitle" maxlength="120" required></label>
      <label>Text<textarea id="bannerText"></textarea></label>
      <label>Image upload<input id="bannerFile" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"></label>
      <img id="bannerPreview" class="admin-preview" alt="Preview" hidden>
      <label>Image URL<input id="bannerImage" maxlength="500" required></label>
      <label>Link<input id="bannerLink" maxlength="500" placeholder="/shop.html"></label>
      <label>Linked offer<select id="bannerOffer"><option value="">None</option></select></label>
      <label>Display order<input id="bannerOrder" type="number" value="0"></label>
      <label>Countdown end<input id="bannerEnd" type="datetime-local"></label>
      <label class="switch"><input id="bannerActive" type="checkbox" checked><span class="switch__track"></span> Active</label>
      <div style="display:flex;gap:10px"><button class="btn" type="submit">Save banner</button><button class="btn btn--outline" id="cancel" type="button">Cancel</button></div>
    </form>`;
  document.body.append(backdrop, drawer);
  const closeDrawer = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };
  document.querySelector('#openDrawer').addEventListener('click', () => { drawer.classList.add('open'); backdrop.classList.add('open'); });
  document.querySelector('#closeDrawer').addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  function resetForm() {
    document.querySelector('#bannerForm').reset();
    document.querySelector('#bannerId').value = '';
    document.querySelector('#formTitle').textContent = 'Add banner';
    document.querySelector('#bannerActive').checked = true;
    document.querySelector('#bannerOrder').value = '0';
    document.querySelector('#bannerPreview').hidden = true;
  }
  async function load() {
    skeletonRows(host, 3);
    const [banners, offers] = await Promise.all([api('/api/admin/banners'), api('/api/admin/offers')]);
    const list = banners.banners;
    const offerSelect = document.querySelector('#bannerOffer');
    offerSelect.replaceChildren();
    const none = document.createElement('option'); none.value = ''; none.textContent = 'None'; offerSelect.appendChild(none);
    offers.offers.forEach(o => { const el = document.createElement('option'); el.value = String(o.id); el.textContent = `${o.title} (${o.percentage}%)`; offerSelect.appendChild(el); });
    const rows = list.map(b => `<tr><td><img src="${b.image}" alt=""></td><td><strong>${b.title.replace(/</g,'&lt;')}</strong><div class="muted" style="font-size:12px">${(b.text||'').replace(/</g,'&lt;')} · ${b.link || 'No link'}${b.end_at ? ` · Ends ${new Date(b.end_at).toLocaleDateString()}` : ''}</div></td><td>${b.sort_order}</td><td><label class="switch"><input type="checkbox" data-toggle="${b.id}"${b.active ? ' checked' : ''}><span class="switch__track"></span></label></td><td><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${b.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${b.id}">Delete</button></div></td></tr>`).join('');
    const cards = list.map(b => `<article class="admin-card"><div style="display:flex;gap:12px;align-items:center"><img src="${b.image}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:6px"><div><strong>${b.title.replace(/</g,'&lt;')}</strong><div class="muted" style="font-size:12px">Order ${b.sort_order} · ${b.link || 'No link'}${b.end_at ? ` · Ends ${new Date(b.end_at).toLocaleDateString()}` : ''}</div></div></div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px"><label class="switch"><input type="checkbox" data-toggle="${b.id}"${b.active ? ' checked' : ''}><span class="switch__track"></span> Active</label><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${b.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${b.id}">Delete</button></div></div></article>`).join('');
    host.innerHTML = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Image</th><th>Banner / Link</th><th>Order</th><th>Active</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>`;
    host.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => {
      const b = list.find(x => x.id === Number(btn.dataset.edit));
      document.querySelector('#bannerId').value = b.id;
      document.querySelector('#formTitle').textContent = 'Edit banner';
      document.querySelector('#bannerTitle').value = b.title;
      document.querySelector('#bannerText').value = b.text || '';
      document.querySelector('#bannerImage').value = b.image;
      document.querySelector('#bannerLink').value = b.link || '';
      document.querySelector('#bannerOffer').value = b.offer_id ? String(b.offer_id) : '';
      document.querySelector('#bannerOrder').value = b.sort_order || 0;
      document.querySelector('#bannerEnd').value = b.end_at ? b.end_at.slice(0, 16) : '';
      document.querySelector('#bannerActive').checked = Boolean(b.active);
      const preview = document.querySelector('#bannerPreview'); preview.src = b.image; preview.hidden = false;
      drawer.classList.add('open'); backdrop.classList.add('open');
    }));
    host.querySelectorAll('[data-toggle]').forEach(input => input.addEventListener('change', async () => {
      const b = list.find(x => x.id === Number(input.dataset.toggle));
      try {
        await api(`/api/admin/banners/${b.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title: b.title, text: b.text, image: b.image, link: b.link, offerId: b.offer_id, sortOrder: b.sort_order, endAt: b.end_at, active: input.checked }) });
        showToast(b.title + (input.checked ? ' activated' : ' deactivated')); await load();
      } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
    host.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
      const b = list.find(x => x.id === Number(btn.dataset.del));
      if (!await confirmDialog(`Delete banner "${b.title}"?`)) return;
      try { await api(`/api/admin/banners/${b.id}`, { method: 'DELETE' }); showToast('Banner deleted'); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
  }
  document.querySelector('#bannerFile').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    const body = new FormData(); body.append('image', file);
    try {
      const data = await api('/api/admin/uploads/product-image', { method: 'POST', body });
      document.querySelector('#bannerImage').value = data.url;
      const preview = document.querySelector('#bannerPreview'); preview.src = data.url; preview.hidden = false;
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; event.target.value = ''; }
  });
  document.querySelector('#cancel').addEventListener('click', () => { resetForm(); closeDrawer(); });
  document.querySelector('#bannerForm').addEventListener('submit', async event => {
    event.preventDefault(); errorState.hidden = true;
    const id = document.querySelector('#bannerId').value;
    const body = {
      title: document.querySelector('#bannerTitle').value, text: document.querySelector('#bannerText').value,
      image: document.querySelector('#bannerImage').value, link: document.querySelector('#bannerLink').value,
      offerId: document.querySelector('#bannerOffer').value, sortOrder: Number(document.querySelector('#bannerOrder').value) || 0,
      endAt: document.querySelector('#bannerEnd').value, active: document.querySelector('#bannerActive').checked
    };
    const submit = event.currentTarget.querySelector('button[type=submit]');
    setLoading(submit, true);
    try {
      await api(id ? `/api/admin/banners/${id}` : '/api/admin/banners', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      resetForm(); closeDrawer(); showToast('Banner saved'); await load();
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    finally { setLoading(submit, false); }
  });
  try { await load(); } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
