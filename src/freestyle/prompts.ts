/**
 * Freestyle prompts: random words to work in and topics to rap about.
 * Pure helpers so they can be tested without the UI.
 */

export const EVERYDAY_WORDS: readonly string[] = [
  'money', 'crown', 'storm', 'fire', 'ice', 'gold', 'shadow', 'mirror', 'river', 'ocean',
  'thunder', 'lightning', 'rocket', 'diamond', 'engine', 'jungle', 'desert', 'castle', 'kingdom', 'ghost',
  'dragon', 'tiger', 'snake', 'eagle', 'wolf', 'lion', 'shark', 'spider', 'phoenix', 'raven',
  'clock', 'hourglass', 'candle', 'key', 'lock', 'chain', 'rope', 'bridge', 'ladder', 'tower',
  'street', 'city', 'subway', 'rooftop', 'alley', 'highway', 'airport', 'stadium', 'casino', 'prison',
  'phone', 'camera', 'screen', 'radio', 'speaker', 'mic', 'vinyl', 'tape', 'headphones', 'satellite',
  'coffee', 'pizza', 'cereal', 'lemon', 'honey', 'pepper', 'sugar', 'bread', 'butter', 'noodles',
  'jacket', 'sneakers', 'hoodie', 'chain', 'watch', 'glasses', 'mask', 'gloves', 'backpack', 'crown',
  'sun', 'moon', 'stars', 'planet', 'comet', 'galaxy', 'gravity', 'orbit', 'eclipse', 'meteor',
  'rain', 'snow', 'wind', 'fog', 'hurricane', 'volcano', 'earthquake', 'avalanche', 'tsunami', 'drought',
  'heart', 'brain', 'bones', 'blood', 'spine', 'lungs', 'eyes', 'hands', 'teeth', 'skin',
  'king', 'queen', 'pawn', 'knight', 'bishop', 'joker', 'wizard', 'pirate', 'ninja', 'samurai',
  'doctor', 'teacher', 'lawyer', 'chef', 'pilot', 'farmer', 'soldier', 'preacher', 'judge', 'thief',
  'hammer', 'blade', 'shield', 'arrow', 'cannon', 'trophy', 'medal', 'ticket', 'passport', 'map',
  'paper', 'pencil', 'notebook', 'library', 'chapter', 'poem', 'letter', 'envelope', 'stamp', 'signature',
  'garden', 'forest', 'mountain', 'valley', 'island', 'canyon', 'glacier', 'swamp', 'beach', 'cave',
  'car', 'train', 'boat', 'plane', 'bike', 'skateboard', 'helicopter', 'tank', 'taxi', 'limo',
  'game', 'puzzle', 'dice', 'cards', 'chess', 'arcade', 'controller', 'level', 'boss', 'glitch',
  'smoke', 'ash', 'dust', 'sand', 'stone', 'steel', 'glass', 'silk', 'velvet', 'concrete',
  'dream', 'nightmare', 'memory', 'promise', 'secret', 'rumor', 'legend', 'myth', 'prophecy', 'riddle',
  'hunger', 'pressure', 'patience', 'karma', 'luck', 'faith', 'pride', 'envy', 'greed', 'loyalty',
  'party', 'funeral', 'wedding', 'birthday', 'holiday', 'vacation', 'interview', 'audition', 'concert', 'parade',
  'red', 'blue', 'green', 'purple', 'silver', 'black', 'white', 'neon', 'crimson', 'golden',
  'fast', 'cold', 'loud', 'quiet', 'heavy', 'sharp', 'broken', 'hidden', 'frozen', 'electric',
  'run', 'fly', 'climb', 'swim', 'build', 'break', 'burn', 'shine', 'fall', 'rise',
  'battery', 'magnet', 'robot', 'laser', 'virus', 'wifi', 'password', 'hacker', 'algorithm', 'pixel',
  'basketball', 'football', 'boxing', 'marathon', 'referee', 'overtime', 'champion', 'rookie', 'buzzer', 'jersey',
];

