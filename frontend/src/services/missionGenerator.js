import catalog from '@/data/mission-generator/fantasy.json'
import api from '@/services/api'
import { getPackGameTypeFromPack } from '@/config/gameTypes'
import { isPackEnabled } from '@/services/generatorPacks'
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
// Raccord d'un côté commun.
// - une rue face à une rue, ou une muraille face à une muraille, suffit pour lier les tuiles ;
// - chaque w face à une tuile doit toucher un w. Sinon ce n'est pas le bord de la carte : on tourne ou on change de tuile.
const wallsAgree = (a, b) => (a === 'w') === (b === 'w')
const linkTouches = (a, b) => (a === 's' && b === 's') || (a === 'w' && b === 'w')
const sideFits = (pairs) => pairs.every(([a, b]) => wallsAgree(a, b)) && pairs.some(([a, b]) => linkTouches(a, b))
const fitsLeft = (left, g) => sideFits([0, 1, 2].map((i) => [left[i][2], g[i][0]]))
const fitsTop = (top, g) => sideFits([0, 1, 2].map((j) => [top[2][j], g[0][j]]))

const edgeLetters = (grid, side) => {
  if (side === 'left') return [0, 1, 2].map((i) => grid[i][0])
  if (side === 'right') return [0, 1, 2].map((i) => grid[i][2])
  if (side === 'top') return [...grid[0]]
  return [...grid[2]]
}

/** La muraille traverse la tuile et ne sort que par deux côtés opposés. L'autre paire reste sans w, pour coller à des rues. */
function wallAxis (grid) {
  const left = edgeLetters(grid, 'left')
  const right = edgeLetters(grid, 'right')
  const top = edgeLetters(grid, 'top')
  const bottom = edgeLetters(grid, 'bottom')
  const horizontal = left.join('') === right.join('') && left.includes('w') && !top.includes('w') && !bottom.includes('w')
  const vertical = top.join('') === bottom.join('') && top.includes('w') && !left.includes('w') && !right.includes('w')
  if (horizontal) return 'h'
  if (vertical) return 'v'
  return null
}
const validCells = (cells) => Array.isArray(cells) && cells.length === 3 && cells.every((row) => /^[sbw]{3}$/.test(row))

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

/** Bande de murailles d'un bord à l'autre : `cols` tuiles dans une rangée, ou `rows` tuiles dans une colonne. */
function seedWallSpan (candidates, { cols, rows }, random) {
  const total = cols * rows
  for (const axis of shuffle(['h', 'v'], random)) {
    const need = axis === 'h' ? cols : rows
    const pool = []
    const seen = new Set()
    for (const candidate of candidates) {
      if (seen.has(candidate.key)) continue
      if (!candidate.variants.some((variant) => wallAxis(variant.grid) === axis)) continue
      seen.add(candidate.key)
      pool.push(candidate)
    }
    if (pool.length < need) continue
    const lines = shuffle([...Array(axis === 'h' ? rows : cols).keys()], random)
    for (const line of lines) {
      const chosen = shuffle(pool, random).slice(0, need)
      const placed = Array(total).fill(null)
      const used = new Set()
      let ok = true
      for (let step = 0; step < need && ok; step++) {
        const index = axis === 'h' ? line * cols + step : step * cols + line
        const previous = axis === 'h' ? (step ? placed[index - 1] : null) : (step ? placed[index - cols] : null)
        const variant = shuffle(
          chosen[step].variants.filter((item) => wallAxis(item.grid) === axis),
          random
        ).find((item) => (
          axis === 'h'
            ? !previous || fitsLeft(previous.grid, item.grid)
            : !previous || fitsTop(previous.grid, item.grid)
        ))
        if (!variant) ok = false
        else {
          used.add(chosen[step].key)
          placed[index] = { path: chosen[step].path, rotation: variant.rotation, grid: variant.grid }
        }
      }
      if (ok) return { placed, used }
    }
  }
  return null
}

