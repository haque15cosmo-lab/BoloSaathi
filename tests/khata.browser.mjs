import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const browser = await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']})
try {
 for (const width of [390,1280]) {
  const page = await browser.newPage({viewport:{width,height:850}})
  const errors=[]; page.on('pageerror',error=>errors.push(error.message))
  await page.goto(process.env.BOLOSAATHI_TEST_URL || 'http://127.0.0.1:4173')
  await page.getByRole('button',{name:/Khata/}).first().click()
  const row = name => page.locator('.khata-customer').filter({hasText:name})
  for (const label of ['Edit','Collect','Delete']) assert.ok(await row('Rahul Sharma').getByRole('button',{name:label,exact:true}).isVisible(), label)
  assert.ok(await row('Priya Singh').getByRole('button',{name:'Collect',exact:true}).isDisabled())
  await row('Rahul Sharma').getByRole('button',{name:'Delete',exact:true}).click()
  assert.match(await row('Rahul Sharma').getByRole('alert').innerText(),/outstanding balance/)
  await row('Rahul Sharma').getByRole('button',{name:'Close',exact:true}).click()
  await row('Rahul Sharma').getByRole('button',{name:'Edit',exact:true}).click()
  await row('Rahul Sharma').locator('input[name="name"]').fill('Rahul Test')
  await row('Rahul Sharma').getByRole('button',{name:'Save Changes'}).click()
  await row('Rahul Test').getByRole('button',{name:'Collect',exact:true}).click()
  await row('Rahul Test').getByRole('button',{name:'Record Payment'}).click()
  await row('Rahul Test').getByRole('button',{name:'Delete',exact:true}).click()
  await row('Rahul Test').getByRole('button',{name:'Cancel',exact:true}).click()
  assert.equal(await row('Rahul Test').count(),1)
  await row('Rahul Test').getByRole('button',{name:'Delete',exact:true}).click()
  const audio = page.waitForResponse(r=>r.url().includes('/voice/deleted.mp3') && r.ok())
  await row('Rahul Test').getByRole('button',{name:'Confirm delete'}).click()
  await audio
  assert.equal(await row('Rahul Test').count(),0)
  assert.match(await page.locator('.message').innerText(),/deleted successfully/i)
  assert.ok(await page.getByText('Payment History',{exact:true}).isVisible())
  await page.reload()
  await page.getByRole('button',{name:/Khata/}).first().click()
  assert.equal(await row('Rahul Test').count(),0)
  assert.ok(await page.getByText('Rahul Test',{exact:true}).isVisible())
  assert.deepEqual(errors,[])
  console.log('Khata actions, delete, payment history, reload and delete audio passed at width',width)
  await page.close()
 }
} finally {await browser.close()}