export const CHALLENGE_WORDS: readonly string[] = [
  'kaleidoscope', 'hieroglyphics', 'avalanche', 'renaissance', 'apocalypse', 'metamorphosis', 'labyrinth', 'constellation', 'hallucination', 'revolution',
  'encyclopedia', 'philosophy', 'chemistry', 'astronaut', 'submarine', 'microscope', 'telescope', 'thermometer', 'calculator', 'refrigerator',
  'vocabulary', 'hypothesis', 'gladiator', 'colosseum', 'pyramid', 'mausoleum', 'cathedral', 'monastery', 'observatory', 'laboratory',
  'pandemonium', 'euphoria', 'nostalgia', 'paranoia', 'insomnia', 'adrenaline', 'serotonin', 'melancholy', 'serendipity', 'ambition',
  'mozzarella', 'avocado', 'pomegranate', 'cinnamon', 'jalapeño', 'spaghetti', 'broccoli', 'pineapple', 'quesadilla', 'tiramisu',
  'flamingo', 'chameleon', 'rhinoceros', 'hippopotamus', 'alligator', 'scorpion', 'octopus', 'jellyfish', 'porcupine', 'kangaroo',
  'algebra', 'geometry', 'parallel', 'diameter', 'infinity', 'probability', 'equation', 'fraction', 'statistics', 'velocity',
  'saxophone', 'xylophone', 'harmonica', 'tambourine', 'accordion', 'orchestra', 'symphony', 'metronome', 'microphone', 'amplifier',
  'dictionary', 'biography', 'documentary', 'propaganda', 'conspiracy', 'controversy', 'democracy', 'monopoly', 'bureaucracy', 'diplomacy',
  'tornado', 'typhoon', 'stalactite', 'peninsula', 'archipelago', 'equator', 'atmosphere', 'stratosphere', 'meridian', 'horizon',
  'skeleton', 'vertebrae', 'cardiac', 'anatomy', 'adrenal', 'pharmacy', 'ambulance', 'stethoscope', 'antidote', 'vaccine',
  'cryptocurrency', 'blockchain', 'hologram', 'cyborg', 'android', 'simulation', 'artificial', 'quantum', 'nanotech', 'teleport',
  'ventriloquist', 'magician', 'acrobat', 'carnival', 'trampoline', 'rollercoaster', 'ferris wheel', 'cotton candy', 'carousel', 'circus',
];

export const TOPICS: readonly string[] = [
  'Your first car', 'The last day on Earth', 'Waking up rich overnight', 'A breakup told from the phone’s point of view',
  'Your hometown', 'The ocean floor', 'Being invisible for a day', 'A villain who thinks they’re the hero',
  'Your morning routine', 'Time travel gone wrong', 'Running from the cops in a shopping cart', 'The best meal you ever had',
  'Your biggest fear', 'Winning the championship', 'A haunted house party', 'Getting lost in a foreign city',
  'Your grandma’s cooking', 'Zombie apocalypse survival plan', 'A robot learning to love', 'The worst job you ever had',
  'Proving the doubters wrong', 'Living on Mars', 'A day as a cat', 'The group chat drama',
  'Your future self giving advice', 'Getting stuck in an elevator', 'A heist at a museum', 'The last slice of pizza',
  'Sneaking out at night', 'A letter to your younger self', 'Social media addiction', 'Being the main character',
  'A road trip with no map', 'Losing your phone', 'Fame and its price', 'The underdog story',
  'Monday mornings', 'A battle with your alter ego', 'Your favorite video game', 'Grinding when nobody’s watching',
  'Superpowers you’d actually want', 'A desert island with three items', 'Summer nights', 'Snow day as a kid',
  'The dentist visit', 'Haters and fake friends', 'A thunderstorm at midnight', 'Rags to riches',
  'Fast food at 3 AM', 'Getting a tattoo', 'The weirdest dream you had', 'Your city at night',
  'An alien visiting Earth', 'The final boss fight', 'A promise you broke', 'The comeback',
  'Being trapped in a video game', 'Family reunion chaos', 'Your dream house', 'First day of school',
  'A shark that wants to be vegan', 'Gravity turns off for an hour', 'The weather as a person', 'Money can’t buy it',
  'A pirate looking for Wi-Fi', 'Your shoes telling their story', 'Burnout and coming back', 'The perfect day',
  'Running for president', 'A hater who becomes a fan', 'The sound of the city', 'Unpaid bills',
  'Loyalty vs. betrayal', 'The quiet kid in class', 'A dragon running a bakery', 'Late-night thoughts',
  'Your alarm clock', 'Climbing a mountain', 'A rap battle with a wizard', 'Home cooking vs. takeout',
  'Seasons changing', 'The internet going down forever', 'Hall of fame speech', 'Your worst haircut',
  'Chasing a dream that seems impossible', 'Mirror, mirror', 'A storm you made it through', 'Talking to the moon',
  'Customer service nightmare', 'Living in a tiny apartment', 'Getting a second chance', 'Your crew',
];

