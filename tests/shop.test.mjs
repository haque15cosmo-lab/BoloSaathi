import test from 'node:test'
import assert from 'node:assert/strict'
import { seed, validShop, placeOrder, recordPayment, loadShop, STORAGE_KEY, editCustomerDetails, removeUnusedCustomer, removeProduct, removeSettledCustomer, customerDeletionBlock, archiveCustomer, restoreCustomer, canReversePayment, correctPayment } from '../src/shop.js'
test('seed and storage round trip', () => {
  const shop = seed(); assert.ok(validShop(shop)); assert.deepEqual(loadShop({getItem: k => k === STORAGE_KEY ? JSON.stringify(shop) : null}).shop, shop)
  assert.ok(loadShop({getItem: () => '{'}).warning)
})
test('credit order updates stock, due and history atomically', () => {
  const {shop, order} = placeOrder(seed(),1,1,2,false,100,'30/11/2026')
  assert.equal(order.total,120); assert.equal(shop.inventory[0].stock,48); assert.equal(shop.customers[0].due,370); assert.equal(order.outstanding,120); assert.ok(validShop(shop))
})
test('payment covers opening credit then oldest order', () => {
  let {shop} = placeOrder(seed(),1,1,2,false,100,'30/11/2026')
  shop = recordPayment(shop,1,300,101,'30/11/2026')
  assert.equal(shop.customers[0].due,70); assert.equal(shop.orders[0].outstanding,70); assert.equal(shop.orders[0].payment,'Partially paid')
  shop = recordPayment(shop,1,70,102,'30/11/2026'); assert.equal(shop.orders[0].payment,'Paid'); assert.equal(shop.customers[0].due,0); assert.equal(shop.payments.length,2); assert.ok(validShop(shop))
})
test('paid order leaves due unchanged; rejects invalid orders and payments', () => {
  const {shop} = placeOrder(seed(),1,1,1,true,100,'30/11/2026'); assert.equal(shop.customers[0].due,250); assert.equal(shop.orders[0].payment,'Paid'); assert.throws(() => placeOrder(shop,1,1,999,false)); assert.throws(() => recordPayment(shop,1,251)); assert.throws(() => recordPayment(shop,1,0)); assert.throws(() => placeOrder(shop,1,1,1.5,false))
})

test('customer edits preserve balances and historical names', () => {
  const {shop} = placeOrder(seed(),1,1,2,false,100,'30/11/2026')
  const next = editCustomerDetails(shop,1,'Rahul Updated','123')
  assert.equal(next.customers[0].due,370)
  assert.equal(next.customers[0].name,'Rahul Updated')
  assert.equal(next.orders[0].customer,'Rahul Sharma')
  assert.ok(validShop(next))
  assert.throws(() => editCustomerDetails(shop,1,' ',''))
})
test('only unused customers can be removed', () => {
  assert.throws(() => removeUnusedCustomer(seed(),1))
  assert.equal(removeUnusedCustomer(seed(),3).customers.length,2)
  const {shop} = placeOrder(seed(),3,1,1,true,100,'30/11/2026')
  assert.throws(() => removeUnusedCustomer(shop,3))
})


test('product deletion persists and preserves order history', () => {
  const {shop} = placeOrder(seed(),3,1,1,true,100,'30/11/2026')
  const next = removeProduct(shop,1)
  assert.equal(next.inventory.some(p => p.id === 1),false)
  assert.deepEqual(next.orders,shop.orders)
  assert.deepEqual(next.customers,shop.customers)
  assert.ok(validShop(next))
  assert.deepEqual(loadShop({getItem: () => JSON.stringify(next)}).shop,next)
  assert.throws(() => removeProduct(next,1))
})
test('unused customer deletion persists without removing inventory or history', () => {
  const original = seed()
  const next = removeUnusedCustomer(original,3)
  assert.equal(next.customers.some(c => c.id === 3),false)
  assert.deepEqual(next.inventory,original.inventory)
  assert.deepEqual(next.orders,original.orders)
  assert.ok(validShop(next))
  assert.deepEqual(loadShop({getItem: () => JSON.stringify(next)}).shop,next)
})


test('settled customer with payment and order history can be deleted without changing the ledger', () => {
  let {shop} = placeOrder(seed(),3,1,1,false,100,'30/11/2026')
  assert.match(customerDeletionBlock(shop,3),/outstanding/)
  assert.throws(() => removeSettledCustomer(shop,3))
  shop = recordPayment(shop,3,60,101,'30/11/2026')
  assert.equal(customerDeletionBlock(shop,3),'')
  const next = removeSettledCustomer(shop,3)
  assert.equal(next.customers.some(c => c.id === 3),false)
  assert.deepEqual(next.orders,shop.orders)
  assert.deepEqual(next.payments,shop.payments)
  assert.deepEqual(next.inventory,shop.inventory)
  assert.ok(validShop(next))
  assert.deepEqual(loadShop({getItem: () => JSON.stringify(next)}).shop,next)
  assert.throws(() => removeSettledCustomer(next,3))
})

test('archiving unpaid customer retains balances, prevents new orders, and restores safely',()=>{
 let {shop}=placeOrder(seed(),1,1,1,false,100,'30/11/2026'); const next=archiveCustomer(shop,1);
 assert.equal(next.customers.find(c=>c.id===1).archived,true);assert.equal(next.customers.find(c=>c.id===1).due,310);assert.deepEqual(next.orders,shop.orders);assert.deepEqual(next.payments,shop.payments);assert.ok(validShop(next));assert.throws(()=>placeOrder(next,1,1,1,true));
 assert.deepEqual(loadShop({getItem:()=>JSON.stringify(next)}).shop,next);const restored=restoreCustomer(next,1);assert.equal(restored.customers.find(c=>c.id===1).archived,false);assert.equal(restored.customers.find(c=>c.id===1).due,310);
})

test('payment edit and delete restore exact recorded allocations',()=>{
 let {shop}=placeOrder(seed(),1,1,2,false,100,'30/11/2026')
 shop=recordPayment(shop,1,300,101,'30/11/2026')
 assert.ok(canReversePayment(shop,shop.payments[0]))
 const edited=correctPayment(shop,101,{customer:'Rahul Sharma',date:'1/12/2026',amount:260},true)
 assert.equal(edited.customers[0].due,110);assert.equal(edited.orders[0].outstanding,110)
 const deleted=correctPayment(edited,101,null,true)
 assert.equal(deleted.customers[0].due,370);assert.equal(deleted.orders[0].outstanding,120);assert.equal(deleted.payments.length,0);assert.ok(validShop(deleted))
})
test('legacy or deleted customer payment history remains independently editable and removable',()=>{
 let shop=recordPayment(seed(),2,100,101,'30/11/2026')
 shop=removeSettledCustomer(shop,2)
 assert.equal(canReversePayment(shop,shop.payments[0]),false)
 const edited=correctPayment(shop,101,{customer:'Amit Kumar',date:'5/12/2026',amount:80})
 assert.equal(edited.payments[0].amount,80);assert.deepEqual(edited.customers,shop.customers);assert.deepEqual(edited.orders,shop.orders)
 const deleted=correctPayment(edited,101,null)
 assert.equal(deleted.payments.length,0);assert.ok(validShop(deleted))
})
