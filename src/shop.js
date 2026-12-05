export const STORAGE_KEY = 'bolosaathi-shop-v1'
const initialInventory = [
  { id: 1, name: 'Rice', price: 60, stock: 50, unit: 'kg' },
  { id: 2, name: 'Wheat Flour', price: 40, stock: 35, unit: 'kg' },
  { id: 3, name: 'Milk', price: 30, stock: 20, unit: 'packet' },
  { id: 4, name: 'Sugar', price: 45, stock: 25, unit: 'kg' },
]
const initialCustomers = [
  { id: 1, name: 'Rahul Sharma', phone: '', due: 250 },
  { id: 2, name: 'Amit Kumar', phone: '', due: 100 },
  { id: 3, name: 'Priya Singh', phone: '', due: 0 },
]
export const money = n => Math.round(n * 100) / 100
export const newId = () => (lastId = Math.max(Date.now(), lastId + 1))
let lastId = 0
export const seed = () => ({ inventory: initialInventory.map(x => ({...x})), customers: initialCustomers.map(x => ({...x})), orders: [], payments: [] })
const validId = x => Number.isSafeInteger(x) && x > 0
const str = x => typeof x === 'string' && x.trim().length > 0
const nonneg = x => typeof x === 'number' && Number.isFinite(x) && x >= 0
const unique = a => new Set(a.map(x => x.id)).size === a.length
export function validShop(s) {
  if (!s || !['inventory','customers','orders','payments'].every(k => Array.isArray(s[k]))) return false
  return s.inventory.every(x => x && validId(x.id) && str(x.name) && str(x.unit) && nonneg(x.price) && Number.isInteger(x.stock) && x.stock >= 0) &&
    s.customers.every(x => x && validId(x.id) && str(x.name) && typeof x.phone === 'string' && nonneg(x.due) && (x.archived === undefined || typeof x.archived === 'boolean')) &&
    s.orders.every(x => x && validId(x.id) && validId(x.customerId) && validId(x.productId) && str(x.customer) && str(x.product) && Number.isInteger(x.quantity) && x.quantity > 0 && nonneg(x.total) && ['Paid','Pending','Partially paid'].includes(x.payment) && nonneg(x.outstanding) && x.outstanding <= x.total && str(x.date)) &&
    s.payments.every(x => x && validId(x.id) && validId(x.customerId) && str(x.customer) && nonneg(x.amount) && x.amount > 0 && str(x.date)) &&
    ['inventory','customers','orders','payments'].every(k => unique(s[k]))
}
export function loadShop(storage) {
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (!raw) return { shop: seed(), warning: '' }
    const shop = JSON.parse(raw)
    if (!validShop(shop)) throw Error('Invalid saved records')
    return { shop, warning: '' }
  } catch {
    return { shop: seed(), warning: 'Saved data could not be read. Restore a backup before making changes.' }
  }
}
export function placeOrder(shop, customerId, productId, qty, paid, id = newId(), date = new Date().toLocaleDateString('en-IN')) {
  const product = shop.inventory.find(x => x.id === Number(productId))
  const customer = shop.customers.find(x => x.id === Number(customerId) && !x.archived)
  if (!product || !customer || !Number.isInteger(qty) || qty < 1) throw Error('Please enter valid order details.')
  if (product.stock < qty) throw Error('Insufficient stock! Please update inventory.')
  const total = money(product.price * qty)
  if (!Number.isFinite(total)) throw Error('Invalid order total.')
  const outstanding = paid ? 0 : total
  const order = { id, customerId: customer.id, productId: product.id, customer: customer.name, product: product.name, quantity: qty, total, outstanding, payment: outstanding ? 'Pending' : 'Paid', date }
  return { order, shop: { ...shop, orders: [order, ...shop.orders], inventory: shop.inventory.map(x => x.id === product.id ? {...x, stock: x.stock - qty} : x), customers: shop.customers.map(x => x.id === customer.id ? {...x, due: money(x.due + outstanding)} : x) } }
}
export function recordPayment(shop, customerId, amount, id = newId(), date = new Date().toLocaleDateString('en-IN')) {
  const customer = shop.customers.find(x => x.id === customerId)
  if (!customer || !Number.isFinite(amount) || amount <= 0 || amount > customer.due || money(amount) !== amount) throw Error('Enter a valid payment up to the outstanding balance (maximum two decimal places).')
  // Apply payments to opening credit first, then oldest unpaid orders.
  const orderDue = shop.orders.filter(x => x.customerId === customerId).reduce((a,x) => a + x.outstanding, 0)
  let remaining = money(Math.max(0, amount - Math.max(0, money(customer.due - orderDue))))
  const updated = new Map()
  const allocations = []
  for (const order of [...shop.orders].reverse()) {
    if (order.customerId !== customerId || order.outstanding <= 0 || remaining <= 0) continue
    const applied = Math.min(remaining, order.outstanding)
    const outstanding = money(order.outstanding - applied)
    remaining = money(remaining - applied)
    allocations.push({orderId:order.id, amount:applied})
    updated.set(order.id, {...order, outstanding, payment: outstanding === 0 ? 'Paid' : 'Partially paid'})
  }
  return { ...shop, customers: shop.customers.map(x => x.id === customerId ? {...x, due: money(x.due - amount)} : x), orders: shop.orders.map(x => updated.get(x.id) || x), payments: [{id, customerId, customer: customer.name, amount, date, allocations}, ...shop.payments] }
}

