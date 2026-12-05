
import { useState, useRef } from 'react'
import './App.css'
import foodPhotos from './foodPhotos.json'
import creatorPhoto from './creatorPhoto.json'
import { parseVoiceCommand } from './voiceCommands.js'

import { STORAGE_KEY, loadShop, validShop, newId, money, placeOrder, recordPayment, editCustomerDetails, removeSettledCustomer, customerDeletionBlock, archiveCustomer, restoreCustomer, removeProduct, canReversePayment, correctPayment } from './shop.js'

const FOOD_PHOTOS = { 'rice': 'rice.webp', 'wheat flour': 'wheat-flour.webp', 'atta': 'wheat-flour.webp', 'milk': 'milk.webp', 'sugar': 'sugar.webp' }

function ProductPicture({name}) {
  const path = FOOD_PHOTOS[name.trim().toLowerCase()]
  const [failed, setFailed] = useState(false)
  return <span className="product-picture">{path && !failed ? <img src={foodPhotos[path]} alt={name} loading="lazy" onError={() => setFailed(true)} /> : <span aria-label="No product photo available">📦</span>}</span>
}

function App() {
  const [page, setPage] = useState('Dashboard')
  const [loaded] = useState(() => loadShop(window.localStorage))
  const [shop, setShop] = useState(loaded.shop)
  const [storageWarning, setStorageWarning] = useState(loaded.warning)
  const { inventory, orders, payments } = shop
  const customers = shop.customers.filter(c => !c.archived)
  const archivedCustomers = shop.customers.filter(c => c.archived)
  const [showAddCustomer, setShowAddCustomer] = useState(false)
  const [payingCustomer, setPayingCustomer] = useState(null)
  const [editingCustomer, setEditingCustomer] = useState(null)
  const [pendingDelete, setPendingDelete] = useState(null)
  const [editingPayment, setEditingPayment] = useState(null)
  const [soundEnabled, setSoundEnabled] = useState(() => { try { return localStorage.getItem('bolosaathi-sound') !== 'off' } catch { return true } })
  function playChime() {
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext
      if (!AudioContext) return
      const ctx = new AudioContext()
      ctx.resume().then(() => {
        const start = ctx.currentTime
        ;[523.25, 659.25, 783.99].forEach((frequency, i) => {
          const tone = ctx.createOscillator()
          const volume = ctx.createGain()
          tone.type = 'sine'
          tone.frequency.value = frequency
          volume.gain.setValueAtTime(0, start + i * .11)
          volume.gain.linearRampToValueAtTime(.07, start + i * .11 + .025)
          volume.gain.exponentialRampToValueAtTime(.001, start + i * .11 + .22)
          tone.connect(volume).connect(ctx.destination)
          tone.start(start + i * .11)
          tone.stop(start + i * .11 + .24)
        })
        window.setTimeout(() => { ctx.close().catch(() => {}) }, 700)
      }).catch(() => ctx.close().catch(() => {}))
    } catch { /* audio is optional */ }
  }
  const [recording, setRecording] = useState(false)
  const [recorder, setRecorder] = useState(null)

  function commit(next) {
    try {
      if (storageWarning) throw Error('Restore a valid backup before editing unreadable saved data.')
      if (!validShop(next)) throw Error('Invalid shop records.')
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setShop(next)
      return true
    } catch (error) {
      setMessage(`Could not save: ${error.message}`)
      return false
    }
  }

  function downloadBackup() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(shop, null, 2)], {type: 'application/json'}))
    const link = document.createElement('a')
    link.href = url
    link.download = 'BoloSaathi-backup.json'
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  async function restoreBackup(event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    try {
      const next = JSON.parse(await file.text())
      if (!validShop(next)) throw Error('Not a valid BoloSaathi backup.')
      if (!window.confirm('Replace current shop records with this backup?')) return
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
      setShop(next)
      setStorageWarning('')
      setCustomerId(String(next.customers.find(c => !c.archived)?.id ?? ''))
      setProductId(String(next.inventory[0]?.id ?? ''))
      setEditingProduct(null)
      setPayingCustomer(null)
      setEditingCustomer(null)
      setMessage('Backup restored successfully.')
    } catch (error) { setMessage(`Restore failed: ${error.message}`) }
  }
  const [showAddProduct, setShowAddProduct]= useState(false)
  const [editingProduct, setEditingProduct] = useState(null)
  const [customerId, setCustomerId] = useState(String(customers[0]?.id ?? ''))
  const [productId, setProductId] = useState(String(inventory[0]?.id ?? ''))
  const [quantity, setQuantity] = useState(1)
  const [isPaid, setIsPaid] = useState(false)
  const [voiceText, setVoiceText] = useState('')
  const [selectedLanguage, setSelectedLanguage] = useState('en')
  const [message, setMessage] = useState('')
  const [commandPage, setCommandPage] = useState('')
  const suggestion = commandPage === page ? parseVoiceCommand(voiceText, page, shop) : null

  const totalSales = money(orders.filter(order => order.date === new Date().toLocaleDateString('en-IN')).reduce((sum, order) => sum + order.total, 0))

  const totalDue = money(shop.customers.reduce((sum, customer) => sum + customer.due, 0))

  const lowStock = inventory.filter(
    item => item.stock <= 10
  ).length

  function setSound(next) { setSoundEnabled(next); try { localStorage.setItem('bolosaathi-sound', next ? 'on' : 'off') } catch { /* optional preference */ } }
  function announce(text, voiceText = 'Update saved successfully.') { setMessage(text); if (soundEnabled && !recording) { playChime(); speak(voiceText) } }
  const audioRef = useRef(null)
  const speechRequest = useRef(0)
  const [voiceStatus, setVoiceStatus] = useState('')
  function stopSpeech() {
    speechRequest.current += 1
    window.speechSynthesis?.cancel()
    if (audioRef.current) { audioRef.current.pause(); audioRef.current = null }
  }
  async function speak(text, force = false) {
    if (!soundEnabled && !force) return
    stopSpeech()
    const request = speechRequest.current
    const clips = {
      'Welcome to BoloSaathi, your smart shop partner.': 'welcome',
      'BoloSaathi sound is enabled.': 'enabled',
      'Update saved successfully.': 'update',
      'Deleted successfully.': 'deleted',
      'Transaction saved successfully.': 'transaction',
      'Payment recorded successfully.': 'payment',
      'Order confirmed.': 'order'
    }
    const clip = clips[text]
    try {
      if (!clip) throw Error('No prerecorded voice available')
      const audio = new Audio(`${import.meta.env.BASE_URL}voice/${clip}.mp3`)
      audioRef.current = audio
      await audio.play()
      if (request !== speechRequest.current) { audio.pause(); return }
      setVoiceStatus('BoloSaathi prerecorded voice')
    } catch {
      if (request !== speechRequest.current) return
      // Do not use the robotic eSpeak engine or an arbitrary male device voice.
      const voice = window.speechSynthesis?.getVoices().find(v => v.lang.toLowerCase() === 'en-in' && /neerja|heera|female|aditi|raveena|swara/i.test(v.name))
      if (voice) {
        const utterance = new SpeechSynthesisUtterance(text)
        utterance.voice = voice
        utterance.lang = 'en-IN'
        utterance.rate = .95
        window.speechSynthesis.speak(utterance)
        setVoiceStatus('Indian English device voice fallback')
      } else setVoiceStatus('Voice clip unavailable; sound chime and on-screen confirmation remain active.')
    }
  }

