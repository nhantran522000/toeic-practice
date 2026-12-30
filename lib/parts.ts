// Names, official times and scores of every part of the test.
import type { ListenPart, PartId, ReadPart, Section, SwPart } from './types.ts';

export const LISTEN_PARTS: ListenPart[] = [1, 2, 3, 4], READ_PARTS: ReadPart[] = [5, 6, 7];
export const SPEAK_PARTS: SwPart[] = ['S1', 'S3', 'S5', 'S8', 'S11'], WRITE_PARTS: SwPart[] = ['W1', 'W6', 'W8'];
export const SECTIONS: Record<Section, { name: string; long: string; groups: [string, PartId[]][] }> = {
  LR: { name: 'L&R', long: 'Listening và Reading', groups: [['Listening', LISTEN_PARTS], ['Reading', READ_PARTS]] },
  SW: { name: 'S&P', long: 'Speaking và Writing', groups: [['Speaking', SPEAK_PARTS], ['Writing', WRITE_PARTS]] },
};
export const partsOf = (section: Section): PartId[] => SECTIONS[section].groups.flatMap(([, parts]) => parts);
export const ALL_PARTS = [...partsOf('LR'), ...partsOf('SW')];

const RANGES: Record<SwPart, [first: number, last: number, note: string]> = {
  S1: [1, 2, 'đọc to'], S3: [3, 4, 'tả tranh'], S5: [5, 7, 'trả lời câu hỏi'], S8: [8, 10, 'trả lời theo bảng'], S11: [11, 11, 'nêu ý kiến'],
  W1: [1, 5, 'viết câu theo tranh'], W6: [6, 7, 'trả lời email'], W8: [8, 8, 'viết luận'],
};
const NOTES: Record<ListenPart | ReadPart, string> = { 1: 'tả tranh', 2: 'hỏi đáp', 3: 'hội thoại', 4: 'bài nói', 5: 'điền câu', 6: 'điền đoạn', 7: 'đọc hiểu' };
export const isSw = (part: PartId): part is SwPart => typeof part === 'string';
export const isSpeaking = (part: PartId) => isSw(part) && part[0] === 'S';
export const isListening = (part: PartId) => !isSw(part) && part <= 4;
export const sectionOf = (part: PartId): Section => (isSw(part) ? 'SW' : 'LR');
export const skillOf = (part: PartId) => (isSw(part) ? (part[0] === 'S' ? 'SPEAKING' : 'WRITING') : part <= 4 ? 'LISTENING' : 'READING');
export const partNote = (part: PartId) => (isSw(part) ? RANGES[part][2] : NOTES[part]);
/** "Part 5", or "Speaking 1-2". */
export function partName(part: PartId) {
  if (!isSw(part)) return `Part ${part}`;
  const [first, last] = RANGES[part];
  return `${part[0] === 'S' ? 'Speaking' : 'Writing'} ${first === last ? first : `${first}-${last}`}`;
}
export const swPartOf = (skill: 'S' | 'W', n: number) => (Object.keys(RANGES) as SwPart[]).find((p) => p[0] === skill && n >= RANGES[p][0] && n <= RANGES[p][1])!;

/** Seconds to prepare and to speak. */
export function speakingTimes(n: number): { prepare: number; speak: number; read?: number } {
  if (n <= 2) return { prepare: 45, speak: 45 };
  if (n <= 4) return { prepare: 45, speak: 30 };
  if (n <= 10) return { prepare: 3, speak: n === 7 || n === 10 ? 30 : 15, ...(n === 8 && { read: 45 }) };
  return { prepare: 45, speak: 60 };
}
export const maxScore = (part: SwPart) => (part === 'S11' || part === 'W8' ? 5 : part === 'W6' ? 4 : 3);
export const passes = (score: number, max: number) => score >= max - 1;
