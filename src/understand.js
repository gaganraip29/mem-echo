// understand.js — turns a spoken sentence (English, Hindi, Hinglish or Kannada) into an intent.
// Pure functions only, so it runs in the browser and in Node tests.

// ---------- text normalisation ----------

const DEVANAGARI = /[ऀ-ॿ]/;
const KANNADA = /[ಀ-೿]/;

export function norm(text) {
  return String(text || '')
    .normalize('NFC')
    .replace(/[‌‍]/g, '') // zero-width joiners: ಪಾಸ್‌ಬುಕ್ == ಪಾಸ್ಬುಕ್
    .replace(/[೦-೯]/g, (d) => String(d.charCodeAt(0) - 0x0ce6)) // Kannada digits -> 0-9
    .toLowerCase()
    .replace(/़/g, '') // nukta: फ़ -> फ
    .replace(/ँ/g, 'ं') // chandrabindu -> anusvara: कहाँ -> कहां
    .replace(/['‘’]/g, '')
    .replace(/(\d)[:.](\d)/g, '$1∶$2') // keep times like 8:30 / 8.30
    .replace(/[.,!?;:"“”()\-–—।|]/g, ' ')
    .replace(/∶/g, ':')
    .replace(/\s+/g, ' ')
    .trim();
}

// Kannada glues endings onto words (ಕನ್ನಡಕ -> ಕನ್ನಡಕವನ್ನು, ಎಲ್ಲಿ -> ಎಲ್ಲಿದೆ), so a Kannada phrase
// matches at the start of a word; other phrases must match whole words.
function has(text, phrase) {
  if (KANNADA.test(phrase)) return (' ' + text).includes(' ' + phrase);
  return (' ' + text + ' ').includes(' ' + phrase + ' ');
}

function hasAny(text, phrases) {
  return phrases.some((p) => has(text, norm(p)));
}

// ---------- items ----------

export const ITEMS = {
  spectacles: { en: 'spectacles', hi: 'चश्मा', kn: 'ಕನ್ನಡಕ', words: ['spectacles', 'specs', 'glasses', 'eyeglasses', 'reading glasses', 'chashma', 'chasma', 'chashmaa', 'chashme', 'ainak', 'चश्मा', 'चश्मे', 'ऐनक', 'ಕನ್ನಡಕ'] },
  keys: { en: 'keys', hi: 'चाबी', kn: 'ಕೀಲಿ', words: ['keys', 'key', 'chabi', 'chaabi', 'chabhi', 'chaabhi', 'chabiyan', 'चाबी', 'चाबियां', 'चाभी', 'ಕೀಲಿ', 'ಬೀಗದ ಕೈ', 'ಚಾವಿ'] },
  wallet: { en: 'wallet', hi: 'बटुआ', kn: 'ಪರ್ಸ್', words: ['wallet', 'purse', 'batua', 'batuaa', 'बटुआ', 'पर्स', 'वॉलेट', 'ಪರ್ಸ್', 'ವ್ಯಾಲೆಟ್'] },
  medicine: { en: 'medicine', hi: 'दवाई', kn: 'ಮಾತ್ರೆ', words: ['medicines', 'medicine', 'tablets', 'tablet', 'pills', 'dawai', 'dawaai', 'dawa', 'davai', 'goli', 'goliyan', 'दवाई', 'दवा', 'गोली', 'गोलियां', 'ಮಾತ್ರೆ', 'ಔಷಧ', 'ಗುಳಿಗೆ'] },
  'hearing aid': { en: 'hearing aid', hi: 'सुनने की मशीन', kn: 'ಶ್ರವಣ ಯಂತ್ರ', words: ['hearing aid', 'hearing machine', 'sunne ki machine', 'सुनने की मशीन', 'ಶ್ರವಣ ಯಂತ್ರ', 'ಕಿವಿ ಮಷೀನ್'] },
  dentures: { en: 'dentures', hi: 'बत्तीसी', kn: 'ಹಲ್ಲಿನ ಸೆಟ್', words: ['dentures', 'false teeth', 'battisi', 'बत्तीसी', 'नकली दांत', 'ಹಲ್ಲಿನ ಸೆಟ್', 'ಕೃತಕ ಹಲ್ಲು'] },
  phone: { en: 'phone', hi: 'फोन', kn: 'ಫೋನ್', words: ['mobile phone', 'phone', 'mobile', 'फोन', 'मोबाइल', 'ಫೋನ್', 'ಮೊಬೈಲ್'] },
  remote: { en: 'TV remote', hi: 'रिमोट', kn: 'ರಿಮೋಟ್', words: ['tv remote', 'remote', 'रिमोट', 'ರಿಮೋಟ್'] },
  passbook: { en: 'passbook', hi: 'पासबुक', kn: 'ಪಾಸ್‌ಬುಕ್', words: ['passbook', 'pass book', 'pension book', 'bank book', 'पासबुक', 'ಪಾಸ್ಬುಕ್', 'ಪಾಸ್ ಬುಕ್'] },
  umbrella: { en: 'umbrella', hi: 'छाता', kn: 'ಛತ್ರಿ', words: ['umbrella', 'chhata', 'chata', 'chaata', 'छाता', 'ಛತ್ರಿ', 'ಕೊಡೆ'] },
  charger: { en: 'charger', hi: 'चार्जर', kn: 'ಚಾರ್ಜರ್', words: ['phone charger', 'charger', 'चार्जर', 'ಚಾರ್ಜರ್'] },
};

// all (word, canon) pairs, longest first so "phone charger" beats "phone"
const ITEM_WORDS = Object.entries(ITEMS)
  .flatMap(([canon, v]) => v.words.map((w) => [norm(w), canon]))
  .sort((a, b) => b[0].length - a[0].length);

/** First known item mentioned in the text: { word, canon } or null. */
export function findItemWord(text) {
  const t = norm(text);
  for (const [w, canon] of ITEM_WORDS) if (has(t, w)) return { word: w, canon };
  return null;
}

const LEADING_FILLER = ['my', 'the', 'our', 'a', 'mera', 'meri', 'mere', 'apna', 'apni', 'apne', 'maine', 'main', 'mai', 'मेरा', 'मेरी', 'मेरे', 'अपना', 'अपनी', 'अपने', 'मैंने', 'मैं', 'ನನ್ನ', 'ನಮ್ಮ', 'ನಾನು'].map(norm);
// A known item word, also with a Kannada ending glued on ("ಕನ್ನಡಕವನ್ನು" is "ಕನ್ನಡಕ").
const sameItem = (w, p) => w === p || (KANNADA.test(w) && p.startsWith(w) && !p.slice(w.length).includes(' '));

function stripLeading(phrase) {
  let words = norm(phrase).split(' ').filter(Boolean);
  while (words.length > 1 && LEADING_FILLER.includes(words[0])) words.shift();
  return words.join(' ');
}

/**
 * Key used to store and replace an item.
 * Pure synonyms collapse to one key ("glasses" == "chashma" == "spectacles");
 * anything more specific ("car keys", "blue bag") keeps the user's own words.
 */
export function itemKey(phrase) {
  const p = stripLeading(phrase);
  const hit = ITEM_WORDS.find(([w]) => sameItem(w, p));
  return hit ? hit[1] : p;
}

/** Canonical family of an item phrase ("car keys" -> "keys"), or null. */
export function itemCanon(phrase) {
  const hit = findItemWord(phrase);
  return hit ? hit.canon : null;
}

export function itemLabel(phrase, lang) {
  const p = stripLeading(phrase);
  const hit = ITEM_WORDS.find(([w]) => sameItem(w, p));
  if (hit) return ITEMS[hit[1]][lang] || ITEMS[hit[1]].en;
  return p;
}

// ---------- language ----------

const HINGLISH = ['hai', 'hain', 'mera', 'meri', 'mere', 'kahan', 'kaha', 'kidhar', 'rakha', 'rakhi', 'rakhe', 'kya', 'kaun', 'kon', 'nahi', 'nahin', 'haan', 'ke', 'mein', 'me', 'ki', 'ko', 'aaj', 'li', 'liya', 'kha', 'gaya', 'paas', 'upar', 'neeche', 'andar', 'sahi', 'galat', 'maine', 'wala', 'wali', 'mujhe', 'muje', 'baje', 'karna', 'karni', 'yaad', 'dilana', 'rakhna', 'bataya', 'batana', 'tha', 'thi', 'shaam', 'subah', 'raat', 'abhi', 'kal', 'bare', 'baare', 'hoga', 'kar', 'diya', 'karo'];

export function detectLang(text) {
  if (KANNADA.test(text)) return 'kn';
  if (DEVANAGARI.test(text)) return 'hi';
  const words = norm(text).split(' ');
  const hits = words.filter((w) => HINGLISH.includes(w)).length;
  // "Hey Ko, can you tell me the number" is English: "ko" and "me" alone must not outvote it.
  const english = words.filter((w) => ENGLISH_COMMON.has(w)).length;
  if (hits >= 2 && hits >= english) return 'hi';
  return words.length <= 2 && hits >= 1 && !english ? 'hi' : 'en';
}
const ENGLISH_COMMON = new Set(['the', 'a', 'an', 'is', 'are', 'was', 'can', 'could', 'you', 'your', 'tell', 'what', 'where', 'when', 'who', 'did', 'do', 'does', 'have', 'has', 'my', 'i', 'to', 'at', 'in', 'on', 'of', 'and', 'please', 'number', 'today', 'tomorrow', 'need', 'take', 'took', 'this', 'that', 'it', 'for', 'with', 'about']);

// ---------- yes / no ----------

const NO_WORDS = ['no', 'nope', 'wrong', 'not correct', 'not right', 'incorrect', 'galat', 'nahi', 'nahin', 'na', 'nai', 'नहीं', 'ना', 'गलत'];
const YES_WORDS = ['yes', 'yeah', 'yep', 'correct', 'right', 'that is right', 'ok', 'okay', 'sahi', 'sahi hai', 'haan', 'han', 'ha', 'haa', 'ji', 'ji haan', 'theek', 'thik', 'theek hai', 'हां', 'हा', 'सही', 'जी', 'ठीक', 'ठीक है', 'ಹೌದು', 'ಹೂಂ', 'ಹೂ', 'ಸರಿ', 'ಆಯ್ತು', 'ಆಯಿತು', 'ಓಕೆ'];
// Kannada "no" words are matched whole ("ಇಲ್ಲ" no, but "ಇಲ್ಲಿ" here).
const NO_KN = new Set(['ಇಲ್ಲ', 'ಇಲ್ಲಾ', 'ಬೇಡ', 'ಬೇಡಾ', 'ತಪ್ಪು', 'ಸರಿಯಿಲ್ಲ', 'ಸರಿ ಇಲ್ಲ']);

export function yesNo(text) {
  const t = norm(text);
  if (!t) return null;
  if (hasAny(t, NO_WORDS) || t.split(' ').some((w) => NO_KN.has(w)) || t.includes('ಸರಿ ಇಲ್ಲ')) return 'no';
  if (hasAny(t, YES_WORDS)) return 'yes';
  return null;
}

// ---------- intents ----------

const DONE_WORDS = ['done', 'taken', 'i took it', 'took it', 'i have taken', 'i took', 'finished', 'le li', 'le liya', 'le li hai', 'le liya hai', 'kha li', 'kha liya', 'kha li hai', 'ho gaya', 'ho gya', 'haan', 'yes', 'ले ली', 'ले लिया', 'खा ली', 'खा लिया', 'हो गया', 'हां', 'ಆಯ್ತು', 'ಆಯಿತು', 'ಮುಗಿಯಿತು', 'ತಗೊಂಡೆ', 'ತೆಗೆದುಕೊಂಡೆ', 'ಹೌದು'];
const FIND_WORDS = ['kho gaya', 'kho gayi', 'kho gai', 'nahi mil raha', 'nahi mil rahi', 'nahi mil rahe', 'mil nahi raha', 'mil nahi rahi', 'cant find', 'cannot find', 'can not find', 'i lost my', 'misplaced', 'खो गया', 'खो गई', 'नहीं मिल रहा', 'नहीं मिल रही', 'where', 'wheres', 'kahan', 'kahaan', 'kaha hai', 'kaha he', 'kidhar', 'kaha rakha', 'kahan rakha', 'have you seen', 'find my', 'कहां', 'किधर', 'कहा है', 'कहा रखा', 'ಎಲ್ಲಿ', 'ಸಿಗುತ್ತಿಲ್ಲ', 'ಸಿಗ್ತಿಲ್ಲ', 'ಕಾಣುತ್ತಿಲ್ಲ', 'ಕಾಣ್ತಿಲ್ಲ', 'ಕಳೆದು ಹೋಗಿದೆ', 'ಕಳೆದುಹೋಗಿದೆ'];
const TODAY_WORDS = ['ಇವತ್ತು ಏನಾಯ', 'ಇಂದು ಏನಾಯ', 'ಇವತ್ತು ಏನು ಮಾಡಿದೆ', 'ಇಂದು ಏನು ಮಾಡಿದೆ', 'ನನ್ನ ದಿನ ಹೇಗ', 'ನನ್ನ ದಿನ ಕೇಳಿಸು', 'ನಿನ್ನೆ ಏನಾಯ', 'ನಿನ್ನೆ ಏನು ಮಾಡಿದೆ','what did i do today', 'what happened today', 'my day', 'today summary', 'what did i do', 'summarize my day', 'summarise my day', 'summary of my day', 'summarize today', 'what did i talk about', 'how was my day', 'what happened yesterday', 'summarize yesterday', 'aaj kya', 'aaj maine kya', 'aaj kya kiya', 'aaj kya hua', 'aaj ka summary', 'kal kya hua', 'आज क्या', 'आज मैंने क्या', 'आज क्या हुआ', 'कल क्या हुआ'];
const YESTERDAY = ['yesterday', 'kal kya hua', 'kal maine kya', 'कल क्या हुआ', 'कल मैंने क्या', 'ನಿನ್ನೆ'];
// "Record this conversation": a visit, advice, a family discussion, a call on speaker.
const RECORD_START = ['start listening', 'listen all day', 'listen to my day', 'start taking notes', 'sunna shuru', 'सुनना शुरू', 'start recording', 'record this', 'record this conversation', 'record conversation', 'record the conversation', 'remember this conversation', 'conversation start', 'start conversation', 'doctor visit', 'doctor visit start', 'start doctor visit', 'meeting start', 'start meeting', 'recording shuru', 'record karo', 'baat record karo', 'रिकॉर्डिंग शुरू', 'रिकॉर्ड करो', 'बात रिकॉर्ड करो', 'ಕೇಳಲು ಶುರು', 'ಕೇಳೋಕೆ ಶುರು', 'ರೆಕಾರ್ಡ್ ಶುರು', 'ರೆಕಾರ್ಡಿಂಗ್ ಶುರು', 'ರೆಕಾರ್ಡ್ ಮಾಡು', 'ಮಾತುಕತೆ ರೆಕಾರ್ಡ್'];
const RECORD_STOP = ['stop listening', 'stop taking notes', 'sunna band', 'सुनना बंद', 'stop recording', 'recording stop', 'stop the recording', 'conversation over', 'conversation stop', 'stop conversation', 'doctor visit stop', 'stop doctor visit', 'stop visit', 'visit stop', 'visit over', 'meeting over', 'recording band', 'recording khatam', 'band karo recording', 'रिकॉर्डिंग बंद', 'रिकॉर्डिंग खत्म', 'ಕೇಳುವುದು ನಿಲ್ಲಿಸು', 'ಕೇಳೋದು ನಿಲ್ಲಿಸು', 'ರೆಕಾರ್ಡ್ ನಿಲ್ಲಿಸು', 'ರೆಕಾರ್ಡಿಂಗ್ ನಿಲ್ಲಿಸು', 'ರೆಕಾರ್ಡಿಂಗ್ ಮುಗಿಸು', 'ಮಾತುಕತೆ ಮುಗಿಯಿತು'];
const NOTE_START = /^(?:please\s+)?(?:remember|note|yaad rakhna|yaad rakho|yaad rakhiye|याद रखना|याद रखो|याद रखिए)\s+(?:that\s+|ki\s+|कि\s+)?(.+)$/;
// "<something> ನೆನಪಿಟ್ಟುಕೋ" (remember that …): Kannada puts the verb last
const NOTE_END = /^(.+?)\s+(?:yaad rakhna|yaad rakho|yaad rakhiye|याद रखना|याद रखो|याद रखिए|(?:ಅಂತ\s+|ಎಂದು\s+)?ನೆನಪಿಟ್ಟು\S*|(?:ಅಂತ\s+|ಎಂದು\s+)?ನೆನಪಲ್ಲಿ\s+ಇಟ್ಟು\S*)$/;
const ASK_NOTE = [
  /^(?:(?:can|could|would|will)\s+you\s+|please\s+)*(?:tell|show|give|read|get|find)\s+(?:me\s+)?(?:the\s+|my\s+)?(.+?\s+(?:number|phone|address|pata|no))$/,
  /^(?:(?:can|could|would|will)\s+you\s+|please\s+)*(?:tell|show|give|read)\s+me\s+(?:the\s+|my\s+)?(.+)$/,
  /^(?:what is|whats|what s)\s+(?:the\s+|my\s+)?(.+?\s+(?:number|phone|address))$/,
  /^(.+?)\s+(?:ka|ki|ke|का|की|के)\s+(number|phone|address|pata|नंबर|पता)(?:\s+(?:kya hai|batao|bolo|bataiye|क्या है|बताओ))?$/,
  /^((?:[a-z]+\s+){1,2}(?:number|phone number|address))$/,
  /\bwhat did i (?:say|tell you|note|record) about\s+(.+)$/,
  /\bwhat do you know about\s+(.+)$/,
  /\bwhat is\s+(.+?)\s+(?:number|phone number|address)$/,
  /\bwhat did\s+(?!i\b)(.+?)\s+(?:say|tell me|tell|ask|want)\b/,
  /\bwhen is\s+(.+)$/,
  /^(.+?)\s+(?:ke bare mein|ke baare mein|ke baare me|ke bare me|के बारे में)\s+(?:kya|क्या)/,
  /^(.+?)\s+(?:ne|ने)\s+(?:kya|क्या)\s+(?:kaha|bola|bataya|कहा|बोला|बताया)/,
  // Kannada: "ರಮೇಶ್ ನಂಬರ್ ಏನು", "ರಮೇಶ್ ಅವರ ನಂಬರ್ ಹೇಳಿ", "ಬ್ಯಾಂಕ್ ಬಗ್ಗೆ ಏನು ಹೇಳಿದ್ದೆ", "ಡಾಕ್ಟರ್ ಏನು ಹೇಳಿದರು"
  /^(.+?\s+(?:ಅವರ\s+)?(?:ನಂಬರ್|ಫೋನ್ ನಂಬರ್|ವಿಳಾಸ|ಅಡ್ರೆಸ್))(?:\s+(?:ಏನು|ಹೇಳಿ|ಹೇಳು|ಕೊಡಿ|ಕೊಡು|ಬೇಕು))?$/,
  /^(.+?)\s+ಬಗ್ಗೆ\s+(?:ಏನು|ಏನೇನು)/,
  /^(.+?)\s+ಏನು\s+(?:ಹೇಳಿದ|ಹೇಳಿದ್ದ|ಅಂದ|ಹೇಳಿದರು|ಹೇಳಿದ್ರು)\S*$/,
];
const TODO_ASK = ['remaining tasks', 'pending tasks', 'tasks that i have to do', 'tasks i have to do', 'things i have to do', 'tasks for today', 'what i have to do today', 'what did i forget to do', 'what do i need to do', 'what do i have to do', 'what should i do', 'my to do', 'to do list', 'todo list', 'my todo', 'my tasks', 'what are my tasks', 'what is pending', 'aaj kya karna hai', 'kya kya karna hai', 'mujhe kya karna hai', 'kya karna hai', 'आज क्या करना है', 'क्या करना है', 'क्या क्या करना है', 'ಏನು ಮಾಡಬೇಕು', 'ಏನೇನು ಮಾಡಬೇಕು', 'ಏನು ಮಾಡ್ಬೇಕು', 'ಮಾಡಬೇಕಾದ ಕೆಲಸ', 'ಬಾಕಿ ಕೆಲಸ', 'ನನ್ನ ಕೆಲಸಗಳು'];
/** Phrases that make a sentence a to-do. Shared with notes.js. */
export const STRONG_TODO = ['need to', 'needs to', 'have to', 'has to', 'must', 'should', 'dont forget', 'do not forget', 'remember to', 'make sure', 'remind me', 'karna hai', 'karni hai', 'karne hai', 'karna padega', 'lana hai', 'laana hai', 'dena hai', 'lena hai', 'bhejna hai', 'jana hai', 'jaana hai', 'mat bhoolna', 'bhoolna mat', 'yaad se', 'yaad dilana', 'yaad dila dena', 'याद दिलाना', 'करना है', 'लाना है', 'देना है', 'लेना है', 'जाना है', 'मत भूलना', 'याद से'].map(norm);
// Kannada "must do": the ending ಬೇಕು is glued to the verb (ಕಟ್ಟಬೇಕು "must pay"); a lone "ಬೇಕು" only means "needed".
const KN_TODO = /[ಀ-೿]ಬೇಕು|[ಀ-೿]ಬೇಕಿದೆ|ಮರೆಯಬೇಡ|ಮರೀಬೇಡ|ಮರೆಯದೆ|ನೆನಪಿಸು/;
/** Does the sentence say something has to be done? Shared with notes.js. */
export const isStrongTodo = (text) => { const t = norm(text); return hasAny(t, STRONG_TODO) || KN_TODO.test(t); };

const QUESTION_START = ['what', 'when', 'where', 'who', 'whom', 'which', 'how', 'why', 'did', 'do', 'does', 'is', 'are', 'can', 'kya', 'kab', 'kahan', 'kaun', 'kaise', 'kyun', 'kitna', 'kitne', 'क्या', 'कब', 'कहां', 'कौन', 'कैसे', 'क्यों', 'कितना'];
// Kannada puts the question word anywhere ("ಮೀನಾ ಯಾರು"), or ends the verb with ಆ ("ತಗೊಂಡೆನಾ").
const KN_QUESTION = /(?:^|\s)(?:ಏನು|ಏನೇನು|ಯಾವಾಗ|ಎಲ್ಲಿ|ಯಾರು|ಯಾಕೆ|ಹೇಗೆ|ಎಷ್ಟು|ಯಾವ)|ನಾ$|ಾ$|ಇಲ್ವಾ$|ಇಲ್ಲವಾ$/;

/** Rough check: is this a question rather than something to note down? */
export function isQuestion(text) {
  if (/\?\s*$/.test(String(text))) return true;
  const t = norm(text);
  if (KANNADA.test(t) && KN_QUESTION.test(t)) return true;
  return QUESTION_START.includes(t.split(' ')[0]);
}
const REMIND_EN = /\bremind me\s+(?:to\s+)?(.+)$/;
const REMIND_HI = /(?:yaad dilana|yaad dila dena|yaad dilaana|याद दिलाना|याद दिला देना)/;
// "ಸಂಜೆ 7 ಗಂಟೆಗೆ ಮೀನಾಗೆ ಕರೆ ಮಾಡಲು ನೆನಪಿಸು" (remind me …): the verb is last
const REMIND_KN = /(?:\s+(?:ಅಂತ|ಎಂದು))?\s*(?:ನೆನಪಿಸು|ನೆನಪಿಸಿ|ನೆನಪು\s+ಮಾಡು|ನೆನಪು\s+ಮಾಡಿ)\S*$/;
const SAVE_VERBS_EN = 'kept|keep|keeping|put|putting|placed|place|left|leave|hid|hidden|stored|store|kept the|kept my';
const PREPS = 'on top of|in front of|next to|inside|into|onto|underneath|under|beneath|below|above|behind|beside|between|near|with|at|in|on';
const SAVE_VERBS_HI = ['rakh diya', 'rakh di', 'rakh diye', 'rakha', 'rakhaa', 'rakhi', 'rakhe', 'rakh', 'rakhdi', 'rakhdiya', 'रख दिया', 'रख दी', 'रख दिए', 'रखा', 'रखी', 'रखे', 'रख'].map(norm).sort((a, b) => b.length - a.length);
const TAIL_WORDS = ['hai', 'hain', 'he', 'h', 'tha', 'thi', 'the', 'है', 'हैं', 'था', 'थी', 'थे', 'now', 'today', 'abhi', 'अभी', 'ಈಗ', 'ಇದೆ', 'ಇವೆ'].map(norm);
// Kannada "I kept": ಇಟ್ಟೆ, ಇಟ್ಟಿದ್ದೇನೆ, ಇಟ್ಟಿದೀನಿ, ಇಟ್ಟಿದ್ದೀನಿ
const SAVE_VERB_KN = /^(?:ಇಟ್ಟ|ಇಟ್ಟಿ|ಇಡ್ತೀನಿ|ಇಡುತ್ತೇನೆ)/;

function stripTail(phrase) {
  let words = phrase.split(' ').filter(Boolean);
  while (words.length > 1 && TAIL_WORDS.includes(words[words.length - 1])) words.pop();
  return words.join(' ');
}

/** "I kept my spectacles in the top drawer" -> { item, place } or null. */
export function extractSave(text) {
  const t = norm(text);

  // English: "<verb> [my] <item> <prep> <place>"
  const en = t.match(new RegExp(`\\b(?:${SAVE_VERBS_EN})\\s+(?:the\\s+|my\\s+|our\\s+)?(.+?)\\s+((?:${PREPS})\\s+.+)$`));
  if (en) return { item: stripLeading(en[1]), place: stripTail(en[2]) };

  // English: "my glasses are in the drawer"
  const en2 = t.match(new RegExp(`^(?:my|the|our)\\s+(.+?)\\s+(?:is|are)\\s+((?:${PREPS})\\s+.+)$`));
  if (en2) return { item: stripLeading(en2[1]), place: stripTail(en2[2]) };

  // "spectacles are in the drawer": no "my", so only when the thing is a known household item
  const en3 = t.match(new RegExp(`^(.+?)\\s+(?:is|are)\\s+((?:${PREPS})\\s+.+)$`));
  if (en3 && findItemWord(en3[1])) return { item: stripLeading(en3[1]), place: stripTail(en3[2]) };

  // Hindi / Hinglish: "mera chashma almirah ke top drawer mein rakha hai"
  const verb = SAVE_VERBS_HI.find((v) => has(t, v));
  if (verb) {
    const padded = ' ' + t + ' ';
    const i = padded.indexOf(' ' + verb + ' ');
    const before = stripLeading(padded.slice(0, i).trim());
    const after = stripTail(padded.slice(i + verb.length + 2).trim());
    let item = null;
    let rest = before;
    const known = findItemWord(before);
    if (known) {
      item = known.word;
      rest = (' ' + before + ' ').replace(' ' + known.word + ' ', ' ').trim();
    } else if (before) {
      const words = before.split(' ');
      item = words.shift();
      rest = words.join(' ');
    }
    rest = rest.replace(/^(ko|को)\s+/, '');
    const place = stripTail(rest) || after;
    if (item && place && place !== item) return { item, place };
    if (item) return { item, place: null };
  }

  // Kannada: "ನನ್ನ ಕನ್ನಡಕ ಡ್ರಾಯರ್‌ನಲ್ಲಿ ಇಟ್ಟಿದ್ದೇನೆ" -> item, then place, then the verb
  const words = t.split(' ');
  const vi = words.findIndex((w) => SAVE_VERB_KN.test(w));
  if (vi > 0 && KANNADA.test(t)) {
    let before = words.slice(0, vi);
    while (before.length > 1 && LEADING_FILLER.includes(before[0])) before.shift();
    let item = null;
    const ki = before.findIndex((w, i) => ITEM_WORDS.some(([iw]) => sameItem(iw, w) || (iw.includes(' ') && before.slice(i).join(' ').startsWith(iw))));
    if (ki >= 0) {
      const iw = ITEM_WORDS.find(([x]) => sameItem(x, before[ki]) || (x.includes(' ') && before.slice(ki).join(' ').startsWith(x)))[0];
      item = iw;
      before = [...before.slice(0, ki), ...before.slice(ki + iw.split(' ').length)];
    } else {
      item = before.shift();
    }
    const place = stripTail(before.join(' '));
    return { item, place: place || null };
  }

  // English verb present but no place: "I kept my glasses"
  const enNoPlace = t.match(new RegExp(`\\b(?:${SAVE_VERBS_EN})\\s+(?:the\\s+|my\\s+|our\\s+)?(.+)$`));
  if (enNoPlace) return { item: stripLeading(enNoPlace[1]), place: null };
  return null;
}

/** "Where are my spectacles?" -> "spectacles" */
export function extractFind(text) {
  const t = norm(text);
  const en = t.match(/\bwhere(?:'s|s)?\s+(?:is|are|did i (?:keep|put|leave|place)|have i (?:kept|put|left|placed)|do i keep)?\s*(?:the\s+|my\s+)?(.+?)(?:\s+(?:kept|put|left|placed|gone|now|today))?$/);
  if (en && en[1]) return stripLeading(en[1]);
  const seen = t.match(/\b(?:have you seen|find)\s+(?:the\s+|my\s+)?(.+)$/);
  if (seen) return stripLeading(seen[1]);
  // Hinglish / Hindi: "<item> kahan hai"
  const lostThing = t.match(/\b(?:cant find|cannot find|can not find|i lost|misplaced)\s+(?:my\s+|the\s+)?(.+)$/);
  if (lostThing) return stripTail(stripLeading(lostThing[1]));
  const marker = ['nahi mil raha', 'nahi mil rahi', 'nahi mil rahe', 'mil nahi raha', 'mil nahi rahi', 'kho gaya', 'kho gayi', 'kho gai', 'नहीं मिल रहा', 'नहीं मिल रही', 'खो गया', 'खो गई', 'kahan', 'kahaan', 'kaha', 'kidhar', 'कहां', 'किधर', 'कहा'].find((m) => has(t, m));
  if (marker) {
    const before = (' ' + t + ' ').split(' ' + marker + ' ')[0].trim();
    if (before) return stripTail(stripLeading(before.replace(/\s+(ko|को)$/, '')));
  }
  // Kannada: "ನನ್ನ ಕನ್ನಡಕ ಎಲ್ಲಿದೆ", "ಕೀಲಿ ಸಿಗುತ್ತಿಲ್ಲ", "ಪರ್ಸ್ ಎಲ್ಲಿ ಇಟ್ಟೆ"
  const kn = t.match(/^(.+?)\s+(?:ಎಲ್ಲಿ|ಸಿಗುತ್ತಿಲ್ಲ|ಸಿಗ್ತಿಲ್ಲ|ಕಾಣುತ್ತಿಲ್ಲ|ಕಾಣ್ತಿಲ್ಲ|ಕಳೆದು)/);
  if (kn) {
    const knownKn = findItemWord(kn[1]);
    if (knownKn) return knownKn.word;
    return stripTail(stripLeading(kn[1].replace(/(?:ವನ್ನು|ನ್ನು)$/, '')));
  }
  const known = findItemWord(t);
  return known ? known.word : null;
}

/** "Who is Meena?" / "Meena kaun hai?" -> "meena" */
export function extractWho(text) {
  const t = norm(text);
  let m = t.match(/\bwho(?:'s|s)?\s+(?:is\s+)?(?:this\s+)?(.+)$/);
  if (m) return stripTail(m[1]);
  m = t.match(/^(.+?)\s+(?:kaun|kon|कौन)(?:\s|$)/);
  if (m) return stripTail(m[1]);
  m = t.match(/(?:kaun|kon|कौन)\s+(?:hai|है|hain|हैं)\s+(.+)$/);
  if (m) return stripTail(m[1]);
  m = t.match(/^(.+?)\s+ಯಾರು/) || t.match(/ಯಾರು\s+(.+)$/); // "ಮೀನಾ ಯಾರು" / "ಯಾರು ಮೀನಾ"
  if (m) return stripTail(m[1]);
  return null;
}

/**
 * Classify a transcript.
 * ctx: { ringing: boolean, recording: boolean }
 * returns { intent, ...details }
 */
// "Who are you / which AI model are you": answered, never saved as a note.
// "I'm lost" must be about the PERSON, never about a thing: "mera chashma kho gaya" is "where are my glasses".
const LOST = /^(?:please\s+)?(?:help|help me|help me please|i need help|please help)$|\b(?:i am|im|i m|i feel|i think i am|i think im) lost\b|\bi (?:dont|do not) know where i am\b|\bi (?:want|need) to go home\b|\btake me home\b|\bi cant find (?:my )?(?:way|home|house)\b|\b(?:main|mai|mein) (?:kho gaya|kho gayi|kho gai|bhatak gaya|bhatak gayi)\b|\bghar (?:jana|jaana) hai\b|\bghar le chalo\b|\b(?:raasta|rasta) bhool gay[ai]\b|^(?:madad|madad karo|bachao)$|मैं खो गया|मैं खो गई|रास्ता भूल|घर जाना है|^मदद$|^मदद करो$|ದಾರಿ ತಪ್ಪಿ|ಕಳೆದು ?ಹೋಗಿದ್ದೇನೆ|ಕಳೆದು ?ಹೋಗಿದೀನಿ|ಮನೆಗೆ ಹೋಗಬೇಕು|ನಾನು ಎಲ್ಲಿದ್ದೇನೆ ಗೊತ್ತಿಲ್ಲ|^ಸಹಾಯ(?: ಮಾಡಿ| ಮಾಡು)?$|^ಕಾಪಾಡಿ$/;
// "Did I eat lunch?" "Did I lock the door?" "Have I taken my tablet?" -> topic keeps the verb ("eat lunch").
const DID_EN = /^(?:(?:did|have|had) i|do you know if i)\s+(?:already\s+|just\s+|ever\s+)?(?!(?:say|tell|told|mention|ask|keep|kept|put|leave|left|got)\b)(.+)$/;
const HI_DONE_VERBS = 'kha liya|kha li|khaya|khayi|le li|le liya|li|liya|kar liya|kar li|kiya|ki|naha liya|naha li|nahaya|nahayi|pi li|pi liya|piya|pi|band kiya|band kar diya|lagaya|lagayi|ली|लिया|खाई|खाया|खा लिया|किया|नहाया|पी';
const DID_HI = new RegExp(`^kya\\s+(?:maine|mene|main|mai|मैंने|मैं)\\s+(.*?\\s*(?:${HI_DONE_VERBS}))(?:\\s+hai)?$|^(?:maine|mene|main|mai|मैंने|मैं)\\s+(.*?\\s*(?:${HI_DONE_VERBS}))(?:\\s+hai)?\\s+(?:kya|ya nahi|क्या|या नहीं)$|^(.*?\\s*(?:li|khayi|khaya|kiya))\\s+ya nahi$`);
// "I had lunch" "I took my BP tablet" "I called Meena" "maine khana kha liya" -> topic keeps the verb.
const DONE_EN = /^(?:i\s+)?(?:have\s+|just\s+|already\s+)*((?:took|taken|had(?!\s+to\b)|ate|eaten|finished|went|called|phoned|spoke|talked|watered|locked|brushed|washed|paid|bought|cleaned|cooked|drank|switched|turned|closed|fed|sent|met|visited|completed|bathed|showered)\b.*)$/;
const DONE_HI = new RegExp(`^(?:maine|mene|main|mai|मैंने|मैं)\\s+(.+?\\s*(?:${HI_DONE_VERBS}|ho gaya|ho gayi|bhej diya|de diya|ले ली|खा ली))(?:\\s+hai)?$`);
// Kannada: "ನಾನು ಮಾತ್ರೆ ತಗೊಂಡೆನಾ?" (did I take my tablet?) / "ನಾನು ಊಟ ಮಾಡಿದೆ" (I had lunch). The verb is last.
const KN_DONE_VERBS = 'ತೆಗೆದುಕೊಂಡ|ತಗೊಂಡ|ತಗೊಂಡಿ|ತಿಂದ|ತಿಂದಿ|ಮಾಡಿದ|ಮಾಡಿದ್ದ|ಮಾಡ್ದ|ಕುಡಿದ|ಹಾಕಿದ|ಹಾಕೊಂಡ|ಹಾಕಿಕೊಂಡ|ನುಂಗಿದ|ಮುಗಿಸಿದ|ಕಳಿಸಿದ|ಕಳುಹಿಸಿದ|ಕಟ್ಟಿದ|ಹೋಗಿದ್ದ|ಹೋದ';
const DID_KN = new RegExp(`^(?:ನಾನು\\s+|ನಾ\\s+)?(.*?)\\s*((?:${KN_DONE_VERBS})\\S*(?:ನಾ|ಾ))(?:\\s+(?:ಇಲ್ಲವಾ|ಇಲ್ವಾ|ಇಲ್ಲವೋ))?$|^(?:ನಾನು\\s+|ನಾ\\s+)?(.*?)\\s*(?:${KN_DONE_VERBS})\\S*\\s+(?:ಇಲ್ಲವಾ|ಇಲ್ವಾ|ಇಲ್ಲವೋ)$`);
const DONE_KN = new RegExp(`^(?:ನಾನು\\s+|ನಾ\\s+)?(.+?\\s*(?:${KN_DONE_VERBS})\\S*)$`);
/** Kannada words with the same meaning as care.js's English ones, so "ಊಟ ಮಾಡಿದೆನಾ" finds "ನಾನು ಊಟ ಮಾಡಿದೆ". */
const KN_CANON = [
  ['tablet', ['ಮಾತ್ರೆ', 'ಗುಳಿಗೆ']], ['medicine', ['ಔಷಧ']], ['lunch', ['ಮಧ್ಯಾಹ್ನ']], ['dinner', ['ರಾತ್ರಿ']], ['breakfast', ['ತಿಂಡಿ']],
  ['meal', ['ಊಟ']], ['tea', ['ಕಾಫಿ', 'ಟೀ', 'ಚಹಾ']], ['bath', ['ಸ್ನಾನ']], ['walk', ['ವಾಕ್', 'ನಡಿಗೆ', 'ವಾಕಿಂಗ್']], ['call', ['ಫೋನ್', 'ಕರೆ']],
  ['lock', ['ಬೀಗ']], ['door', ['ಬಾಗಿಲ']], ['stove', ['ಗ್ಯಾಸ್', 'ಒಲೆ']], ['water', ['ನೀರ']], ['brush', ['ಹಲ್ಲು ಉಜ್ಜ', 'ಬ್ರಷ್']],
  ['did', ['ತೆಗೆದುಕೊಂಡ', 'ತಗೊಂಡ', 'ತಿಂದ', 'ಮಾಡಿದ', 'ಮಾಡ್ದ', 'ಕುಡಿದ', 'ಹಾಕಿದ', 'ಹಾಕೊಂಡ', 'ನುಂಗಿದ', 'ಮುಗಿಸಿದ']], ['my', ['ನಾನು', 'ನನ್ನ']], ['today', ['ಇವತ್ತು', 'ಇಂದು']],
];
/** One Kannada word -> its English canonical word (or the word itself). */
export function knCanon(word) {
  if (!KANNADA.test(word)) return word;
  const hit = KN_CANON.find(([, stems]) => stems.some((s) => word.startsWith(s)));
  return hit ? hit[0] : word;
}
const WHAT_DAY = /^(?:what|which) (?:day|date|month|year) is (?:it|today)\b|^(?:what is|whats|what s) (?:the )?(?:day|date|time|month|year)(?: today| now| right now)?$|^what time is it\b|^(?:what is|whats) today(?: s date)?$|^(?:todays date|what day today|what date today)$|^is it (?:morning|afternoon|evening|night)\b|aaj kaun sa din|aaj kya din hai|aaj (?:kya|kaun si) (?:tareekh|tarikh)|aaj ki (?:tareekh|tarikh)|^(?:abhi )?(?:kitne baje (?:hain|hai|hue)|kya time (?:hua|hai|ho gaya)|time kya (?:hua|hai))|आज कौन सा दिन|आज की तारीख|कितने बजे हैं|कितने बजे है|^क्या समय|(?:ಇವತ್ತು|ಇಂದು) (?:ಯಾವ|ಏನು) (?:ದಿನ|ವಾರ|ತಾರೀಖು|ದಿನಾಂಕ)|(?:ಇವತ್ತಿನ|ಇಂದಿನ) (?:ದಿನಾಂಕ|ತಾರೀಖು)|ಎಷ್ಟು ಗಂಟೆ|(?:ಟೈಮ್|ಸಮಯ) ಎಷ್ಟು|ಈಗ ಎಷ್ಟು ಹೊತ್ತು/;
const WHERE_AM_I = /\bwhere am i\b|\bwhat place is this\b|^where is this(?: place)?$|main kahan hoon|mai kahan hu|mein kahan hoon|मैं कहां हूं|मैं कहाँ हूँ|मै कहां हू|ನಾನು ಎಲ್ಲಿದ್ದೇನೆ|ನಾನು ಎಲ್ಲಿದೀನಿ|ನಾನು ಎಲ್ಲಿದ್ದೀನಿ|ನಾನು ಎಲ್ಲಿ ಇದ್ದೇನೆ|ಇದು ಯಾವ ಜಾಗ/;
const MESSAGES = /\b(?:play|any|my|new|read)\s+(?:my\s+|the\s+)?(?:voice\s+)?messages?\b|\bmessages?\s+(?:sunao|chalao|suna do)\b|\bkoi message\b|संदेश सुनाओ|मैसेज सुनाओ|(?:ಸಂದೇಶ|ಮೆಸೇಜ್)\S*\s+(?:ಕೇಳಿಸು|ಕೇಳಿಸಿ|ಪ್ಲೇ|ಓದು|ಇದೆಯಾ|ಬಂದಿದೆಯಾ)|ಹೊಸ (?:ಸಂದೇಶ|ಮೆಸೇಜ್)/;
const WHO_LIVES = /\bwho (?:lives|stays) (?:with me|here)\b|\bwho is at home\b|mere saath kaun|ghar mein kaun|घर में कौन|मेरे साथ कौन|ನನ್ನ ಜೊತೆ ಯಾರು|ಮನೆಯಲ್ಲಿ ಯಾರು/;
const ROUTINE = /\b(my routine|what should i do now|what do i do now|what is next|whats next|what next|aage kya karna|ab kya karna)\b|अब क्या करना|ಈಗ ಏನು ಮಾಡಬೇಕು|ಮುಂದೆ ಏನು ಮಾಡಬೇಕು|ನನ್ನ ದಿನಚರಿ/;
const ABOUT_KN = /(?:ನೀನು|ನೀವು) ಯಾರು|(?:ನಿನ್ನ|ನಿಮ್ಮ) ಹೆಸರು|(?:ನೀನು|ನೀವು) ಏನು ಮಾಡ(?:ಬಹುದು|ುತ್ತೀರಿ|ುತ್ತೀಯ)/;

const ABOUT_ECHO = /\b(who are you|what are you|which (?:ai|model|llm)|what (?:ai |llm )?model|are you (?:an? )?(?:ai|robot|chatgpt|human|bot)|(?:what is|whats|what s) your name|tumhara naam|aapka naam|what can you do|how do you work|aap kaun|tum kaun|tu kaun|aap kya kar sakte|tum kya kar sakte)\b/;
const CANCEL_ONLY = ['cancel', 'undo', 'delete', 'remove', 'wrong', 'not', 'correct', 'right', 'incorrect', 'galat', 'hai', 'hata', 'do', 'hatao', 'mita', 'nahi', 'no', 'nope', 'stop', 'never', 'mind', 'nevermind', 'chhodo', 'ರದ್ದು', 'ಮಾಡು', 'ಮಾಡಿ', 'ಬೇಡ', 'ತಪ್ಪು', 'ತೆಗೆ', 'ತೆಗೆದುಹಾಕು', 'ಅಳಿಸು', 'ಅಳಿಸಿ', 'ಇಲ್ಲ', 'ಸರಿ', 'ಕ್ಯಾನ್ಸಲ್'];
const CANCEL_KEY = ['cancel', 'undo', 'delete', 'remove', 'wrong', 'incorrect', 'galat', 'hatao', 'hata', 'mita', 'nahi', 'no', 'nope', 'not', 'never', 'nevermind', 'chhodo', 'stop', 'ರದ್ದು', 'ಬೇಡ', 'ತಪ್ಪು', 'ತೆಗೆ', 'ತೆಗೆದುಹಾಕು', 'ಅಳಿಸು', 'ಅಳಿಸಿ', 'ಕ್ಯಾನ್ಸಲ್'];
const ACK_ONLY = ['yes', 'yeah', 'yep', 'ok', 'okay', 'thanks', 'thank', 'you', 'haan', 'han', 'theek', 'hai', 'sahi', 'correct', 'right', 'hello', 'hi', 'hey', 'ಸರಿ', 'ಹೌದು', 'ಓಕೆ', 'ಧನ್ಯವಾದ', 'ಧನ್ಯವಾದಗಳು', 'ಥ್ಯಾಂಕ್ಸ್', 'ಹಲೋ', 'ನಮಸ್ಕಾರ'];
const FILLER = /\b(echo|please|that|it|this|is|the|ji)\b/g;
/** "cancel", "not correct cancel", "galat hai": only a cancel, so never saved as a note. */
export function isCancelOnly(text) {
  const s = norm(text).replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  const w = s.split(' ');
  return !!s && w.length <= 4 && w.every((x) => CANCEL_ONLY.includes(x)) && w.some((x) => CANCEL_KEY.includes(x));
}
export function isAckOnly(text) {
  const s = norm(text).replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  const w = s.split(' ');
  return !!s && w.length <= 3 && w.every((x) => ACK_ONLY.includes(x));
}

/** Spoken names and places are often misheard by a letter or two (rameshh, drawyer). */
export function similar(a, b) {
  if (a === b) return true;
  if (Math.min(a.length, b.length) < 4) return false;
  const max = Math.max(a.length, b.length) >= 8 ? 2 : 1;
  if (Math.abs(a.length - b.length) > max) return false;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return dp[a.length][b.length] <= max;
}
/** Does the text contain the word (allowing a letter or two wrong)? */
export function hasFuzzy(text, word) {
  return has(text, word) || text.split(' ').some((x) => similar(x, word));
}

// "Hey Echo, …": the wake words are often misheard ("Here you go", "Hey Ko", "Vehicles"), and the
// leftover words would hide the real request. Found with real recorded voice (tests/lookup.test.mjs).
const WAKE = /^(?:(?:hey|hi|hello|ok|okay|o)\s+)?(?:echo|eko|ekko|ecko|eco|echoes|cove|ko|keo|feiko|hecko)\b\s*/;
const RETRY_OK = new Set(['did_take', 'took_it', 'find_item', 'ask_note', 'todos', 'what_day', 'where_am_i', 'who_lives', 'who_is', 'today', 'set_reminder', 'messages', 'routine', 'save_item', 'about']);

export function classify(text, ctx = {}) {
  // "…tomorrow at 11 am, set a reminder" (often heard as "said a reminder"): an instruction, not content.
  const trailer = String(text || '').match(/^(.*?)[,.\s]+(?:please\s+)?(?:set|said|sat|put|add|make)\s+(?:a\s+|the\s+)?reminders?[.!]?\s*$/i);
  if (trailer && trailer[1].trim().split(/\s+/).length >= 3) {
    const r = classify(trailer[1], ctx);
    return r.intent === 'unknown' ? { ...r, clean: r.clean || trailer[1].trim() } : r;
  }
  const first = classifyCore(text, ctx);
  if (first.intent !== 'unknown') return first;
  const raw = String(text || '').trim();
  const t = norm(raw);
  // 1. a clear wake phrase: drop it; even a plain note should not start with "Hey Echo"
  const woke = t.match(WAKE);
  if (woke && t.length > woke[0].length) {
    const rest = t.slice(woke[0].length);
    const r = classifyCore(rest, ctx);
    return r.intent === 'unknown' ? { ...r, clean: raw.split(/\s+/).slice(woke[0].trim().split(' ').length).join(' ').replace(/^[,.!\s]+/, '') } : r;
  }
  // 2. a short lead-in sentence ("Here you go. Did I take…") or 1-2 stray words before a command.
  // Never for a to-do ("I have to put the files in the locker" must stay a to-do).
  if (isStrongTodo(t)) return first;
  const chunks = raw.split(/(?<=[.?!,])\s+/);
  const tries = [];
  if (chunks.length > 1 && chunks[0].split(/\s+/).length <= 3) tries.push(chunks.slice(1).join(' '));
  const words = raw.split(/\s+/);
  const sentenceTries = tries.length;
  for (let k = 1; k <= 2 && k < words.length - 1; k++) tries.push(words.slice(k).join(' '));
  for (let i = 0; i < tries.length; i++) {
    const r = classifyCore(tries[i], ctx);
    // dropping single words is riskier: only for questions and commands, not "where I kept it" / "I did it"
    if (RETRY_OK.has(r.intent) && (i < sentenceTries || !['save_item', 'took_it'].includes(r.intent))) return r;
  }
  return first;
}

function classifyCore(text, ctx = {}) {
  const t = norm(text);
  if (!t) return { intent: 'empty' };

  if (ctx.ringing && hasAny(t, DONE_WORDS)) return { intent: 'medicine_done' };

  if (ctx.recording) {
    if (hasAny(t, RECORD_STOP)) return { intent: 'record_stop' };
    return { intent: 'record_note' };
  }
  if (hasAny(t, RECORD_STOP)) return { intent: 'record_stop' };
  if (hasAny(t, RECORD_START)) return { intent: 'record_start' };
  if (ABOUT_ECHO.test(t) || ABOUT_KN.test(t)) return { intent: 'about' };
  if (isCancelOnly(t)) return { intent: 'cancel' };
  if (isAckOnly(t)) return { intent: 'ack' };

  // Memory-care intents: lost, did I take it, what day is it, where am I, routine.
  if (LOST.test(t)) return { intent: 'lost' };
  if (MESSAGES.test(t)) return { intent: 'messages' };
  const dt = t.match(DID_EN) || t.match(DID_HI);
  if (dt) return { intent: 'did_take', topic: (dt[1] || dt[2] || dt[3] || '').trim() };
  const dk = t.match(DID_KN); // the topic is what was done ("ಮಾತ್ರೆ"), else the verb ("ತಿಂದೆನಾ")
  if (dk) return { intent: 'did_take', topic: (dk[1] || dk[3] || dk[2] || '').trim() };
  if (WHAT_DAY.test(t)) return { intent: 'what_day' };
  if (WHERE_AM_I.test(t)) return { intent: 'where_am_i' };
  if (WHO_LIVES.test(t)) return { intent: 'who_lives' };
  if (ROUTINE.test(t)) return { intent: 'routine' };
  // A short past-tense statement is something done ("I had lunch"), not a note; long ones stay notes.
  const took = !isQuestion(text) && !isStrongTodo(t) && t.split(' ').length <= 10 && (t.match(DONE_EN) || t.match(DONE_HI) || t.match(DONE_KN));
  if (took) return { intent: 'took_it', topic: (took[1] || '').trim() };

  const remind = extractReminder(t);
  if (remind) return { intent: 'set_reminder', ...remind };

  if (hasAny(t, TODO_ASK)) return { intent: 'todos' };

  // "Tell me about my day" is the day summary, not a search for "my day".
  if (/^(?:please\s+)?(?:tell|show|read)\s+me\b/.test(t) && hasAny(t, TODAY_WORDS)) return { intent: 'today', offset: hasAny(t, YESTERDAY) ? -1 : 0 };
  for (const re of ASK_NOTE) {
    const m = t.match(re);
    if (m) return { intent: 'ask_note', topic: stripTail(stripLeading(m[1])) };
  }
  const note = t.match(NOTE_START) || t.match(NOTE_END);
  if (note) return { intent: 'save_note', note: note[1].trim() };

  if (hasAny(t, TODAY_WORDS)) return { intent: 'today', offset: hasAny(t, YESTERDAY) ? -1 : 0 };

  // "I have to put the files in the locker" is a to-do, not "where I kept it".
  if (isStrongTodo(t)) return { intent: 'unknown' };

  if (hasAny(t, FIND_WORDS)) {
    const phrase = extractFind(t);
    return phrase ? { intent: 'find_item', phrase } : { intent: 'unknown' };
  }

  if (/\bwho(?:'s|s)?\b/.test(t) || hasAny(t, ['kaun', 'kon', 'कौन', 'ಯಾರು'])) {
    const name = extractWho(t);
    if (name) return { intent: 'who_is', name };
  }

  const save = extractSave(t);
  if (save) return { intent: 'save_item', item: save.item, place: save.place };

  if (ctx.ringing) return { intent: 'ringing_other' };
  return { intent: 'unknown' };
}

// ---------- reminders by voice ----------

const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, saat: 7, aath: 8, nau: 9, das: 10, gyarah: 11, barah: 12 };

/**
 * Find a time in the sentence. Returns { hh, mm, inMinutes, phrase } or null.
 * Understands "at 7 pm", "7:30", "at 7 in the evening", "in 10 minutes",
 * "shaam 7 baje", "subah 8 baje", "10 minute baad".
 */
/** Kannada time words -> the words extractTime reads: "ಸಂಜೆ 7 ಗಂಟೆಗೆ" -> "evening 7 baje". */
export function knTime(text) {
  return text
    .replace(/(\d{1,3})\s*ನಿಮಿಷ\S*\s+(?:ಬಿಟ್ಟು|ಆದ\s+ಮೇಲೆ|ನಂತರ|ಆಮೇಲೆ)/g, 'in $1 minutes')
    .replace(/(\d{1,2})\s*ಗಂಟೆ\S*\s+(?:ಬಿಟ್ಟು|ಆದ\s+ಮೇಲೆ|ನಂತರ|ಆಮೇಲೆ)/g, 'in $1 hours')
    .replace(/(^|\s)(?:ಬೆಳಿಗ್ಗೆ|ಬೆಳಗ್ಗೆ|ಬೆಳಗ್ಗೆ|ಮುಂಜಾನೆ)(?=\s|$)/g, '$1morning')
    .replace(/(^|\s)ಮಧ್ಯಾಹ್ನ(?=\s|$)/g, '$1afternoon')
    .replace(/(^|\s)ಸಂಜೆ(?=\s|$)/g, '$1evening')
    .replace(/(^|\s)ರಾತ್ರಿ(?=\s|$)/g, '$1night')
    .replace(/(\d)\s*ಗಂಟೆ\S*/g, '$1 baje');
}

export function extractTime(text) {
  const t = knTime(norm(text)).replace(/\b(\d{1,2})\.(\d{2})\b/g, '$1:$2');
  const words = t.replace(/\b([a-z]+)\b/g, (w) => (NUM_WORDS[w] != null && !['do'].includes(w) ? String(NUM_WORDS[w]) : w));
  let m = words.match(/\b(?:in|after)\s+(\d{1,3})\s*(?:minutes?|mins?)\b/) || words.match(/\b(\d{1,3})\s*(?:minute|minutes|min|मिनट)\s*(?:baad|bad|mein|me|बाद|में)\b/);
  if (m) return { inMinutes: Number(m[1]), phrase: m[0] };
  m = words.match(/\b(?:in|after)\s+(\d{1,2})\s*(?:hours?|hrs?)\b/) || words.match(/\b(\d{1,2})\s*(?:ghante|ghanta|घंटे)\s*(?:baad|bad|बाद)\b/);
  if (m) return { inMinutes: Number(m[1]) * 60, phrase: m[0] };
  const re = /(?:\b(subah|savere|morning|dopahar|afternoon|shaam|sham|evening|raat|night|सुबह|दोपहर|शाम|रात)\s+)?(?:\bat\s+)?\b(\d{1,2})(?::(\d{2}))?\s*(am|pm|a m|p m|baje|bje|o clock|बजे)?(?:\s+(?:in the\s+)?(morning|afternoon|evening|night))?/g;
  m = [...words.matchAll(re)].find((x) => x[1] || x[4] || x[5] || x[3] || /\bat\s+\d/.test(x[0]));
  if (!m) return null;
  let hh = Number(m[2]);
  const mm = Number(m[3] || 0);
  if (hh > 23 || mm > 59) return null;
  const part = (m[1] || m[5] || '').trim();
  const ampm = (m[4] || '').replace(' ', '');
  const pm = ampm === 'pm' || /dopahar|afternoon|shaam|sham|evening|raat|night|दोपहर|शाम|रात/.test(part);
  const am = ampm === 'am' || /subah|savere|morning|सुबह/.test(part);
  if (pm && hh < 12) hh += 12;
  if (am && hh === 12) hh = 0;
  if (!pm && !am && hh >= 1 && hh <= 6) hh += 12; // "at 5" with no am/pm most likely means 5 pm
  return { hh, mm, phrase: m[0].trim() };
}

/** "Remind me to call Meena at 7 pm" -> { what, time } */
export function extractReminder(text) {
  const t = norm(text);
  let what = null;
  const en = t.match(REMIND_EN);
  if (en) what = en[1];
  else if (REMIND_HI.test(t)) what = t.replace(REMIND_HI, ' ').replace(/^(mujhe|muje|mujhko|मुझे)\s+/, '');
  else if (REMIND_KN.test(t)) what = t.replace(REMIND_KN, '').replace(/^(?:ನನಗೆ|ನಂಗೆ)\s+/, '');
  if (!what) return null;
  what = knTime(what);
  const time = extractTime(what);
  if (time) what = (' ' + what + ' ').replace(' ' + time.phrase + ' ', ' ');
  const tomorrow = /(?:^|\s)(?:tomorrow|kal|कल|ನಾಳೆ)(?=\s|$)/.test(what);
  what = what.replace(/(?:^|\s)(?:today|tonight|tomorrow|aaj|kal|आज|कल|ಇವತ್ತು|ಇಂದು|ನಾಳೆ)(?=\s|$)/g, ' ').replace(/\s+(?:ka|ki|ke|ko|का|की|के|को)\s*$/, '').replace(/\s+/g, ' ').trim();
  what = stripTail(what.replace(/\s+(?:hai|है)$/, ''));
  return { what: what || null, time, tomorrow };
}

export const TOPIC_STOP = new Set(['the', 'a', 'my', 'is', 'of', 'to', 'and', 'what', 'did', 'say', 'tell', 'me', 'show', 'give', 'read', 'ka', 'ki', 'ke', 'hai', 'kya', 'ne', 'mera', 'meri', 'about', 'number', 'phone', 'address', 'pata', 'no', 'का', 'की', 'के', 'है', 'ನಂಬರ್', 'ವಿಳಾಸ', 'ಅಡ್ರೆಸ್', 'ಅವರ', 'ಏನು', 'ಬಗ್ಗೆ', 'ನನ್ನ', 'ಹೇಳಿ', 'ಹೇಳು']);
export const wantsNumber = (topic) => /\b(number|phone|address|pata)\b|नंबर|पता|ನಂಬರ್|ವಿಳಾಸ|ಅಡ್ರೆಸ್/.test(norm(topic));
export function topicWords(topic) {
  return norm(topic).split(' ').filter((w) => w.length > 1 && !TOPIC_STOP.has(w));
}

/** Score saved notes against a topic; best first. */
export function searchNotes(notes, topic, getText = (n) => n.text) {
  const q = topicWords(topic);
  if (!q.length) return [];
  return notes
    .map((n) => ({ n, score: q.filter((w) => hasFuzzy(norm(getText(n)), w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.n.t - a.n.t)
    .map((x) => x.n);
}

// ---------- key points of a recorded conversation ----------

const KEY_POINT_WORDS = ['remember', 'tomorrow', 'tonight', 'next', 'call', 'phone', 'number', 'address', 'meet', 'meeting', 'bring', 'pay', 'buy', 'send', 'birthday', 'function', 'wedding', 'shaadi', 'date', 'o clock', 'kal', 'parso', 'yaad', 'zaroor', 'कल', 'याद', 'tablet', 'tablets', 'medicine', 'mg', 'dose', 'twice', 'once', 'daily', 'morning', 'night', 'evening', 'after food', 'before food', 'empty stomach', 'test', 'blood', 'scan', 'mri', 'ct', 'x ray', 'report', 'review', 'next visit', 'come back', 'follow up', 'weeks', 'week', 'days', 'month', 'months', 'stop', 'start', 'increase', 'reduce', 'avoid', 'walk', 'exercise', 'sleep', 'bp', 'sugar', 'pressure', 'diabetes', 'memory', 'dawai', 'goli', 'subah', 'raat', 'shaam', 'khane', 'test', 'दवा', 'गोली', 'सुबह', 'रात', 'टेस्ट', 'हफ्ते', 'दिन'];

export function keyPoints(segments, max = 5) {
  const sentences = segments
    .flatMap((s) => String(s).split(/(?<=[.?!।])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.split(' ').length >= 3);
  const scored = sentences.map((s, i) => {
    const t = norm(s);
    let score = KEY_POINT_WORDS.filter((k) => has(t, norm(k))).length * 2;
    if (/\d/.test(s)) score += 2;
    score += Math.min(s.split(' ').length, 20) / 20;
    return { s, i, score };
  });
  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
    .filter((x) => x.score > 1)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.s);
}
