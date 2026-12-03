const API_URL = 'http://localhost:3000/api';
const PAGE_SIZE = 8;

// ---------- Состояние ----------
const state = {
  items: [],          // товары текущей страницы
  page: 1,
  pages: 1,
  cart: loadJson('cart', {})   // { id: { title, price, stock, qty } }
};

const $ = id => document.getElementById(id);
const money = value => Number(value).toLocaleString('ru-RU');

function loadJson(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

// Экранируем текст из базы перед вставкой в HTML
function esc(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

async function api(path, { method = 'GET', body, auth = false } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) headers.Authorization = 'Bearer ' + localStorage.getItem('token');
  const response = await fetch(API_URL + path, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || 'Ошибка запроса');
    error.status = response.status;
    throw error;
  }
  return data;
}

// ---------- Корзина ----------
function saveCart() {
  localStorage.setItem('cart', JSON.stringify(state.cart));
  const lines = Object.values(state.cart);
  $('cart-count').textContent = lines.reduce((n, l) => n + l.qty, 0);
  $('cart-sum').textContent = money(lines.reduce((s, l) => s + l.qty * l.price, 0));
}

function addToCart(product) {
  const line = state.cart[product.id] || { ...product, qty: 0 };
  if (line.qty >= product.stock) {
    alert('Больше нет в наличии');
    return;
  }
  line.qty += 1;
  line.stock = product.stock;
  state.cart[product.id] = line;
  saveCart();
}

function clearCart() {
  state.cart = {};
  saveCart();
}

// ---------- Каталог ----------
function renderCatalog() {
  if (state.items.length === 0) {
    $('catalog').innerHTML = '<p>Ничего не найдено</p>';
    return;
  }
  $('catalog').innerHTML = state.items.map(p => `
    <div class="card">
      <div class="category">${esc(p.category)}</div>
      <h3>${esc(p.title)}</h3>
      <div class="price">${money(p.price)} ₽</div>
      <div class="stock">В наличии: ${p.stock} шт.</div>
      <button data-id="${p.id}" ${p.stock === 0 ? 'disabled' : ''}>В корзину</button>
    </div>
  `).join('');
}

async function loadCatalog() {
  const query = new URLSearchParams({ page: state.page, limit: PAGE_SIZE });
  const search = $('search').value.trim();
  if (search) query.set('search', search);
  if ($('category').value) query.set('category', $('category').value);
  if ($('sort').value) query.set('sort', $('sort').value);

  try {
    const data = await api('/catalog?' + query);
    state.items = data.items;
    state.pages = data.pages;
    renderCatalog();
    $('page-info').textContent = `Страница ${state.page} из ${state.pages}`;
    $('prev').disabled = state.page <= 1;
    $('next').disabled = state.page >= state.pages;
  } catch (err) {
    $('catalog').innerHTML = '<p>Не удалось загрузить товары. Проверьте, запущен ли сервер.</p>';
    console.error(err);
  }
}

async function loadCategories() {
  const categories = await api('/categories');
  $('category').innerHTML = '<option value="">Все категории</option>' +
    categories.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
}

function reloadFromFirstPage() {
  state.page = 1;
  loadCatalog();
}

// ---------- Заказ ----------
async function checkout() {
  if (!localStorage.getItem('token')) return alert('Сначала войдите или зарегистрируйтесь');
  const lines = Object.entries(state.cart);
  if (lines.length === 0) return alert('Корзина пуста');

  const items = lines.map(([id, line]) => ({ id: Number(id), quantity: line.qty }));
  try {
    const order = await api('/orders', { method: 'POST', body: { items }, auth: true });
    alert(`Заказ №${order.orderId} оформлен. Сумма: ${money(order.total)} ₽`);
    clearCart();
    loadCatalog();
  } catch (err) {
    if (err.status === 401) logout();
    alert(err.message);
  }
}

// ---------- Вход и регистрация ----------
function updateAuthUI() {
  const user = loadJson('user', null);
  $('auth-guest').hidden = Boolean(user);
  $('auth-user').hidden = !user;
  $('admin-link').hidden = !user || user.role !== 'admin';
  if (user) $('user-email').textContent = user.email;
}

function logout() {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  updateAuthUI();
}

function credentials() {
  return { email: $('email').value.trim(), password: $('password').value };
}

async function login() {
  try {
    const data = await api('/login', { method: 'POST', body: credentials() });
    localStorage.setItem('token', data.token);
    localStorage.setItem('user', JSON.stringify(data.user));
    $('password').value = '';
    updateAuthUI();
  } catch (err) {
    alert(err.message);
  }
}

async function register() {
  try {
    await api('/register', { method: 'POST', body: credentials() });
    await login();
  } catch (err) {
    alert(err.message);
  }
}

// ---------- Подписка на события ----------
$('catalog').addEventListener('click', event => {
  const id = Number(event.target.dataset.id);
  const product = state.items.find(p => p.id === id);
  if (product) addToCart(product);
});

let searchTimer;
$('search').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(reloadFromFirstPage, 300);
});
$('category').addEventListener('change', reloadFromFirstPage);
$('sort').addEventListener('change', reloadFromFirstPage);
$('prev').addEventListener('click', () => { state.page -= 1; loadCatalog(); });
$('next').addEventListener('click', () => { state.page += 1; loadCatalog(); });
$('checkout').addEventListener('click', checkout);
$('clear-cart').addEventListener('click', clearCart);
$('login-btn').addEventListener('click', login);
$('register-btn').addEventListener('click', register);
$('logout-btn').addEventListener('click', logout);

// ---------- Старт ----------
updateAuthUI();
saveCart();
loadCategories().catch(console.error);
loadCatalog();
