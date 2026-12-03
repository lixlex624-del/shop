require('dotenv').config();
const express = require('express');
const cors = require('cors');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const app = express();
app.use(cors());
app.use(express.json());

const pool = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME,
  waitForConnections: true,
  connectionLimit: 10
});

// ---------- Ошибки и проверка доступа ----------
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Токен приходит в заголовке Authorization: Bearer <token>
function requireAuth(req, res, next) {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Требуется вход');
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new HttpError(401, 'Сессия недействительна, войдите снова');
  }
  next();
}

function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') throw new HttpError(403, 'Доступ только для администратора');
  next();
}

// ---------- Регистрация и вход ----------
const EMAIL_RE = /^\S+@\S+\.\S+$/;

app.post('/api/register', async (req, res) => {
  const { email, password } = req.body;
  if (!EMAIL_RE.test(email || '')) throw new HttpError(400, 'Некорректный email');
  if (!password || password.length < 6) {
    throw new HttpError(400, 'Пароль должен быть не короче 6 символов');
  }
  const hash = await bcrypt.hash(password, 10);
  try {
    await pool.execute('INSERT INTO users (email, password_hash) VALUES (?, ?)', [email, hash]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Этот email уже зарегистрирован');
    throw err;
  }
  res.status(201).json({ message: 'Регистрация прошла успешно' });
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const [[user]] = await pool.execute('SELECT * FROM users WHERE email = ?', [email || '']);
  const valid = user && (await bcrypt.compare(password || '', user.password_hash));
  if (!valid) throw new HttpError(401, 'Неверный email или пароль');

  const token = jwt.sign(
    { id: user.id, email: user.email, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '2h' }
  );
  res.json({ token, user: { email: user.email, role: user.role } });
});

// ---------- Каталог: поиск, фильтр, сортировка, страницы ----------
app.get('/api/categories', async (req, res) => {
  const [rows] = await pool.execute('SELECT id, name FROM categories ORDER BY name');
  res.json(rows);
});

// В SQL подставляем сортировку только из этого списка
const SORT_OPTIONS = { price_asc: 'p.price ASC', price_desc: 'p.price DESC' };

app.get('/api/catalog', async (req, res) => {
  const search = String(req.query.search || '').trim();
  const categoryId = Number.parseInt(req.query.category, 10);
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, Number.parseInt(req.query.limit, 10) || 8));
  const orderBy = SORT_OPTIONS[req.query.sort] || 'p.id ASC';

  const conditions = [];
  const params = [];
  if (search) {
    conditions.push('p.title LIKE ?');
    params.push(`%${search}%`);
  }
  if (Number.isInteger(categoryId)) {
    conditions.push('p.category_id = ?');
    params.push(categoryId);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const [[{ total }]] = await pool.execute(
    `SELECT COUNT(*) AS total FROM products p ${where}`,
    params
  );
  // limit и offset - проверенные целые числа, поэтому их можно вставить в запрос
  const offset = (page - 1) * limit;
  const [items] = await pool.execute(
    `SELECT p.id, p.title, p.price, p.stock, c.name AS category
     FROM products p JOIN categories c ON c.id = p.category_id
     ${where}
     ORDER BY ${orderBy}
     LIMIT ${limit} OFFSET ${offset}`,
    params
  );
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)) });
});

// ---------- Оформление заказа (транзакция) ----------
function parseItems(items) {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'Корзина пуста');
  const wanted = new Map(); // id товара -> количество
  for (const { id, quantity } of items) {
    if (!Number.isInteger(id) || !Number.isInteger(quantity) || quantity < 1) {
      throw new HttpError(400, 'Некорректные данные заказа');
    }
    wanted.set(id, (wanted.get(id) || 0) + quantity);
  }
  return wanted;
}

