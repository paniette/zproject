import { nextTick } from 'vue'
import { useMapStore } from '@/stores/mapStore'
import { requestCanvasExportWithoutGrid } from '@/services/canvasExport'

let pendingCapture = null

/**
 * Première capture automatique de la carte, si la mission n'a pas encore d'image.
 * Ne touche jamais à une image existante (capture manuelle ou précédente).
 * @returns {Promise<boolean>} true si une image vient d'être ajoutée
 */
export function ensureMapCaptured () {
  const mapStore = useMapStore()
  if (mapStore.mission?.mapImageDataUrl) return Promise.resolve(false)
  if (!mapStore.layers.tiles.length && !mapStore.layers.objects.length) return Promise.resolve(false)
  if (pendingCapture) return pendingCapture

  const layers = mapStore.layers
  pendingCapture = (async () => {
    try {
      const dataUrl = await requestCanvasExportWithoutGrid({ mimeType: 'image/png', quality: 0.92 })
      // La carte a été remplacée pendant la capture : cette image ne correspondrait plus.
      if (mapStore.layers !== layers || mapStore.mission.mapImageDataUrl) return false
      mapStore.setMapImage(dataUrl)
      return true
    } catch (e) {
      console.error('Capture automatique de la carte impossible :', e)
      return false
    } finally {
      pendingCapture = null
    }
  })()
  return pendingCapture
}

async function waitForMapImage () {
  await nextTick()
  const img = document.querySelector('#mission-print-root .mp-map-img')
  if (img?.decode) await img.decode().catch(() => {})
}

/**
 * Ouvre la boîte de dialogue d’impression / PDF (feuille mission A4).
 * Même comportement que le bouton « Imprimer / PDF » de la page Mission.
 * Si la carte n'a jamais été capturée, une première capture est faite avant l'impression.
 */
export async function printMissionPdf () {
  const root = document.getElementById('mission-print-root')
  if (!root) {
    return { ok: false, reason: 'no_root' }
  }
  if (await ensureMapCaptured()) await waitForMapImage()
  const mapStore = useMapStore()
  const themeId = mapStore.mission?.pageTheme
  root.setAttribute('data-mission-theme', themeId || 'classic')
  window.print()
  return { ok: true }
}
