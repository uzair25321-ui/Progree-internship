adminShell('Categories', 'Manage profile (circle) and banner images.', 'categories.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const headingActions = document.querySelector('#headingActions');
  headingActions.innerHTML = '<button class="btn" id="openDrawer" type="button">+ Add category</button>';
  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('aside');
  drawer.className = 'admin-form-drawer';
  drawer.innerHTML = `<div class="admin-form-drawer__head"><h2 id="formTitle">Add category</h2><button class="icon-btn" id="closeDrawer" type="button" aria-label="Close">×</button></div>
    <form id="categoryForm">
      <input id="categoryId" type="hidden">
      <label>Name<input id="name" maxlength="100" required></label>
      <label>Slug<input id="slug" maxlength="80" placeholder="Auto-generated from name"></label>
      <label>Description<textarea id="description" maxlength="1000"></textarea></label>
      <h3 style="margin:6px 0 0">Profile image (circle on home)</h3>
      <label>Upload profile image<input id="profileFile" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"></label>
      <img id="profilePreview" class="admin-preview" alt="Profile preview" hidden>
      <label>Profile image URL<input id="profileImage" maxlength="500"></label>
      <h3 style="margin:6px 0 0">Banner image (category page)</h3>
      <label>Upload banner image<input id="bannerFile" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"></label>
      <img id="bannerPreview" class="admin-preview" alt="Banner preview" hidden>
      <label>Banner image URL<input id="bannerImage" maxlength="500"></label>
      <label class="switch"><input id="active" type="checkbox" checked><span class="switch__track"></span> Active</label>
      <div style="display:flex;gap:10px"><button class="btn" type="submit">Save category</button><button class="btn btn--outline" id="cancel" type="button">Cancel</button></div>
    </form>`;
  document.body.append(backdrop, drawer);
  const closeDrawer = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };
  document.querySelector('#openDrawer').addEventListener('click', () => { drawer.classList.add('open'); backdrop.classList.add('open'); });
  document.querySelector('#closeDrawer').addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);
  function showPreview(id, src) {
    const preview = document.querySelector(id);
    if (src) { preview.src = src; preview.hidden = false; }
    else { preview.hidden = true; preview.removeAttribute('src'); }
  }
  function resetForm() {
    document.querySelector('#categoryForm').reset();
    document.querySelector('#categoryId').value = '';
    document.querySelector('#formTitle').textContent = 'Add category';
    document.querySelector('#profileImage').value = '/assets/placeholder.svg';
    document.querySelector('#bannerImage').value = '/assets/placeholder.svg';
    showPreview('#profilePreview', '');
    showPreview('#bannerPreview', '');
  }
  let slugTouched = false;
  document.querySelector('#name').addEventListener('input', () => {
    if (!slugTouched && !document.querySelector('#categoryId').value) {
      const slug = document.querySelector('#name').value.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
      document.querySelector('#slug').value = slug;
      // Auto-fill matching default profile/banner images when available
      const defs = { accessories: ['accessories-profile', 'accessories-banner'], electronics: ['electronics-profile', 'electronics-banner'], fashion: ['fashion-profile', 'fashion-banner'], 'home-living': ['home-living-profile', 'home-living-banner'] };
      if (defs[slug]) {
        const p = `/assets/categories/${defs[slug][0]}.svg`;
        const b = `/assets/categories/${defs[slug][1]}.svg`;
        document.querySelector('#profileImage').value = p; showPreview('#profilePreview', p);
        document.querySelector('#bannerImage').value = b; showPreview('#bannerPreview', b);
      }
    }
  });
  document.querySelector('#slug').addEventListener('input', () => { slugTouched = true; });
  async function load() {
    skeletonRows(host, 4);
    const data = await api('/api/categories/all');
    const cats = data.categories;
    const profileCell = c => `<img src="${c.profile_image || '/assets/placeholder.svg'}" alt="" style="width:48px;height:48px;object-fit:cover;border-radius:50%">`;
    const bannerCell = c => `<img src="${c.banner_image || '/assets/placeholder.svg'}" alt="" style="width:72px;height:40px;object-fit:cover;border-radius:6px">`;
    const rows = cats.map(c => `<tr><td>${profileCell(c)}</td><td>${bannerCell(c)}</td><td><strong>${c.name}</strong><div class="muted" style="font-size:12px">/${c.slug}</div></td><td><label class="switch"><input type="checkbox" data-toggle="${c.id}"${c.active ? ' checked' : ''}><span class="switch__track"></span></label></td><td><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${c.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${c.id}">Delete</button></div></td></tr>`).join('');
    const cards = cats.map(c => `<article class="admin-card"><div style="display:flex;gap:12px;align-items:center">${profileCell(c)}<div><strong>${c.name}</strong><div class="muted" style="font-size:12px">/${c.slug}</div></div></div><div style="margin-top:8px">${bannerCell(c)}</div><div style="display:flex;justify-content:space-between;align-items:center;margin-top:12px"><label class="switch"><input type="checkbox" data-toggle="${c.id}"${c.active ? ' checked' : ''}><span class="switch__track"></span> Active</label><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${c.id}">Edit</button><button class="btn btn--danger btn--sm" data-del="${c.id}">Delete</button></div></div></article>`).join('');
    host.innerHTML = `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Profile</th><th>Banner</th><th>Category</th><th>Active</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>`;
    host.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => {
      const c = cats.find(x => x.id === Number(btn.dataset.edit));
      document.querySelector('#categoryId').value = c.id;
      document.querySelector('#formTitle').textContent = 'Edit category';
      document.querySelector('#name').value = c.name;
      document.querySelector('#slug').value = c.slug;
      document.querySelector('#description').value = c.description;
      document.querySelector('#profileImage').value = c.profile_image || '/assets/placeholder.svg';
      document.querySelector('#bannerImage').value = c.banner_image || '/assets/placeholder.svg';
      document.querySelector('#active').checked = Boolean(c.active);
      slugTouched = true;
      showPreview('#profilePreview', c.profile_image);
      showPreview('#bannerPreview', c.banner_image);
      drawer.classList.add('open'); backdrop.classList.add('open');
    }));
    host.querySelectorAll('[data-toggle]').forEach(input => input.addEventListener('change', async () => {
      const c = cats.find(x => x.id === Number(input.dataset.toggle));
      try { await api(`/api/admin/categories/${c.id}/active`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: input.checked }) }); showToast(c.name + (input.checked ? ' activated' : ' deactivated')); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
    host.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
      const c = cats.find(x => x.id === Number(btn.dataset.del));
      const options = cats.filter(x => x.id !== c.id);
      const destination = prompt(options.length ? `Move products to category ID (blank = uncategorize):\n${options.map(x => `${x.id}: ${x.name}`).join('\n')}` : 'Leave blank to uncategorize products.');
      if (destination === null) return;
      const moveTo = destination.trim() ? Number(destination.trim()) : null;
      if (destination.trim() && !options.some(x => x.id === moveTo)) { alert('Choose a listed category or leave blank.'); return; }
      if (!await confirmDialog(`Delete category "${c.name}"?`)) return;
      try { await api(`/api/admin/categories/${c.id}`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ moveToCategoryId: moveTo }) }); showToast('Category deleted'); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
  }
  async function uploadImage(file, urlInput, previewId) {
    const body = new FormData(); body.append('image', file);
    const data = await api('/api/admin/uploads/product-image', { method: 'POST', body });
    document.querySelector(urlInput).value = data.url;
    showPreview(previewId, data.url);
  }
  document.querySelector('#profileFile').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    try { await uploadImage(file, '#profileImage', '#profilePreview'); }
    catch (e) { errorState.textContent = e.message; errorState.hidden = false; event.target.value = ''; }
  });
  document.querySelector('#bannerFile').addEventListener('change', async event => {
    const file = event.target.files[0]; if (!file) return;
    try { await uploadImage(file, '#bannerImage', '#bannerPreview'); }
    catch (e) { errorState.textContent = e.message; errorState.hidden = false; event.target.value = ''; }
  });
  document.querySelector('#cancel').addEventListener('click', () => { resetForm(); closeDrawer(); });
  document.querySelector('#categoryForm').addEventListener('submit', async event => {
    event.preventDefault(); errorState.hidden = true;
    const id = document.querySelector('#categoryId').value;
    const body = {
      name: document.querySelector('#name').value, slug: document.querySelector('#slug').value,
      description: document.querySelector('#description').value,
      profileImage: document.querySelector('#profileImage').value || '/assets/placeholder.svg',
      bannerImage: document.querySelector('#bannerImage').value || '/assets/placeholder.svg',
      active: document.querySelector('#active').checked
    };
    const submit = event.currentTarget.querySelector('button[type=submit]');
    setLoading(submit, true);
    try {
      await api(id ? `/api/admin/categories/${id}` : '/api/admin/categories', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      resetForm(); slugTouched = false; closeDrawer(); showToast('Category saved'); await load();
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    finally { setLoading(submit, false); }
  });
  try { await load(); } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