async function startListening() {
  if (recording) return
  let stream
  setRecording(true)
  setCommandPage(page)
  setVoiceText('')
  stopSpeech()

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Error('Microphone access is unavailable. Please use Chrome or Edge.')
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    })

    if (!window.MediaRecorder) {
      throw new Error('Audio recording is not supported by this browser.')
    }

    const options = {audioBitsPerSecond: 32000}
    const recorder = new MediaRecorder(stream, options)
    const audioChunks = []

    recorder.ondataavailable = event => {
      if (event.data.size > 0) {
        audioChunks.push(event.data)
      }
    }

    recorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop())
      setRecorder(null)

      setMessage('Processing your voice... Please wait.')

      try {
        const audioBlob = new Blob(audioChunks, {
          type: recorder.mimeType || 'audio/webm'
        })

        const formData = new FormData()
        formData.append('audio', audioBlob, 'recording.webm')
        formData.append('language', selectedLanguage)
        const response = await fetch(
          `${(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000').replace(/\/$/, '')}/transcribe`,
          {
            method: 'POST',
            body: formData,
            signal: AbortSignal.timeout(120000)
          }
        )

        const result = await response.json().catch(() => ({}))

        if (!response.ok || result.error) {
          throw new Error(result.detail || result.error || (response.status >= 500 ? 'Voice server is waking up or busy. Please try again shortly.' : 'Transcription failed.'))
        }

        if (result.warning) { setVoiceText(''); setMessage(result.warning); return }
        if (!result.text || !result.text.trim()) {
          setMessage('No speech detected. Please try again.')
          return
        }

        setVoiceText(result.text)
        if (result.review_required) { setMessage('Low recognition confidence. Please correct the transcript before saving.'); return }
        setMessage(
          `Voice captured! ${selectedLanguage === 'hinglish' ? 'Roman Hindi / Hinglish' : 'Language: ' + result.language}. Please review the transcription before saving any changes.`
        )

      } catch (error) {
        setMessage(error.name === 'TimeoutError' ? 'Voice server took too long. Please try again.' : `Transcription failed: ${error.message}`)
      } finally { setRecording(false) }
    }

    recorder.onerror = () => {
      stream.getTracks().forEach(track => track.stop())
      setRecorder(null)
      setRecording(false)
      setMessage('Audio recording failed. Please try again.')
    }
    recorder.start()
    setRecorder(recorder)

    setMessage('Listening! Speak now. Recording stops automatically after 10 seconds.')

    window.setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop()
      }
    }, 10000)

  } catch (error) {
    if (stream) {
      stream.getTracks().forEach(track => track.stop())
    }

    setRecording(false)
    setRecorder(null)
    setMessage(`Microphone error: ${error.message}`)
  }
}



  function createOrder() {
    try {
      const result = placeOrder(shop, customerId, productId, Number(quantity), isPaid)
      if (!commit(result.shop)) return
      const order = result.order
      const confirmation = `Order confirmed. ${order.quantity} ${order.product} for ${order.customer}. Total ${order.total} rupees.`
      setMessage(confirmation)
      if (soundEnabled) { playChime(); speak('Order confirmed.') }
      setQuantity(1)
      setIsPaid(false)
      setVoiceText('')
    } catch (error) { setMessage(error.message) }
  }

  function applyVoiceCommand() {
    if (recording || !suggestion) return
    try {
      if (suggestion.kind === 'stock') {
        const item = inventory.find(x => x.id === suggestion.id)
        if (!commit({...shop, inventory: inventory.map(x => x.id === item.id ? {...x, stock: x.stock + suggestion.amount} : x)})) return
        announce(`${suggestion.amount} units added to ${item.name}.`)
      } else {
        const customer = customers.find(x => x.id === suggestion.id)
        const next = recordPayment(shop, customer.id, suggestion.amount)
        if (!commit(next)) return
        announce(`Payment of ₹${suggestion.amount} recorded. Remaining balance ₹${next.customers.find(x => x.id === customer.id).due}.`)
      }
      setVoiceText('')
      setCommandPage('')
    } catch (error) { setMessage(error.message) }
  }
  const commandPanel = (section) => <div className="inline-form">
    <h3>Voice commands — {section}</h3>
    <p>Speak or type a command, check the suggestion, then confirm. Supported command grammar: English with numeric amounts and exact item/customer names.</p>
    <label>Speech language <select disabled={recording} value={selectedLanguage} onChange={event => setSelectedLanguage(event.target.value)}>
      <option value="en">English</option><option value="hi">Hindi</option><option value="hinglish">Roman Hinglish</option><option value="bn">Bengali</option><option value="ur">Urdu</option><option value="ar">Arabic</option><option value="ja">Japanese</option><option value="zh">Mandarin</option><option value="auto">Automatic</option>
    </select></label>
    <button type="button" className="secondary-button" disabled={recording && (!recorder || commandPage !== section)} onClick={recorder ? () => { if(recorder.state === 'recording') recorder.stop() } : startListening}>{recording ? recorder ? 'Stop & transcribe' : 'Processing…' : '🎙 Speak command'}</button>
    <label>Review transcript <textarea disabled={recording} rows={2} dir="auto" value={commandPage === section ? voiceText : ''} placeholder={section === 'Inventory' ? 'Add 10 units of Rice' : 'Collect 100 rupees from Rahul Sharma'} onChange={event => {setCommandPage(section);setVoiceText(event.target.value)}} /></label>
    {suggestion && <div className="button-row"><strong>{suggestion.kind === 'stock' ? `Add ${suggestion.amount} units of ${inventory.find(x=>x.id===suggestion.id)?.name}` : `Collect ₹${suggestion.amount} from ${customers.find(x=>x.id===suggestion.id)?.name}`}</strong><button type="button" className="primary-button" disabled={recording} onClick={applyVoiceCommand}>Confirm & save</button></div>}
    {commandPage === section && voiceText && !suggestion && <p>No matching safe command. Edit the transcript or use the regular form below. Nothing has been saved.</p>}
  </div>
  function addStock(id) {
    if (commit({...shop, inventory: inventory.map(item => item.id === id ? {...item, stock: item.stock + 10} : item)})) announce(`Ten units of ${inventory.find(item => item.id === id).name} added to inventory.`)
  }

  function productFields(event) {
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') || '').trim()
    const unit = String(data.get('unit') || '').trim()
    const price = Number(data.get('price'))
    const stock = Number(data.get('stock'))
    if (!name || !unit || !Number.isFinite(price) || price < 0 || !Number.isInteger(stock) || stock < 0) throw Error('Please enter valid product details.')
    return { name, unit, price: money(price), stock }
  }

  function addProduct(event) {
    event.preventDefault()
    try {
      const product = {id: newId(), ...productFields(event)}
      if (!commit({...shop, inventory: [...inventory, product]})) return
      if (!inventory.length) setProductId(String(product.id))
      setShowAddProduct(false)
      announce(`${product.name} added successfully.`)
    } catch (error) { setMessage(error.message) }
  }

  function editProduct(id) {
    setEditingProduct(inventory.find(item => item.id === id))
    setShowAddProduct(false)
  }

  function saveEditedProduct(event) {
    event.preventDefault()
    try {
      const fields = productFields(event)
      if (!commit({...shop, inventory: inventory.map(x => x.id === editingProduct.id ? {...x, ...fields} : x)})) return
      setEditingProduct(null)
      announce(`${fields.name} updated successfully.`)
    } catch (error) { setMessage(error.message) }
  }

  function deleteProduct(id) {
    const product = inventory.find(x => x.id === id)
    if (!product) { setPendingDelete(null); setMessage('Product no longer exists.'); return }
    const next = removeProduct(shop, id)
    if (!commit(next)) return
    setPendingDelete(null)
    const nextInventory = next.inventory
    if (Number(productId) === id) setProductId(String(nextInventory[0]?.id ?? ''))
    if (editingProduct?.id === id) setEditingProduct(null)
    announce(`${product.name} deleted successfully.`, 'Deleted successfully.')
  }

  function addCustomer(event) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') || '').trim()
    const phone = String(data.get('phone') || '').trim()
    if (!name) { setMessage('Please enter a customer name.'); return }
    const customer = { id: newId(), name, phone, due: 0 }
    if (!commit({...shop, customers: [...shop.customers, customer]})) return
    if (!customers.length) setCustomerId(String(customer.id))
    setShowAddCustomer(false)
    announce(`${name} added.`)
  }

  function saveCustomerEdit(event) {
    event.preventDefault()
    try {
      const data = new FormData(event.currentTarget)
      const next = editCustomerDetails(shop, editingCustomer.id, data.get('name'), data.get('phone'))
      if (!commit(next)) return
      setEditingCustomer(null)
      announce('Customer details updated successfully.')
    } catch (error) { setMessage(error.message) }
  }
  function deleteCustomer(customer) {
    try {
      const next = removeSettledCustomer(shop, customer.id)
      if (!commit(next)) return
      setPendingDelete(null)
      if (Number(customerId) === customer.id) setCustomerId(String(next.customers.find(c => !c.archived)?.id ?? ''))
      setEditingCustomer(null)
      setPayingCustomer(null)
      announce('Customer deleted successfully.', 'Deleted successfully.')
    } catch (error) { setMessage(error.message) }
  }
  function archiveActiveCustomer(customer) {
    try {
      const next = archiveCustomer(shop, customer.id)
      if (!commit(next)) return
      if (Number(customerId) === customer.id) setCustomerId(String(next.customers.find(c => !c.archived)?.id ?? ''))
      setPendingDelete(null)
      setEditingCustomer(null)
      setPayingCustomer(null)
      announce('Customer removed from the active list. Outstanding balance preserved in Archived Customers.', 'Deleted successfully.')
    } catch (error) { setMessage(error.message) }
  }
  function restoreArchivedCustomer(customer) {
    try {
      const next = restoreCustomer(shop, customer.id)
      if (!commit(next)) return
      if (!customers.length) setCustomerId(String(customer.id))
      announce('Customer restored to the active list.')
    } catch (error) { setMessage(error.message) }
  }
  function savePaymentEdit(event, payment) {
    event.preventDefault()
    try {
      const data = new FormData(event.currentTarget)
      const fields = {customer:data.get('customer'),date:data.get('date'),amount:data.get('amount')}
      const next = correctPayment(shop,payment.id,fields,canReversePayment(shop,payment))
      if (!commit(next)) return
      setEditingPayment(null)
      announce('Payment history updated successfully.')
    } catch(error) {setMessage(error.message)}
  }
  function deletePayment(payment) {
    try {
      const next = correctPayment(shop,payment.id,null,canReversePayment(shop,payment))
      if (!commit(next)) return
      setPendingDelete(null)
      setEditingPayment(null)
      announce('Payment deleted successfully.', 'Deleted successfully.')
    } catch(error) {setMessage(error.message)}
  }
  function collectPayment(event) {
    event.preventDefault()
    try {
      const amount = Number(new FormData(event.currentTarget).get('amount'))
      const next = recordPayment(shop, payingCustomer.id, amount)
      if (!commit(next)) return
      const balance = next.customers.find(customer => customer.id === payingCustomer.id).due
      const confirmation = balance === 0
        ? `Payment of ${amount} rupees received from ${payingCustomer.name}. Khata fully settled. Thank you.`
        : `Payment of ${amount} rupees received from ${payingCustomer.name}. Remaining balance is ${balance} rupees.`
      setPayingCustomer(null)
      setMessage(confirmation)
      if (soundEnabled && !recording) { playChime(); speak('Payment recorded successfully.') }
    } catch (error) { setMessage(error.message) }
  }

  const navigation = [
    { name: 'Dashboard', icon: '🏠' },
    { name: 'Voice Assistant', icon: '🎙️' },
    { name: 'Inventory', icon: '📦' },
    { name: 'Khata', icon: '📒' },
    { name: 'Order History', icon: '🧾' },
  ]

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-icon">🛍️</span>
          <div>
            <h2>BoloSaathi</h2>
            <p>Your Smart Shop Partner</p>
          </div>
        </div>

        <p className="menu-heading">MAIN MENU</p>

        <nav>
          {navigation.map(item => (
            <button
              key={item.name}
              className={`nav-item ${page === item.name ? 'active' : ''}`}
              onClick={() => {
                setPage(item.name)
                setPendingDelete(null)
                setEditingPayment(null)
                setMessage('')
              }}
            >
              <span>{item.icon}</span>
              {item.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="creator-credit"><img src={creatorPhoto.portrait} alt="ORYX creator portrait" width="48" height="48" /><div><strong>ORYX</strong><small>Creator of BoloSaathi</small></div></div>
          <span><svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true" style={{verticalAlign:'middle',marginRight:6}}><path fill="#ffd371" d="M12 20C9 17 2 12 2 7a5 5 0 0 1 10-1 5 5 0 0 1 10 1c0 5-7 10-10 13Z"/><path d="m4 18 4 3m12-3-4 3" stroke="white" strokeWidth="2" strokeLinecap="round"/></svg>Made for Indian Shopkeepers</span>
          <small>BoloSaathi • Version 2</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="welcome">Welcome back!</p>
            <h2>{page}</h2>
          </div>
          <div className="topbar-controls">
            <div className="language-tag">🌐 8 language modes</div>
            <button className="secondary-button" disabled={recording} aria-pressed={soundEnabled} onClick={() => {
              if (soundEnabled) { setSound(false); stopSpeech() }
              else { setSound(true); playChime(); speak('BoloSaathi sound is enabled.', true) }
            }}>{soundEnabled ? '🔊 Sound on' : '🔇 Enable sound'}</button>
            {voiceStatus && <small role="status">{voiceStatus}</small>}
          </div>
        </header>

        {storageWarning && <div className="message" role="alert">{storageWarning}</div>}
        {message && (
          <div className="message" role="status">
            {message}
            <button aria-label="Dismiss notification" onClick={() => setMessage('')}>✕</button>
          </div>
        )}

        {page === 'Dashboard' && (
          <section>
            <div className="hero">
              <div>
                <p>YOUR DIGITAL BUSINESS ASSISTANT</p>
                <h1>Pranaam, Shopkeeper! 👋</h1>
                <p>Manage your shop with the power of your voice.</p>
                <p className="hero-subtitle">Inventory · Khata · Orders · Multilingual voice</p>
                <button
                  className="primary-button"
                  onClick={() => setPage('Voice Assistant')}
                >
                  🎙️ Create Voice Order
                </button>
                <button className="welcome-sound" disabled={recording} onClick={() => {
                  setSound(true)
                  playChime()
                  speak('Welcome to BoloSaathi, your smart shop partner.', true)
                }}>▶ Play welcome</button>
              </div>
              <span className="retail-watermark" aria-hidden="true">BoloSaathi</span>
              <img className="hero-trolley" src={foodPhotos["supermarket.webp"]} onError={event => { if (!event.currentTarget.src.endsWith("/supermarket.svg")) event.currentTarget.src = "/supermarket.svg" }} alt="" aria-hidden="true" />
            </div>

            <div className="stats-grid">
              <div className="stat-card">
                <span>💰</span>
                <p>Today's Sales</p>
                <h2>₹{totalSales}</h2>
              </div>

              <div className="stat-card">
                <span>📦</span>
                <p>Total Products</p>
                <h2>{inventory.length}</h2>
              </div>

              <div className="stat-card">
                <span>⚠️</span>
                <p>Low Stock Items</p>
                <h2>{lowStock}</h2>
              </div>

              <div className="stat-card">
                <span>📒</span>
                <p>Pending Khata</p>
                <h2>₹{totalDue}</h2>
              </div>
            </div>

            <div className="section-card grocery-gallery">
              <div className="section-heading"><div><h2>Shop shelves</h2><p>Current inventory and prices</p></div><button className="secondary-button" onClick={() => setPage('Inventory')}>View inventory</button></div>
              <div className="grocery-grid">
                {inventory.slice(0, 8).map(item => <article className="grocery-tile" key={item.id}>
                  <ProductPicture key={item.name} name={item.name} />
                  <strong>{item.name}</strong>
                  <span>₹{item.price}/{item.unit}</span>
                  <small>{item.stock} {item.unit} in stock</small>
                </article>)}
              </div>
            </div>
            <div className="section-card backup-panel">
              <h3>Shop Data & Backup</h3>
              <p>Records are saved only in this browser, not in a shared cloud database. Use sample data only; avoid real customer names, phone numbers and financial records. Download a backup before switching browsers, changing website addresses or clearing site data.</p>
              <div className="button-row">
                <button className="secondary-button" onClick={downloadBackup}>Download Backup</button>
                <label className="secondary-button file-button">Restore Backup<input type="file" accept=".json,application/json" onChange={restoreBackup} /></label>
              </div>
            </div>
            <div className="section-card">
              <h3>Recent Orders</h3>

              {orders.length === 0 ? (
                <p className="empty-state">
                  No orders yet. Create your first order!
                </p>
              ) : (
                orders.slice(0, 5).map(order => (
                  <div className="order-row" key={order.id}>
                    <div>
                      <strong>{order.customer}</strong>
                      <p>{order.quantity} × {order.product}</p>
                    </div>
                    <strong>₹{order.total}</strong>
                    <span className="status">{order.payment}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        )}

        {page === 'Voice Assistant' && (
          <section className="section-card voice-section">
            <div className="voice-heading">
              <span className="big-mic">🎙️</span>
              <h2>BoloSaathi Voice Assistant</h2>
              <p>Record a short voice note in your selected language. Transcription preserves the original language, not an English translation. Select the exact language for better recognition. Review and confirm your order manually.</p>
              <p className="voice-notice">Audio is sent to the voice server for transcription. Use sample speech only, not private conversations or personal details. The application deletes temporary audio after processing; hosting infrastructure may retain technical logs. Free hosting may take longer on the first request.</p>
              
<label htmlFor="speech-language">Select Speech Language</label>
<select id="speech-language" disabled={recording}
  value={selectedLanguage}
  onChange={event => setSelectedLanguage(event.target.value)}
>
  <option value="auto">Automatic Detection</option>
  <option value="hinglish">Hinglish (Roman Hindi + English, experimental)</option>
  <option value="hi">Hindi (हिन्दी · देवनागरी)</option>
  <option value="bn">Bengali (বাংলা লিপি)</option>
  <option value="en">English</option>
  <option value="ur">Urdu (اردو)</option>
  <option value="ar">Arabic (العربية)</option>
  <option value="ja">Japanese (日本語)</option>
  <option value="zh">Mandarin Chinese (中文)</option>
</select>


            </div>

            <button className="mic-button" disabled={recording && !recorder} onClick={recorder ? () => { if (recorder.state === 'recording') recorder.stop() } : startListening}>
              {recorder ? '⏹ Stop & Transcribe' : recording ? 'Processing / starting…' : '🎤 Start Speaking'}
            </button>

            <label htmlFor="voice-text">Recognized Voice / Order Details</label>
            <textarea id="voice-text"
              value={voiceText}
              onChange={event => setVoiceText(event.target.value)}
              placeholder={selectedLanguage === 'hi' ? 'राहुल को दो किलो चावल देना।' : selectedLanguage === 'bn' ? 'রাহুলকে দুই কেজি চাল দিন।' : selectedLanguage === 'ur' ? 'راہل کو دو کلو چاول دیں۔' : selectedLanguage === 'ar' ? 'أريد كيلوغرامين من الأرز.' : selectedLanguage === 'ja' ? 'お米を二キロください。' : selectedLanguage === 'zh' ? '请给我两公斤大米。' : selectedLanguage === 'en' ? 'Give Rahul two kilos of rice.' : 'Rahul ko 2 kilo chawal dena...'}
              dir="auto"
            />

            <h3>Confirm Order Details</h3>

            <label htmlFor="order-customer">Customer</label>
            <select id="order-customer"
              value={customerId}
              onChange={event => setCustomerId(event.target.value)}
            >
              {customers.map(customer => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>

            <label htmlFor="order-product">Product</label>
            <select id="order-product"
              value={productId}
              onChange={event => setProductId(event.target.value)}
            >
              {inventory.map(product => (
                <option key={product.id} value={product.id}>
                  {product.name} — ₹{product.price}/{product.unit}
                </option>
              ))}
            </select>

            <label htmlFor="order-quantity">Quantity</label>
            <input id="order-quantity"
              type="number"
              min="1"
              value={quantity}
              onChange={event => setQuantity(event.target.value)}
            />

            <label className="payment-label">
              <input
                type="checkbox"
                checked={isPaid}
                onChange={event => setIsPaid(event.target.checked)}
              />
              Payment received
            </label>

            <button
              className="primary-button full-button"
              onClick={createOrder}
              disabled={recording || !customers.length || !inventory.length}
            >
              ✓ Confirm & Save Order
            </button>
          </section>
        )}

        
{page === 'Inventory' && (
  <section className="content-card">
    <div className="section-heading">
      <div>
        <h2>📦 Inventory Management</h2>
        <p>Track your products and available stock.</p>
      </div>

      <button
        className="primary-button"
        onClick={() => { setEditingProduct(null); setShowAddProduct(true) }}
      >
        + Add Product
      </button>
    </div>

    {commandPanel('Inventory')}
    {showAddProduct && (
      <form onSubmit={addProduct}>
        <h3>Add New Product</h3>

        <div className="form-grid">
          <div className="field">
            <label>Product Name</label>
            <input name="name" placeholder="e.g. Rice" required />
          </div>

          <div className="field">
            <label>Price (₹)</label>
            <input name="price" type="number" min="0" step="0.01" required />
          </div>

          <div className="field">
            <label>Unit</label>
            <input name="unit" placeholder="kg, litre, packet" required />
          </div>

          <div className="field">
            <label>Opening Stock</label>
            <input name="stock" type="number" min="0" step="1" required />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', marginTop: '18px' }}>
          <button type="submit" className="primary-button">
            Save Product
          </button>

          <button
            type="button"
            className="secondary-button"
            onClick={() => setShowAddProduct(false)}
          >
            Cancel
          </button>
        </div>
      </form>
    )}

{editingProduct && (
  <form key={editingProduct.id} onSubmit={saveEditedProduct}>
    <h3>Edit Product</h3>

    <div className="form-grid">
      <div className="field">
        <label>Product Name</label>
        <input
          name="name"
          defaultValue={editingProduct.name}
          required
        />
      </div>

      <div className="field">
        <label>Price (₹)</label>
        <input
          name="price"
          type="number"
          min="0"
          step="0.01"
          defaultValue={editingProduct.price}
          required
        />
      </div>

      <div className="field">
        <label>Unit</label>
        <input
          name="unit"
          defaultValue={editingProduct.unit}
          required
        />
      </div>

      <div className="field">
        <label>Stock</label>
        <input
          name="stock"
          type="number"
          min="0"
          step="1"
          defaultValue={editingProduct.stock}
          required
        />
      </div>
    </div>

    <button type="submit" className="primary-button">
      Save Changes
    </button>

    <button
      type="button"
      className="secondary-button"
      onClick={() => setEditingProduct(null)}
    >
      Cancel
    </button>
  </form>
)}
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Product</th>
            <th>Price</th>
            <th>Stock</th>
            <th>Status</th>
            <th>Action</th>
          </tr>
        </thead>


        <tbody>
  {inventory.map(item => (
    <tr key={item.id}>
      <td><div className="product-cell"><ProductPicture key={item.name} name={item.name} /><strong>{item.name}</strong></div></td>

      <td>₹{item.price}/{item.unit}</td>

      <td>{item.stock} {item.unit}</td>

      <td>
        {item.stock === 0
          ? '❌ Out of Stock'
          : item.stock <= 10
          ? '⚠️ Low Stock'
          : '✅ Available'}
      </td>

      <td>
        <button
          className="secondary-button"
          onClick={() => addStock(item.id)}
        >
          + Add 10
        </button>

        <button
          className="secondary-button"
          onClick={() => editProduct(item.id)}
          style={{ marginLeft: '8px' }}
        >
          ✏️ Edit
        </button>
        {pendingDelete?.kind === 'product' && pendingDelete.id === item.id ? <div className="button-row"><span>Delete {item.name}? Past orders are kept.</span><button type="button" className="danger-button" onClick={() => deleteProduct(item.id)}>Confirm delete</button><button type="button" className="secondary-button" onClick={() => setPendingDelete(null)}>Cancel</button></div> : <button type="button" className="danger-button" onClick={() => setPendingDelete({kind:'product', id:item.id})}>Delete</button>}
      </td>
    </tr>
  ))}
</tbody>

      </table>
    </div>
  </section>
)}


        {page === 'Khata' && (
          <section className="section-card">
            <h2>📒 Customer Khata</h2>
            <p>Keep track of customer credit and pending payments.</p>

            <button className="primary-button" onClick={() => {setPendingDelete(null);setEditingCustomer(null);setPayingCustomer(null);setShowAddCustomer(true)}}>+ Add Customer</button>
            {commandPanel('Khata')}
            {showAddCustomer && <form onSubmit={addCustomer} className="inline-form">
              <h3>New Customer</h3>
              <div className="form-grid">
                <div className="field"><label>Name</label><input name="name" required /></div>
                <div className="field"><label>Phone (optional)</label><input name="phone" type="tel" /></div>
              </div>
              <div className="button-row"><button className="primary-button" type="submit">Save Customer</button><button className="secondary-button" type="button" onClick={() => setShowAddCustomer(false)}>Cancel</button></div>
            </form>}
            {customers.length === 0 && <p className="empty-state">No customers yet. Select Add Customer to get started.</p>}
            {customers.map(customer => {
              const blocked = customerDeletionBlock(shop, customer.id)
              const confirming = pendingDelete?.kind === 'customer' && pendingDelete.id === customer.id
              return <div className="customer-row khata-customer" key={customer.id}>
                <div className="khata-identity">
                  <div><button type="button" className="khata-name" onClick={() => {setMessage('');setPendingDelete(null);setShowAddCustomer(false);setPayingCustomer(null);setEditingCustomer(customer)}}><strong>{customer.name}</strong></button>{customer.phone && <p>{customer.phone}</p>}</div>
                  <div className="customer-due"><strong>₹{customer.due}</strong><small>{customer.due > 0 ? 'Pending amount' : 'Settled'}</small></div>
                </div>
                <div className="khata-actions" aria-label={'Actions for ' + customer.name}>
                  <button type="button" className="secondary-button" onClick={() => {setMessage('');setPendingDelete(null);setShowAddCustomer(false);setPayingCustomer(null);setEditingCustomer(customer)}}>Edit</button>
                  <button type="button" className="small-button" onClick={() => {setMessage('');setPendingDelete(null);setEditingCustomer(null);setShowAddCustomer(false);setPayingCustomer(customer)}}>Collect</button>
                  <button type="button" className="danger-button" onClick={() => {setMessage('');setEditingCustomer(null);setPayingCustomer(null);setShowAddCustomer(false);setPendingDelete({kind:'customer', id:customer.id})}}>Delete</button>
                </div>
                {confirming && <div className="khata-confirm" role="group" aria-label={'Delete ' + customer.name}>
                  {blocked ? <><p role="alert">This customer has an outstanding balance. You can remove the customer from the active list without erasing their debt or transaction history.</p><div className="button-row"><button type="button" className="danger-button" onClick={() => archiveActiveCustomer(customer)}>Remove from active list</button><button type="button" className="secondary-button" onClick={() => setPendingDelete(null)}>Cancel</button></div></> : <><p>Delete {customer.name} from the active customer list? Previous orders and payments will remain saved.</p><div className="button-row"><button type="button" className="danger-button" onClick={() => deleteCustomer(customer)}>Confirm delete</button><button type="button" className="secondary-button" onClick={() => setPendingDelete(null)}>Cancel</button></div></>}
                </div>}
                {editingCustomer?.id === customer.id && <form key={customer.id} onSubmit={saveCustomerEdit} className="inline-form">
                  <h3>Edit Customer</h3>
                  <div className="form-grid"><div className="field"><label>Name<input name="name" defaultValue={customer.name} required /></label></div><div className="field"><label>Phone (optional)<input name="phone" type="tel" defaultValue={customer.phone} /></label></div></div>
                  <p>Balances and historical transactions are preserved.</p>
                  <div className="button-row"><button className="primary-button" type="submit">Save Changes</button><button className="secondary-button" type="button" onClick={() => setEditingCustomer(null)}>Cancel</button></div>
                </form>}
                {payingCustomer?.id === customer.id && (customer.due === 0 ? <div className="khata-confirm"><p role="status">No payment due. This customer is fully settled.</p><button type="button" className="secondary-button" onClick={() => setPayingCustomer(null)}>Close</button></div> : <form key={customer.id} onSubmit={collectPayment} className="inline-form">
                  <h3>Collect payment — {customer.name}</h3>
                  <div className="field"><label>Amount (₹)<input name="amount" type="number" min="0.01" max={customer.due} step="0.01" defaultValue={customer.due} required /></label></div>
                  <div className="button-row"><button className="primary-button" type="submit">Record Payment</button><button className="secondary-button" type="button" onClick={() => setPayingCustomer(null)}>Cancel</button></div>
                </form>)}
              </div>
            })}
            {archivedCustomers.length > 0 && <div className="khata-archive"><h3>Archived Customers</h3><p>Outstanding balances remain included in total Khata. Restore a customer to edit details or collect payments.</p>{archivedCustomers.map(customer => <div className="order-row" key={customer.id}><div><strong>{customer.name}</strong><p>₹{customer.due} pending</p></div><button type="button" className="secondary-button" onClick={() => restoreArchivedCustomer(customer)}>Restore</button></div>)}</div>}
            <h3>Payment History</h3>
            {payments.length === 0 ? <p className="empty-state">No payments recorded yet.</p> : payments.map(payment => {
              const reversible = canReversePayment(shop,payment)
              const explanation = reversible ? 'This correction will also adjust the linked customer balance and order payment status.' : 'History only: the original allocation or customer account is unavailable. Existing balances and orders will not change.'
              return <div className="customer-row khata-customer khata-payment" key={payment.id}>
                <div className="khata-identity"><div><strong>{payment.customer}</strong><p>{payment.date}</p></div><strong>₹{payment.amount}</strong></div>
                <div className="khata-actions payment-actions" aria-label={'Payment actions for ' + payment.customer}>
                  <button type="button" className="secondary-button" onClick={()=>{setMessage('');setPendingDelete(null);setEditingCustomer(null);setPayingCustomer(null);setShowAddCustomer(false);setEditingPayment(payment.id)}}>Edit</button>
                  <button type="button" className="danger-button" onClick={()=>{setMessage('');setEditingPayment(null);setPendingDelete({kind:'payment',id:payment.id})}}>Delete</button>
                </div>
                {editingPayment===payment.id && <form className="inline-form" onSubmit={event=>savePaymentEdit(event,payment)}>
                  <h3>Edit payment</h3><p>{explanation}</p>
                  <div className="form-grid"><div className="field"><label>Customer name<input name="customer" defaultValue={payment.customer} required /></label></div><div className="field"><label>Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" defaultValue={payment.amount} required /></label></div><div className="field"><label>Date<input name="date" defaultValue={payment.date} required /></label></div></div>
                  <div className="button-row"><button type="submit" className="primary-button">Save payment</button><button type="button" className="secondary-button" onClick={()=>setEditingPayment(null)}>Cancel</button></div>
                </form>}
                {pendingDelete?.kind==='payment' && pendingDelete.id===payment.id && <div className="khata-confirm" role="group" aria-label="Delete payment"><p>Delete this ₹{payment.amount} payment for {payment.customer}? {explanation}</p><div className="button-row"><button type="button" className="danger-button" onClick={()=>deletePayment(payment)}>Confirm delete</button><button type="button" className="secondary-button" onClick={()=>setPendingDelete(null)}>Cancel</button></div></div>}
              </div>
            })}
          </section>
        )}

        {page === 'Order History' && (
          <section className="section-card">
            <h2>🧾 Order History</h2>
            <p>All saved orders and payment status.</p>

            {orders.length === 0 ? (
              <p className="empty-state">
                Your order history is empty.
              </p>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Customer</th>
                      <th>Product</th>
                      <th>Quantity</th>
                      <th>Total</th>
                      <th>Payment</th>
                    </tr>
                  </thead>

                  <tbody>
                    {orders.map(order => (
                      <tr key={order.id}>
                        <td>{order.date}</td>
                        <td>{order.customer}</td>
                        <td>{order.product}</td>
                        <td>{order.quantity}</td>
                        <td>₹{order.total}</td>
                        <td>{order.payment}{order.outstanding > 0 && ` (₹${order.outstanding} due)`}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <footer className="app-footer">
          BoloSaathi © 2026 | Your Shop, Your Voice, Your Saathi. {' · '}<a href="https://github.com/haque15cosmo-lab/BoloSaathi/blob/master/PRIVACY.md" target="_blank" rel="noopener noreferrer">Demo privacy notice</a>
        </footer>
      </main>
    </div>
  )
}

export default App