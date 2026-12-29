// One test-taking tip for a question, picked by its detailed kind, its options and its answer.
// Every tip is a general rule, so it stays true for questions the patterns match loosely.
import { kindOf } from './grading.ts';
import type { Part, Question } from './types.ts';

type Rules = [pattern: RegExp, tip: string][];

const WORD_FORMS: Rules = [
  [/^adv/, 'Bỏ chỗ trống đi mà câu vẫn đủ thì cần trạng từ, thường có đuôi -ly.'],
  [/^adj/, 'Đuôi tính từ: -able, -ful, -ive, -ous, -al. Tính từ đứng trước danh từ.'],
  [/^n/, 'Đuôi danh từ: -tion, -ment, -ness, -ity, -ance. Có 2 danh từ thì xét người hay vật, số ít hay số nhiều.'],
  [/^v-(ed|ing)/, 'Đứng trước danh từ: V-ed là "được làm", V-ing là "đang làm" hoặc "gây ra".'],
];
const FORMS: Rules = [
  [/so sánh nhất/, 'Có the và in, of, ever thì nghĩ tới so sánh nhất: -est hoặc most.'],
  [/ADV \+ so sánh/, 'Đứng trước so sánh hơn: much, far, even, considerably, significantly.'],
  [/so sánh/i, 'Thấy than thì cần so sánh hơn: -er hoặc more.'],
  [/find \+ O/, 'find, make, keep + O + tính từ.'],
  [/linking|be \+ ADJ/, 'Sau be, become, remain, seem là tính từ, đừng chọn đuôi -ly.'],
  [/danh từ ghép|N \+ N/, 'Danh từ + danh từ: từ đứng trước thường ở số ít, như safety regulations.'],
];
const VERBS: Rules = [
  [/tương lai hoàn thành/, 'By + mốc tương lai: will have + V-ed.'],
  [/quá khứ hoàn thành/, 'Việc xảy ra trước một việc quá khứ khác: had + V-ed.'],
  [/bị động/, 'Sau chỗ trống không có tân ngữ, hoặc có by, thì nghĩ ngay tới bị động: be + V-ed.'],
  [/giới từ|prep/, 'Sau giới từ (of, for, by, without, before) là V-ing.'],
  [/to V/, 'Trả lời "để làm gì?" thì dùng to V. Sau plan, decide, aim, would like cũng là to V.'],
  [/modal/, 'Sau will, can, must, should là V nguyên mẫu.'],
  [/rút gọn|phân từ/, 'Câu đã có động từ chính thì chọn V-ing (tự làm) hoặc V-ed (được làm).'],
  [/hoàn thành/, 'since + mốc, for + khoảng thời gian, so far, recently: have/has + V-ed.'],
  [/số ít|số nhiều|hòa hợp|S \+ V/, 'Che các cụm of, in, with... đi để thấy chủ ngữ thật, rồi xét số ít hay số nhiều.'],
  [/điều kiện/, 'Trong vế if thường không dùng will: if + hiện tại, vế kia will + V.'],
  [/tương lai/, 'tomorrow, next week, starting next...: will + V.'],
  [/quá khứ/, 'yesterday, last week, ago: quá khứ đơn, V-ed.'],
  [/mệnh lệnh/, 'Không có chủ ngữ, hay bắt đầu bằng please, thì dùng V nguyên mẫu.'],
  [/song song/, 'Hai bên and, or phải cùng một dạng.'],
  [/./, 'Tìm mốc thời gian trước: last là quá khứ, since là hoàn thành, next là tương lai.'],
];
const LINKS: Rules = [
  [/^Từ nối/, 'Che từ nối đi rồi so 2 câu: thêm ý (moreover), trái ý (however) hay kết quả (therefore)?'],
  [/cặp|\.\.\./, 'Nhớ theo cặp: both...and, either...or, neither...nor, not only...but also, between...and.'],
  [/^Giới.*hoàn thành/, 'since + mốc thời gian, for + khoảng thời gian, đi với have + V-ed.'],
  [/^Giới.*(thời gian|thời hạn)/, 'at + giờ, on + ngày, in + tháng/năm, within + khoảng thời gian.'],
  [/^Giới.*(nơi chốn|địa điểm)/, 'at + điểm, on + bề mặt, in + bên trong, along + dọc theo, throughout + khắp nơi.'],
  [/^Giới.*(collocation|động từ|tính từ|cụm)/, 'Nhìn từ sát chỗ trống: nhiều động từ, tính từ đi với giới từ cố định, nhớ cả cụm.'],
  [/nguyên nhân/, 'because of, due to + N. because, since + S + V.'],
  [/nhượng bộ|tương phản|đối lập/, 'despite, in spite of + N. although, even though + S + V.'],
  [/điều kiện/, 'if, unless (= if not), once, as long as + S + V.'],
  [/mục đích/, 'so that + S + can/will + V. in order to + V. for + N.'],
  [/^Liên.*thời gian/, 'when, while, before, after, until, as soon as + S + V. Vế này không dùng will.'],
  [/^Giới/, 'Dịch nhanh quan hệ hai bên chỗ trống: thời gian, nơi chốn, cách thức hay lý do?'],
  [/./, 'Dịch nhanh hai vế: lý do, trái ngược, điều kiện hay thời gian?'],
];
const PRONOUNS: Rules = [
  [/phản thân/, 'Người làm và người nhận là một, hoặc câu đã đủ mà cần nhấn mạnh, thì chọn -self.'],
  [/quan hệ|^Mệnh đề/, 'Người: who, whom. Vật: which. Ngay sau là danh từ: whose. Sau dấu phẩy không dùng that.'],
  [/hạn định|bất định/i, 'each, every + N số ít. many, few, several + N số nhiều. much, little + N không đếm được.'],
  [/sở hữu \+ N|tính từ sở hữu/, 'Ngay sau là danh từ thì chọn my, your, his, her, its, our, their.'],
  [/chủ ngữ/, 'Ngay sau là động từ chia thì: chọn I, he, she, it, we, they.'],
  [/tân ngữ/, 'Sau động từ hoặc giới từ: chọn me, him, her, us, them.'],
  [/sở hữu/, 'Không có danh từ phía sau thì chọn mine, yours, hers, theirs.'],
  [/./, 'Tìm danh từ được thay thế: người hay vật, số ít hay số nhiều?'],
];
const WORDS: Rules = [
  [/trạng từ/i, 'Tìm động từ hoặc tính từ mà trạng từ bổ nghĩa, ghép thử 2 từ đó với nhau.'],
  [/\+ (to|with|for|on|against|of|in|into|about|over|that|giới từ)/, 'Xem từ ngay sau chỗ trống (to, for, with...): chỉ vài từ đi được với nó.'],
  [/ghép|collocation|cụm/, 'Đây là cụm cố định, nhớ cả cụm chứ đừng nhớ từng từ.'],
  [/ngữ cảnh/, 'Đáp án nằm ở câu bên cạnh: tìm từ được nhắc lại hoặc từ cùng nghĩa.'],
  [/./, 'Đừng dịch cả câu. Ghép từng đáp án với 1 từ đi chung, nghe xuôi thì chọn.'],
];
const SENTENCE = 'Tìm this, these, it, also, however trong đáp án: chúng phải nối được với câu ngay trước.';
const READING: Rules = [
  [/NOT/, '3 đáp án có trong bài. Tìm thấy cái nào thì gạch cái đó, còn lại là đáp án.'],
  [/^Tra bảng|bảng/, 'Dò đúng dòng và cột, nhớ đọc cả ghi chú nhỏ dưới bảng.'],
  [/^(Mục đích|Chủ đề|Ý chính)/, 'Đọc tiêu đề và 2 câu đầu, tìm I am writing to, we are pleased to. Đáp án chỉ đúng một chi tiết nhỏ là bẫy.'],
  [/^Kết hợp/, 'Tìm thứ có ở cả hai bài: tên, ngày, mã, loại. Đáp án chỉ dựa vào một bài thường là bẫy.'],
  [/^Từ đồng nghĩa/, 'Nghĩa quen nhất hay là bẫy. Thay từng đáp án vào câu gốc.'],
  [/^Hàm ý/, 'Đọc tin nhắn ngay trước: câu này đang trả lời chuyện gì?'],
  [/^Điền câu/, 'Tìm this, they, also, the + N trong câu cần điền: câu đứng trước phải nhắc tới nó.'],
  [/(yêu cầu|đề nghị|khuyến khích|lời khuyên|việc cần làm)/, 'Tìm please, must, should hoặc câu mệnh lệnh, hay nằm gần cuối bài.'],
  [/kèm/, 'Tìm attached, enclosed, included.'],
  [/^Chi tiết.*(lý do|nguyên nhân)/, 'Tìm because, due to, since, so. Bẫy là lý do của việc khác.'],
  [/^Chi tiết.*(thời gian|thời hạn)/, 'Dò mọi ngày giờ trong bài, xem mốc nào gắn với việc đang hỏi. Bẫy là ngày của việc khác.'],
  [/vấn đề/, 'Tìm however, but, unfortunately: vấn đề hay nằm ngay sau.'],
  [/^Suy luận.*(là ai|nơi làm|nghề|ngành|loại|công ty|người đọc|người nhận|đối tượng|khách hàng|sản phẩm|công việc)/, 'Gom các từ cùng một nghề trong bài rồi đoán, bài sẽ không nói thẳng.'],
  [/việc (tiếp theo|sẽ làm)/, 'Nhìn câu cuối: I will, let me, going to.'],
  [/indicated|mention|stated|true|suggest|implied|inferred/i, 'Lấy từ khóa của từng đáp án dò trong bài. Bài không nhắc tới hoặc nói ngược lại thì bỏ.'],
  [/^Suy luận/, 'Chỉ chọn điều có bằng chứng. Đáp án có all, only, never thì kiểm tra kỹ.'],
  [/./, 'Đáp án đúng thường được viết lại bằng từ khác. Thấy trùng y nguyên từ thì kiểm tra kỹ.'],
];

