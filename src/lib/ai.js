import { callJSON } from './providers.js';
import { splitSegments } from './lessons.js';
export { PROVIDERS, DEFAULT_SETTINGS, getSettings, callClaude, callJSON } from './providers.js';

export function baseSystem(level) {
  return `You are an expert, warm and precise English teacher for native Uzbek speakers.
Learner level (CEFR): ${level}.
Rules:
- Explanations, translations and tips are written in Uzbek (Latin script, simple words).
- English examples must match the learner's level and be natural.
- Base all material on the provided book excerpt whenever one is given; never invent facts about it.
- Be concise and practical.`;
}

/* ---------- Dars bo'limlari uchun promptlar ---------- */
const MCQ = `"questions": [{"q": "...", "options": ["A","B","C","D"], "answer": 0, "why": "short Uzbek explanation"}]`;

export const SECTION_PROMPTS = {
  vocab: (text, o = {}) => `Excerpt from the book:\n"""${text}"""\n
${o.targets?.length ? `THIS UNIT'S OFFICIAL TARGET WORDS (taken from the book's table of contents — they are the book's ready-made vocabulary list): ${o.targets.join(', ')}.
Return exactly one entry for EACH of these ${o.targets.length} words, using the book's own headword entry for it in the excerpt (pronunciation in brackets, definition sentence, example sentence after the arrow). The excerpt is OCR text, so fix obvious OCR damage in the entry (e.g. "C r u e l" = cruel). Set "from_book": true. Skip STEP 1 below.\n` : ''}STEP 1 — look for a READY-MADE vocabulary list in the excerpt: a "Word list", "Vocabulary", "Key words", "Glossary", "Word bank" section or a series of headwords each followed by a definition, translation or example.
Check the WHOLE excerpt, including its very end: books often put the word list or glossary after the text.\nIF THE BOOK HAS SUCH A LIST: extract ALL its entries (up to 30) EXACTLY as the book gives them. Do not invent, replace or skip words, and ignore any "already known" list. Keep the book's spelling and part of speech; copy the book's own definition into "definition" and the book's own example sentence into "example" word for word. If the book gives a translation in any language, copy it word for word into "book_tr"; "uz" is the Uzbek translation (use the book's translation itself when it is Uzbek, otherwise translate the book's meaning). Set "mnemonic" to "" and "family" to [] to save space. Set top-level "from_book": true.
IF THERE IS NO READY-MADE LIST: set "from_book": false and pick the 8 most useful words/phrases from this excerpt for the learner's level (not too easy, not too rare). Keep every field SHORT.${o.known?.length ? `
In that case the learner ALREADY KNOWS or has saved these words, so do NOT choose them (pick other new words instead): ${o.known.join(', ')}.` : ''}
Return JSON: {"from_book":false,"words":[{"word":"","pos":"noun/verb/...","ipa":"/.../","uz":"Uzbek translation","book_tr":"translation exactly as printed in the book, or empty","definition":"simple English definition (the book's own when from_book)","example":"sentence taken or adapted from excerpt","example_uz":"Uzbek translation of example","mnemonic":"one short memorable Uzbek keyword-method association (sound-alike Uzbek word + vivid image)","family":["max 3 related forms or collocations"]}]}`,

  teacher: (text, o = {}) => `A book excerpt is split into numbered segments:
${(o.segments || [text]).map((s, i) => `[${i + 1}] ${s}`).join('\n\n')}

You are a warm, patient English teacher giving a lesson to an Uzbek learner, like in a real classroom. Explain every segment in order: what it says, the context, why the author phrases it that way, and how the key words work.
Return JSON: {"intro_uz":"2-3 sentences: greet the learner, say what this lesson is about and what we will learn","goals":["2-3 short learning goals in Uzbek"],"segments":[{"n":1,"uz":"natural Uzbek translation of the whole segment","explain_uz":"teacher-style explanation in Uzbek, 3-5 sentences","words":[{"word":"new useful word or phrase taken from THIS segment","pos":"noun/verb/...","uz":"Uzbek translation","note":"very short usage note in Uzbek"}],"grammar_uz":"one grammar structure from this segment explained briefly with a formula, or empty string","check":{"q":"one short check question in English about this segment","a":"short answer"}}],"summary_uz":"3 sentence recap in Uzbek","homework_uz":["2-3 short tasks in Uzbek"]}
Provide EXACTLY ${(o.segments || [text]).length} segment objects, in order, with n equal to the segment number. Give 2-3 words per segment (skip very easy words). Keep it concise.`,

  grammar: (text) => `Excerpt from the book:\n"""${text}"""\n
Find ONE important grammar point actually used in this excerpt (tense, modal, conditional, passive, articles, etc.) suitable for the learner's level.
Return JSON: {"topic":"","explanation_uz":"clear explanation in Uzbek with formula","rules":["short rule","..."],"examples":[{"en":"sentence from excerpt if possible","uz":""}],"common_mistakes":["typical mistake of Uzbek speakers + correction"],"exercises_title":"Mashq","exercises":[{"q":"sentence with a gap ____ or a question","options":["A","B","C","D"],"answer":0,"why":"Uzbek explanation"}]}
Provide 5 exercises. Keep explanations brief.`,

  reading: (text) => `Excerpt from the book:\n"""${text}"""\n
Create reading comprehension support.
Return JSON: {"summary_uz":"2-3 sentence summary in Uzbek","key_ideas":["..."],"glossary":[{"word":"","uz":""}],${MCQ.replace('"questions"', '"questions"')},"discussion":["open question in English","..."]}
Provide 5 questions, 6 glossary items and 3 discussion questions.`,

  listening: (text) => `Excerpt from the book:\n"""${text}"""\n
Create a listening lesson. The learner will HEAR the script via text-to-speech.
Return JSON: {"script":"a clear spoken script 100-140 words adapted from the excerpt to the learner's level","dictation":["4 short sentences (6-12 words) from the script for dictation"],${MCQ}}
Provide 4 questions.`,

  speaking: (text) => `Excerpt from the book:\n"""${text}"""\n
Create a speaking lesson.
Return JSON: {"shadowing":["5 sentences from/inspired by the excerpt to repeat aloud, increasing length"],"prompts":[{"prompt":"speaking question related to the excerpt","sample_answer":"model answer 40-60 words","useful_phrases":["phrase","phrase","phrase"]}],"pronunciation_tips":["Uzbek-speaker specific tips for tricky sounds in these sentences (e.g. th, w/v, short/long vowels)"]}
Provide 2 prompts. Keep tips short (max 3).`,

  writing: (text) => `Excerpt from the book:\n"""${text}"""\n
Create a writing lesson.
Return JSON: {"task":"clear writing task in English related to the excerpt","task_uz":"same task in Uzbek","requirements":["word count / use these words / use this grammar"],"useful_phrases":["..."],"model_answer":"model text at learner's level","checklist":["self-check item in Uzbek"]}`,
};

