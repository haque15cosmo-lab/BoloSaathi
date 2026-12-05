import assert from 'node:assert/strict'
import {chromium} from 'playwright'
const browser = await chromium.launch({headless:true,args:['--autoplay-policy=no-user-gesture-required']})
try {
 for (const width of [390,1280]) {
  const page = await browser.newPage({viewport:{width,height:850},hasTouch:width===390,isMobile:width===390})
  const errors=[]; page.on('pageerror',error=>errors.push(error.message))
  await page.addInitScript(() => {
    window.__playedAudio = []
    const originalPlay = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function (...args) {
      return originalPlay.apply(this,args).then(() => {
        window.__playedAudio.push(this.currentSrc || this.src)
      })
    }
  })
  await page.goto(process.env.BOLOSAATHI_TEST_URL || 'http://127.0.0.1:4173')
  const confirmWithAudio = async button => {
    const before = await page.evaluate(() => window.__playedAudio.filter(url=>url.includes('/voice/deleted.mp3')).length)
    if (width===390) await button.tap(); else await button.click()
    await page.waitForFunction(n=>window.__playedAudio.filter(url=>url.includes('/voice/deleted.mp3')).length>n,before,{timeout:15000})
  }
  await page.getByRole('button',{name:/Khata/}).first().click()
  const row = name => page.locator('.khata-customer:not(.khata-payment)').filter({hasText:name})
  const press = async locator => width===390 ? locator.tap() : locator.click()
  for (const name of ['Rahul Sharma','Amit Kumar','Priya Singh']) {
    for (const label of ['Edit','Collect','Delete']) assert.ok(await row(name).getByRole('button',{name:label,exact:true}).isVisible(), label)
    await press(row(name).getByRole('button',{name:'Edit',exact:true}))
    assert.ok(await row(name).locator('input[name="name"]').isVisible())
    await press(row(name).getByRole('button',{name:'Cancel',exact:true}))
    await press(row(name).getByRole('button',{name:'Collect',exact:true}))
    if(name==='Priya Singh') {assert.match(await row(name).getByRole('status').innerText(),/No payment due/);await press(row(name).getByRole('button',{name:'Close',exact:true}))}
    else {assert.ok(await row(name).locator('input[name="amount"]').isVisible());await press(row(name).getByRole('button',{name:'Cancel',exact:true}))}
    await press(row(name).getByRole('button',{name:'Delete',exact:true}))
    assert.ok(await row(name).getByRole('group').isVisible())
    await press(row(name).getByRole('button',{name:'Cancel',exact:true}))
  }
  await press(row('Amit Kumar').getByRole('button',{name:'Delete',exact:true}))
  assert.match(await row('Amit Kumar').getByRole('alert').innerText(),/outstanding balance/)
  await confirmWithAudio(row('Amit Kumar').getByRole('button',{name:'Remove from active list'}))
  assert.equal(await row('Amit Kumar').count(),0)
  assert.ok(await page.locator('.khata-archive').getByText('₹100 pending').isVisible())
  await press(page.locator('.khata-archive').getByRole('button',{name:'Restore'}))
  assert.equal(await row('Amit Kumar').count(),1)
  await press(row('Priya Singh').getByRole('button',{name:'Delete',exact:true}))
  await confirmWithAudio(row('Priya Singh').getByRole('button',{name:'Confirm delete'}))
  assert.equal(await row('Priya Singh').count(),0)
  await row('Rahul Sharma').getByRole('button',{name:'Edit',exact:true}).click()
  await row('Rahul Sharma').locator('input[name="name"]').fill('Rahul Test')
  await row('Rahul Sharma').getByRole('button',{name:'Save Changes'}).click()
  await row('Rahul Test').getByRole('button',{name:'Collect',exact:true}).click()
  await row('Rahul Test').getByRole('button',{name:'Record Payment'}).click()
  await row('Rahul Test').getByRole('button',{name:'Delete',exact:true}).click()
  await row('Rahul Test').getByRole('button',{name:'Cancel',exact:true}).click()
  assert.equal(await row('Rahul Test').count(),1)
  await row('Rahul Test').getByRole('button',{name:'Delete',exact:true}).click()
  await confirmWithAudio(row('Rahul Test').getByRole('button',{name:'Confirm delete'}))
  assert.equal(await row('Rahul Test').count(),0)
  assert.match(await page.locator('.message').innerText(),/deleted successfully/i)
  assert.ok(await page.getByText('Payment History',{exact:true}).isVisible())
  await page.reload()
  await page.getByRole('button',{name:/Khata/}).first().click()
  assert.equal(await row('Rahul Test').count(),0)
  assert.ok(await page.getByText('Rahul Test',{exact:true}).isVisible())
  const payment = page.locator('.khata-payment').filter({hasText:'Rahul Test'})
  await press(payment.getByRole('button',{name:'Edit',exact:true}))
  await payment.locator('input[name="amount"]').fill('200')
  await press(payment.getByRole('button',{name:'Save payment'}))
  assert.ok(await payment.getByText('₹200',{exact:true}).isVisible())
  await press(payment.getByRole('button',{name:'Delete',exact:true}))
  await press(payment.getByRole('button',{name:'Cancel',exact:true}))
  assert.equal(await payment.count(),1)
  await press(payment.getByRole('button',{name:'Delete',exact:true}))
  await confirmWithAudio(payment.getByRole('button',{name:'Confirm delete'}))
  assert.equal(await payment.count(),0)
  await page.reload()
  await page.getByRole('button',{name:/Khata/}).first().click()
  assert.equal(await payment.count(),0)
  assert.deepEqual(errors,[])
  console.log('Khata actions, delete, payment history, reload and delete audio passed at width',width)
  await page.close()
 }
} finally {await browser.close()}
