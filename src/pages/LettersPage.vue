<script setup lang="ts">
import '@/assets/letter-workspace.css'
import { PhFlower, PhEnvelopeSimple, PhArrowLeft, PhX, PhArrowRight, PhMagnifyingGlass } from '@phosphor-icons/vue'

import { computed, ref, onMounted, watch } from 'vue'
import { supabase } from '@/supabaseClient'
import { useAdminStore } from '@/stores/admin'
import { useAuthStore } from '@/stores/auth'
import { LETTER_THEMES, normalizeTheme, getTheme, isOriginalTheme, type LetterThemeId } from '@/utils/letterThemes'

interface Letter {
  id: string
  order_id: string | null
  recipient: string
  sender: string
  message: string
  petal_messages: string[]
  // Client-side copies of backgrounds.petal_labels / petal_artworks for editing.
  petal_labels: string[]
  petal_artworks: number[]
  memories: string[]
  angle_photos: string[]
  backgrounds?: Record<string, unknown>
  music_url: string
  bouquet_image_url: string
  published: boolean
  template: string
  letter_theme?: LetterThemeId | null
  sympathy_mode?: 'support' | 'remembrance' | null
  market_code: 'PH' | 'CA'
  created_at: string
  orders?: { id: string; phone: string | null; customer_name: string | null } | null
}

interface LetterAnalyticsSummary {
  letter_id: string
  total_opens: number
  unique_viewers: number
  engaged_views: number
  completed_views: number
  memories_views: number
  bouquet_360_views: number
  music_plays: number
  replayed_views: number
  last_viewed_at: string | null
  screen_views: Record<string, number>
}

const letters = ref<Letter[]>([])
const search = ref('')
const statusFilter = ref('all')
const sourceFilter = ref('all')
const loadError = ref('')
const filteredLetters = computed(() => {
  const term = search.value.trim().toLowerCase()
  const phoneTerm = term.replace(/[^\d+]/g, '')
  return letters.value.filter(letter => {
    const statusMatches = statusFilter.value === 'all' || letter.published === (statusFilter.value === 'published')
    const sourceMatches = sourceFilter.value === 'all' || Boolean(letter.order_id) === (sourceFilter.value === 'order')
    const textMatches = !term || [letter.id, letter.order_id, letter.recipient, letter.sender, letter.message, letter.orders?.customer_name, letter.orders?.phone]
      .some(value => String(value || '').toLowerCase().includes(term))
      || (/^[+\d\s().-]+$/.test(term) && phoneTerm.length >= 3 && String(letter.orders?.phone || '').replace(/[^\d+]/g, '').includes(phoneTerm))
    return statusMatches && sourceMatches && textMatches
  })
})
const publishedCount = computed(() => letters.value.filter(letter => letter.published).length)
function clearFilters() { search.value = ''; statusFilter.value = 'all'; sourceFilter.value = 'all' }
const loading = ref(false)
const analyticsLoading = ref(false)
const analyticsError = ref('')
const analyticsByLetter = ref<Record<string, LetterAnalyticsSummary>>({})
const activeLetter = ref<Letter | null>(null)
const creatingLetter = ref(false)
const uploading = ref(false)
const uploadingMemories = ref(false)
const uploadingMusic = ref(false)
const uploadingBouquetImage = ref(false)
const publishing = ref(false)
const saving = ref(false)
const selectedTheme = computed(() => getTheme(activeLetter.value?.letter_theme, activeLetter.value?.sympathy_mode))
const removingAnglePhotos = ref(false)
const qrUrl = ref('')
const showQR = ref(false)
const QR_LOGO_SRC = '/images/qrlogo.png'
const PETAL_MESSAGE_LIMIT = 60
const PETAL_COUNT = 6
const PETAL_TITLE_LIMIT = 36
// Must match the checkout modal and the letter page artwork order.
const PETAL_ARTWORK_NAMES = ['Sun', 'Flower', 'Sparkles', 'Heart', 'Smile', 'Care']
const DEFAULT_PETAL_TITLES = ['Their smile', 'Their kindness', 'Your favorite memory', 'What you admire', 'How they make you feel', 'A wish for them']
const admin = useAdminStore()
const auth = useAuthStore()
const activeMarket = computed<'PH' | 'CA'>(() => admin.effectiveMarket)
const activeMarketLabel = computed(() => activeMarket.value === 'CA' ? 'Canada' : 'Philippines')
const LETTER_SCREEN_LABELS = [
  'Welcome',
  'Bloom',
  'Petals',
  'Letter',
  'Memories',
  'Gift',
  'Reminder',
  'Sender',
  'Keepsake',
  'Finish',
]

function toNumber(value: unknown) {
  const number = Number(value)
  return Number.isFinite(number) ? number : 0
}

function analyticsFor(letterId: string): LetterAnalyticsSummary | null {
  return analyticsByLetter.value[letterId] || null
}

function completionRate(summary: LetterAnalyticsSummary | null) {
  if (!summary?.total_opens) return 0
  return Math.min(100, Math.round((summary.completed_views / summary.total_opens) * 100))
}

