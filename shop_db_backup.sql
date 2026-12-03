CREATE DATABASE IF NOT EXISTS electro_shop CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE electro_shop;

CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(100) NOT NULL,
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE categories (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(50) NOT NULL
);

CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  price DECIMAL(10, 2) NOT NULL CHECK (price >= 0),
  stock INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  category_id INT NOT NULL,
  FOREIGN KEY (category_id) REFERENCES categories(id),
  INDEX idx_category_price (category_id, price)
);

CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT NOT NULL,
  total DECIMAL(12, 2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

CREATE TABLE order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT NOT NULL,
  product_id INT NOT NULL,
  quantity INT NOT NULL CHECK (quantity > 0),
  price DECIMAL(10, 2) NOT NULL,
  FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- Данные: категории и товары
INSERT INTO categories (id, name) VALUES
  (1, 'Смартфоны'),
  (2, 'Ноутбуки'),
  (3, 'Наушники'),
  (4, 'Планшеты'),
  (5, 'Умные часы'),
  (6, 'Аксессуары');

INSERT INTO products (title, price, stock, category_id) VALUES
  ('Смартфон Nova X5 128 ГБ', 24990.00, 15, 1),
  ('Смартфон Nova X5 Pro 256 ГБ', 34990.00, 10, 1),
  ('Смартфон Pixelon A12 64 ГБ', 12490.00, 30, 1),
  ('Смартфон Pixelon S20 256 ГБ', 45990.00, 8, 1),
  ('Смартфон Lumo Go 32 ГБ', 7990.00, 40, 1),
  ('Ноутбук Veritas 15 (Ryzen 5, 16 ГБ)', 59990.00, 7, 2),
  ('Ноутбук Veritas Air 14 (Core i5, 8 ГБ)', 52990.00, 9, 2),
  ('Ноутбук Forge G7 игровой (RTX 4060)', 109990.00, 4, 2),
  ('Ноутбук Office Lite 15 (N100, 8 ГБ)', 29990.00, 12, 2),
  ('Наушники Sonar Buds TWS', 3490.00, 50, 3),
  ('Наушники Sonar Studio накладные', 6990.00, 20, 3),
  ('Наушники Bassline с шумоподавлением', 11990.00, 14, 3),
  ('Гарнитура игровая Raptor H3', 4590.00, 25, 3),
  ('Планшет Tabix 10 64 ГБ', 15990.00, 18, 4),
  ('Планшет Tabix 11 Pro 256 ГБ', 38990.00, 6, 4),
  ('Планшет Kidzo 8 детский', 8990.00, 22, 4),
  ('Умные часы Chrono Fit 2', 5990.00, 35, 5),
  ('Умные часы Chrono Sport GPS', 14990.00, 12, 5),
  ('Фитнес-браслет Band 8', 2490.00, 60, 5),
  ('Зарядное устройство 65 Вт GaN', 1990.00, 45, 6),
  ('Кабель USB-C 2 м', 590.00, 120, 6),
  ('Power Bank 20000 мАч', 2790.00, 33, 6),
  ('Мышь беспроводная Glide', 1290.00, 55, 6),
  ('Механическая клавиатура Keyra K87', 4990.00, 16, 6);