export type WordPool = 'everyday' | 'challenge' | 'mixed';

export interface FreestyleSettings {
  pool: WordPool;
  wordCount: number;
  /** Seconds between automatic word drops; 0 means off. */
  dropSeconds: number;
}

/** Everything on screen in the prompt panel. Shared as a whole on the shared pad. */
export interface FreestylePrompt extends FreestyleSettings {
  topic: string;
  words: string[];
  /** Whether timed drops are on. */
  running: boolean;
  /** Changes whenever the countdown should start again. */
  drop: string;
}

export const WORD_COUNT_OPTIONS = [1, 2, 3, 4, 5] as const;
export const DROP_INTERVAL_OPTIONS = [0, 5, 8, 10, 15, 20, 30] as const;

export const DEFAULT_SETTINGS: FreestyleSettings = { pool: 'everyday', wordCount: 3, dropSeconds: 0 };

export type Rng = () => number;

function unique(list: readonly string[]): string[] {
  return Array.from(new Set(list));
}

export function wordsForPool(pool: WordPool): string[] {
  if (pool === 'challenge') return unique(CHALLENGE_WORDS);
  if (pool === 'mixed') return unique([...EVERYDAY_WORDS, ...CHALLENGE_WORDS]);
  return unique(EVERYDAY_WORDS);
}

/** Picks `count` distinct items, avoiding `avoid` when the list has enough left. */
export function pickDistinct(
  list: readonly string[],
  count: number,
  rng: Rng = Math.random,
  avoid: readonly string[] = [],
): string[] {
  const avoidSet = new Set(avoid);
  const fresh = list.filter((w) => !avoidSet.has(w));
  const source = fresh.length >= count ? fresh : [...list];
  const pool = [...source];
  const out: string[] = [];
  const n = Math.max(0, Math.min(count, pool.length));
  for (let i = 0; i < n; i++) {
    const j = Math.floor(rng() * pool.length) % pool.length;
    out.push(pool[j]);
    pool.splice(j, 1);
  }
  return out;
}

export function pickWords(pool: WordPool, count: number, rng: Rng = Math.random, avoid: readonly string[] = []): string[] {
  return pickDistinct(wordsForPool(pool), count, rng, avoid);
}

export function pickTopic(rng: Rng = Math.random, current?: string | null): string {
  return pickDistinct(TOPICS, 1, rng, current ? [current] : [])[0];
}

/** A new value for `drop`. */
export const newDrop = () => Math.random().toString(36).slice(2, 10);

/** The same prompt with new words, which also starts the countdown again. */
export function dealWords(prompt: FreestylePrompt): FreestylePrompt {
  const { pool, wordCount, words } = prompt;
  return { ...prompt, words: pickWords(pool, wordCount, Math.random, words), drop: newDrop() };
}

/** Text ready to paste into a Discord chat. */
export function formatPrompt(topic: string | null, words: readonly string[]): string {
  const lines: string[] = [];
  if (topic) lines.push(`🎤 Topic: ${topic}`);
  if (words.length) lines.push(`🔤 Words: ${words.join(', ')}`);
  return lines.join('\n');
}

const SETTINGS_KEY = 'cadence.freestyle';

export function readFreestyleSettings(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): FreestyleSettings {
  try {
    const raw = JSON.parse(storage?.getItem(SETTINGS_KEY) ?? 'null') as Partial<FreestyleSettings> | null;
    const pool: WordPool =
      raw?.pool === 'challenge' || raw?.pool === 'mixed' || raw?.pool === 'everyday' ? raw.pool : DEFAULT_SETTINGS.pool;
    const wordCount = (WORD_COUNT_OPTIONS as readonly number[]).includes(Number(raw?.wordCount))
      ? Number(raw?.wordCount)
      : DEFAULT_SETTINGS.wordCount;
    const dropSeconds = (DROP_INTERVAL_OPTIONS as readonly number[]).includes(Number(raw?.dropSeconds))
      ? Number(raw?.dropSeconds)
      : DEFAULT_SETTINGS.dropSeconds;
    return { pool, wordCount, dropSeconds };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function writeFreestyleSettings(
  settings: FreestyleSettings,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): void {
  try {
    storage?.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Storage full or blocked: settings just won't persist
  }
}