function searchLayout (candidates, { cols, rows }, random, preset) {
  const total = cols * rows
  const options = candidates.flatMap((c) => c.variants.map((v) => ({ c, v })))

  for (let attempt = 0; attempt < LAYOUT_ATTEMPTS; attempt++) {
    let budget = NODE_BUDGET
    const used = new Set(preset?.used || [])
    const placed = preset ? preset.placed.slice() : []

    const search = (index) => {
      if (index === total) return true
      if (placed[index]) {
        const left = index % cols ? placed[index - 1]?.grid : null
        const top = index >= cols ? placed[index - cols]?.grid : null
        if ((left && !fitsLeft(left, placed[index].grid)) || (top && !fitsTop(top, placed[index].grid))) return false
        return search(index + 1)
      }
      if (budget-- <= 0) return false
      const left = index % cols ? placed[index - 1]?.grid : null
      const top = index >= cols ? placed[index - cols]?.grid : null
      for (const { c, v } of shuffle(options, random)) {
        if (used.has(c.key)) continue
        if (preset && v.grid.some((row) => row.includes('w'))) continue
        if (left && !fitsLeft(left, v.grid)) continue
        if (top && !fitsTop(top, v.grid)) continue
        used.add(c.key)
        placed[index] = { path: c.path, rotation: v.rotation, grid: v.grid }
        if (search(index + 1)) return true
        used.delete(c.key)
        placed[index] = null
      }
      return false
    }

    if (search(0)) return placed.slice(0, total)
  }
  return null
}

export function solveLayout (candidates, { cols, rows }, random) {
  if (new Set(candidates.map((c) => c.key)).size < cols * rows) return null
  // Pas obligatoire. Si on en pose une, la bande va d'un bord à l'autre : la 3e tuile d'une rangée est aussi un mur.
  if (random() < 0.5) {
    const preset = seedWallSpan(candidates, { cols, rows }, random)
    if (preset) {
      const laid = searchLayout(candidates, { cols, rows }, random, preset)
      if (laid) return laid
    }
  }
  return searchLayout(candidates, { cols, rows }, random, null)
}

const NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1]]
const FACING = { '-1,0': 0, '0,1': 90, '1,0': 180, '0,-1': 270 }
const DOOR_ROTATION_OFFSET = 180
// Part de case depuis le centre de la rue vers le bâtiment. 0.5 pose le jeton sur la limite.
// 0.3 le rapproche du mur d'environ une épaisseur, sans revenir à cheval.
const DOOR_STREET_SHIFT = 0.3
const FAMILIES = catalog.families

const doorColorOf = (asset) => {
  const name = asset.path.split('/').pop().replace(/\.[^.]+$/, '')
  return name.match(/-(red|blue|green)$/i)?.[1].toLowerCase() || null
}

const doorsOfColor = (assets, color) => (assets || []).filter((asset) => doorColorOf(asset) === color)

/** Bord extérieur de la carte : à gauche ou à droite, le jeton est tourné de 90°. */
function edgeAnchor (slot) {
  const side = slot.edgeLeft || slot.edgeRight
  if (!slot.edge) return null
  return {
    left: slot.edgeLeft,
    right: slot.edgeRight,
    top: slot.edgeTop,
    bottom: slot.edgeBottom,
    rotation: side ? 90 : 0
  }
}

/** Position dans la case. `flush` colle le jeton au bord ; sinon il est centré. */
function anchorInCell (p, size, cellX, cellY, tileSize) {
  const tokenW = size ? size.width / tileSize : 0
  const tokenH = size ? size.height / tileSize : 0
  const centered = {
    x: size ? (cellX - tokenW) / 2 : 0,
    y: size ? (cellY - tokenH) / 2 : 0,
    rotation: p.rotation || 0
  }
  const flush = p.flush
  if (!flush || !size) return centered
  const rot = flush.rotation || 0
  if (rot % 180 === 0) {
    return {
      x: flush.left ? 0 : flush.right ? cellX - tokenW : centered.x,
      y: flush.top ? 0 : flush.bottom ? cellY - tokenH : centered.y,
      rotation: rot
    }
  }
  const visW = tokenH
  const visH = tokenW
  return {
    x: flush.left ? visW / 2 - tokenW / 2 : flush.right ? cellX - visW / 2 - tokenW / 2 : centered.x,
    y: flush.top ? visH / 2 - tokenH / 2 : flush.bottom ? cellY - visH / 2 - tokenH / 2 : centered.y,
    rotation: rot
  }
}

const familyOf = (path) => FAMILIES.byPack[path.split('/')[0]] || FAMILIES.default

export function dominantFamily (layout) {
  const count = {}
  for (const tile of layout) count[familyOf(tile.path)] = (count[familyOf(tile.path)] || 0) + 1
  const top = Math.max(...Object.values(count))
  const leaders = Object.keys(count).filter((family) => count[family] === top)
  return leaders.includes(FAMILIES.default) ? FAMILIES.default : leaders[0]
}

