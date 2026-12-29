// The easiest mode starts like the real test and uncovers one step of reasoning at a time, never the
// answer itself. Pure functions, no DOM.
import { kindOf } from './grading.ts';
import type { Part, Question } from './types.ts';

/** `steps` keeps its positions; a removed step is empty. */
export interface EasyHints { kind: string; dropped: number[]; notes: { text: string; note: string }[]; steps: string[] }

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const phrase = (text: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escape(text)}(?![\\p{L}\\p{N}])`, 'giu');
/** Options named by letter, as in "loại A và B". Times such as 9 A.M. are not options. */
const lettersIn = (text: string) => [...text.matchAll(/(?<![\p{L}\p{N}.])[A-D](?![\p{L}\p{N}]|\.M)/gu)].map((m) => 'ABCD'.indexOf(m[0]));

/**
 * Two wrong options are crossed out, those rejected by the hints first, then other parts of speech.
 * The answer is blanked out of the hints, and hints that decide between the two options left are removed.
 */
export function easyHints({ kind, options, answer, steps, marks }: Question): EasyHints {
  const word = phrase(options[answer][0]), blank = (text: string) => text.replace(word, '___');
  const notes = marks.filter((m) => m.clue && m.note).map(({ text, note }) => ({ text, note }));
  const rejected = [...steps, ...notes.map((n) => n.note)].map(lettersIn).filter((list) => !list.includes(answer)).flat();
  const rank = (i: number) => (rejected.includes(i) ? 0 : options[i][1] !== options[answer][1] ? 1 : 2);
  const wrong = options.map((_, i) => i).filter((i) => i !== answer).sort((a, b) => rank(a) - rank(b)), dropped = wrong.slice(0, 2);
  const others = wrong.slice(2).map((i) => phrase(options[i][0]));
  const allowed = (text: string) => lettersIn(text).every((i) => dropped.includes(i)) && !others.some((re) => text.search(re) >= 0);
  // The first step only compares all the options, so naming one of them gives nothing away.
  const compares = (step: string, i: number) => i === 0 && /^Nhìn đáp án/.test(step) && !lettersIn(step).length;
  return {
    kind: blank(kind), dropped: dropped.sort((a, b) => a - b),
    notes: notes.filter((n) => allowed(n.note)).map((n) => ({ ...n, note: blank(n.note) })),
    steps: steps.map((step, i) => (compares(step, i) ? step : allowed(step) ? blank(step) : '')),
  };
}

/** How to look for the clue, then how to use it, for every kind named by `kindOf`. */
const THINKING: Record<string, [find: string[], use: string[]]> = {
  'Từ loại': [
    ['Nhìn từ ngay trước và ngay sau chỗ trống.', 'Hỏi: chỗ này đứng trước danh từ, sau động từ, hay làm chủ ngữ?'],
    ['Trước danh từ cần tính từ. Sau a, the hoặc tính từ cần danh từ. Bổ nghĩa cho động từ cần trạng từ.', 'Nhìn loại từ của từng đáp án, tìm đúng loại đang cần.']],
  'Dạng động từ': [
    ['Tìm chủ ngữ: số ít hay số nhiều?', 'Tìm động từ chính và mốc thời gian như yesterday, since, by.'],
    ['Câu chưa có động từ chính thì chỗ trống phải chia thì. Có rồi thì dùng to V, V-ing hoặc V-ed.', 'Chủ ngữ tự làm thì chủ động, được người khác làm thì bị động.']],
  'Từ vựng': [
    ['Tìm từ đi chung với chỗ trống: động từ, danh từ hoặc giới từ sát bên.', 'Đoán bằng tiếng Việt: chỗ này cần ý gì?'],
    ['Đọc nghĩa từng đáp án, ghép với từ đi chung.', 'Ghép nào nghe xuôi thì giữ lại.']],
  'Giới từ, liên từ': [
    ['Nhìn sau chỗ trống: cụm danh từ, hay mệnh đề có chủ ngữ và động từ?', 'Tìm từ chỉ thời gian, nơi chốn, hoặc động từ hay đi với giới từ.'],
    ['Cụm danh từ thì cần giới từ, mệnh đề thì cần liên từ.', 'Hai ý quan hệ thế nào: nguyên nhân, trái ngược, thời gian hay điều kiện?']],
  'Đại từ, từ hạn định': [
    ['Tìm danh từ liên quan: người hay vật, số ít hay số nhiều?', 'Nhìn ngay sau chỗ trống: danh từ hay động từ?'],
    ['Trước động từ là chủ ngữ. Sau động từ hoặc giới từ là tân ngữ. Trước danh từ là sở hữu hoặc từ chỉ số lượng.', 'Với who, which, that: xem danh từ đứng ngay trước.']],
  'Điền câu': [
    ['Đọc câu ngay trước và ngay sau chỗ trống.', 'Hỏi: đoạn này đang nói chuyện gì?'],
    ['Đáp án phải cùng chủ đề và nối được hai câu đó.', 'Để ý từ nối như this, these, also, however.']],
  'Chi tiết': [
    ['Dò từ khóa trong bài. Bài hay viết bằng từ khác cùng nghĩa.', 'Dừng ở câu có từ khóa, đọc kỹ câu đó và câu kế bên.'],
    ['Nói lại câu đó bằng một câu tiếng Việt ngắn.', 'Tìm đáp án cùng ý, dù dùng từ khác.']],
  'Suy luận': [
    ['Tìm các chi tiết nhỏ liên quan tới từ khóa.', 'Bài không nói thẳng, nên gom 1-2 chi tiết lại.'],
    ['Từ các chi tiết đó, điều gì gần như chắc chắn đúng?', 'Đáp án không có bằng chứng thì bỏ.']],
  'Mục đích, chủ đề': [
    ['Đọc tiêu đề và 1-2 câu đầu.', 'Tìm chỗ nói lý do viết, ví dụ I am writing to, announce, remind.'],
    ['Cả bài viết ra để làm gì? Nói gọn trong một câu.', 'Đáp án chỉ đúng một chi tiết nhỏ là bẫy.']],
  'Kết hợp nhiều bài': [
    ['Tìm từ khóa ở một bài trước.', 'Lấy tên, ngày hoặc mã ở đó, dò tiếp sang bài kia.'],
    ['Ghép hai thông tin lại thành một ý.', 'Đáp án phải khớp cả hai bài.']],
  'Từ đồng nghĩa': [
    ['Tìm từ đó trong bài và đọc cả câu.', 'Đoán nghĩa theo câu, đừng vội dùng nghĩa quen nhất.'],
    ['Thay từng đáp án vào câu gốc.', 'Câu vẫn giữ nguyên ý thì giữ đáp án đó.']],
  'Hàm ý câu nói': [
    ['Tìm câu nói đó trong đoạn tin nhắn.', 'Đọc tin ngay trước và ngay sau.'],
    ['Người đó đang đáp lại chuyện gì: đồng ý, từ chối, hay báo tin?', 'Chọn theo tình huống, không dịch từng chữ.']],
  'Điền câu vào vị trí': [
    ['Tìm từ nhắc lại ý trước trong câu cần điền: this, they, also.', 'Đọc câu đứng trước mỗi vị trí [1] đến [4].'],
    ['Vị trí nào có câu trước nói đúng điều đó?', 'Đọc thử cả đoạn xem có liền mạch không.']],
};

export interface GuidedStep { title: string; think: string[] }
/** The four steps to follow for a question, in the order to think during the test. */
export function guidedSteps(kind: string, part: Part): GuidedStep[] {
  const [find, use] = THINKING[kindOf(kind, part)], reading = part === 7;
  return [
    reading
      ? { title: 'Đọc câu hỏi', think: ['Đọc câu hỏi trước, khoan đọc bài.', 'Chọn từ khóa: tên người, ngày, con số, danh từ chính. Câu này hỏi kiểu gì?'] }
      : { title: 'Nhìn đáp án', think: [
        'Khoan đọc câu, chỉ so 4 đáp án với nhau.',
        `Cùng gốc từ: từ loại. Cùng động từ: chia động từ. Khác nghĩa: từ vựng. Có because, despite, during: giới từ hay liên từ.${part === 6 ? ' Cả câu dài: điền câu.' : ''}`] },
    { title: reading ? 'Tìm bằng chứng' : 'Tìm dấu hiệu', think: find },
    { title: reading ? 'Hiểu bằng chứng' : 'Áp công thức', think: use },
    { title: 'Loại đáp án', think: reading
      ? ['Bỏ đáp án trái với bài, hoặc bài không nhắc tới.', 'Tự bỏ 2 đáp án trước khi bấm tiếp.']
      : ['Bỏ đáp án sai loại từ hoặc sai nghĩa.', 'Tự bỏ 2 đáp án trước khi bấm tiếp.'] },
  ];
}
