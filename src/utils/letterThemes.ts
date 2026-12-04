export type LetterThemeId = 'romance' | 'family' | 'birthday' | 'sympathy' | 'friendship' | 'graduation' | 'original'

// IDs match the letters.letter_theme check constraint, the storefront checkout
// options and the storefront renderer. Only 'original' renders the classic
// ten-page letter; a missing theme renders as romance on the storefront.
export const LETTER_THEMES: Array<{ id: LetterThemeId; name: string; description: string; ink: string; paper: string; headline: string; notes: string }> = [
  { id: 'romance', name: 'Romance', description: 'Blush petals and heartfelt words.', ink: '#913f58', paper: '#fff5f4', headline: 'Some feelings deserve a letter.', notes: 'Love notes' },
  { id: 'family', name: 'Family', description: 'Warm cream, terracotta, and shared memories.', ink: '#955138', paper: '#fff5e9', headline: 'Home is in the people we love.', notes: 'Family notes' },
  { id: 'birthday', name: 'Birthday', description: 'Lavender, warm yellow, and birthday wishes.', ink: '#65449c', paper: '#fff9e9', headline: 'A wish, wrapped just for you.', notes: 'Birthday wishes' },
  { id: 'sympathy', name: 'Sympathy', description: 'Quiet sage tones for support or remembrance.', ink: '#48685d', paper: '#f6f7f1', headline: 'You don’t have to find the words.', notes: 'Words of comfort' },
  { id: 'friendship', name: 'Friendship', description: 'Fresh green tones for a friendship worth celebrating.', ink: '#407d7d', paper: '#fbfffa', headline: 'Life is brighter with you in it.', notes: 'Friendship notes' },
  { id: 'graduation', name: 'Graduation', description: 'Soft lilac for a proud new chapter.', ink: '#72588f', paper: '#fffdfb', headline: 'A new chapter begins.', notes: 'Notes of pride' },
  { id: 'original', name: 'Classic (original)', description: 'Keep the original ten-page letter design.', ink: '#8d5265', paper: '#fff4f7', headline: 'Your original letter experience.', notes: 'Petal Messages' },
]

/** Resolve the theme the storefront will actually render. */
export function normalizeTheme(value: unknown, template?: unknown): LetterThemeId {
  if (value === 'original' || template === 'original') return 'original'
  return LETTER_THEMES.some(theme => theme.id === value) ? value as LetterThemeId : 'romance'
}

export function isOriginalTheme(value: unknown) {
  return value === 'original'
}

export function getTheme(value: unknown, sympathyMode?: unknown) {
  const theme = LETTER_THEMES.find(theme => theme.id === normalizeTheme(value))!
  return theme.id === 'sympathy' && sympathyMode === 'remembrance'
    ? { ...theme, headline: 'A life held close in memory.', notes: 'Words of remembrance' }
    : theme
}