function formatLastViewed(value: string | null | undefined) {
  if (!value) return 'Not viewed yet'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function screenViewCount(summary: LetterAnalyticsSummary | null, screen: number) {
  return summary?.screen_views?.[String(screen)] || 0
}

function screenBarWidth(summary: LetterAnalyticsSummary | null, screen: number) {
  if (!summary) return 0
  const highest = Math.max(1, ...Object.values(summary.screen_views || {}).map(toNumber))
  return Math.round((screenViewCount(summary, screen) / highest) * 100)
}

async function loadLetterAnalytics() {
  if (!auth.isOwner) {
    analyticsByLetter.value = {}
    analyticsError.value = ''
    analyticsLoading.value = false
    return
  }

  analyticsLoading.value = true
  analyticsError.value = ''

  const { data, error } = await supabase.rpc('get_letter_analytics_summary', {
    p_letter_id: null,
  })

  if (error) {
    console.error(error)
    analyticsError.value = 'Analytics are not ready. Apply the latest letter analytics migration in Supabase.'
    analyticsLoading.value = false
    return
  }

  analyticsByLetter.value = Object.fromEntries((data || []).map((row: any) => [
    row.letter_id,
    {
      ...row,
      total_opens: toNumber(row.total_opens),
      unique_viewers: toNumber(row.unique_viewers),
      engaged_views: toNumber(row.engaged_views),
      completed_views: toNumber(row.completed_views),
      memories_views: toNumber(row.memories_views),
      bouquet_360_views: toNumber(row.bouquet_360_views),
      music_plays: toNumber(row.music_plays),
      replayed_views: toNumber(row.replayed_views),
      screen_views: row.screen_views || {},
    },
  ]))
  analyticsLoading.value = false
}

function normalizePetalMessages(messages?: string[]) {
  const petals = Array.isArray(messages) ? [...messages] : []
  while (petals.length < PETAL_COUNT) petals.push('')
  return petals.slice(0, PETAL_COUNT).map(message => (message || '').slice(0, PETAL_MESSAGE_LIMIT))
}

function normalizePetalLabels(labels: unknown) {
  const list = Array.isArray(labels) ? labels : []
  return Array.from({ length: PETAL_COUNT }, (_, i) => String(list[i] ?? '').trim().slice(0, PETAL_TITLE_LIMIT))
}

function normalizePetalArtworks(artworks: unknown) {
  const list = Array.isArray(artworks) ? artworks : []
  return Array.from({ length: PETAL_COUNT }, (_, i) => {
    const value = Number(list[i])
    return Number.isInteger(value) && value >= 0 && value < PETAL_ARTWORK_NAMES.length ? value : i
  })
}

function normalizeLetter(letter: Letter): Letter {
  return {
    ...letter,
    petal_messages: normalizePetalMessages(letter.petal_messages),
    petal_labels: normalizePetalLabels(letter.backgrounds?.petal_labels),
    petal_artworks: normalizePetalArtworks(letter.backgrounds?.petal_artworks),
    memories: Array.isArray(letter.memories) ? [...letter.memories] : [],
    angle_photos: Array.isArray(letter.angle_photos) ? [...letter.angle_photos] : [],
    music_url: letter.music_url || '',
    bouquet_image_url: letter.bouquet_image_url || '',
    letter_theme: normalizeTheme(letter.letter_theme, letter.template),
    sympathy_mode: letter.sympathy_mode === 'remembrance' ? 'remembrance' : 'support',
  }
}

// ── Load Letters ───────────────────────────────────────────────────
async function loadLetters() {
  loading.value = true
  loadError.value = ''
  const market = activeMarket.value
  try {
    // Do not require a PostgREST foreign-key relationship to display letters.
    const { data, error } = await supabase
      .from('letters')
      .select('*')
      .eq('market_code', market)
      .is('letter_v2_qr_id', null)
      .order('created_at', { ascending: false })
    if (error) throw error
    if (market !== activeMarket.value) return
    letters.value = (data || []) as Letter[]

    if (letters.value.some(letter => letter.order_id)) {
      const { data: orders, error: orderError } = await supabase
        .from('orders')
        .select('id, phone, customer_name')
        .eq('market_code', market)
      if (market !== activeMarket.value) return
      if (orderError) {
        console.error(orderError)
        loadError.value = 'Letters loaded, but customer phone details are unavailable. You can still search by recipient, sender, message, letter ID or order ID.'
      } else {
        const ordersById = new Map((orders || []).map(order => [order.id, order]))
        letters.value = letters.value.map(letter => ({ ...letter, orders: ordersById.get(letter.order_id) || null }))
      }
    }
  } catch (error: any) {
    console.error(error)
    if (market === activeMarket.value) loadError.value = `Could not load letters: ${error?.message || 'Please refresh and try again.'}`
  } finally {
    loading.value = false
  }
  await loadLetterAnalytics()
}

// ── Open Letter ────────────────────────────────────────────────────
function openLetter(letter: Letter) {
  activeLetter.value = normalizeLetter(letter)
  qrUrl.value = ''
  showQR.value = false
}

async function createStandaloneLetter() {
  if (creatingLetter.value) return
  creatingLetter.value = true

  const { data, error } = await supabase
    .from('letters')
    .insert({
      order_id: null,
      market_code: activeMarket.value,
      recipient: 'Recipient Name',
      sender: 'Stack Petals',
      message: 'Write your custom letter message here.',
      petal_messages: normalizePetalMessages([]),
      memories: [],
      angle_photos: [],
      music_url: '',
      bouquet_image_url: '',
      published: false,
      template: 'default',
      letter_theme: 'romance',
      sympathy_mode: null,
    })
    .select('*')
    .single()

  creatingLetter.value = false

  if (error || !data) {
    console.error(error)
    alert(letterSaveError(error))
    return
  }

  await loadLetters()
  openLetter(data)
}

function limitPetalMessage(index: number) {
  if (!activeLetter.value) return
  activeLetter.value.petal_messages[index] = activeLetter.value.petal_messages[index].slice(0, PETAL_MESSAGE_LIMIT)
}

// ── Save Edits ─────────────────────────────────────────────────────
function letterSaveError(error: { code?: string; message?: string } | null) {
  if (error?.code === 'PGRST204' || /letter_theme|sympathy_mode/.test(error?.message || '')) {
    return 'Letter themes are not configured in the database yet. Apply the letter event themes migration from the storefront repo, then try again.'
  }
  return 'Could not save this letter. Your edits are still here; please try again.'
}

function letterEdits(letter: Letter) {
  return {
    recipient: letter.recipient,
    sender: letter.sender,
    message: letter.message,
    petal_messages: normalizePetalMessages(letter.petal_messages),
    // Keep every other backgrounds key (bouquet choice, surprise, etc.).
    backgrounds: {
      ...(letter.backgrounds || {}),
      // Same rule as checkout: a title equal to the default is stored blank,
      // so the letter page shows the theme's own title for that petal.
      petal_labels: normalizePetalLabels(letter.petal_labels)
        .map((title, i) => title === DEFAULT_PETAL_TITLES[i] ? '' : title),
      petal_artworks: normalizePetalArtworks(letter.petal_artworks),
    },
    memories: letter.memories,
    angle_photos: letter.angle_photos,
    music_url: letter.music_url || '',
    bouquet_image_url: letter.bouquet_image_url || '',
    letter_theme: normalizeTheme(letter.letter_theme),
    sympathy_mode: letter.letter_theme === 'sympathy'
      ? (letter.sympathy_mode === 'remembrance' ? 'remembrance' : 'support') : null,
  }
}

async function saveLetter() {
  if (!activeLetter.value || saving.value || publishing.value) return
  saving.value = true
  try {
    const { error } = await supabase.from('letters')
      .update(letterEdits(activeLetter.value)).eq('id', activeLetter.value.id)
    if (error) { alert(letterSaveError(error)); return }
    alert('Saved!')
    await loadLetters()
  } catch {
    alert(letterSaveError(null))
  } finally {
    saving.value = false
  }
}

// ── Upload Angle Photos ────────────────────────────────────────────
async function compressAnglePhoto(file: File, maxSize = 900, quality = 0.78) {
  if (!file.type.startsWith('image/')) return file

  const image = new Image()
  const objectUrl = URL.createObjectURL(file)

  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = reject
      image.src = objectUrl
    })

    const scale = Math.min(1, maxSize / Math.max(image.width, image.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.width * scale))
    canvas.height = Math.max(1, Math.round(image.height * scale))

    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/webp', quality))
    if (!blob) return file

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'angle'
    return new File([blob], `${baseName}.webp`, { type: 'image/webp' })
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
async function uploadAnglePhotos(e: Event) {
  if (!activeLetter.value) return
  const files = (e.target as HTMLInputElement).files
  if (!files || files.length === 0) return

  uploading.value = true
  const uploaded: string[] = [...activeLetter.value.angle_photos]

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    if (!file.type.startsWith('image/')) continue

    const optimized = await compressAnglePhoto(file)
    const fileName = `${activeLetter.value.id}/angle-${Date.now()}-${i}.webp`
    const { data, error } = await supabase.storage
      .from('letter-photos')
      .upload(fileName, optimized, {
        upsert: true,
        cacheControl: '31536000',
        contentType: optimized.type || 'image/webp',
      })
    if (error) { console.error(error); continue }
    const { data: urlData } = supabase.storage
      .from('letter-photos')
      .getPublicUrl(data.path)
    uploaded.push(urlData.publicUrl)
  }

  const { error } = await supabase
    .from('letters')
    .update({ angle_photos: uploaded })
    .eq('id', activeLetter.value.id)

  if (!error) {
    activeLetter.value.angle_photos = uploaded
    loadLetters()
  }

  uploading.value = false
}

