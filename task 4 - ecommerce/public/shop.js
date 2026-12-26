const search = document.querySelector('#search');
const category = document.querySelector('#category');
const sort = document.querySelector('#sort');
const productsHost = document.querySelector('#products');
const pagination = document.querySelector('#pagination');
const errorState = document.querySelector('#shopError');
const resultCount = document.querySelector('#resultCount');
let page = 1;

async function loadCategories() {
  const response = await fetch('/api/categories');
  const data = await response.json();
  data.categories.forEach(value => {
    const option = document.createElement('option');
    option.value = value.slug;
    option.textContent = value.name;
    category.appendChild(option);
  });
  const params = new URLSearchParams(location.search);
  if (params.get('category')) category.value = params.get('category');
  if (params.get('search')) search.value = params.get('search');
}

async function loadProducts() {
  skeletonCards(8, productsHost);
  errorState.hidden = true;
  const params = new URLSearchParams({ page, limit: 8, sort: sort.value });
  if (search.value.trim()) params.set('search', search.value.trim());
  if (category.value) params.set('category', category.value);
  try {
    const response = await fetch(`/api/products?${params}`);
    if (!response.ok) throw new Error('Unable to load products.');
    const data = await response.json();
    productsHost.replaceChildren();
    resultCount.hidden = false;
    resultCount.textContent = `Showing ${data.products.length} of ${data.pagination.total} products`;
    if (!data.products.length) {
      const empty = document.createElement('p');
      empty.className = 'state';
      empty.textContent = 'No products match these filters.';
      productsHost.appendChild(empty);
    } else {
      data.products.forEach((product, i) => productsHost.appendChild(productCard(product, i)));
      observeFadeUp();
    }
    pagination.replaceChildren();
    for (let number = 1; number <= data.pagination.pages; number += 1) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = `page-btn${number === data.pagination.page ? ' active' : ''}`;
      button.textContent = String(number);
      button.addEventListener('click', () => { page = number; loadProducts(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
      pagination.appendChild(button);
    }
  } catch (error) {
    productsHost.replaceChildren();
    errorState.textContent = error.message;
    errorState.hidden = false;
  }
}

let searchTimer;
search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { page = 1; loadProducts(); }, 250);
});
category.addEventListener('change', () => { page = 1; loadProducts(); });
sort.addEventListener('change', () => { page = 1; loadProducts(); });

loadCategories().then(loadProducts);
