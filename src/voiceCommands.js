// Intentionally narrow grammar: never infer or save financial data from speech.
export function parseVoiceCommand(text, page, shop) {
  const input = String(text || '').trim().replace(/[.!?]+$/, '').replace(/\s+/g, ' ')
  let match, candidates, amount
  if (page === 'Inventory') {
    match = input.match(/^add (\d+) (?:units? (?:of )?)?(.+)$/i)
    if (!match) return null
    amount = Number(match[1])
    candidates = shop.inventory.filter(x => x.name.trim().toLowerCase() === match[2].trim().toLowerCase())
    if (candidates.length !== 1 || !Number.isSafeInteger(amount) || amount < 1 || !Number.isSafeInteger(candidates[0].stock + amount)) return null
    return {kind:'stock', id:candidates[0].id, amount}
  }
  if (page === 'Khata') {
    match = input.match(/^collect (\d+(?:\.\d{1,2})?) (?:rupees? )?from (.+)$/i)
    if (!match) return null
    amount = Number(match[1])
    candidates = shop.customers.filter(x => !x.archived && x.name.trim().toLowerCase() === match[2].trim().toLowerCase())
    if (candidates.length !== 1 || !Number.isFinite(amount) || amount <= 0 || amount > candidates[0].due) return null
    return {kind:'payment', id:candidates[0].id, amount}
  }
  return null
}