// ── Remove Angle Photo ─────────────────────────────────────────────
async function removeAnglePhoto(index: number) {
  if (!activeLetter.value) return
  activeLetter.value.angle_photos.splice(index, 1)
  await supabase
    .from('letters')
    .update({ angle_photos: activeLetter.value.angle_photos })
    .eq('id', activeLetter.value.id)
  loadLetters()
}

async function removeAllAnglePhotos() {
  if (!activeLetter.value || activeLetter.value.angle_photos.length === 0) return
  const confirmed = window.confirm('Remove all 360 bouquet photos from this letter?')
  if (!confirmed) return

  removingAnglePhotos.value = true

  const { error } = await supabase
    .from('letters')
    .update({ angle_photos: [] })
    .eq('id', activeLetter.value.id)

  if (error) {
    alert('Failed to remove 360 photos')
    removingAnglePhotos.value = false
    return
  }

  activeLetter.value.angle_photos = []
  removingAnglePhotos.value = false
  loadLetters()
}

// ── Memory Photos ──────────────────────────────────────────────────
async function uploadMemoryPhotos(e: Event) {
  if (!activeLetter.value) return
  const input = e.target as HTMLInputElement
  const files = input.files
  if (!files || files.length === 0) return

  uploadingMemories.value = true
  const uploaded: string[] = [...activeLetter.value.memories]

  for (let i = 0; i < files.length; i++) {
    const file = files[i]
    const extension = file.name.split('.').pop() || 'jpg'
    const fileName = `${activeLetter.value.id}/memory-${Date.now()}-${i}.${extension}`
    const { data, error } = await supabase.storage
      .from('letter-photos')
      .upload(fileName, file, { upsert: true })
    if (error) {
      console.error(error)
      continue
    }
    const { data: urlData } = supabase.storage
      .from('letter-photos')
      .getPublicUrl(data.path)
    uploaded.push(urlData.publicUrl)
  }

  const { error } = await supabase
    .from('letters')
    .update({ memories: uploaded })
    .eq('id', activeLetter.value.id)

  if (error) {
    alert('Failed to upload memory photos')
  } else {
    activeLetter.value.memories = uploaded
    loadLetters()
  }

  input.value = ''
  uploadingMemories.value = false
}

async function removeMemoryPhoto(index: number) {
  if (!activeLetter.value) return
  activeLetter.value.memories.splice(index, 1)
  const { error } = await supabase
    .from('letters')
    .update({ memories: activeLetter.value.memories })
    .eq('id', activeLetter.value.id)

  if (error) alert('Failed to remove memory photo')
  loadLetters()
}

async function removeAllMemoryPhotos() {
  if (!activeLetter.value || activeLetter.value.memories.length === 0) return
  const confirmed = window.confirm('Remove all memory photos from this letter?')
  if (!confirmed) return

  const { error } = await supabase
    .from('letters')
    .update({ memories: [] })
    .eq('id', activeLetter.value.id)

  if (error) {
    alert('Failed to remove memory photos')
    return
  }

  activeLetter.value.memories = []
  loadLetters()
}

// ── Background Music ────────────────────────────────────────────────
async function uploadLetterMusic(e: Event) {
  if (!activeLetter.value) return
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  uploadingMusic.value = true
  const extension = file.name.split('.').pop() || 'mp3'
  const fileName = `${activeLetter.value.id}/music-${Date.now()}.${extension}`
  const { data, error } = await supabase.storage
    .from('letter-music')
    .upload(fileName, file, { upsert: true })

  if (error) {
    console.error(error)
    alert('Failed to upload music')
    uploadingMusic.value = false
    input.value = ''
    return
  }

  const { data: urlData } = supabase.storage
    .from('letter-music')
    .getPublicUrl(data.path)

  const { error: updateError } = await supabase
    .from('letters')
    .update({ music_url: urlData.publicUrl })
    .eq('id', activeLetter.value.id)

  if (updateError) {
    alert('Music uploaded, but failed to attach to letter')
  } else {
    activeLetter.value.music_url = urlData.publicUrl
    loadLetters()
  }

  input.value = ''
  uploadingMusic.value = false
}

async function removeLetterMusic() {
  if (!activeLetter.value || !activeLetter.value.music_url) return
  const confirmed = window.confirm('Remove custom background music from this letter?')
  if (!confirmed) return

  const { error } = await supabase
    .from('letters')
    .update({ music_url: '' })
    .eq('id', activeLetter.value.id)

  if (error) {
    alert('Failed to remove music')
    return
  }

  activeLetter.value.music_url = ''
  loadLetters()
}

