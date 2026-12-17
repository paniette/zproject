import catalog from '@/data/mission-generator/fantasy.json'
import api from '@/services/api'
import { getPackGameTypeFromPack } from '@/config/gameTypes'
import { zombicideTilePairKey } from '@/utils/tilePairs'
import { deriveTilesFromLayers, deriveMaterialRequiredFromLayers } from '@/utils/mission'

const THEME = 'fantasy'
const TILE_CATEGORY = '01.tiles'
const ROTATIONS = [0, 90, 180, 270]
const LAYOUT_ATTEMPTS = 40
const NODE_BUDGET = 500

const shuffle = (list, random) => {
  const a = [...list]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

const pick = (list, random) => list[Math.floor(random() * list.length)]
const rollCount = (count, random) =>
  typeof count === 'number' ? count : count.min + Math.floor(random() * (count.max - count.min + 1))
const round3 = (v) => Math.round(v * 1000) / 1000
const uid = (prefix, random) => `${prefix}_${Date.now()}_${Math.floor(random() * 36 ** 8).toString(36)}`
const text = (value, lang) => (typeof value === 'string' ? value : value?.[lang] ?? value?.fr ?? '')

const rotateGrid = (g) => [0, 1, 2].map((r) => [0, 1, 2].map((c) => g[2 - c][r]).join(''))
const gridAt = (cells, rotation) => {
  let g = cells
  for (let i = 0; i < rotation / 90; i++) g = rotateGrid(g)
  return g
}
const streetTouches = (a, b) => a === 's' && b === 's'
const fitsLeft = (left, g) => [0, 1, 2].some((i) => streetTouches(left[i][2], g[i][0]))
const fitsTop = (top, g) => [0, 1, 2].some((j) => streetTouches(top[2][j], g[0][j]))
const validCells = (cells) => Array.isArray(cells) && cells.length === 3 && cells.every((row) => /^[sb]{3}$/.test(row))

export function collectTileCandidates (packs) {
  const out = []
  for (const pack of packs) {
    for (const asset of pack.assets?.[TILE_CATEGORY] || []) {
      const key = zombicideTilePairKey(asset.path)
      if (!key || !validCells(asset.cells)) continue
      out.push({
        key,
        path: asset.path,
        variants: ROTATIONS.map((rotation) => ({ rotation, grid: gridAt(asset.cells, rotation) }))
      })
    }
  }
  return out
}

export function collectTokenAssets (packs) {
  const byRole = {}
  for (const [role, { match }] of Object.entries(catalog.tokens)) {
    const re = new RegExp(match, 'i')
    byRole[role] = packs.flatMap((pack) =>
      Object.entries(pack.assets || {})
        .filter(([category]) => category !== TILE_CATEGORY)
        .flatMap(([category, list]) =>
          list
            .filter((asset) => re.test(asset.name.replace(/\.[^.]+$/, '')))
            .map((asset) => ({ path: asset.path, category }))
        )
    )
  }
  return byRole
}

export function solveLayout (candidates, { cols, rows }, random) {
  const total = cols * rows
  if (new Set(candidates.map((c) => c.key)).size < total) return null
  const options = candidates.flatMap((c) => c.variants.map((v) => ({ c, v })))

  for (let attempt = 0; attempt < LAYOUT_ATTEMPTS; attempt++) {
    let budget = NODE_BUDGET
    const used = new Set()
    const placed = []

    const search = (index) => {
      if (index === total) return true
      if (budget-- <= 0) return false
      const left = index % cols ? placed[index - 1].grid : null
      const top = index >= cols ? placed[index - cols].grid : null
      for (const { c, v } of shuffle(options, random)) {
        if (used.has(c.key)) continue
        if (left && !fitsLeft(left, v.grid)) continue
        if (top && !fitsTop(top, v.grid)) continue
        used.add(c.key)
        placed[index] = { path: c.path, rotation: v.rotation, grid: v.grid }
        if (search(index + 1)) return true
        used.delete(c.key)
      }
      return false
    }

    if (search(0)) return placed.slice(0, total)
  }
  return null
}

const buildSlots = (layout, { cols, rows }) =>
  layout.flatMap((tile, index) =>
    [0, 1, 2].flatMap((r) =>
      [0, 1, 2].map((c) => {
        const gridCol = (index % cols) * 3 + c
        const gridRow = Math.floor(index / cols) * 3 + r
        const street = tile.grid[r][c] === 's'
        const onEdge = gridCol === 0 || gridRow === 0 || gridCol === cols * 3 - 1 || gridRow === rows * 3 - 1
        return {
          tile: index,
          r,
          c,
          edgeStreet: street && onEdge,
          door:
            tile.grid[r][c] === 'b' &&
            [[-1, 0], [1, 0], [0, -1], [0, 1]].some(([dr, dc]) => tile.grid[r + dr]?.[c + dc] === 's')
        }
      })
    )
  )

export function placeTokens (mission, layout, format, tokenAssets, random, strict) {
  const requires = new Set(mission.requires)
  const free = shuffle(buildSlots(layout, format), random)
  const firstTileOf = {}
  const counts = {}
  const placements = []

  const hasDoors = mission.place.some((entry) => entry.role === 'door')
  const entries = hasDoors || !catalog.randomDoors
    ? mission.place
    : [...mission.place, { role: 'door', count: catalog.randomDoors, optional: true }]

  for (const entry of entries) {
    const token = catalog.tokens[entry.role] || {}
    const assets = tokenAssets[entry.role] || []
    const wanted = assets.length ? Math.min(rollCount(entry.count, random), token.max ?? Infinity) : 0
    let allowed = layout.map((_, i) => i)
    if (entry.sameTileAs) allowed = firstTileOf[entry.sameTileAs] === undefined ? [] : [firstTileOf[entry.sameTileAs]]
    if (entry.otherTileThan && firstTileOf[entry.otherTileThan] !== undefined) {
      allowed = allowed.filter((i) => i !== firstTileOf[entry.otherTileThan])
    }

    const usedTiles = new Set()
    let got = 0
    for (let i = 0; i < free.length && got < wanted; i++) {
      const slot = free[i]
      if (!allowed.includes(slot.tile)) continue
      if (token.slot && !slot[token.slot]) continue
      if (entry.onePerTile && usedTiles.has(slot.tile)) continue
      free.splice(i--, 1)
      usedTiles.add(slot.tile)
      const asset = pick(assets, random)
      placements.push({ role: entry.role, path: asset.path, category: asset.category, tile: slot.tile, r: slot.r, c: slot.c })
      if (firstTileOf[entry.role] === undefined) firstTileOf[entry.role] = slot.tile
      got++
    }

    counts[entry.role] = (counts[entry.role] || 0) + got
    if (got < wanted && !entry.optional && (strict || (requires.has(entry.role) && !got))) return null
  }

  if (![...requires].every((role) => counts[role] > 0)) return null
  return { placements, counts }
}

const LABELS = {
  fr: {
    colors: { red: 'rouge', blue: 'bleu', green: 'vert' },
    objective: (n, color) => `${n} objectif${n > 1 ? 's' : ''} ${color}${n > 1 ? 's' : ''}`,
    door: (n) => `${n} porte${n > 1 ? 's' : ''}`,
    spawn: "zone d'apparition",
    players: (n) => `${n} survivants`
  },
  en: {
    colors: { red: 'red', blue: 'blue', green: 'green' },
    objective: (n, color) => `${n} ${color} objective${n > 1 ? 's' : ''}`,
    door: (n) => `${n} door${n > 1 ? 's' : ''}`,
    spawn: 'spawn zone',
    players: (n) => `${n} survivors`
  }
}

export function buildMissionText (mission, { counts, hidden, rolls, survivorName, tileCodes, material, lang }) {
  const L = LABELS[lang]
  const vars = {
    survivorName,
    turns: rolls.turns ?? '',
    playerCount: mission.playerCount,
    tileCodes,
    material,
    redLabel: L.objective(counts.objectiveRed || 0, L.colors.red),
    blueLabel: L.objective(hidden.blue, L.colors.blue),
    greenLabel: L.objective(hidden.green, L.colors.green),
    doorLabel: L.door(counts.door || 0),
    spawnLabel: L.spawn
  }
  const fill = (line) => text(line, lang).replace(/\{(\w+)\}/g, (match, key) => vars[key] ?? match)
  const keep = (lines) => (lines || []).filter((line) => !line.when || counts[line.when] > 0).map(fill)

  return {
    pageTheme: THEME,
    title: fill(mission.title),
    synopsis: fill(mission.synopsis),
    objectives: keep(mission.objectives),
    specialRules: keep(mission.specialRules),
    difficulty: text(mission.difficulty, lang),
    estimatedDuration: text(mission.estimatedDuration, lang),
    playerCount: L.players(mission.playerCount)
  }
}

export async function generateScenario ({ packs, tileSize, locale, measure, random = Math.random }) {
  const lang = locale === 'en' ? 'en' : 'fr'
  const candidates = collectTileCandidates(packs)
  const tokenAssets = collectTokenAssets(packs)
  const missions = shuffle(
    catalog.missions.filter((m) => m.requires.every((role) => tokenAssets[role]?.length)),
    random
  )
  if (!missions.length) return null

  const layouts = shuffle(Object.values(catalog.layouts), random)
    .map((format) => ({ format, layout: solveLayout(candidates, format, random) }))
    .filter((entry) => entry.layout)

  for (const strict of [true, false]) {
    for (const { format, layout } of layouts) {
      for (const mission of missions) {
        const placed = placeTokens(mission, layout, format, tokenAssets, random, strict)
        if (!placed) continue
        const result = await buildScenario({ mission, format, layout, placed, packs, tileSize, lang, measure, random })
        if (result) return result
      }
    }
  }
  return null
}

async function buildScenario ({ mission, format, layout, placed, packs, tileSize, lang, measure, random }) {
  const tileSize0 = await measure(layout[0].path)
  if (!tileSize0) return null
  const stepX = tileSize0.width / tileSize
  const stepY = tileSize0.height / tileSize

  const tiles = layout.map((tile, i) => ({
    id: uid('tile', random),
    x: round3((i % format.cols) * stepX),
    y: round3(Math.floor(i / format.cols) * stepY),
    asset: tile.path,
    rotation: tile.rotation
  }))

  const sizes = new Map()
  await Promise.all(
    [...new Set(placed.placements.map((p) => p.path))].map(async (path) => sizes.set(path, await measure(path)))
  )
  const objects = placed.placements.map((p) => {
    const size = sizes.get(p.path)
    const cellX = stepX / 3
    const cellY = stepY / 3
    const offsetX = size ? (cellX - size.width / tileSize) / 2 : 0
    const offsetY = size ? (cellY - size.height / tileSize) / 2 : 0
    return {
      id: uid('obj', random),
      type: p.category,
      asset: p.path,
      x: round3(tiles[p.tile].x + p.c * cellX + offsetX),
      y: round3(tiles[p.tile].y + p.r * cellY + offsetY),
      rotation: 0
    }
  })

  const layers = { tiles, objects }
  const objectiveEntries = mission.place.filter((entry) => entry.role === 'objectiveRed')
  const hidden = {
    blue: objectiveEntries.reduce((n, entry) => n + (entry.hidden?.blue || 0), 0),
    green: objectiveEntries.reduce((n, entry) => n + (entry.hidden?.green || 0), 0)
  }
  const rolls = Object.fromEntries(
    Object.entries(mission.rolls || {}).map(([key, count]) => [key, rollCount(count, random)])
  )

  return {
    tiles,
    objects,
    size: { width: format.cols * stepX, height: format.rows * stepY },
    mission: buildMissionText(mission, {
      counts: placed.counts,
      hidden,
      rolls,
      survivorName: pick(catalog.names.survivors, random),
      tileCodes: deriveTilesFromLayers(layers).join(', '),
      material: deriveMaterialRequiredFromLayers(layers, packs),
      lang
    })
  }
}

const measureImage = (path) =>
  new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.width, height: img.height })
    img.onerror = () => resolve(null)
    img.src = api.getAsset(path)
  })

export async function runScenarioGenerator ({ packs, tileSize, locale }) {
  const fantasy = packs.filter((pack) => getPackGameTypeFromPack(pack) === THEME)
  const withAssets = await Promise.all(
    fantasy.map(async (pack) => {
      try {
        const { data } = await api.getPackAssets(pack.id)
        return { ...pack, assets: data || {} }
      } catch (_) {
        return { ...pack, assets: {} }
      }
    })
  )
  return generateScenario({ packs: withAssets, tileSize, locale, measure: measureImage })
}
