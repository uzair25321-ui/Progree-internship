adminShell('Reviews', 'View, hide or delete abusive reviews.', 'reviews.html');
(async () => {
  if (!await requireAdmin()) return;
  const host = document.querySelector('#adminContent');
  const errorState = document.querySelector('#error');
  const toolbar = document.createElement('div');
  toolbar.className = 'admin-toolbar';
  toolbar.innerHTML = '<input id="rvSearch" class="input admin-search" type="search" placeholder="Search product, author or comment"><select id="rvFilter" class="select"><option value="all">All reviews</option><option value="visible">Visible</option><option value="hidden">Hidden</option></select>';
  document.querySelector('#adminContent').before(toolbar);
  let reviews = [];
  async function load() {
    skeletonRows(host, 5);
    reviews = (await api('/api/admin/reviews')).reviews || [];
    render();
  }
  function render() {
    const q = document.querySelector('#rvSearch').value.trim().toLowerCase();
    const f = document.querySelector('#rvFilter').value;
    const visible = reviews.filter(r => {
      if (f === 'visible' && r.hidden) return false;
      if (f === 'hidden' && !r.hidden) return false;
      if (q && ![r.productName, r.author, r.comment].some(v => String(v || '').toLowerCase().includes(q))) return false;
      return true;
    });
    const rows = visible.map(r => `<tr><td><strong>${r.productName.replace(/</g,'&lt;')}</strong><div class="muted" style="font-size:12px">${r.author.replace(/</g,'&lt;')}</div></td><td><span class="stars">${'★'.repeat(r.rating)}${'<span class="off">★</span>'.repeat(5 - r.rating)}</span></td><td style="max-width:320px">${r.comment.replace(/</g,'&lt;')}</td><td><span class="admin-badge">${r.hidden ? 'Hidden' : 'Visible'}</span></td><td><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-hide="${r.id}">${r.hidden ? 'Unhide' : 'Hide'}</button><button class="btn btn--danger btn--sm" data-del="${r.id}">Delete</button></div></td></tr>`).join('');
    const cards = visible.map(r => `<article class="admin-card"><strong>${r.productName.replace(/</g,'&lt;')}</strong><div class="muted" style="font-size:12px">${r.author.replace(/</g,'&lt;')} · ${'★'.repeat(r.rating)} · ${r.hidden ? 'Hidden' : 'Visible'}</div><p style="margin:10px 0">${r.comment.replace(/</g,'&lt;')}</p><div class="admin-table-actions"><button class="btn btn--outline btn--sm" data-hide="${r.id}">${r.hidden ? 'Unhide' : 'Hide'}</button><button class="btn btn--danger btn--sm" data-del="${r.id}">Delete</button></div></article>`).join('');
    host.innerHTML = (visible.length ? `<div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Product / Author</th><th>Rating</th><th>Comment</th><th>Status</th><th>Actions</th></tr></thead><tbody>${rows}</tbody></table></div><div class="admin-card-list">${cards}</div>` : '<p class="state">No reviews match.</p>');
    host.querySelectorAll('[data-hide]').forEach(btn => btn.addEventListener('click', async () => {
      const r = reviews.find(x => x.id === Number(btn.dataset.hide));
      try { await api(`/api/admin/reviews/${r.id}/hidden`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hidden: !r.hidden }) }); showToast(r.hidden ? 'Review unhidden' : 'Review hidden'); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
    host.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
      if (!await confirmDialog('Delete this review permanently?')) return;
      try { await api(`/api/admin/reviews/${Number(btn.dataset.del)}`, { method: 'DELETE' }); showToast('Review deleted'); await load(); }
      catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
    }));
  }
  document.querySelector('#rvSearch').addEventListener('input', render);
  document.querySelector('#rvFilter').addEventListener('change', render);
  try { await load(); } catch (e) { errorState.textContent = e.message; errorState.hidden = false; }
})();
