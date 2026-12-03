const API_URL = 'http://localhost:3000/api';
const user = JSON.parse(localStorage.getItem('user') || 'null');
const tbody = document.getElementById('rows');
const categorySelect = document.getElementById('category-select');
let products = [];

function esc(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function api(path, method = 'GET', body) {
  const response = await fetch(API_URL + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + localStorage.getItem('token')
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Ошибка запроса');
  return data;
}

function renderTable() {
  tbody.innerHTML = products.map(p => `
    <tr data-id="${p.id}">
      <td>${p.id}</td>
      <td>${esc(p.title)}</td>
      <td>${esc(p.category)}</td>
      <td><input class="price" type="number" step="0.01" min="0" value="${p.price}"></td>
      <td><input class="stock" type="number" min="0" value="${p.stock}"></td>
      <td>
        <button class="save" data-action="save">Сохранить</button>
        <button class="danger" data-action="delete">Удалить</button>
      </td>
    </tr>
  `).join('');
}

async function reload() {
  const [list, categories] = await Promise.all([api('/products'), api('/categories')]);
  products = list;
  categorySelect.innerHTML = categories
    .map(c => `<option value="${c.id}">${esc(c.name)}</option>`)
    .join('');
  renderTable();
}

tbody.addEventListener('click', async event => {
  const action = event.target.dataset.action;
  if (!action) return;
  const row = event.target.closest('tr');
  const product = products.find(p => p.id === Number(row.dataset.id));

  try {
    if (action === 'save') {
      await api('/products/' + product.id, 'PUT', {
        title: product.title,
        category_id: product.category_id,
        price: row.querySelector('.price').value,
        stock: row.querySelector('.stock').value
      });
      alert('Сохранено');
    } else if (action === 'delete') {
      if (!confirm(`Удалить товар «${product.title}»?`)) return;
      await api('/products/' + product.id, 'DELETE');
    }
    await reload();
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById('add-form').addEventListener('submit', async event => {
  event.preventDefault();
  try {
    await api('/products', 'POST', Object.fromEntries(new FormData(event.target)));
    event.target.reset();
    await reload();
  } catch (err) {
    alert(err.message);
  }
});

if (user && user.role === 'admin') {
  document.getElementById('panel').hidden = false;
  reload().catch(err => alert(err.message));
} else {
  document.getElementById('denied').hidden = false;
}
