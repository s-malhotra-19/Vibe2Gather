export const GENRES = [
  {
    id: 'romantic',
    label: 'Romantic',
    tagline: 'Warm, intimate & heartfelt',
    accent: '#ff5c8a',
    secondary: '#e11d48',
    searchQueries: [
      'romantic love songs official audio',
      'best romantic ballads playlist hits',
      'soft love songs acoustic vocals',
      'modern romantic pop R&B songs'
    ],
    moodKeywords: ['love', 'romantic', 'heart', 'ballad', 'acoustic', 'forever', 'baby', 'tender']
  },
  {
    id: 'chill',
    label: 'Chill',
    tagline: 'Mellow, breezy & laid-back',
    accent: '#7dd3fc',
    secondary: '#a78bfa',
    searchQueries: [
      'chill vibes music official audio',
      'mellow indie chill songs',
      'relaxing acoustic chill pop',
      'late night chill R&B tracks'
    ],
    moodKeywords: ['chill', 'mellow', 'relax', 'breeze', 'night', 'dream', 'slow', 'calm']
  },
  {
    id: 'hip-hop',
    label: 'Hip-Hop',
    tagline: 'Bold beats & sharp lyricism',
    accent: '#f59e0b',
    secondary: '#f97316',
    searchQueries: [
      'hip hop rap hits official video',
      'modern hip hop bangers official audio',
      'classic hip hop rap songs',
      'boom bap melodic rap tracks'
    ],
    moodKeywords: ['hip hop', 'rap', 'ft.', 'feat', 'official', 'remix', 'freestyle', 'bars']
  },
  {
    id: 'pop',
    label: 'Pop',
    tagline: 'Catchy hooks & bright energy',
    accent: '#f472b6',
    secondary: '#38bdf8',
    searchQueries: [
      'pop hits official music video',
      'top pop songs official audio',
      'upbeat synth pop tracks',
      'modern dance pop anthem'
    ],
    moodKeywords: ['pop', 'official', 'lyric', 'audio', 'single', 'hit', 'dance', 'radio']
  },
  {
    id: 'rock',
    label: 'Rock',
    tagline: 'Electric guitars & raw energy',
    accent: '#ef4444',
    secondary: '#94a3b8',
    searchQueries: [
      'classic rock songs official video',
      'alternative rock anthems official audio',
      'indie rock hits guitar',
      'hard rock greatest songs'
    ],
    moodKeywords: ['rock', 'band', 'guitar', 'live', 'anthem', 'alt', 'punk', 'metal']
  },
  {
    id: 'phonk',
    label: 'Phonk',
    tagline: 'Cowbell bounce, drift smoke & midnight red',
    accent: '#e10600',
    secondary: '#7a0000',
    searchQueries: [
      'drift phonk aggressive cowbell official audio',
      'memphis phonk mixtape track',
      'brazilian phonk gym edit official audio',
      'dark night drive phonk track'
    ],
    moodKeywords: ['phonk', 'drift', 'cowbell', 'memphis', 'brazilian', 'bass', 'boosted', 'edit', 'slowed']
  },
  {
    id: 'classical',
    label: 'Classical',
    tagline: 'Timeless strings & refined poise',
    accent: '#d4af37',
    secondary: '#a8874a',
    searchQueries: [
      'classical piano masterpiece official',
      'famous orchestral symphony recording',
      'vivaldi mozart chopin classical music',
      'emotional violin cello classical piece'
    ],
    moodKeywords: ['symphony', 'concerto', 'sonata', 'nocturne', 'piano', 'violin', 'orchestra', 'op.']
  },
  {
    id: 'sad',
    label: 'Sad',
    tagline: 'Rainy hues & emotional depth',
    accent: '#60a5fa',
    secondary: '#64748b',
    searchQueries: [
      'sad emotional songs official audio',
      'heartbreak ballads lyrics',
      'melancholy indie piano songs',
      'crying emotional acoustic songs'
    ],
    moodKeywords: ['sad', 'cry', 'tears', 'hurt', 'broken', 'goodbye', 'miss', 'alone', 'rain']
  },
  {
    id: 'lofi',
    label: 'Lo-fi',
    tagline: 'Warm tape hiss & cozy grooves',
    accent: '#e09f87',
    secondary: '#8ab1a4',
    searchQueries: [
      'lofi hip hop beat single track',
      'cozy lofi chill beats piano',
      'lofi jazzhop instrumental track',
      'rainy night lofi beat aesthetic'
    ],
    moodKeywords: ['lofi', 'lo-fi', 'chillhop', 'jazzhop', 'beat', 'tape', 'cozy', 'study', 'rain']
  },
  {
    id: 'party',
    label: 'Party',
    tagline: 'High voltage & dancefloor ready',
    accent: '#e879f9',
    secondary: '#facc15',
    searchQueries: [
      'party dance hits official music video',
      'club bangers upbeat songs',
      'friday night party playlist songs',
      'high energy pop hip hop party track'
    ],
    moodKeywords: ['party', 'dance', 'club', 'tonight', 'night', 'remix', 'floor', 'turn up']
  }
];

export const GENRE_MAP = new Map(GENRES.map((genre) => [genre.id, genre]));

export function isValidGenre(genreId) {
  return GENRE_MAP.has(genreId);
}

export function getGenre(genreId) {
  return GENRE_MAP.get(genreId) || GENRE_MAP.get('chill');
}

export function getPublicGenres() {
  return GENRES.map(({ id, label, tagline, accent, secondary }) => ({
    id,
    label,
    tagline,
    accent,
    secondary
  }));
}
