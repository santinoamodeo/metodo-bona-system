export type ImportExerciseRow = {
  name: string
  youtubeUrl: string
  category: string
  line: number
}

export type ImportParseResult = {
  rows: ImportExerciseRow[]
  errors: string[]
}

const NAME_KEYS = ['nombre', 'name', 'ejercicio', 'exercise']
const VIDEO_KEYS = ['youtube url', 'youtubeurl', 'youtube', 'video', 'video url', 'link', 'url']
const CATEGORY_KEYS = ['categoria', 'category', 'grupo']

function normalizeHeader(value: string) {
  return value
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
}

function detectDelimiter(headerLine: string) {
  const commas = (headerLine.match(/,/g) || []).length
  const semis = (headerLine.match(/;/g) || []).length
  const tabs = (headerLine.match(/\t/g) || []).length
  if (tabs > commas && tabs > semis) return '\t'
  if (semis > commas) return ';'
  return ','
}

function parseCsv(text: string) {
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
  const firstLine = source.split('\n').find((line) => line.trim()) || ''
  const delimiter = detectDelimiter(firstLine)
  const rows: string[][] = []
  let current = ''
  let row: string[] = []
  let quoted = false

  for (let i = 0; i < source.length; i += 1) {
    const char = source[i]
    const next = source[i + 1]
    if (quoted) {
      if (char === '"' && next === '"') {
        current += '"'
        i += 1
      } else if (char === '"') {
        quoted = false
      } else {
        current += char
      }
      continue
    }
    if (char === '"') {
      quoted = true
      continue
    }
    if (char === delimiter) {
      row.push(current)
      current = ''
      continue
    }
    if (char === '\n') {
      row.push(current)
      if (row.some((cell) => cell.trim())) rows.push(row)
      row = []
      current = ''
      continue
    }
    current += char
  }
  row.push(current)
  if (row.some((cell) => cell.trim())) rows.push(row)
  return rows
}

function columnIndex(headers: string[], keys: string[]) {
  return headers.findIndex((header) => keys.includes(header))
}

export function rowsFromTable(table: string[][]): ImportParseResult {
  const errors: string[] = []
  if (table.length === 0) return { rows: [], errors: ['El archivo está vacío'] }
  const headers = table[0].map(normalizeHeader)
  const nameIdx = columnIndex(headers, NAME_KEYS)
  const videoIdx = columnIndex(headers, VIDEO_KEYS)
  const categoryIdx = columnIndex(headers, CATEGORY_KEYS)
  if (nameIdx < 0) errors.push('Falta la columna "nombre"')
  if (videoIdx < 0) errors.push('Falta la columna "youtube_url"')
  if (errors.length) return { rows: [], errors }

  const rows: ImportExerciseRow[] = []
  table.slice(1).forEach((cells, index) => {
    const line = index + 2
    const name = (cells[nameIdx] || '').trim()
    const youtubeUrl = (cells[videoIdx] || '').trim()
    const category = categoryIdx >= 0 ? (cells[categoryIdx] || '').trim() : ''
    if (!name && !youtubeUrl && !category) return
    if (!name) {
      errors.push(`Fila ${line}: falta el nombre`)
      return
    }
    if (!youtubeUrl) {
      errors.push(`Fila ${line}: falta youtube_url`)
      return
    }
    rows.push({ name, youtubeUrl, category, line })
  })
  if (rows.length === 0 && errors.length === 0) errors.push('No hay ejercicios para importar')
  return { rows, errors }
}

export function parseExerciseCsv(text: string) {
  return rowsFromTable(parseCsv(text))
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

function columnFromRef(ref: string) {
  const letters = ref.replace(/[0-9]/g, '')
  let index = 0
  for (const char of letters) index = index * 26 + (char.charCodeAt(0) - 64)
  return index - 1
}

async function inflateRaw(data: Uint8Array) {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Este navegador no puede leer Excel. Guardá el archivo como CSV e importalo de nuevo.')
  }
  const copy = new Uint8Array(data.byteLength)
  copy.set(data)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function unzip(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)
  const files = new Map<string, Uint8Array>()
  let offset = 0
  while (offset + 30 <= bytes.length) {
    const signature = view.getUint32(offset, true)
    if (signature !== 0x04034b50) break
    const method = view.getUint16(offset + 8, true)
    const compressed = view.getUint32(offset + 18, true)
    const nameLen = view.getUint16(offset + 26, true)
    const extraLen = view.getUint16(offset + 28, true)
    const name = new TextDecoder().decode(bytes.slice(offset + 30, offset + 30 + nameLen))
    const start = offset + 30 + nameLen + extraLen
    const payload = bytes.slice(start, start + compressed)
    if (method === 0) files.set(name, payload)
    else if (method === 8) files.set(name, await inflateRaw(payload))
    offset = start + compressed
  }
  return files
}

function parseSharedStrings(xml: string) {
  const values: string[] = []
  const items = xml.match(/<si[\s\S]*?<\/si>/g) || []
  for (const item of items) {
    const texts = [...item.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((match) => decodeXml(match[1]))
    values.push(texts.join(''))
  }
  return values
}

function parseSheet(xml: string, shared: string[]) {
  const rows: string[][] = []
  const rowMatches = xml.match(/<row[\s\S]*?<\/row>/g) || []
  for (const rowXml of rowMatches) {
    const cells: string[] = []
    const cellMatches = rowXml.match(/<c[\s\S]*?(?:\/>|<\/c>)/g) || []
    for (const cellXml of cellMatches) {
      const ref = cellXml.match(/\sr="([A-Z]+[0-9]+)"/)?.[1]
      const type = cellXml.match(/\st="([^"]+)"/)?.[1]
      const value = cellXml.match(/<v[^>]*>([\s\S]*?)<\/v>/)?.[1] || ''
      const inline = cellXml.match(/<is[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>/)?.[1]
      const index = ref ? columnFromRef(ref) : cells.length
      while (cells.length < index) cells.push('')
      if (type === 's') cells[index] = shared[Number(value)] || ''
      else if (type === 'inlineStr') cells[index] = decodeXml(inline || '')
      else cells[index] = decodeXml(value)
    }
    if (cells.some((cell) => cell.trim())) rows.push(cells)
  }
  return rows
}

export async function parseExerciseWorkbook(buffer: ArrayBuffer) {
  const files = await unzip(buffer)
  const sheet = files.get('xl/worksheets/sheet1.xml')
  if (!sheet) return { rows: [], errors: ['No encontré la primera hoja del Excel'] }
  const sharedXml = files.get('xl/sharedStrings.xml')
  const shared = sharedXml ? parseSharedStrings(new TextDecoder().decode(sharedXml)) : []
  return rowsFromTable(parseSheet(new TextDecoder().decode(sheet), shared))
}

export async function parseExerciseFile(file: File) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || name.endsWith('.txt') || file.type.includes('csv') || file.type === 'text/plain') {
    return parseExerciseCsv(await file.text())
  }
  if (name.endsWith('.xlsx')) return parseExerciseWorkbook(await file.arrayBuffer())
  return { rows: [], errors: ['Usá un archivo .xlsx o .csv'] }
}