// ── Page 6 Bouquet Image ────────────────────────────────────────────
async function uploadBouquetImage(e: Event) {
  if (!activeLetter.value) return
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return

  uploadingBouquetImage.value = true
  const extension = file.name.split('.').pop() || 'jpg'
  const fileName = `${activeLetter.value.id}/bouquet-${Date.now()}.${extension}`
  const { data, error } = await supabase.storage
    .from('letter-bouquets')
    .upload(fileName, file, { upsert: true })

  if (error) {
    console.error(error)
    alert('Failed to upload bouquet image')
    uploadingBouquetImage.value = false
    input.value = ''
    return
  }

  const { data: urlData } = supabase.storage
    .from('letter-bouquets')
    .getPublicUrl(data.path)

  const { error: updateError } = await supabase
    .from('letters')
    .update({ bouquet_image_url: urlData.publicUrl })
    .eq('id', activeLetter.value.id)

  if (updateError) {
    alert('Bouquet image uploaded, but failed to attach to letter')
  } else {
    activeLetter.value.bouquet_image_url = urlData.publicUrl
    loadLetters()
  }

  input.value = ''
  uploadingBouquetImage.value = false
}

async function removeBouquetImage() {
  if (!activeLetter.value || !activeLetter.value.bouquet_image_url) return
  const confirmed = window.confirm('Remove custom page 6 bouquet image from this letter?')
  if (!confirmed) return

  const { error } = await supabase
    .from('letters')
    .update({ bouquet_image_url: '' })
    .eq('id', activeLetter.value.id)

  if (error) {
    alert('Failed to remove bouquet image')
    return
  }

  activeLetter.value.bouquet_image_url = ''
  loadLetters()
}

// ── Publish & Generate QR ──────────────────────────────────────────
async function publishLetter() {
  if (!activeLetter.value || publishing.value || saving.value) return
  publishing.value = true
  try {
    // Save the chosen design and content in the same update that publishes it.
    const { error } = await supabase.from('letters')
      .update({ ...letterEdits(activeLetter.value), published: true })
      .eq('id', activeLetter.value.id)
    if (error) { alert(letterSaveError(error)); return }
    activeLetter.value.published = true
    showQRCode()
    await loadLetters()
  } catch {
    alert(letterSaveError(null))
  } finally {
    publishing.value = false
  }
}

function getLetterUrl(letterId: string) {
  return `https://stackoverpetals.shop/letter/${letterId}`
}

function getStyledQrUrl(letterId: string) {
  const params = new URLSearchParams({
    size: '720x720',
    data: getLetterUrl(letterId),
    color: '7A4A64',
    bgcolor: 'FFF7F8',
    qzone: '2',
    ecc: 'H',
    format: 'png',
  })
  return `https://api.qrserver.com/v1/create-qr-code/?${params.toString()}`
}

function showQRCode() {
  if (!activeLetter.value) return
  qrUrl.value = getStyledQrUrl(activeLetter.value.id)
  showQR.value = true
}

function loadCanvasImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = reject
    img.src = src
  })
}

function drawRoundRect(ctx: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
}

function drawQrDecorations(ctx: CanvasRenderingContext2D) {
  ctx.strokeStyle = '#F0B7C1'
  ctx.fillStyle = '#F0B7C1'
  ctx.lineWidth = 8
  ctx.globalAlpha = 0.9
  drawRoundRect(ctx, 52, 52, 1096, 1096, 88)
  ctx.stroke()
  ctx.lineWidth = 3
  drawRoundRect(ctx, 70, 70, 1060, 1060, 72)
  ctx.stroke()

  ctx.globalAlpha = 0.75
  ;[
    [126, 142, 18], [104, 182, 10], [1084, 1018, 18], [1046, 1068, 6], [112, 510, 8],
  ].forEach(([x, y, size]) => {
    ctx.beginPath()
    ctx.moveTo(x, y - size)
    ctx.lineTo(x + size * 0.3, y - size * 0.3)
    ctx.lineTo(x + size, y)
    ctx.lineTo(x + size * 0.3, y + size * 0.3)
    ctx.lineTo(x, y + size)
    ctx.lineTo(x - size * 0.3, y + size * 0.3)
    ctx.lineTo(x - size, y)
    ctx.lineTo(x - size * 0.3, y - size * 0.3)
    ctx.closePath()
    ctx.fill()
  })
  ctx.globalAlpha = 1
}

async function downloadStyledQR() {
  if (!activeLetter.value || !qrUrl.value) return

  try {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 1200
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const qrImage = await loadCanvasImage(qrUrl.value)
    const logoImage = await loadCanvasImage(QR_LOGO_SRC)

    const bg = ctx.createRadialGradient(600, 560, 80, 600, 600, 760)
    bg.addColorStop(0, '#FFF9F9')
    bg.addColorStop(1, '#FFF0F2')
    ctx.fillStyle = bg
    ctx.fillRect(0, 0, 1200, 1200)
    drawQrDecorations(ctx)

    ctx.drawImage(qrImage, 170, 170, 860, 860)

    ctx.save()
    ctx.beginPath()
    ctx.arc(600, 600, 112, 0, Math.PI * 2)
    ctx.fillStyle = '#FFF0F2'
    ctx.shadowColor = 'rgba(122, 74, 100, 0.18)'
    ctx.shadowBlur = 18
    ctx.fill()
    ctx.clip()
    ctx.shadowBlur = 0
    ctx.drawImage(logoImage, 488, 488, 224, 224)
    ctx.restore()

    ctx.beginPath()
    ctx.arc(600, 600, 112, 0, Math.PI * 2)
    ctx.lineWidth = 10
    ctx.strokeStyle = '#FFF7F8'
    ctx.stroke()

    const link = document.createElement('a')
    link.href = canvas.toDataURL('image/png')
    link.download = `stack-petals-letter-${activeLetter.value.id}-qr.png`
    link.click()
  } catch (error) {
    console.error('Failed to download styled QR:', error)
    window.open(qrUrl.value, '_blank', 'noopener,noreferrer')
  }
}
// ── Unpublish ──────────────────────────────────────────────────────
async function unpublishLetter() {
  if (!activeLetter.value) return
  await supabase.from('letters').update({ published: false }).eq('id', activeLetter.value.id)
  activeLetter.value.published = false
  showQR.value = false
  loadLetters()
}