function assetsFor (role, tokenAssets, family) {
  const all = tokenAssets[role] || []
  for (const f of [family, FAMILIES.default]) {
    const pack = FAMILIES.rules[f]?.tokenPacks?.[role]
    const inPack = pack ? all.filter((asset) => asset.path.startsWith(`${pack}/`)) : []
    if (inPack.length) return inPack
  }
  return all
}

const buildSlots = (layout, { cols, rows }) =>
  layout.flatMap((tile, index) =>
    [0, 1, 2].flatMap((r) =>
      [0, 1, 2].map((c) => {
        const gridCol = (index % cols) * 3 + c
        const gridRow = Math.floor(index / cols) * 3 + r
        const kind = tile.grid[r][c]
        const edgeLeft = gridCol === 0
        const edgeRight = gridCol === cols * 3 - 1
        const edgeTop = gridRow === 0
        const edgeBottom = gridRow === rows * 3 - 1
        const onEdge = edgeLeft || edgeRight || edgeTop || edgeBottom
        return {
          tile: index,
          r,
          c,
          gridRow,
          gridCol,
          kind,
          building: kind === 'b',
          edge: onEdge,
          edgeLeft,
          edgeRight,
          edgeTop,
          edgeBottom,
          edgeStreet: kind === 's' && onEdge
        }
      })
    )
  )

/** Groupes de cases `b` contiguës dans une même tuile : un groupe = un bâtiment. */
function buildingsOf (slots, tileIndex) {
  const pending = new Map(
    slots.filter((s) => s.tile === tileIndex && s.building).map((s) => [`${s.gridRow},${s.gridCol}`, s])
  )
  const buildings = []
  while (pending.size) {
    const [key, start] = pending.entries().next().value
    pending.delete(key)
    const building = [start]
    const stack = [start]
    while (stack.length) {
      const cell = stack.pop()
      for (const [dr, dc] of NEIGHBORS) {
        const nextKey = `${cell.gridRow + dr},${cell.gridCol + dc}`
        const next = pending.get(nextKey)
        if (!next) continue
        pending.delete(nextKey)
        building.push(next)
        stack.push(next)
      }
    }
    buildings.push(building)
  }
  return buildings
}

/** Une porte rouge par bâtiment des tuiles dont la famille en veut, sur une rue collée (de préférence sur la même tuile). */
function placeDoors (layout, slots, free, assets, random) {
  const reds = doorsOfColor(assets, 'red')
  if (!reds.length) return []
  const byPosition = new Map(slots.map((s) => [`${s.gridRow},${s.gridCol}`, s]))
  const doors = []

  layout.forEach((tile, index) => {
    if (!FAMILIES.rules[familyOf(tile.path)]?.doors) return
    for (const building of buildingsOf(slots, index)) {
      const options = building
        .flatMap((cell) =>
          NEIGHBORS.map(([dr, dc]) => ({
            street: byPosition.get(`${cell.gridRow + dr},${cell.gridCol + dc}`),
            toward: [-dr, -dc]
          }))
        )
        .filter(({ street }) => street?.kind === 's' && free.includes(street))
      const sameTile = options.filter(({ street }) => street.tile === index)
      const pool = sameTile.length ? sameTile : options
      if (!pool.length) continue

      const { street, toward } = pick(pool, random)
      free.splice(free.indexOf(street), 1)
      const asset = pick(reds, random)
      doors.push({
        role: 'door',
        path: asset.path,
        category: asset.category,
        tile: street.tile,
        buildingTile: index,
        r: street.r,
        c: street.c,
        shift: toward,
        shiftScale: DOOR_STREET_SHIFT,
        rotation: (FACING[toward.join(',')] + DOOR_ROTATION_OFFSET) % 360
      })
    }
  })
  return doors
}

/** Au plus une porte bleue et une verte, seulement si la mission donne la clé de cette couleur. */
function paintKeyDoors (doors, entries, firstTileOf, assets, random) {
  const taken = new Set()
  const jobs = []
  for (const entry of entries) {
    if (entry.sameTileAs && firstTileOf[entry.sameTileAs] === undefined) continue
    const tile = entry.sameTileAs ? firstTileOf[entry.sameTileAs] : undefined
    for (const color of new Set(entry.keys || [])) {
      if (!jobs.some((job) => job.color === color)) jobs.push({ color, tile })
    }
  }
  for (const { color, tile } of shuffle(jobs, random)) {
    const pool = doorsOfColor(assets, color)
    const freeDoors = doors.filter((door) => !taken.has(door))
    const preferred = tile === undefined ? freeDoors : freeDoors.filter((door) => door.buildingTile === tile)
    if (!pool.length || !preferred.length) continue
    const door = pick(preferred, random)
    const asset = pick(pool, random)
    door.path = asset.path
    door.category = asset.category
    taken.add(door)
  }
}

