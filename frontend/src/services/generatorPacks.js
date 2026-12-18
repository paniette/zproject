import { ref } from 'vue'

const STORAGE_KEY = 'zproject-generator-excluded-packs'

function load () {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]')
    return Array.isArray(raw) ? raw.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}

// On mémorise les extensions exclues : une extension inconnue (nouvelle) est donc incluse par défaut.
const excluded = ref(load())

export const isPackEnabled = (packId) => !excluded.value.includes(packId)

export function setPackEnabled (packId, enabled) {
  const rest = excluded.value.filter((id) => id !== packId)
  excluded.value = enabled ? rest : [...rest, packId]
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(excluded.value))
  } catch { /* ignore */ }
}
