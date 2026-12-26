let categoryProducts = [];
const sort = document.querySelector('#sort');
const productsHost = document.querySelector('#categoryProducts');

function renderProducts() {
  const sorted = [...categoryProducts];
  if (sort.value === 'price_asc') sorted.sort((a, b) => (a.discountedCents ?? a.price_cents) - (b.discountedCents ?? b.price_cents));
  else if (sort.value === 'price_desc') sorted.sort((a, b) => (b.discountedCents ?? b.price_cents) - (a.discountedCents ?? a.price_cents));
  else sorted.sort((a, b) => a.name.localeCompare(b.name));
  productsHost.replaceChildren();
  if (!sorted.length) {
    const empty = document.createElement('p');
    empty.className = 'state';
    empty.textContent = 'No products in this category.';
    productsHost.appendChild(empty);
    return;
  }
  sorted.forEach((product, i) => productsHost.appendChild(productCard(product, i)));
  observeFadeUp();
}

async function loadCategory() {
  const slug = new URLSearchParams(location.search).get('slug');
  const banner = document.querySelector('#categoryBanner');
  const errorState = document.querySelector('#categoryError');
  if (!slug) {
    errorState.textContent = 'Category not found.';
    errorState.hidden = false;
    banner.hidden = true;
    skeletonCards(4, productsHost);
    return;
  }
  skeletonCards(4, productsHost);
  try {
    const response = await fetch(`/api/categories/${encodeURIComponent(slug)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Category not found.');
    document.title = `${data.category.name} — Storefront`;
    document.querySelector('#crumbName').textContent = data.category.name;
    banner.style.backgroundImage = `url("${data.category.banner_image}")`;
    banner.replaceChildren();
    const heading = document.createElement('div');
    heading.innerHTML = `<h1>${data.category.name.replace(/</g, '&lt;')}</h1><p>${(data.category.description || '').replace(/</g, '&lt;')}</p>`;
    banner.appendChild(heading);
    categoryProducts = data.products || [];
    document.querySelector('#categoryCount').textContent = `${categoryProducts.length} product${categoryProducts.length === 1 ? '' : 's'}`;
    renderProducts();
  } catch (error) {
    banner.hidden = true;
    errorState.textContent = error.message;
    errorState.hidden = false;
    productsHost.replaceChildren();
  }
}

sort.addEventListener('change', renderProducts);
loadCategory();
