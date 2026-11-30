
import { useState } from 'react'
import './App.css'

const startingInventory = [
  { id: 1, name: 'Rice', price: 60, stock: 50, unit: 'kg' },
  { id: 2, name: 'Wheat Flour', price: 40, stock: 35, unit: 'kg' },
  { id: 3, name: 'Milk', price: 30, stock: 20, unit: 'packet' },
  { id: 4, name: 'Sugar', price: 45, stock: 25, unit: 'kg' },
]

const startingCustomers = [
  { id: 1, name: 'Rahul Sharma', phone: '9876543210', due: 250 },
  { id: 2, name: 'Amit Kumar', phone: '9876543211', due: 100 },
  { id: 3, name: 'Priya Singh', phone: '9876543212', due: 0 },
]

function App() {
  const [page, setPage] = useState('Dashboard')
  const [inventory, setInventory] = useState(startingInventory)
  const [showAddProduct, setShowAddProduct]= useState(false)
  const [customers, setCustomers] = useState(startingCustomers)
  const [orders, setOrders] = useState([])
  const [customerId, setCustomerId] = useState('1')
  const [productId, setProductId] = useState('1')
  const [quantity, setQuantity] = useState(1)
  const [isPaid, setIsPaid] = useState(false)
  const [voiceText, setVoiceText] = useState('')
  const [selectedLanguage, setSelectedLanguage] = useState('auto')
  const [message, setMessage] = useState('')

  const totalSales = orders.reduce(
    (sum, order) => sum + order.total, 0
  )

  const totalDue = customers.reduce(
    (sum, customer) => sum + customer.due, 0
  )

  const lowStock = inventory.filter(
    item => item.stock <= 10
  ).length

  function speak(text) {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const speech = new SpeechSynthesisUtterance(text)
      speech.lang = 'hi-IN'
      window.speechSynthesis.speak(speech)
    }
  }


async function startListening() {
  let stream

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage('Microphone access is unavailable. Please use Chrome or Edge.')
      return
    }

    stream = await navigator.mediaDevices.getUserMedia({
      audio: true
    })

    if (!window.MediaRecorder) {
      throw new Error('Audio recording is not supported by this browser.')
    }

    const recorder = new MediaRecorder(stream)
    const audioChunks = []

    recorder.ondataavailable = event => {
      if (event.data.size > 0) {
        audioChunks.push(event.data)
      }
    }

    recorder.onstop = async () => {
      stream.getTracks().forEach(track => track.stop())

      setMessage('Processing your voice... Please wait.')

      try {
        const audioBlob = new Blob(audioChunks, {
          type: recorder.mimeType || 'audio/webm'
        })

        const formData = new FormData()
        formData.append('audio', audioBlob, 'recording.webm')
        formData.append('language', selectedLanguage)
        const response = await fetch(
          'http://127.0.0.1:8000/transcribe',
          {
            method: 'POST',
            body: formData
          }
        )

        const result = await response.json()

        if (!response.ok || result.error) {
          throw new Error(result.error || 'Transcription failed.')
        }

        if (!result.text || !result.text.trim()) {
          setMessage('No speech detected. Please try again.')
          return
        }

        setVoiceText(result.text)
        setMessage(
          `Voice captured! Detected language: ${result.language}. Please confirm your order details.`
        )

      } catch (error) {
        setMessage(`Transcription failed: ${error.message}`)
      }
    }

    recorder.start()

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

    setMessage(`Microphone error: ${error.message}`)
  }
}



  function createOrder() {
    const product = inventory.find(
      item => item.id === Number(productId)
    )

    const customer = customers.find(
      item => item.id === Number(customerId)
    )

    const qty = Number(quantity)

    if (!product || !customer || qty < 1 || !Number.isInteger(qty)) {
      setMessage('Please enter valid order details.')
      return
    }

    if (product.stock < qty) {
      setMessage('Insufficient stock! Please update inventory.')
      return
    }

    const total = product.price * qty

    const newOrder = {
      id: Date.now(),
      customer: customer.name,
      product: product.name,
      quantity: qty,
      total,
      payment: isPaid ? 'Paid' : 'Pending',
      date: new Date().toLocaleDateString('en-IN'),
    }

    setOrders(previous => [newOrder, ...previous])

    setInventory(previous =>
      previous.map(item =>
        item.id === product.id
          ? { ...item, stock: item.stock - qty }
          : item
      )
    )

    if (!isPaid) {
      setCustomers(previous =>
        previous.map(item =>
          item.id === customer.id
            ? { ...item, due: item.due + total }
            : item
        )
      )
    }

    const confirmation =
      `Order confirmed. ${qty} ${product.name} for ${customer.name}. Total ${total} rupees.`

    setMessage(confirmation)
    speak(confirmation)
    setQuantity(1)
    setVoiceText('')
  }

  function addStock(id) {
    setInventory(previous =>
      previous.map(item =>
        item.id === id
          ? { ...item, stock: item.stock + 10 }
          : item
      )
    )

    setMessage('10 units added to inventory.')
  }
  