const match = (rules: Rules, text: string) => rules.find(([pattern]) => pattern.test(text))?.[1];

export function tipFor({ kind, options, answer }: Question, part: Part): string {
  if (part === 7) return match(READING, kind)!;
  const group = kindOf(kind, part), words = options.map((o) => o[0].toLowerCase()), pos = options.map((o) => o[1]);
  if (group === 'Điền câu') return SENTENCE;
  if (group === 'Dạng động từ') return match(VERBS, kind)!;
  if (group === 'Đại từ, từ hạn định') {
    // "sở hữu" alone may mean either form, so the answer decides.
    if (/\(sở hữu/.test(kind)) return match(PRONOUNS, /^(mine|yours|hers|ours|theirs)$/.test(words[answer]) ? 'sở hữu' : 'sở hữu + N')!;
    return match(PRONOUNS, kind)!;
  }
  if (group === 'Từ vựng') return match(WORDS, kind)!;
  if (group === 'Giới từ, liên từ') {
    if (words.includes('by') && words.includes('until')) return 'by: xong trước hạn. until: kéo dài tới mốc đó.';
    if (!/^Từ nối/.test(kind) && pos.includes('prep') && pos.includes('conj')) return 'Sau chỗ trống có S + V: although, because, while. Chỉ có cụm danh từ: despite, because of, during.';
    return match(LINKS, kind)!;
  }
  return match(FORMS, kind) ?? match(WORD_FORMS, pos[answer]) ?? 'So đuôi của 4 đáp án để biết từng từ loại, đừng dịch cả câu.';
}
