const productId = new URLSearchParams(location.search).get('id');
const detailHost = document.querySelector('#productDetail');
const reviewsHost = document.querySelector('#reviewsSection');
const relatedHost = document.querySelector('#related');
const stickyBuy = document.querySelector('#stickyBuy');
let currentProduct = null;
let currentQty = 1;

function starsHtml(rating) {
  const full = Math.round(rating);
  let html = '';
  for (let i = 1; i <= 5; i++) html += `<span class="${i <= full ? '' : 'off'}">★</span>`;
  return html;
}

async function addToCart(product, qty, button) {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) return location.href = `/login.html?redirect=${encodeURIComponent(location.pathname + location.search)}`;
  if (button) setLoading(button, true);
  try {
    const response = await fetch('/api/cart/items', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id, quantity: qty })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to add to cart.');
    setCartBadge(data.itemCount);
    showToast('Added to cart');
  } catch (error) {
    showToast(error.message, true);
  } finally {
    if (button) setLoading(button, false);
  }
}

async function buyNow(product, qty, button) {
  const auth = await fetch('/api/auth/me', { credentials: 'same-origin' });
  if (auth.status === 401) return location.href = `/login.html?redirect=${encodeURIComponent(location.pathname + location.search)}`;
  if (button) setLoading(button, true);
  try {
    await fetch('/api/cart/items', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ productId: product.id, quantity: qty })
    });
    location.href = '/checkout.html';
  } catch {
    if (button) setLoading(button, false);
    showToast('Unable to start checkout.', true);
  }
}

async function loadReviews() {
  if (!productId) return;
  const response = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews`);
  const data = await response.json();
  if (!response.ok) return;
  reviewsHost.hidden = false;
  const { summary, reviews, canReview, reviewReason, myReview, soldCount } = data;
  const average = summary.average ? summary.average.toFixed(1) : '—';
  let html = `<h2>Customer reviews</h2>
    <div class="rating-overview">
      <div><div class="rating-big">${average}</div><div class="stars">${starsHtml(summary.average)}</div><div class="muted" style="font-size:12px;margin-top:6px">${summary.count} review${summary.count === 1 ? '' : 's'}</div></div>
      <div>${[5,4,3,2,1].map(star => {
        const count = summary.breakdown[star] || 0;
        const pct = summary.count ? Math.round(count / summary.count * 100) : 0;
        return `<div class="rating-bar-row"><span>${star} ★</span><span class="rating-bar"><span style="width:${pct}%"></span></span><span class="muted">${pct}%</span></div>`;
      }).join('')}</div>
      <div><div style="font-size:22px;font-weight:600">${summary.positivePercent}% positive</div><div class="muted" style="font-size:12px">4–5 star reviews</div>${soldCount > 0 ? `<div style="margin-top:10px;font-size:13px">${soldCount} sold</div>` : ''}</div>
    </div>`;
  if (canReview) {
    html += `<form id="reviewForm" class="review-form">
      <h3>${myReview ? 'Edit your review' : 'Write a review'}</h3>
      <div class="star-picker" id="starPicker">${[1,2,3,4,5].map(i => `<button type="button" class="${myReview && i <= myReview.rating ? 'on' : ''}" data-star="${i}" aria-label="${i} star">★</button>`).join('')}</div>
      <textarea id="reviewComment" maxlength="1000" placeholder="Share your experience with this product" required>${myReview ? myReview.comment.replace(/</g, '&lt;') : ''}</textarea>
      <p id="reviewError" class="error-state" hidden></p>
      <div style="display:flex;gap:10px;flex-wrap:wrap">
        <button class="btn" type="submit">${myReview ? 'Update review' : 'Post review'}</button>
        ${myReview ? '<button class="btn btn--outline" type="button" id="deleteReview">Delete review</button>' : ''}
      </div>
    </form>`;
  } else {
    html += `<p id="reviewNotice" class="review-notice"><span>${reviewReason || 'You can review after your order is delivered'}</span>${reviewReason === 'Log in to review' ? `<a href="/login.html?redirect=${encodeURIComponent(location.pathname + location.search + '#reviewsSection')}">Log in</a>` : ''}</p>`;
  }
  if (!reviews.length) html += '<p class="state">No reviews yet.</p>';
  else html += reviews.map(r => `<article class="review-item">
      <div class="review-item__head"><div><span class="review-item__author">${r.author.replace(/</g, '&lt;')}</span><span class="verified-label">Verified buyer</span></div><span class="review-item__date">${new Date(r.updatedAt).toLocaleDateString()}</span></div>
      <div class="stars">${starsHtml(r.rating)}</div>
      <p class="review-item__comment">${r.comment.replace(/</g, '&lt;')}</p>
    </article>`).join('');
  reviewsHost.innerHTML = html;

  const form = document.querySelector('#reviewForm');
  if (form) {
    let rating = myReview ? myReview.rating : 0;
    const picker = document.querySelector('#starPicker');
    picker.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
      rating = Number(btn.dataset.star);
      picker.querySelectorAll('button').forEach(b => b.classList.toggle('on', Number(b.dataset.star) <= rating));
    }));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const error = document.querySelector('#reviewError');
      error.hidden = true;
      const submit = form.querySelector('button[type=submit]');
      setLoading(submit, true);
      try {
        const response = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews`, {
          method: myReview ? 'PUT' : 'POST', credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rating, comment: document.querySelector('#reviewComment').value })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to save review.');
        showToast('Review saved');
        await loadReviews();
      } catch (e) {
        error.textContent = e.message; error.hidden = false;
        setLoading(submit, false);
      }
    });
    const del = document.querySelector('#deleteReview');
    if (del) del.addEventListener('click', async () => {
      if (!await confirmDialog('Delete your review?', 'Delete review')) return;
      const response = await fetch(`/api/products/${encodeURIComponent(productId)}/reviews`, { method: 'DELETE', credentials: 'same-origin' });
      if (response.ok) { showToast('Review deleted'); await loadReviews(); }
    });
    if (location.hash === '#reviewsSection' || location.hash === '#reviewForm') {
      form.scrollIntoView({ behavior: 'smooth', block: 'center' });
      form.classList.add('highlight');
      setTimeout(() => form.classList.remove('highlight'), 1500);
    }
  }
}