app.post('/api/orders', requireAuth, async (req, res) => {
  const wanted = parseItems(req.body.items);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // FOR UPDATE блокирует строки, чтобы два заказа не купили один остаток
    const lines = [];
    let total = 0;
    for (const [productId, quantity] of wanted) {
      const [[product]] = await conn.execute(
        'SELECT id, title, price, stock FROM products WHERE id = ? FOR UPDATE',
        [productId]
      );
      if (!product) throw new HttpError(404, 'Товар не найден');
      if (product.stock < quantity) {
        throw new HttpError(409, `Недостаточно на складе: ${product.title}`);
      }
      lines.push({ productId, quantity, price: product.price });
      total += Number(product.price) * quantity;
    }
    total = Math.round(total * 100) / 100;

    const [order] = await conn.execute('INSERT INTO orders (user_id, total) VALUES (?, ?)', [
      req.user.id,
      total
    ]);
    for (const line of lines) {
      await conn.execute(
        'INSERT INTO order_items (order_id, product_id, quantity, price) VALUES (?, ?, ?, ?)',
        [order.insertId, line.productId, line.quantity, line.price]
      );
      await conn.execute('UPDATE products SET stock = stock - ? WHERE id = ?', [
        line.quantity,
        line.productId
      ]);
    }

    await conn.commit();
    res.status(201).json({ orderId: order.insertId, total });
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
});

// ---------- Управление товарами (только администратор) ----------
function readProduct(body) {
  const title = String(body.title || '').trim();
  const price = Number(body.price);
  const stock = Number(body.stock);
  const categoryId = Number(body.category_id);

  if (!title || title.length > 100) throw new HttpError(400, 'Название: от 1 до 100 символов');
  if (!(price >= 0)) throw new HttpError(400, 'Цена не может быть отрицательной');
  if (!Number.isInteger(stock) || stock < 0) {
    throw new HttpError(400, 'Остаток должен быть целым числом от 0');
  }
  if (!Number.isInteger(categoryId)) throw new HttpError(400, 'Выберите категорию');
  return { title, price, stock, categoryId };
}

function rethrowForeignKey(err) {
  if (err.errno === 1452) throw new HttpError(400, 'Такой категории нет');
  if (err.errno === 1451) throw new HttpError(409, 'Товар есть в заказах, удалить нельзя');
  throw err;
}

app.get('/api/products', requireAuth, requireAdmin, async (req, res) => {
  const [rows] = await pool.execute(
    `SELECT p.id, p.title, p.price, p.stock, p.category_id, c.name AS category
     FROM products p JOIN categories c ON c.id = p.category_id
     ORDER BY p.id`
  );
  res.json(rows);
});

app.post('/api/products', requireAuth, requireAdmin, async (req, res) => {
  const p = readProduct(req.body);
  try {
    const [result] = await pool.execute(
      'INSERT INTO products (title, price, stock, category_id) VALUES (?, ?, ?, ?)',
      [p.title, p.price, p.stock, p.categoryId]
    );
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    rethrowForeignKey(err);
  }
});

app.put('/api/products/:id', requireAuth, requireAdmin, async (req, res) => {
  const p = readProduct(req.body);
  try {
    const [result] = await pool.execute(
      'UPDATE products SET title = ?, price = ?, stock = ?, category_id = ? WHERE id = ?',
      [p.title, p.price, p.stock, p.categoryId, req.params.id]
    );
    if (result.affectedRows === 0) throw new HttpError(404, 'Товар не найден');
    res.json({ message: 'Товар обновлён' });
  } catch (err) {
    rethrowForeignKey(err);
  }
});

app.delete('/api/products/:id', requireAuth, requireAdmin, async (req, res) => {
  try {
    const [result] = await pool.execute('DELETE FROM products WHERE id = ?', [req.params.id]);
    if (result.affectedRows === 0) throw new HttpError(404, 'Товар не найден');
    res.json({ message: 'Товар удалён' });
  } catch (err) {
    rethrowForeignKey(err);
  }
});

// ---------- Обработка ошибок и запуск ----------
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Ошибка сервера' });
});

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`Сервер запущен: http://localhost:${port}`));
