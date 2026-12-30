/**
 * Data contoh untuk halaman /demo.
 *
 * Semua angka di sini fiktif dan tidak pernah dikirim ke server. Produk,
 * transaksi, dan tiket dapur disimpan sebagai nilai awal React state, lalu
 * diubah hanya di memori browser selama tab ini terbuka.
 */

export const DEMO_STORE = {
  name: 'Warung Nusantara',
  address: 'Jl. Raya Darmo No. 12, Surabaya',
  cashier: 'Kasir Demo',
}

export const DEMO_CATEGORIES = ['Makanan', 'Minuman', 'Snack']

export const INITIAL_PRODUCTS = [
  { id: 'nasgor', name: 'Nasi Goreng Spesial', category: 'Makanan', price: 28000, stock: 24, emoji: '🍛' },
  { id: 'geprek', name: 'Ayam Geprek Sambal Ijo', category: 'Makanan', price: 25000, stock: 18, emoji: '🍗' },
  { id: 'mie', name: 'Mie Goreng Jawa', category: 'Makanan', price: 24000, stock: 15, emoji: '🍜' },
  { id: 'sate', name: 'Sate Ayam (10 tusuk)', category: 'Makanan', price: 32000, stock: 12, emoji: '🍢' },
  { id: 'esteh', name: 'Es Teh Manis', category: 'Minuman', price: 6000, stock: 40, emoji: '🥤' },
  { id: 'esjeruk', name: 'Es Jeruk Segar', category: 'Minuman', price: 9000, stock: 26, emoji: '🍊' },
  { id: 'kopi', name: 'Kopi Susu Gula Aren', category: 'Minuman', price: 18000, stock: 14, emoji: '☕' },
  { id: 'pisang', name: 'Pisang Goreng (5 pcs)', category: 'Snack', price: 15000, stock: 9, emoji: '🍌' },
  { id: 'kentang', name: 'Kentang Goreng', category: 'Snack', price: 14000, stock: 11, emoji: '🍟' },
]

const productById = new Map(INITIAL_PRODUCTS.map((product) => [product.id, product]))

/** Potret item transaksi: harga & nama disalin supaya riwayat tidak ikut berubah. */
function item(productId, qty) {
  const product = productById.get(productId)
  return {
    productId,
    name: product.name,
    category: product.category,
    price: product.price,
    qty,
  }
}

function makeTransaction({ id, time, method, items, cashReceived }) {
  const total = items.reduce((sum, row) => sum + row.price * row.qty, 0)
  return {
    id,
    time,
    method,
    status: 'paid',
    items,
    total,
    cashReceived: method === 'CASH' ? cashReceived : total,
    change: method === 'CASH' ? cashReceived - total : 0,
  }
}

export const INITIAL_TRANSACTIONS = [
  makeTransaction({
    id: 'DEMO-010',
    time: '10.41',
    method: 'CASH',
    items: [item('geprek', 1), item('esjeruk', 1), item('pisang', 1)],
    cashReceived: 50000,
  }),
  makeTransaction({
    id: 'DEMO-009',
    time: '10.27',
    method: 'QRIS/TF',
    items: [item('kopi', 2)],
    cashReceived: 0,
  }),
  makeTransaction({
    id: 'DEMO-008',
    time: '10.12',
    method: 'CASH',
    items: [item('nasgor', 1), item('esteh', 1)],
    cashReceived: 50000,
  }),
  makeTransaction({
    id: 'DEMO-007',
    time: '09.54',
    method: 'CASH',
    items: [item('mie', 1), item('kentang', 1), item('esteh', 1)],
    cashReceived: 50000,
  }),
  makeTransaction({
    id: 'DEMO-006',
    time: '09.30',
    method: 'QRIS/TF',
    items: [item('sate', 1), item('esjeruk', 1)],
    cashReceived: 0,
  }),
]

export const INITIAL_TICKETS = [
  {
    id: 'ticket-011',
    queueNo: 'A-011',
    source: 'On the Table · Meja 04',
    time: '10.46',
    items: [
      { name: 'Nasi Goreng Spesial', qty: 2 },
      { name: 'Es Teh Manis', qty: 2 },
    ],
    status: 'new',
    isFresh: false,
  },
  {
    id: 'ticket-010',
    queueNo: 'A-010',
    source: 'Kasir',
    time: '10.41',
    items: [
      { name: 'Ayam Geprek Sambal Ijo', qty: 1 },
      { name: 'Es Jeruk Segar', qty: 1 },
      { name: 'Pisang Goreng (5 pcs)', qty: 1 },
    ],
    status: 'new',
    isFresh: false,
  },
  {
    id: 'ticket-009',
    queueNo: 'A-009',
    source: 'Kasir',
    time: '10.27',
    items: [{ name: 'Kopi Susu Gula Aren', qty: 2 }],
    status: 'done',
    isFresh: false,
  },
]

export const INITIAL_TX_SEQ = 11
export const INITIAL_QUEUE_SEQ = 12