function addProduct(event) {
  event.preventDefault()

  const formData = new FormData(event.currentTarget)

  const name = String(formData.get('name') || '').trim()
  const price = Number(formData.get('price'))
  const unit = String(formData.get('unit') || '').trim()
  const stock = Number(formData.get('stock'))

  if (!name || !unit || price < 0 || stock < 0 ||
      !Number.isFinite(price) || !Number.isFinite(stock)) {
    setMessage('Please enter valid product details.')
    return
  }

  setInventory(previous => [
    ...previous,
    {
      id: Date.now(),
      name,
      price,
      unit,
      stock
    }
  ])

  setMessage(`${name} added to inventory.`)
  setShowAddProduct(false)
}


  function collectPayment(id) {
    setCustomers(previous =>
      previous.map(customer =>
        customer.id === id
          ? { ...customer, due: 0 }
          : customer
      )
    )

    setMessage('Customer payment marked as collected.')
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
                setMessage('')
              }}
            >
              <span>{item.icon}</span>
              {item.name}
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <span>🫶 Made for Indian Shopkeepers</span>
          <small>BoloSaathi • Round 2</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="welcome">Welcome back!</p>
            <h2>{page}</h2>
          </div>
          <div className="language-tag">
            🇮🇳 Hindi + English
          </div>
        </header>

        {message && (
          <div className="message" role="status">
            {message}
            <button onClick={() => setMessage('')}>✕</button>
          </div>
        )}

        {page === 'Dashboard' && (
          <section>
            <div className="hero">
              <div>
                <p>YOUR DIGITAL BUSINESS ASSISTANT</p>
                <h1>Pranaam, Shopkeeper! 👋</h1>
                <p>Manage your shop with the power of your voice.</p>
                <button
                  className="primary-button"
                  onClick={() => setPage('Voice Assistant')}
                >
                  🎙️ Create Voice Order
                </button>
              </div>
              <div className="hero-emoji">🛒</div>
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
              <p>Speak naturally. Let BoloSaathi help manage your orders.</p>
              
<label>Select Speech Language</label>
<select
  value={selectedLanguage}
  onChange={event => setSelectedLanguage(event.target.value)}
>
  <option value="auto">Automatic Detection</option>
  <option value="hi">Hindi (हिन्दी)</option>
  <option value="bn">Bengali (বাংলা)</option>
  <option value="en">English</option>
  <option value="ur">Urdu (اردو)</option>
</select>


            </div>

            <button className="mic-button" onClick={startListening}>
              🎤 Start Speaking
            </button>

            <label>Recognized Voice / Order Details</label>
            <textarea
              value={voiceText}
              onChange={event => setVoiceText(event.target.value)}
              placeholder="Example: Rahul ko 2 kilo chawal dena..."
            />

            <h3>Confirm Order Details</h3>

            <label>Customer</label>
            <select
              value={customerId}
              onChange={event => setCustomerId(event.target.value)}
            >
              {customers.map(customer => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                </option>
              ))}
            </select>

            <label>Product</label>
            <select
              value={productId}
              onChange={event => setProductId(event.target.value)}
            >
              {inventory.map(product => (
                <option key={product.id} value={product.id}>
                  {product.name} — ₹{product.price}/{product.unit}
                </option>
              ))}
            </select>

            <label>Quantity</label>
            <input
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
        onClick={() => setShowAddProduct(true)}
      >
        + Add Product
      </button>
    </div>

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
              <td>{item.name}</td>
              <td>₹{item.price}/{item.unit}</td>
              <td>{item.stock} {item.unit}</td>
              <td>
                {item.stock <= 10 ? '⚠️ Low Stock' : '✅ Available'}
              </td>
              <td>
                <button
                  className="secondary-button"
                  onClick={() => addStock(item.id)}
                >
                  + Add 10
                </button>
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

            {customers.map(customer => (
              <div className="customer-row" key={customer.id}>
                <div>
                  <strong>{customer.name}</strong>
                  <p>{customer.phone}</p>
                </div>

                <div className="customer-due">
                  <strong>₹{customer.due}</strong>
                  <small>Pending amount</small>
                </div>

                {customer.due > 0 && (
                  <button
                    className="small-button"
                    onClick={() => collectPayment(customer.id)}
                  >
                    Collect
                  </button>
                )}
              </div>
            ))}
          </section>
        )}

        {page === 'Order History' && (
          <section className="section-card">
            <h2>🧾 Order History</h2>
            <p>All orders created during this session.</p>

            {orders.length === 0 ? (
              <p className="empty-state">
                Your order history is empty.
              </p>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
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
                        <td>{order.customer}</td>
                        <td>{order.product}</td>
                        <td>{order.quantity}</td>
                        <td>₹{order.total}</td>
                        <td>{order.payment}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        <footer className="app-footer">
          BoloSaathi © 2026 | Your Shop, Your Voice, Your Saathi.
        </footer>
      </main>
    </div>
  )
}

export default App