/** Tekshiruv uchun: kichik harf, bo'shliq va tinish belgilarisiz (OCR «c r u e l» deb o'qigan bo'lishi mumkin). */
const squash = (t) => String(t || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Kitobdagi tayyor lug'at (from_book) uchun AI javobini matn bilan solishtiradi:
 * - kitobda umuman yo'q so'zlar (AI to'qigan) olib tashlanadi;
 * - book_tr haqiqatan kitob matnida bo'lmasa, tozalanadi — «kitobdagi tarjima» faqat haqiqatan kitobdagisi bo'ladi.
 */
function verifyBookWords(data, source) {
  if (!data?.from_book || !Array.isArray(data.words)) return data;
  const hay = squash(source);
  const present = data.words.filter((w) => w?.word && hay.includes(squash(w.word)));
  const words = present.length >= Math.min(3, data.words.length) ? present : data.words;
  data.words = words.map((w) => {
    const tr = squash(w.book_tr);
    return tr.length >= 2 && hay.includes(tr) ? w : { ...w, book_tr: '' };
  });
  return data;
}

export async function generateSection(section, excerpt, level, opts = {}) {
  const text = excerpt.slice(0, 7000);
  if (section === 'teacher') {
    const segments = splitSegments(text);
    const data = await callJSON(baseSystem(level), SECTION_PROMPTS.teacher(text, { segments }), 5000);
    const list = Array.isArray(data.segments) ? data.segments : [];
    // Inglizcha matn aniq nusxa bo'lishi uchun AI emas, bizning bo'lagimiz ishlatiladi
    data.segments = segments.map((en, i) => ({ ...(list.find((x) => Number(x.n) === i + 1) || list[i] || {}), n: i + 1, en }));
    return data;
  }
  if (section === 'vocab') {
    // kitobdagi tayyor lug'at ro'yxati matnning oxirida bo'lishi mumkin — vocab uchun ko'proq matn beramiz
    const src = excerpt.slice(0, 14000);
    const data = await callJSON(baseSystem(level), SECTION_PROMPTS.vocab(src, opts), 7000);
    return verifyBookWords(data, src);
  }
  return callJSON(baseSystem(level), SECTION_PROMPTS[section](text, opts), 5000);
}

export async function checkWriting(task, userText, level) {
  return callJSON(
    baseSystem(level),
    `Task: ${task}\n\nLearner's text:\n"""${userText}"""\n
Check the text.
Return JSON: {"score": 0-100, "level_estimate":"A1..C2","summary_uz":"2 sentence feedback in Uzbek","corrected":"fully corrected version","mistakes":[{"wrong":"","right":"","why_uz":""}],"strengths":["..."],"tips":["..."]}`,
    3000
  );
}

export async function checkSpeaking(prompt, transcript, level) {
  return callJSON(
    baseSystem(level),
    `Speaking prompt: ${prompt}\n\nLearner's spoken answer (speech-to-text transcript):\n"""${transcript}"""\n
Evaluate the answer for grammar, vocabulary and fluency (ignore punctuation/capitalization from transcription).
Return JSON: {"score":0-100,"summary_uz":"short feedback in Uzbek","improved":"better version of the answer","mistakes":[{"wrong":"","right":"","why_uz":""}],"tips":["..."]}`,
    2500
  );
}

export async function explainText(selection, context, level) {
  return callJSON(
    baseSystem(level),
    `Explain this word/phrase from a book: "${selection}"\nContext: """${context.slice(0, 600)}"""\nReturn JSON: {"uz":"translation","explanation_uz":"short explanation (grammar/usage)","example":"new example sentence","example_uz":"translation"}`,
    800
  );
}
