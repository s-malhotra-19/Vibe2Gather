export const GENRES = [
  {
    id: 'romantic',
    label: 'Romantic',
    headerTitle: 'Moonlight Drive-In ♥',
    setting: 'Twilight Drive-In',
    tagline: 'Velvet dusk, glowing lanterns & drifting clouds',
    queueLabel: 'Side A: songs for us',
    chatTitle: 'Love notes',
    inputPlaceholder: 'Write a little note…',
    accent: '#f9c5d5',
    secondary: '#c93b6b',
    swatch: 'linear-gradient(135deg, #f9c5d5, #6e244c)',
    reactions: ['❤️', '✨', '🥰', '🎶'],
    numeralStyle: 'dot'
  },
  {
    id: 'chill',
    label: 'Chill',
    headerTitle: 'Chill Listening Party',
    setting: 'Sunset Beach',
    tagline: 'Ocean twilight, low sun & surfboards',
    queueLabel: 'Easy tides',
    chatTitle: 'Beach chat',
    inputPlaceholder: 'Say something',
    accent: '#b4f0e0',
    secondary: '#458a99',
    swatch: 'linear-gradient(135deg, #b4f0e0, #1e4b62)',
    reactions: ['🌊', '🌙', '😌', '🎧'],
    numeralStyle: 'dot'
  },
  {
    id: 'hip-hop',
    label: 'Hip-Hop',
    headerTitle: 'HIP-HOP LISTENING PARTY',
    setting: 'Street Cypher',
    tagline: 'Amber block lights, boombox & bold tape grit',
    queueLabel: 'MIXTAPE VOL. 1',
    chatTitle: 'THE CYPHER',
    inputPlaceholder: 'Say something',
    accent: '#ffab00',
    secondary: '#ec2e7a',
    swatch: 'linear-gradient(135deg, #ffab00, #ec2e7a)',
    reactions: ['🔥', '💯', '🎤', '👑'],
    numeralStyle: 'dot'
  },
  {
    id: 'pop',
    label: 'Pop',
    headerTitle: 'Pop Listening Party',
    setting: 'Candy Pop Stage',
    tagline: 'Polka-dot pastel sky & bright chart hits',
    queueLabel: 'Chart toppers',
    chatTitle: 'Fan chat',
    inputPlaceholder: 'Say something',
    accent: '#ff4d9e',
    secondary: '#38bdf8',
    swatch: 'linear-gradient(135deg, #ff4d9e, #38bdf8)',
    reactions: ['💖', '⭐', '🎉', '👏'],
    numeralStyle: 'dot'
  },
  {
    id: 'rock',
    label: 'Rock',
    headerTitle: 'Rock Listening Party',
    setting: 'Live Stage',
    tagline: 'Crimson spotlights, amp stacks & dashed setlist',
    queueLabel: 'Setlist',
    chatTitle: 'Mosh pit',
    inputPlaceholder: 'Say something',
    accent: '#ff3b30',
    secondary: '#7a1111',
    swatch: 'linear-gradient(135deg, #ff3b30, #1c1b1f)',
    reactions: ['🤘', '🎸', '⚡', '🔥'],
    numeralStyle: 'dot'
  },
  {
    id: 'phonk',
    label: 'Phonk',
    headerTitle: 'Phonk',
    setting: 'Midnight Touge',
    tagline: 'Drift car glow, twin subs & cowbell crimson',
    queueLabel: 'Midnight Tape Vol. 666',
    chatTitle: 'The Drift Cult',
    inputPlaceholder: 'Say something',
    accent: '#e10600',
    secondary: '#6b0000',
    swatch: 'linear-gradient(135deg, #ff1a1a, #080808)',
    reactions: ['💀', '🔥', '🚗', '🔊'],
    numeralStyle: 'dot'
  },
  {
    id: 'classical',
    label: 'Classical',
    headerTitle: 'Classical Listening Party',
    setting: 'Grand Hall',
    tagline: 'Velvet curtains, cream programme & antique gold',
    queueLabel: 'Programme',
    chatTitle: 'Salon',
    inputPlaceholder: 'Say something',
    accent: '#d4a644',
    secondary: '#6b1420',
    swatch: 'linear-gradient(135deg, #d4a644, #5a0f18)',
    reactions: ['🎻', '✨', '👏', '🕯️'],
    numeralStyle: 'dot'
  },
  {
    id: 'sad',
    label: 'Sad',
    headerTitle: 'Sad Listening Party',
    setting: 'Rainy Night',
    tagline: 'Slow falling rain, blue umbrella & quiet slate',
    queueLabel: 'Songs for the rain',
    chatTitle: 'Quiet corner',
    inputPlaceholder: 'Say something',
    accent: '#8ab8f0',
    secondary: '#314258',
    swatch: 'linear-gradient(135deg, #8ab8f0, #1d293a)',
    reactions: ['🌧️', '💙', '🫂', '🌙'],
    numeralStyle: 'dot'
  },
  {
    id: 'lofi',
    label: 'Lo-fi',
    headerTitle: 'Lo-fi Listening Party',
    setting: 'Twilight Desk',
    tagline: 'City skyline, warm desk glow & sleepy cat',
    queueLabel: 'beats to chill to',
    chatTitle: 'study buddies',
    inputPlaceholder: 'Say something',
    accent: '#ffc68a',
    secondary: '#5b4372',
    swatch: 'linear-gradient(135deg, #ffc68a, #3b2a52)',
    reactions: ['☕', '🌿', '📼', '✨'],
    numeralStyle: 'dot'
  },
  {
    id: 'party',
    label: 'Party',
    headerTitle: 'Party Listening Party',
    setting: 'Disco Rooftop',
    tagline: 'Mirrorball shimmer, slow confetti & gold energy',
    queueLabel: 'Party queue',
    chatTitle: 'Hype chat',
    inputPlaceholder: 'Say something',
    accent: '#ffd633',
    secondary: '#7b2ff7',
    swatch: 'linear-gradient(135deg, #ffd633, #5b1cb5)',
    reactions: ['🎉', '🕺', '🍾', '🔥'],
    numeralStyle: 'dot'
  }
];

export function getGenreMeta(genreId) {
  return GENRES.find((g) => g.id === genreId) || GENRES[1];
}

export function formatTrackIndex(index, style = 'dot') {
  const num = index + 1;
  if (style === 'pad') return String(num).padStart(2, '0');
  if (style === 'hash') return `#${num}`;
  if (style === 'dot') return `${num}.`;
  return `${num}`;
}

export function formatDuration(totalSeconds) {
  const sec = Math.max(0, Math.floor(Number(totalSeconds || 0)));
  if (!sec) return '0:00';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function formatClockTime(timestampMs) {
  if (!timestampMs) return '';
  try {
    return new Date(timestampMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return '';
  }
}
