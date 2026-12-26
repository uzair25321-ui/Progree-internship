const errorState=document.querySelector('#adminError');
const form=document.querySelector('#productForm');
const host=document.querySelector('#adminProducts');

async function adminCheck(){
  const auth=await fetch('/api/auth/me',{credentials:'same-origin'});
  if(auth.status===401)return location.replace(`/login.html?redirect=${encodeURIComponent(location.pathname)}`);
  const check=await fetch('/api/admin/check',{credentials:'same-origin'});
  if(check.status===403)return location.replace('/');
  return true;
}
function money(cents){return new Intl.NumberFormat(undefined,{style:'currency',currency:'USD'}).format(cents/100);}
async function loadProducts(){
  const response=await fetch('/api/products?limit=24');
  const data=await response.json();host.replaceChildren();
  if(!response.ok){errorState.textContent=data.error||'Unable to load products.';errorState.hidden=false;return;}
  data.products.forEach(product=>{
    const row=document.createElement('article');row.className='admin-product';
    const name=document.createElement('strong');name.textContent=product.name;
    const meta=document.createElement('span');meta.textContent=`${product.category} · ${money(product.price_cents)} · Stock ${product.stock}`;
    const actions=document.createElement('div');actions.className='admin-actions';
    const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Edit';
    edit.addEventListener('click',()=>fillForm(product));
    const remove=document.createElement('button');remove.type='button';remove.className='danger-button';remove.textContent='Delete';
    remove.addEventListener('click',async()=>{if(!confirm(`Delete ${product.name}?`))return;const result=await fetch(`/api/admin/products/${product.id}`,{method:'DELETE',credentials:'same-origin'});if(result.ok)loadProducts();else{const body=await result.json();errorState.textContent=body.error;errorState.hidden=false;}});
    actions.append(edit,remove);row.append(name,meta,actions);host.appendChild(row);
  });
}
function fillForm(product){
  document.querySelector('#formTitle').textContent='Edit product';
  document.querySelector('#productId').value=product.id;
  document.querySelector('#productName').value=product.name;
  document.querySelector('#productDescription').value=product.description;
  document.querySelector('#productCategory').value=product.category;
  document.querySelector('#productPrice').value=product.price_cents;
  document.querySelector('#productStock').value=product.stock;
  document.querySelector('#productImage').value=product.image;
  document.querySelector('#cancelEdit').hidden=false;
}
document.querySelector('#cancelEdit').addEventListener('click',()=>{form.reset();document.querySelector('#productId').value='';document.querySelector('#formTitle').textContent='Add product';document.querySelector('#productImage').value='/assets/placeholder.svg';document.querySelector('#cancelEdit').hidden=true;});
form.addEventListener('submit',async event=>{
  event.preventDefault();errorState.hidden=true;
  const id=document.querySelector('#productId').value;
  const body={name:document.querySelector('#productName').value,description:document.querySelector('#productDescription').value,category:document.querySelector('#productCategory').value,priceCents:Number(document.querySelector('#productPrice').value),stock:Number(document.querySelector('#productStock').value),image:document.querySelector('#productImage').value};
  const response=await fetch(id?`/api/admin/products/${id}`:'/api/admin/products',{method:id?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok){errorState.textContent=data.error||'Unable to save product.';errorState.hidden=false;return;}
  form.reset();document.querySelector('#productId').value='';document.querySelector('#productImage').value='/assets/placeholder.svg';document.querySelector('#formTitle').textContent='Add product';document.querySelector('#cancelEdit').hidden=true;loadProducts();
});
const categoryForm=document.querySelector('#categoryForm');
const categoryHost=document.querySelector('#adminCategories');

function resetCategoryForm(){
  categoryForm.reset();
  document.querySelector('#categoryId').value='';
  document.querySelector('#categoryFormTitle').textContent='Add category';
  document.querySelector('#categoryBanner').value='/assets/placeholder.svg';
  document.querySelector('#categoryActive').checked=true;
  document.querySelector('#cancelCategoryEdit').hidden=true;
}

async function loadCategories(){
  const response=await fetch('/api/categories/all',{credentials:'same-origin'});
  const data=await response.json();
  categoryHost.replaceChildren();
  if(!response.ok){errorState.textContent=data.error||'Unable to load categories.';errorState.hidden=false;return;}
  data.categories.forEach(category=>{
    const row=document.createElement('article');row.className='admin-product';
    const name=document.createElement('strong');name.textContent=category.name;
    const meta=document.createElement('span');meta.textContent=`/${category.slug} · ${category.active?'Active':'Inactive'}`;
    const actions=document.createElement('div');actions.className='admin-actions';
    const toggle=document.createElement('button');toggle.type='button';toggle.className='secondary';toggle.textContent=category.active?'Deactivate':'Activate';
    toggle.addEventListener('click',async()=>{
      const result=await fetch(`/api/admin/categories/${category.id}/active`,{method:'PATCH',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({active:!category.active})});
      if(result.ok)loadCategories();else{const body=await result.json();errorState.textContent=body.error;errorState.hidden=false;}
    });
    const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Edit';
    edit.addEventListener('click',()=>{
      document.querySelector('#categoryFormTitle').textContent='Edit category';
      document.querySelector('#categoryId').value=category.id;
      document.querySelector('#categoryName').value=category.name;
      document.querySelector('#categorySlug').value=category.slug;
      document.querySelector('#categoryDescription').value=category.description;
      document.querySelector('#categoryBanner').value=category.banner_image;
      document.querySelector('#categoryActive').checked=Boolean(category.active);
      document.querySelector('#cancelCategoryEdit').hidden=false;
    });
    const remove=document.createElement('button');remove.type='button';remove.className='danger-button';remove.textContent='Delete';
    remove.addEventListener('click',async()=>{
      const categories=data.categories.filter(item=>item.id!==category.id);
      let destinationPrompt='';
      if(categories.length){
        destinationPrompt=`Choose destination category ID, or leave blank to uncategorize products:\n${categories.map(item=>`${item.id}: ${item.name}`).join('\n')}`;
      }else{
        destinationPrompt='Leave blank to uncategorize products.';
      }
      const destination=prompt(destinationPrompt);
      if(destination===null)return;
      const moveTo=destination.trim()?Number(destination.trim()):null;
      if(destination.trim()&&!categories.some(item=>item.id===moveTo)){alert('Choose a valid category id or leave blank.');return;}
      if(!confirm(`Delete ${category.name}?`))return;
      const result=await fetch(`/api/admin/categories/${category.id}`,{method:'DELETE',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({moveToCategoryId:moveTo})});
      if(result.ok)loadCategories();else{const body=await result.json();errorState.textContent=body.error;errorState.hidden=false;}
    });
    actions.append(toggle,edit,remove);row.append(name,meta,actions);categoryHost.appendChild(row);
  });
}

categoryForm.addEventListener('submit',async event=>{
  event.preventDefault();errorState.hidden=true;
  const id=document.querySelector('#categoryId').value;
  const body={name:document.querySelector('#categoryName').value,slug:document.querySelector('#categorySlug').value,description:document.querySelector('#categoryDescription').value,bannerImage:document.querySelector('#categoryBanner').value,active:document.querySelector('#categoryActive').checked};
  const response=await fetch(id?`/api/admin/categories/${id}`:'/api/admin/categories',{method:id?'PUT':'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok){errorState.textContent=data.error||'Unable to save category.';errorState.hidden=false;return;}
  resetCategoryForm();loadCategories();
});
document.querySelector('#cancelCategoryEdit').addEventListener('click',resetCategoryForm);
(async()=>{if(await adminCheck()){loadProducts();loadCategories();}})();
