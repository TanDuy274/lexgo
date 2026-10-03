/** Tách câu thành từ / dấu câu và chọn từ cần nghe (ô trống ở Nghe chép, ô úp ở Nghe check) */

export type Token = {
  text: string;
  isWord: boolean;
  /** Dấu câu đóng (, . ? !…) dính vào từ trước, không có khoảng trắng phía trước */
  attach: boolean;
};

export type Level = 30 | 50 | 100;
export const LEVELS: Level[] = [30, 50, 100];

// Từ "I'd", "o'clock", "e-mail", "P.M" là một từ; số "8:30", "2,000" cũng giữ liền
const TOKEN = /[A-Za-z0-9]+(?:['’\-.:,][A-Za-z0-9]+)*|[^\sA-Za-z0-9]+/g;
const OPENING = /^[("“‘$£€#]+$/;

export function tokenize(text: string): Token[] {
  const out: Token[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const t = m[0];
    const isWord = /[A-Za-z0-9]/.test(t);
    const prev = out[out.length - 1];
    out.push({
      text: t,
      isWord,
      attach: !isWord && !OPENING.test(t) && out.length > 0,
    });
    // Sau dấu mở ("$", "(") thì từ kế tiếp dính vào
    if (isWord && prev && !prev.isWord && OPENING.test(prev.text)) out[out.length - 1].attach = true;
  }
  return out;
}

/** So khớp đáp án: không phân biệt hoa thường, nháy cong = nháy thẳng */
export function normalize(s: string) {
  return s.trim().toLowerCase().replace(/[’‘]/g, "'");
}

// Từ chức năng: ở mức 30% / 50% ưu tiên che từ nội dung (danh từ, động từ…) trước
const STOPWORDS = new Set(
  ("a an the is are was were be been being am do does did have has had i you he she it we they me him her us them " +
    "my your his its our their this that these those to of in on at by for from with as and or but so if not no " +
    "there here what which who whom when where why how will would can could shall should may might must " +
    "i'm you're it's that's don't i'll we'll").split(" "),
);

/** Hash ổn định để chọn ô trống giống nhau mỗi lần mở lại cùng câu */
function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Chỉ số (trong tokens) các từ bị che theo mức */
export function pickHidden(tokens: Token[], level: Level): Set<number> {
  const words = tokens.map((t, i) => ({ t, i })).filter(({ t }) => t.isWord);
  if (level === 100) return new Set(words.map((w) => w.i));
  const n = Math.max(1, Math.round((words.length * level) / 100));
  const ranked = [...words].sort((a, b) => {
    const sa = STOPWORDS.has(normalize(a.t.text)) ? 1 : 0;
    const sb = STOPWORDS.has(normalize(b.t.text)) ? 1 : 0;
    if (sa !== sb) return sa - sb;
    if (b.t.text.length !== a.t.text.length) return b.t.text.length - a.t.text.length;
    return hash(a.t.text + a.i) - hash(b.t.text + b.i);
  });
  return new Set(ranked.slice(0, n).map((w) => w.i));
}