export function editCustomerDetails(shop, id, name, phone) {
  name = String(name || '').trim()
  phone = String(phone || '').trim()
  if (!name || !shop.customers.some(c => c.id === id)) throw Error('Enter a valid customer name.')
  return {...shop, customers: shop.customers.map(c => c.id === id ? {...c, name, phone} : c)}
}
export function removeUnusedCustomer(shop, id) {
  const customer = shop.customers.find(c => c.id === id)
  if (!customer || customer.due !== 0 || shop.orders.some(o => o.customerId === id) || shop.payments.some(p => p.customerId === id)) throw Error('Cannot delete a customer with a balance or transaction history.')
  return {...shop, customers: shop.customers.filter(c => c.id !== id)}
}

export function removeProduct(shop, id) {
  if (!shop.inventory.some(p => p.id === id)) throw Error('Product no longer exists.')
  return {...shop, inventory: shop.inventory.filter(p => p.id !== id)}
}

// A settled customer's active details can be deleted; ledger snapshots stay intact.
export function customerDeletionBlock(shop, id) {
  const customer = shop.customers.find(c => c.id === id)
  if (!customer) return 'Customer no longer exists.'
  if (customer.due !== 0 || shop.orders.some(o => o.customerId === id && o.outstanding > 0)) return 'This customer has an outstanding balance. Record the actual payment before deleting the customer.'
  return ''
}
export function removeSettledCustomer(shop, id) {
  const blocked = customerDeletionBlock(shop, id)
  if (blocked) throw Error(blocked)
  return {...shop, customers: shop.customers.filter(c => c.id !== id)}
}

export function archiveCustomer(shop, id) {
 const customer = shop.customers.find(c => c.id === id && !c.archived)
 if (!customer) throw Error('Active customer not found.')
 return {...shop, customers: shop.customers.map(c => c.id === id ? {...c, archived:true} : c)}
}
export function restoreCustomer(shop, id) {
 const customer = shop.customers.find(c => c.id === id && c.archived)
 if (!customer) throw Error('Archived customer not found.')
 return {...shop, customers: shop.customers.map(c => c.id === id ? {...c, archived:false} : c)}
}

export function canReversePayment(shop, payment) {
  return Boolean(shop.customers.some(c => c.id === payment.customerId) &&
    Array.isArray(payment.allocations) &&
    payment.allocations.every(a => Number.isFinite(a.amount) && a.amount > 0 &&
      shop.orders.some(o => o.id === a.orderId && o.customerId === payment.customerId && money(o.outstanding+a.amount) <= o.total)) &&
    money(payment.allocations.reduce((n,a)=>n+a.amount,0)) <= payment.amount)
}
export function correctPayment(shop, id, fields, adjustBalance = false) {
  const payment = shop.payments.find(p => p.id === id)
  if (!payment) throw Error('Payment no longer exists.')
  const amount = fields === null ? 0 : Number(fields.amount)
  const date = fields === null ? payment.date : String(fields.date || '').trim()
  const customer = fields === null ? payment.customer : String(fields.customer || '').trim()
  if (fields !== null && (!Number.isFinite(amount) || amount <= 0 || money(amount) !== amount || !date || !customer)) throw Error('Enter a valid name, date and positive amount (up to two decimal places).')
  if (!adjustBalance) {
    // Historical record correction only; the original ledger effect is explicitly retained.
    return {...shop, payments: fields === null ? shop.payments.filter(p=>p.id!==id) : shop.payments.map(p=>p.id===id?{...p, amount, date, customer, allocations:undefined}:p)}
  }
  if (!canReversePayment(shop,payment)) throw Error('The original payment allocation is unavailable. Only a history correction is possible.')
  const allocation = new Map(payment.allocations.map(a=>[a.orderId,a.amount]))
  const reversed = {...shop,
    customers:shop.customers.map(c=>c.id===payment.customerId?{...c,due:money(c.due+payment.amount)}:c),
    orders:shop.orders.map(o=>{
      if(!allocation.has(o.id)) return o
      const outstanding=money(o.outstanding+allocation.get(o.id))
      return {...o,outstanding,payment:outstanding===0?'Paid':outstanding===o.total?'Pending':'Partially paid'}
    }),
    payments:shop.payments.filter(p=>p.id!==id)
  }
  if (fields===null) return reversed
  const next=recordPayment(reversed,payment.customerId,amount,id,date)
  const replacement={...next.payments[0],customer}
  return {...next,payments:shop.payments.map(p=>p.id===id?replacement:p)}
}