onMounted(() => loadLetters())

watch(activeMarket, () => {
  activeLetter.value = null
  loadLetters()
})
</script>

<template>
  <div class="letters-page letter-workspace">

    <!-- List View -->
    <div v-if="!activeLetter">
      <div class="letters-header">
        <div>
          <p class="workspace-eyebrow">Letter studio · {{ activeMarketLabel }}</p>
          <h2>{{ activeMarketLabel }} Letters</h2>
          <span class="letters-count">Manage order letters and standalone keepsakes, all in one place.</span>
        </div>
        <button class="btn-save letters-create-btn" type="button" :disabled="creatingLetter" @click="createStandaloneLetter">
          {{ creatingLetter ? 'Creating...' : '+ New Letter' }}
        </button>
      </div>

      <div class="workspace-stats"><div><span>All letters</span><strong>{{ letters.length }}</strong><small>Your letter collection</small></div><div><span>Published</span><strong>{{ publishedCount }}</strong><small>Ready to be opened</small></div><div><span>Drafts</span><strong>{{ letters.length - publishedCount }}</strong><small>Waiting for a final touch</small></div></div>
      <div class="workspace-toolbar">
        <label class="workspace-search"><PhMagnifyingGlass :size="19" aria-hidden="true" /><input v-model="search" type="search" aria-label="Search letters" placeholder="Recipient, sender, letter ID, order number or phone…" /></label>
        <select v-model="statusFilter" aria-label="Filter letter status"><option value="all">All statuses</option><option value="published">Published</option><option value="draft">Drafts</option></select>
        <select v-model="sourceFilter" aria-label="Filter letter source"><option value="all">All sources</option><option value="order">Order letters</option><option value="standalone">Standalone</option></select>
        <button class="workspace-secondary" :disabled="loading" @click="loadLetters">Refresh</button>
      </div>
      <div class="workspace-results"><span>{{ filteredLetters.length }} of {{ letters.length }} letters</span><button v-if="search || statusFilter !== 'all' || sourceFilter !== 'all'" @click="clearFilters">Clear filters</button></div>
      <p v-if="loadError" class="workspace-error" role="alert">{{ loadError }}</p>

      <div v-if="loading" class="loading">Loading letters...</div>

      <div v-else-if="filteredLetters.length === 0" class="empty-state">
        <div class="emoji"><PhEnvelopeSimple class="ui-icon" aria-hidden="true" :size="'1em'" /></div>
        <h3>{{ letters.length ? 'No matching letters' : 'Your letter collection starts here' }}</h3><p>{{ letters.length ? 'Try another recipient, phone number, or letter ID—or clear your filters.' : 'Create a standalone letter, or wait for a customer’s order letter.' }}</p>
      </div>

      <div v-else class="letters-list">
        <div
          v-for="letter in filteredLetters"
          :key="letter.id"
          class="letter-card"
          role="button" tabindex="0" :aria-label="`Edit letter for ${letter.recipient || 'unnamed recipient'}`"
          @keydown.enter="openLetter(letter)" @keydown.space.prevent="openLetter(letter)"
          @click="openLetter(letter)"
        >
          <div class="letter-card-left">
            <div class="letter-avatar">{{ letter.recipient?.charAt(0) || '?' }}</div>
            <div>
              <p class="letter-recipient">To: <strong>{{ letter.recipient }}</strong></p>
              <p class="letter-sender">From: <strong>{{ letter.sender }}</strong></p>
              <p class="letter-order" v-if="letter.order_id">Order: <code>{{ letter.order_id.slice(0, 8) }}...</code></p>
              <p class="letter-order" v-else>Standalone letter</p>
              <p class="letter-order">Letter: <code>{{ letter.id.slice(0, 8) }}</code><template v-if="letter.orders?.phone"> · {{ letter.orders.phone }}</template></p>
              <p class="letter-order">Store: {{ letter.market_code === 'CA' ? 'Canada' : 'Philippines' }}</p>
              <p class="letter-order">Theme: {{ getTheme(normalizeTheme(letter.letter_theme, letter.template), letter.sympathy_mode).name }}</p>
              <p class="letter-preview">{{ letter.message?.slice(0, 60) }}...</p>
            </div>
          </div>
          <div class="letter-card-right">
            <span :class="letter.published ? 'badge-published' : 'badge-draft'">
              {{ letter.published ? 'Published' : 'Draft' }}
            </span>
            <p class="letter-photos">{{ letter.angle_photos?.length || 0 }} photos</p>
            <template v-if="auth.isOwner">
              <p v-if="analyticsFor(letter.id)" class="letter-view-summary">
                {{ analyticsFor(letter.id)?.total_opens }} opens
                <span aria-hidden="true">&middot;</span>
                {{ analyticsFor(letter.id)?.unique_viewers }} viewers
              </p>
              <p v-else-if="!analyticsLoading && !analyticsError" class="letter-view-summary">No views yet</p>
            </template>
          </div>
        </div>
      </div>
    </div>

    <!-- Detail View -->
    <div v-else class="letter-detail">
      <button class="back-btn" @click="activeLetter = null"><PhArrowLeft class="ui-icon" aria-hidden="true" :size="'1em'" /> Back to Letters</button>

      <div class="detail-header">
        <div>
          <h2>Letter for {{ activeLetter.recipient }}</h2>
          <p class="detail-order-id">
            From: <strong>{{ activeLetter.sender }}</strong>
            &nbsp;·&nbsp;
            <template v-if="activeLetter.order_id">
              Order: <code>{{ activeLetter.order_id }}</code>
            </template>
            <template v-else>
              Standalone admin letter
            </template>
          </p>
        </div>
        <span :class="activeLetter.published ? 'badge-published' : 'badge-draft'">
          {{ activeLetter.published ? 'Published' : 'Draft' }}
        </span>
      </div>

      <div v-if="auth.isOwner" class="detail-section letter-analytics-section">
        <div class="letter-analytics-heading">
          <div>
            <h3>Letter Analytics</h3>
            <p>Meaningful visits and interactions from this published letter.</p>
          </div>
          <button class="refresh-btn" type="button" :disabled="analyticsLoading" @click="loadLetterAnalytics">
            {{ analyticsLoading ? 'Refreshing...' : 'Refresh' }}
          </button>
        </div>

        <p v-if="analyticsError" class="letter-analytics-error">{{ analyticsError }}</p>

        <template v-else>
          <div class="letter-analytics-metrics">
            <div class="letter-analytics-metric">
              <span>Opens</span>
              <strong>{{ analyticsFor(activeLetter.id)?.total_opens || 0 }}</strong>
            </div>
            <div class="letter-analytics-metric">
              <span>Unique viewers</span>
              <strong>{{ analyticsFor(activeLetter.id)?.unique_viewers || 0 }}</strong>
            </div>
            <div class="letter-analytics-metric">
              <span>Completed visits</span>
              <strong>{{ analyticsFor(activeLetter.id)?.completed_views || 0 }}</strong>
            </div>
            <div class="letter-analytics-metric">
              <span>Completion rate</span>
              <strong>{{ completionRate(analyticsFor(activeLetter.id)) }}%</strong>
            </div>
          </div>

          <div class="letter-analytics-meta">
            <span>Last viewed</span>
            <strong>{{ formatLastViewed(analyticsFor(activeLetter.id)?.last_viewed_at) }}</strong>
          </div>

          <div class="letter-feature-metrics" aria-label="Feature engagement">
            <span>Memories <strong>{{ analyticsFor(activeLetter.id)?.memories_views || 0 }}</strong></span>
            <span>360 view <strong>{{ analyticsFor(activeLetter.id)?.bouquet_360_views || 0 }}</strong></span>
            <span>Music plays <strong>{{ analyticsFor(activeLetter.id)?.music_plays || 0 }}</strong></span>
            <span>Replays <strong>{{ analyticsFor(activeLetter.id)?.replayed_views || 0 }}</strong></span>
          </div>

          <p v-if="!isOriginalTheme(activeLetter.letter_theme)" class="theme-analytics-note">This theme skips empty chapters. Feature totals above apply across all themes.</p>
          <div v-else class="letter-screen-journey">
            <div class="letter-screen-journey-title">
              <h4>Page Journey</h4>
              <span>Views per page</span>
            </div>
            <div
              v-for="(label, index) in LETTER_SCREEN_LABELS"
              :key="label"
              class="letter-screen-row"
            >
              <span class="letter-screen-label">{{ index + 1 }}. {{ label }}</span>
              <span class="letter-screen-track">
                <span
                  class="letter-screen-fill"
                  :style="{ width: `${screenBarWidth(analyticsFor(activeLetter.id), index + 1)}%` }"
                ></span>
              </span>
              <strong>{{ screenViewCount(analyticsFor(activeLetter.id), index + 1) }}</strong>
            </div>
          </div>
        </template>
      </div>

      <!-- Edit Fields -->
      <section class="detail-section admin-letter-theme">
        <h3>Letter Theme</h3>
        <p class="theme-help">Choose the design the recipient will see when they open this letter.</p>
        <fieldset class="theme-choices" :disabled="saving || publishing">
          <legend class="theme-legend">Occasion</legend>
          <label v-for="theme in LETTER_THEMES" :key="theme.id" class="theme-choice" :style="{ '--theme-ink': theme.ink, '--theme-paper': theme.paper }">
            <input v-model="activeLetter.letter_theme" type="radio" name="admin-letter-theme" :value="theme.id" />
            <span><strong>{{ theme.name }}</strong><small>{{ theme.description }}</small></span>
          </label>
        </fieldset>
        <fieldset v-if="activeLetter.letter_theme === 'sympathy'" class="sympathy-choices" :disabled="saving || publishing">
          <legend>Sympathy wording</legend>
          <label><input v-model="activeLetter.sympathy_mode" type="radio" name="admin-sympathy-mode" value="support" /> Comfort and support</label>
          <label><input v-model="activeLetter.sympathy_mode" type="radio" name="admin-sympathy-mode" value="remembrance" /> In remembrance</label>
        </fieldset>
        <div class="theme-design-sample" :style="{ color: selectedTheme.ink, backgroundColor: selectedTheme.paper }" aria-live="polite">
          <small>{{ selectedTheme.name }} · Design sample</small>
          <h4>{{ selectedTheme.headline }}</h4>
          <p>{{ selectedTheme.notes }}</p>
        </div>
        <p class="theme-help">{{ activeLetter.published ? 'Save Changes updates the published letter at its existing link.' : 'Save Changes keeps this as a draft. Publish saves the selected theme and makes the letter available.' }}</p>
        <p v-if="activeLetter.letter_theme === 'sympathy'" class="theme-help">Music plays only when the recipient chooses. No celebration effects.</p>
      </section>
      <div class="detail-section">
        <h3>Letter Content</h3>
        <div class="detail-field">
          <label>To (Recipient)</label>
          <input v-model="activeLetter.recipient" type="text" />
        </div>
        <div class="detail-field">
          <label>From (Sender)</label>
          <input v-model="activeLetter.sender" type="text" />
        </div>
        <div class="detail-field">
          <label>Main Message</label>
          <textarea v-model="activeLetter.message" rows="5"></textarea>
        </div>
        <div class="detail-field">
          <label>{{ selectedTheme.notes }}</label>
          <!-- Classic (original) shows only the messages: no titles, no artwork. -->
          <div v-if="isOriginalTheme(activeLetter.letter_theme)" class="petals-edit">
            <div v-for="(_, i) in activeLetter.petal_messages" :key="i" class="petal-edit-row">
              <span class="petal-num">{{ i + 1 }}</span>
              <input
                v-model="activeLetter.petal_messages[i]"
                :placeholder="`Petal ${i + 1}...`"
                :maxlength="PETAL_MESSAGE_LIMIT"
                :aria-label="`Petal ${i + 1} message`"
                @input="limitPetalMessage(i)"
              />
            </div>
          </div>
          <div v-else class="petals-edit petals-edit--cards">
            <div v-for="(_, i) in activeLetter.petal_messages" :key="i" class="petal-edit-card">
              <div class="petal-edit-card__head">
                <span class="petal-num">{{ i + 1 }}</span>
                <input
                  v-model="activeLetter.petal_labels[i]"
                  class="petal-title-input"
                  type="text"
                  :maxlength="PETAL_TITLE_LIMIT"
                  :placeholder="DEFAULT_PETAL_TITLES[i]"
                  :aria-label="`Petal ${i + 1} title`"
                />
              </div>
              <div class="petal-svg-options" role="radiogroup" :aria-label="`Petal ${i + 1} artwork`">
                <button
                  v-for="(name, iconIndex) in PETAL_ARTWORK_NAMES"
                  :key="name"
                  type="button"
                  role="radio"
                  class="petal-svg-option"
                  :class="{ active: activeLetter.petal_artworks[i] === iconIndex }"
                  :aria-checked="activeLetter.petal_artworks[i] === iconIndex"
                  :aria-label="`Use ${name} artwork`"
                  :title="name"
                  @click="activeLetter.petal_artworks[i] = iconIndex"
                >
                  <svg viewBox="0 0 100 100" aria-hidden="true">
                    <template v-if="iconIndex === 0">
                      <circle cx="50" cy="50" r="16" fill="none"/><path d="M50 7v22M50 71v22M7 50h22m42 0h22M20 20l16 16m28 28 16 16M80 20 64 36M36 64 20 80"/>
                    </template>
                    <template v-else-if="iconIndex === 1"><path d="M50 88V48m0 12C29 59 19 45 21 29c17 0 27 10 29 31Zm0-13c20 0 30-11 29-26-17 0-27 10-29 26Z"/><path d="M50 48c-8-15-4-26 0-34 7 11 8 22 0 34Z"/></template>
                    <template v-else-if="iconIndex === 2"><path d="M50 8v28M50 64v28M8 50h28M64 50h28M20 20l20 20m20 20 20 20M80 20 60 40M40 60 20 80"/><path d="M50 31c2 15 9 22 24 24-15 2-22 9-24 24-2-15-9-22-24-24 15-2 22-9 24-24Z"/></template>
                    <template v-else-if="iconIndex === 3"><path d="M50 82C25 64 14 50 14 35c0-22 26-29 36-10 10-19 36-12 36 10 0 15-11 29-36 47Z"/></template>
                    <template v-else-if="iconIndex === 4"><circle cx="50" cy="50" r="25" fill="none"/><path d="M39 46h1m20 0h1M40 61q10 9 20 0M24 25l-8-8m60 8 8-8M24 75l-8 8m60-8 8 8"/></template>
                    <template v-else><path d="M14 55c10-14 20-15 36-3 16-12 26-11 36 3L65 78H35L14 55Z"/><path d="M50 52 38 66m12-14 12 14M18 28l6 5m58-5-6 5"/></template>
                  </svg>
                  <small>{{ name }}</small>
                </button>
              </div>
              <div class="petal-edit-row">
                <input
                  v-model="activeLetter.petal_messages[i]"
                  :placeholder="`Petal ${i + 1} message...`"
                  :maxlength="PETAL_MESSAGE_LIMIT"
                  :aria-label="`Petal ${i + 1} message`"
                  @input="limitPetalMessage(i)"
                />
                <span class="petal-char-count">{{ activeLetter.petal_messages[i].length }}/{{ PETAL_MESSAGE_LIMIT }}</span>
              </div>
            </div>
          </div>
        </div>
        <button class="btn-save" :disabled="saving || publishing" @click="saveLetter">{{ saving ? 'Saving...' : 'Save Changes' }}</button>
      </div>

      <!-- Memory Photos -->
      <div class="detail-section">
        <div class="section-title-row">
          <h3>Memory Photos</h3>
          <span class="photo-count">{{ activeLetter.memories?.length || 0 }} photos</span>
          <button
            v-if="activeLetter.memories?.length > 0"
            class="clear-angle-btn"
            type="button"
            @click="removeAllMemoryPhotos"
          >
            Remove All
          </button>
        </div>
        <p class="section-hint">Customize the customer memories shown on the letter page. You can add, remove, or replace photos here.</p>

        <div v-if="activeLetter.memories?.length > 0" class="memory-preview-grid">
          <div
            v-for="(mem, i) in activeLetter.memories"
            :key="i"
            class="memory-admin-item"
          >
            <img
              :src="mem"
              :alt="`Memory ${i + 1}`"
              class="memory-thumb"
            />
            <button aria-label="Remove photo" class="remove-angle" @click="removeMemoryPhoto(i)"><PhX class="ui-icon" aria-hidden="true" :size="'1em'" /></button>
          </div>
        </div>

        <div class="upload-angle-zone" @click="($refs.memoryInput as HTMLInputElement).click()">
          <input
            ref="memoryInput"
            type="file"
            accept="image/*"
            multiple
            style="display:none"
            @change="uploadMemoryPhotos"
          />
          <span v-if="uploadingMemories">Uploading...</span>
          <span v-else>+ Upload Memory Photos</span>
        </div>
      </div>

      <!-- Background Music -->
      <div class="detail-section">
        <div class="section-title-row">
          <h3>Background Music</h3>
          <span class="photo-count">{{ activeLetter.music_url ? 'Custom' : 'Default' }}</span>
          <button
            v-if="activeLetter.music_url"
            class="clear-angle-btn"
            type="button"
            @click="removeLetterMusic"
          >
            Remove
          </button>
        </div>
        <p class="section-hint">Upload an MP3, WAV, M4A, or OGG file. The letter page will use this music when the recipient taps the music button. If empty, it uses the default song.</p>

        <div v-if="activeLetter.music_url" class="letter-music-preview">
          <audio :src="activeLetter.music_url" controls></audio>
          <p>{{ activeLetter.music_url }}</p>
        </div>

        <div class="upload-angle-zone" @click="($refs.musicInput as HTMLInputElement).click()">
          <input
            ref="musicInput"
            type="file"
            accept="audio/mpeg,audio/mp3,audio/wav,audio/x-wav,audio/mp4,audio/ogg"
            style="display:none"
            @change="uploadLetterMusic"
          />
          <span v-if="uploadingMusic">Uploading...</span>
          <span v-else>{{ activeLetter.music_url ? 'Replace Background Music' : '+ Upload Background Music' }}</span>
        </div>
      </div>

      <!-- Page 6 Bouquet Image -->
      <div class="detail-section">
        <div class="section-title-row">
          <h3>Page 6 Bouquet Picture</h3>
          <span class="photo-count">{{ activeLetter.bouquet_image_url ? 'Custom' : 'Order image' }}</span>
          <button
            v-if="activeLetter.bouquet_image_url"
            class="clear-angle-btn"
            type="button"
            @click="removeBouquetImage"
          >
            Remove
          </button>
        </div>
        <p class="section-hint">This controls the bouquet picture shown on page 6 of the letter. If empty, the customer order bouquet image is used.</p>

        <div v-if="activeLetter.bouquet_image_url" class="letter-bouquet-preview">
          <img :src="activeLetter.bouquet_image_url" alt="Custom page 6 bouquet" />
        </div>

        <div class="upload-angle-zone" @click="($refs.bouquetImageInput as HTMLInputElement).click()">
          <input
            ref="bouquetImageInput"
            type="file"
            accept="image/*"
            style="display:none"
            @change="uploadBouquetImage"
          />
          <span v-if="uploadingBouquetImage">Uploading...</span>
          <span v-else>{{ activeLetter.bouquet_image_url ? 'Replace Bouquet Picture' : '+ Upload Bouquet Picture' }}</span>
        </div>
      </div>

      <!-- 360° Angle Photos -->
      <div class="detail-section">
        <div class="section-title-row">
          <h3>360° Bouquet Photos</h3>
          <p v-if="activeLetter.backgrounds?.selected_bouquet_name" class="section-hint">Customer chose: {{ activeLetter.backgrounds.selected_bouquet_name }}. Upload only this bouquet’s full turn.</p>
          <span class="photo-count">{{ activeLetter.angle_photos?.length || 0 }} frames</span>
          <button
            v-if="activeLetter.angle_photos?.length > 0"
            class="clear-angle-btn"
            type="button"
            :disabled="removingAnglePhotos"
            @click="removeAllAnglePhotos"
          >
            {{ removingAnglePhotos ? 'Removing...' : 'Remove All' }}
          </button>
        </div>
        <p class="section-hint">Upload as many PNG photos as you want with transparent background in order (front <PhArrowRight class="ui-icon" aria-hidden="true" :size="'1em'" /> right <PhArrowRight class="ui-icon" aria-hidden="true" :size="'1em'" /> back <PhArrowRight class="ui-icon" aria-hidden="true" :size="'1em'" /> left <PhArrowRight class="ui-icon" aria-hidden="true" :size="'1em'" /> front). More frames = smoother rotation.</p>

        <div v-if="activeLetter.angle_photos?.length > 0" class="angle-grid">
          <div
            v-for="(photo, i) in activeLetter.angle_photos"
            :key="i"
            class="angle-item"
          >
            <img :src="photo" :alt="`Angle ${i + 1}`" />
            <button aria-label="Remove photo" class="remove-angle" @click="removeAnglePhoto(i)"><PhX class="ui-icon" aria-hidden="true" :size="'1em'" /></button>
            <span class="angle-num">{{ i + 1 }}</span>
          </div>
        </div>

        <div class="upload-angle-zone" @click="($refs.angleInput as HTMLInputElement).click()">
          <input
            ref="angleInput"
            type="file"
            accept="image/png,image/webp"
            multiple
            style="display:none"
            @change="uploadAnglePhotos"
          />
          <span v-if="uploading">Uploading...</span>
          <span v-else>+ Upload Angle Photos (PNG with transparent bg)</span>
        </div>
      </div>

      <!-- Publish & QR -->
      <div class="detail-section publish-section">
        <h3>Publish Letter</h3>
        <p class="section-hint">Once published, the QR code will be generated and the letter page goes live.</p>

        <div v-if="!activeLetter.published">
          <button
            class="btn-publish"
            @click="publishLetter"
            :disabled="publishing"
          >
            <PhFlower class="ui-icon" :size="'1em'" aria-hidden="true" /> {{ publishing ? 'Publishing...' : 'Publish & Generate QR' }}
          </button>
        </div>

        <div v-else>
          <button class="btn-unpublish" @click="unpublishLetter">Unpublish</button>
          <button
            class="btn-publish"
            style="margin-left: 12px"
            @click="showQRCode"
          >
            Show QR Code
          </button>
        </div>

        <!-- QR Code Display -->
        <div v-if="showQR && qrUrl" class="qr-display">
          <h4>QR Code - Print & Place in Keychain</h4>
          <div class="qr-card" aria-label="Scannable letter QR code">
            <span class="qr-sparkle qr-sparkle-one">+</span>
            <span class="qr-sparkle qr-sparkle-two">+</span>
            <span class="qr-leaf qr-leaf-left"></span>
            <span class="qr-leaf qr-leaf-right"></span>
            <div class="qr-code-wrap">
              <img :src="qrUrl" alt="QR Code" class="qr-image" crossorigin="anonymous" />
              <span class="qr-logo-badge">
                <img :src="QR_LOGO_SRC" alt="Stack Petals" />
              </span>
            </div>
          </div>
          <p class="qr-link">{{ getLetterUrl(activeLetter.id) }}</p>
          <button type="button" class="btn-download-qr" @click="downloadStyledQR">Download Styled QR</button>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.theme-help, .theme-analytics-note { font-size: 13px; line-height: 1.6; color: #626777; margin: 8px 0 16px; }
.theme-choices { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; padding: 0; border: 0; margin: 18px 0; min-width: 0; }
.theme-legend { font-size: 13px; font-weight: 600; padding-bottom: 12px; }
.theme-choice { position: relative; cursor: pointer; }
.theme-choice input { position: absolute; top: 17px; left: 12px; accent-color: var(--theme-ink); }
.theme-choice > span { display: block; min-height: 100px; height: 100%; padding: 14px 12px 14px 34px; border: 2px solid transparent; border-radius: 12px; background: var(--theme-paper); color: var(--theme-ink); }
.theme-choice strong, .theme-choice small { display: block; }
.theme-choice small { font-size: 12px; line-height: 1.6; margin-top: 8px; }
.theme-choice input:checked + span { border-color: var(--theme-ink); }
.theme-choice input:focus-visible + span { outline: 3px solid var(--theme-ink); outline-offset: 3px; }
.sympathy-choices { padding: 16px; border: 1px solid #dfe8df; border-radius: 10px; margin-bottom: 16px; }
.sympathy-choices label { display: inline-flex; gap: 8px; align-items: center; margin: 8px 20px 8px 0; font-size: 13px; }
.theme-design-sample { text-align: center; padding: 28px 18px; border-radius: 12px; }
.theme-design-sample small { font-size: 11px; letter-spacing: .08em; }
.theme-design-sample h4 { font: 30px/1.25 Georgia, serif; margin: 16px auto; max-width: 430px; color: inherit; }
.theme-design-sample p { font-size: 13px; }
</style>