export function placeTokens (mission, layout, format, tokenAssets, random, strict) {
  const requires = new Set(mission.requires)
  const slots = buildSlots(layout, format)
  // Les murailles ne portent ni jeton ni porte : on ne peut pas y monter partout.
  const free = shuffle(slots.filter((slot) => slot.kind !== 'w'), random)
  const family = dominantFamily(layout)
  const firstTileOf = {}
  const counts = {}
  const placements = []
  const doorEntries = mission.place.filter((entry) => entry.role === 'door')

  for (const entry of mission.place) {
    if (entry.role === 'door') continue
    const token = catalog.tokens[entry.role] || {}
    const assets = assetsFor(entry.role, tokenAssets, family)
    const wanted = assets.length ? Math.min(rollCount(entry.count, random), token.max ?? Infinity) : 0
    let allowed = layout.map((_, i) => i)
    if (entry.sameTileAs) allowed = firstTileOf[entry.sameTileAs] === undefined ? [] : [firstTileOf[entry.sameTileAs]]
    if (entry.otherTileThan && firstTileOf[entry.otherTileThan] !== undefined) {
      allowed = allowed.filter((i) => i !== firstTileOf[entry.otherTileThan])
    }

    const candidates = token.prefer
      ? [...free.filter((slot) => slot[token.prefer]), ...free.filter((slot) => !slot[token.prefer])]
      : [...free]
    const usedTiles = new Set()
    let got = 0
    for (const slot of candidates) {
      if (got >= wanted) break
      if (!allowed.includes(slot.tile)) continue
      if (token.slot && !slot[token.slot]) continue
      if (entry.onePerTile && usedTiles.has(slot.tile)) continue
      free.splice(free.indexOf(slot), 1)
      usedTiles.add(slot.tile)
      const asset = pick(assets, random)
      placements.push({
        role: entry.role,
        path: asset.path,
        category: asset.category,
        tile: slot.tile,
        r: slot.r,
        c: slot.c,
        flush: token.flush === 'mapEdge' ? edgeAnchor(slot) : null
      })
      if (firstTileOf[entry.role] === undefined) firstTileOf[entry.role] = slot.tile
      got++
    }

    counts[entry.role] = (counts[entry.role] || 0) + got
    if (got < wanted && (strict || (requires.has(entry.role) && !got))) return null
  }

  const doorAssets = assetsFor('door', tokenAssets, family)
  const doors = placeDoors(layout, slots, free, doorAssets, random)
  paintKeyDoors(doors, doorEntries, firstTileOf, doorAssets, random)
  const doorsOk = doorEntries.every(
    (entry) => !entry.sameTileAs || !strict || doors.some((door) => door.buildingTile === firstTileOf[entry.sameTileAs])
  )
  if (!doorsOk) return null
  placements.push(...doors)
  counts.door = doors.length

  const satisfied = (role) => (counts[role] > 0) || (role === 'start' && !tokenAssets[role]?.length)
  if (![...requires].every(satisfied)) return null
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
  if (!candidates.length) {
    const hasTiles = packs.some((pack) => pack.assets?.[TILE_CATEGORY]?.length)
    return hasTiles ? { reason: 'noCells' } : null
  }
  const tokenAssets = collectTokenAssets(packs)
  if (tokenAssets.spawn?.some((asset) => /spawn-red/i.test(asset.path))) {
    tokenAssets.spawn = tokenAssets.spawn.filter((asset) => /spawn-red/i.test(asset.path))
  }
  const missions = shuffle(
    catalog.missions.filter((m) => m.requires.every((role) => role === 'start' || tokenAssets[role]?.length)),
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
    const anchor = anchorInCell(p, size, cellX, cellY, tileSize)
    return {
      id: uid('obj', random),
      type: p.category,
      asset: p.path,
      x: round3(tiles[p.tile].x + p.c * cellX + anchor.x + (p.shift?.[1] || 0) * cellX * (p.shiftScale ?? 0.5)),
      y: round3(tiles[p.tile].y + p.r * cellY + anchor.y + (p.shift?.[0] || 0) * cellY * (p.shiftScale ?? 0.5)),
      rotation: anchor.rotation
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
  const fantasy = packs.filter((pack) => getPackGameTypeFromPack(pack) === THEME && isPackEnabled(pack.id))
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