async function loadProduct() {
  if (!productId) {
    document.querySelector('#productError').textContent = 'Product id is missing.';
    document.querySelector('#productError').hidden = false;
    return;
  }
  skeletonProduct(detailHost);
  try {
    const response = await fetch(`/api/products/${encodeURIComponent(productId)}`);
    if (!response.ok) throw new Error((await response.json()).error || 'Product not found.');
    const { product } = await response.json();
    currentProduct = product;
    document.title = `${product.name} — Storefront`;
    document.querySelector('#detailCrumb').textContent = product.name;
    const gallery = [product.image];
    detailHost.innerHTML = `
      <div>
        <div class="gallery__main"><img id="mainImage" src="${gallery[0]}" alt="${product.name}">${product.discountPercent ? `<span class="badge-sale">${product.discountPercent}% OFF</span>` : ''}</div>
      </div>
      <div class="detail-info">
        <h1>${product.name}</h1>
        <div class="detail-price">${product.discountPercent ? `<del>${money(product.originalCents)}</del>` : ''}<strong>${money(product.discountedCents ?? product.price_cents)}</strong>${product.discountPercent ? `<span class="off-pill">${product.discountPercent}% OFF</span>` : ''}</div>
        ${product.soldCount > 0 ? `<p class="muted" style="font-size:13px;margin-top:6px">${product.soldCount} sold</p>` : ''}
        <p class="stock-line${product.stock < 1 ? ' out' : ''}">${product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}</p>
        <div class="qty-row"><span class="muted" style="font-size:13px">Quantity</span><div class="stepper"><button type="button" id="qtyMinus" aria-label="Decrease">−</button><input id="qtyInput" type="number" min="1" max="${Math.max(1, product.stock)}" value="1" ${product.stock < 1 ? 'disabled' : ''}><button type="button" id="qtyPlus" aria-label="Increase">+</button></div></div>
        <div class="detail-actions"><button class="btn" id="addBtn" type="button" ${product.stock < 1 ? 'disabled' : ''}>Add to cart</button><button class="btn btn--outline" id="buyBtn" type="button" ${product.stock < 1 ? 'disabled' : ''}>Buy now</button></div>
        <div class="detail-desc">${product.description.replace(/</g, '&lt;')}</div>
      </div>`;
    const qtyInput = document.querySelector('#qtyInput');
    const updateQty = val => { currentQty = Math.min(Math.max(1, val), Math.max(1, product.stock)); qtyInput.value = String(currentQty); };
    document.querySelector('#qtyMinus').addEventListener('click', () => updateQty(currentQty - 1));
    document.querySelector('#qtyPlus').addEventListener('click', () => updateQty(currentQty + 1));
    qtyInput.addEventListener('change', () => updateQty(Number(qtyInput.value) || 1));
    document.querySelector('#addBtn').addEventListener('click', e => addToCart(product, currentQty, e.currentTarget));
    document.querySelector('#buyBtn').addEventListener('click', e => buyNow(product, currentQty, e.currentTarget));

    if (product.stock > 0) {
      stickyBuy.hidden = false;
      stickyBuy.innerHTML = `<button class="btn" id="stickyAdd" type="button">Add to cart</button><button class="btn btn--outline" id="stickyBuyBtn" type="button">Buy now</button>`;
      document.querySelector('#stickyAdd').addEventListener('click', e => addToCart(product, currentQty, e.currentTarget));
      document.querySelector('#stickyBuyBtn').addEventListener('click', e => buyNow(product, currentQty, e.currentTarget));
    }
    await Promise.all([loadReviews(), loadRelated(product)]);
  } catch (error) {
    detailHost.replaceChildren();
    document.querySelector('#productError').textContent = error.message;
    document.querySelector('#productError').hidden = false;
  }
}

async function loadRelated(product) {
  const response = await fetch(`/api/products?category=${encodeURIComponent(product.category)}&limit=5`);
  if (!response.ok) return;
  const data = await response.json();
  const related = data.products.filter(p => p.id !== product.id).slice(0, 4);
  if (!related.length) return;
  document.querySelector('#relatedSection').hidden = false;
  relatedHost.replaceChildren();
  related.forEach((p, i) => relatedHost.appendChild(productCard(p, i)));
  observeFadeUp();
}

loadProduct();
