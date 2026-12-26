adminShell('Products', 'Manage catalogue, pricing and stock.', 'products.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const headingActions = document.querySelector('#headingActions');
  let categories = [], allProducts = [], selected = new Set();
  const filters = { search: '', category: '', sort: 'name', page: 1, size: 8 };

  headingActions.innerHTML = '<button class="btn" id="openDrawer" type="button">+ Add product</button>';
  const backdrop = document.createElement('div');
  backdrop.className = 'drawer-backdrop';
  const drawer = document.createElement('aside');
  drawer.className = 'admin-form-drawer';
  drawer.innerHTML = `<div class="admin-form-drawer__head"><h2 id="formTitle">Add product</h2><button class="icon-btn" id="closeDrawer" type="button" aria-label="Close">×</button></div>
    <form id="productForm">
      <input id="productId" type="hidden">
      <label>Name<input id="name" maxlength="120" required></label>
      <label>Description<textarea id="description" maxlength="2000" required></textarea></label>
      <label>Category<select id="categoryId" required></select></label>
      <label>Price (USD)<input id="priceDollars" type="number" min="0" step="0.01" required placeholder="0.00"></label>
      <label>Discount % (0–90)<input id="discountPercent" type="number" min="0" max="90" step="1" value="0"></label>
      <div id="pricePreview" class="price-preview" hidden></div>
      <label>Stock<input id="stock" type="number" min="0" required></label>
      <label>Product image<input id="imageFile" type="file" accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"></label>
      <img id="imagePreview" class="admin-preview" alt="Preview" hidden>
      <input id="image" type="hidden" value="/assets/placeholder.svg">
      <label class="checkbox" style="display:flex;align-items:center;gap:8px"><input id="showOnHome" type="checkbox" style="width:auto"> Show on home</label>
      <div style="display:flex;gap:10px"><button class="btn" type="submit">Save product</button><button class="btn btn--outline" id="cancel" type="button">Cancel</button></div>
    </form>`;
  document.body.append(backdrop, drawer);
  const closeDrawer = () => { drawer.classList.remove('open'); backdrop.classList.remove('open'); };
  document.querySelector('#openDrawer').addEventListener('click', () => { drawer.classList.add('open'); backdrop.classList.add('open'); });
  document.querySelector('#closeDrawer').addEventListener('click', closeDrawer);
  backdrop.addEventListener('click', closeDrawer);

  function updatePreview() {
    const preview = document.querySelector('#pricePreview');
    const dollars = Number(document.querySelector('#priceDollars').value);
    const pct = Number(document.querySelector('#discountPercent').value) || 0;
    if (!Number.isFinite(dollars) || dollars < 0 || pct < 0 || pct > 90 || document.querySelector('#priceDollars').value === '') {
      preview.hidden = true;
      return;
    }
    const finalCents = Math.floor(Math.round(dollars * 100) * (100 - pct) / 100);
    preview.hidden = false;
    preview.innerHTML = pct > 0
      ? `<del>${money(Math.round(dollars * 100))}</del><strong>${money(finalCents)}</strong><span class="off-pill">${pct}% OFF</span>`
      : `<span class="muted">Final price</span><strong>${money(finalCents)}</strong>`;
  }
  document.querySelector('#priceDollars').addEventListener('input', updatePreview);
  document.querySelector('#discountPercent').addEventListener('input', updatePreview);

  function resetForm() {
    document.querySelector('#productForm').reset();
    document.querySelector('#productId').value = '';
    document.querySelector('#formTitle').textContent = 'Add product';
    document.querySelector('#discountPercent').value = '0';
    document.querySelector('#image').value = '/assets/placeholder.svg';
    document.querySelector('#imagePreview').hidden = true;
    updatePreview();
  }
  async function loadCategories() {
    categories = (await api('/api/categories/all')).categories;
    const select = document.querySelector('#categoryId');
    select.replaceChildren();
    categories.forEach(c => {
      const option = document.createElement('option');
      option.value = String(c.id); option.textContent = c.name;
      select.appendChild(option);
    });
  }
  function visibleProducts() {
    let list = allProducts.filter(p =>
      (!filters.search || `${p.name} ${p.category}`.toLowerCase().includes(filters.search)) &&
      (!filters.category || String(p.category_id) === filters.category));
    if (filters.sort === 'price_asc') list.sort((a, b) => a.price_cents - b.price_cents);
    else if (filters.sort === 'price_desc') list.sort((a, b) => b.price_cents - a.price_cents);
    else if (filters.sort === 'stock') list.sort((a, b) => a.stock - b.stock);
    else if (filters.sort === 'sold') list.sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0));
    else list.sort((a, b) => a.name.localeCompare(b.name));
    return list;
  }
  function render() {
    const list = visibleProducts();
    const pages = Math.max(1, Math.ceil(list.length / filters.size));
    filters.page = Math.min(filters.page, pages);
    const pageItems = list.slice((filters.page - 1) * filters.size, filters.page * filters.size);
    const badge = p => `${p.discount_percent ? ` <span class="off-pill">${p.discount_percent}% OFF</span>` : ''}${p.hidden ? ' <span class="admin-badge">Hidden</span>' : ''}`;
    const rowActions = p => `<div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-edit="${p.id}">Edit</button><button class="btn btn--outline btn--sm" data-dup="${p.id}">Duplicate</button><button class="btn btn--outline btn--sm" data-hide="${p.id}">${p.hidden ? 'Show' : 'Hide'}</button><button class="btn btn--danger btn--sm" data-del="${p.id}">Delete</button></div>`;
    const rows = pageItems.map(p => `<tr>
      <td><input class="admin-check" type="checkbox" data-sel="${p.id}"${selected.has(p.id) ? ' checked' : ''} aria-label="Select ${p.name.replace(/"/g, '&quot;')}"></td>
      <td><img src="${p.image}" alt=""></td>
      <td><strong>${p.name.replace(/</g,'&lt;')}</strong>${badge(p)}<div class="muted" style="font-size:12px">${p.category.replace(/</g,'&lt;')}</div></td>
      <td>${p.discount_percent ? `<del class="muted">${money(p.price_cents)}</del> ` : ''}${money(p.discountedCents)}</td>
      <td>${p.soldCount || 0}</td>
      <td>${p.rating ? `${p.rating} ★ <span class="muted">(${p.reviewCount})</span>` : '<span class="muted">—</span>'}</td>
      <td>${p.stock}</td>
      <td>${rowActions(p)}</td>
    </tr>`).join('');
    const cards = pageItems.map(p => `<article class="admin-card">
      <div style="display:flex;gap:12px;align-items:center"><input class="admin-check" type="checkbox" data-sel="${p.id}"${selected.has(p.id) ? ' checked' : ''} aria-label="Select ${p.name.replace(/"/g, '&quot;')}"><img src="${p.image}" alt="" style="width:56px;height:56px;object-fit:cover;border-radius:6px"><div><strong>${p.name.replace(/</g,'&lt;')}</strong>${badge(p)}<div class="muted" style="font-size:12px">${p.category.replace(/</g,'&lt;')} · ${money(p.discountedCents)} · Sold ${p.soldCount || 0} · ${p.rating ? `${p.rating} ★` : 'No ratings'} · Stock ${p.stock}</div></div></div>
      <div class="admin-table-actions" style="margin-top:12px">${rowActions(p)}</div></article>`).join('');
    host.innerHTML = `<div class="admin-toolbar">
      <input id="productSearch" class="input admin-search" type="search" placeholder="Search name or category" value="${filters.search.replace(/"/g, '&quot;')}">
      <select id="categoryFilter" class="select"></select>
      <select id="productSort" class="select"><option value="name">Sort: Name</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="stock">Stock: low to high</option><option value="sold">Best sellers</option></select>
    </div>
    <div class="muted" style="font-size:13px;margin-bottom:10px">${list.length} product${list.length === 1 ? '' : 's'} · page ${filters.page} of ${pages}</div>
    <div id="bulkBar"></div>
    ${list.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th><input class="admin-check" id="selectAll" type="checkbox" aria-label="Select all"></th><th>Image</th><th>Name</th><th>Price</th><th>Sold</th><th>Rating</th><th>Stock</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>` : '<p class="state">No products match these filters.</p>'}
    <div class="admin-pagination" id="productPagination"></div>`;
    const filter = document.querySelector('#categoryFilter');
    filter.appendChild(new Option('All categories', ''));
    categories.forEach(c => filter.appendChild(new Option(c.name, String(c.id))));
    filter.value = filters.category;
    document.querySelector('#productSort').value = filters.sort;
    document.querySelector('#productSearch').addEventListener('input', e => { filters.search = e.target.value.trim().toLowerCase(); filters.page = 1; render(); });
    filter.addEventListener('change', e => { filters.category = e.target.value; filters.page = 1; render(); });
    document.querySelector('#productSort').addEventListener('change', e => { filters.sort = e.target.value; filters.page = 1; render(); });
    const pagination = document.querySelector('#productPagination');
    for (let n = 1; n <= pages; n++) {
      const btn = document.createElement('button');
      btn.type = 'button'; btn.className = `page-btn${n === filters.page ? ' active' : ''}`; btn.textContent = String(n);
      btn.addEventListener('click', () => { filters.page = n; render(); });
      pagination.appendChild(btn);
    }
    renderBulkBar();
    host.querySelectorAll('[data-sel]').forEach(cb => cb.addEventListener('change', () => {
      cb.checked ? selected.add(Number(cb.dataset.sel)) : selected.delete(Number(cb.dataset.sel));
      const all = document.querySelector('#selectAll');
      if (all) all.checked = pageItems.every(p => selected.has(p.id));
      renderBulkBar();
    }));
    const selectAll = document.querySelector('#selectAll');
    if (selectAll) selectAll.addEventListener('change', () => {
      pageItems.forEach(p => selectAll.checked ? selected.add(p.id) : selected.delete(p.id));
      render();
    });
    host.querySelectorAll('[data-edit]').forEach(btn => btn.addEventListener('click', () => {
      const p = allProducts.find(x => x.id === Number(btn.dataset.edit));
      document.querySelector('#productId').value = p.id;
      document.querySelector('#formTitle').textContent = 'Edit product';
      document.querySelector('#name').value = p.name;
      document.querySelector('#description').value = p.description;
      document.querySelector('#categoryId').value = String(p.category_id || '');
      document.querySelector('#priceDollars').value = (p.price_cents / 100).toFixed(2);
      document.querySelector('#discountPercent').value = p.discount_percent || 0;
      updatePreview();
      document.querySelector('#stock').value = p.stock;
      document.querySelector('#image').value = p.image;
      document.querySelector('#showOnHome').checked = Boolean(p.show_on_home);
      const preview = document.querySelector('#imagePreview');
      preview.src = p.image; preview.hidden = false;
      drawer.classList.add('open'); backdrop.classList.add('open');
    }));
    host.querySelectorAll('[data-dup]').forEach(btn => btn.addEventListener('click', async () => {
      try { await api(`/api/admin/products/${btn.dataset.dup}/duplicate`, { method: 'POST' }); showToast('Product duplicated'); await load(); }
      catch (e) { showToast(e.message, true); }
    }));
    host.querySelectorAll('[data-hide]').forEach(btn => btn.addEventListener('click', async () => {
      const p = allProducts.find(x => x.id === Number(btn.dataset.hide));
      try {
        await api(`/api/admin/products/${p.id}/hidden`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hidden: !p.hidden }) });
        showToast(p.hidden ? 'Product shown' : 'Product hidden'); await load();
      } catch (e) { showToast(e.message, true); }
    }));
    host.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
      const p = allProducts.find(x => x.id === Number(btn.dataset.del));
      if (!await confirmDialog(`Delete "${p.name}"? This cannot be undone.`)) return;
      try { await api(`/api/admin/products/${p.id}`, { method: 'DELETE' }); selected.delete(p.id); showToast('Product deleted'); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
  }
  function renderBulkBar() {
    const bar = document.querySelector('#bulkBar');
    if (!bar) return;
    if (!selected.size) { bar.replaceChildren(); return; }
    bar.innerHTML = `<div class="admin-bulk"><strong>${selected.size} selected</strong>
      <button class="btn btn--outline btn--sm" id="bulkDiscount" type="button">Bulk discount</button>
      <button class="btn btn--outline btn--sm" id="bulkDuplicate" type="button">Duplicate</button>
      <button class="btn btn--outline btn--sm" id="bulkHide" type="button">Hide</button>
      <button class="btn btn--outline btn--sm" id="bulkShow" type="button">Show</button>
      <button class="btn btn--danger btn--sm" id="bulkDelete" type="button">Delete</button></div>`;
    const bulk = (action, extra = {}) => api('/api/admin/products/bulk', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: [...selected], action, ...extra })
    });
    bar.querySelector('#bulkDelete').addEventListener('click', async () => {
      if (!await confirmDialog(`Delete ${selected.size} selected product(s)? This cannot be undone.`)) return;
      try { await bulk('delete'); selected.clear(); showToast('Products deleted'); await load(); } catch (e) { showToast(e.message, true); }
    });
    bar.querySelector('#bulkDiscount').addEventListener('click', async () => {
      const value = prompt('Set discount % (0–90):', '0');
      if (value === null) return;
      try { await bulk('discount', { discountPercent: Number(value) }); showToast('Discount applied'); await load(); } catch (e) { showToast(e.message, true); }
    });
    bar.querySelector('#bulkDuplicate').addEventListener('click', async () => {
      try { await bulk('duplicate'); selected.clear(); showToast('Products duplicated'); await load(); } catch (e) { showToast(e.message, true); }
    });
    bar.querySelector('#bulkHide').addEventListener('click', async () => {
      try { await bulk('hide'); showToast('Products hidden'); await load(); } catch (e) { showToast(e.message, true); }
    });
    bar.querySelector('#bulkShow').addEventListener('click', async () => {
      try { await bulk('show'); showToast('Products shown'); await load(); } catch (e) { showToast(e.message, true); }
    });
  }
  async function load() {
    skeletonRows(host, 6);
    const data = await api('/api/admin/products');
    allProducts = data.products;
    selected = new Set([...selected].filter(id => allProducts.some(p => p.id === id)));
    render();
  }
  document.querySelector('#imageFile').addEventListener('change', async event => {
    const file = event.target.files[0];
    if (!file) return;
    const body = new FormData(); body.append('image', file);
    try {
      const data = await api('/api/admin/uploads/product-image', { method: 'POST', body });
      document.querySelector('#image').value = data.url;
      const preview = document.querySelector('#imagePreview'); preview.src = data.url; preview.hidden = false;
      errorState.hidden = true;
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; event.target.value = ''; }
  });
  document.querySelector('#cancel').addEventListener('click', () => { resetForm(); closeDrawer(); });
  document.querySelector('#productForm').addEventListener('submit', async event => {
    event.preventDefault(); errorState.hidden = true;
    const id = document.querySelector('#productId').value;
    const categoryId = Number(document.querySelector('#categoryId').value);
    const category = categories.find(c => c.id === categoryId);
    if (!category) { errorState.textContent = 'Select a category.'; errorState.hidden = false; return; }
    const dollars = Number(document.querySelector('#priceDollars').value);
    if (!Number.isFinite(dollars) || dollars < 0) { errorState.textContent = 'Enter a valid price in dollars.'; errorState.hidden = false; return; }
    const body = {
      name: document.querySelector('#name').value, description: document.querySelector('#description').value,
      category: category.name, categoryId, showOnHome: document.querySelector('#showOnHome').checked,
      priceCents: Math.round(dollars * 100), discountPercent: Number(document.querySelector('#discountPercent').value) || 0,
      stock: Number(document.querySelector('#stock').value), image: document.querySelector('#image').value
    };
    const submit = event.currentTarget.querySelector('button[type=submit]');
    setLoading(submit, true);
    try {
      await api(id ? `/api/admin/products/${id}` : '/api/admin/products', { method: id ? 'PUT' : 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      resetForm(); closeDrawer(); showToast('Product saved'); await load();
    } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    finally { setLoading(submit, false); }
  });
  try { await loadCategories(); await load(); } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
