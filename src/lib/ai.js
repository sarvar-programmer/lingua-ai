const API_URL = 'https://api.anthropic.com/v1/messages';

export const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'claude-sonnet-5-5',
  level: 'A2',
  name: '',
};

export function getSettings() {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem('lingua-settings') || '{}') };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function baseSystem(level) {
  return `You are an expert, warm and precise English teacher for native Uzbek speakers.
Learner level (CEFR): ${level}.
Rules:
- Explanations, translations and tips are written in Uzbek (Latin script, simple words).
- English examples must match the learner's level and be natural.
- Base all material on the provided book excerpt whenever one is given; never invent facts about it.
- Be concise and practical.`;
}

export async function callClaude({ system, messages, max_tokens = 4000 }) {
  const { apiKey, model } = getSettings();
  if (!apiKey) throw new Error("API kalit kiritilmagan. «Sozlamalar» bo'limiga o'ting.");
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model, max_tokens, system, messages }),
  });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).error?.message || msg;
    } catch {
      /* ignore */
    }
    throw new Error(`AI xatosi (${res.status}): ${msg}`);
  }
  const data = await res.json();
  return data.content.map((b) => b.text || '').join('');
}

export async function callJSON(system, user, max_tokens = 4500) {
  const text = await callClaude({
    system: system + '\nReturn ONLY one valid JSON object. No markdown fences, no commentary.',
    messages: [{ role: 'user', content: user }],
    max_tokens,
  });
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error("AI javobi noto'g'ri formatda. Qayta urinib ko'ring.");
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("AI javobini o'qib bo'lmadi. Qayta urinib ko'ring.");
  }
}

/* ---------- Dars bo'limlari uchun promptlar ---------- */
const MCQ = `"questions": [{"q": "...", "options": ["A","B","C","D"], "answer": 0, "why": "short Uzbek explanation"}]`;

export const SECTION_PROMPTS = {
  vocab: (text) => `Excerpt from the book:\n"""${text}"""\n
Pick 10 most useful words/phrases from this excerpt for the learner's level (not too easy, not too rare).
Return JSON: {"words":[{"word":"","pos":"noun/verb/...","ipa":"/.../","uz":"Uzbek translation","definition":"simple English definition","example":"sentence taken or adapted from excerpt","example_uz":"Uzbek translation of example","mnemonic":"a memorable Uzbek keyword-method association (sound-alike Uzbek word + vivid image)","family":["related word forms or collocations"]}]}`,

  grammar: (text) => `Excerpt from the book:\n"""${text}"""\n
Find ONE important grammar point actually used in this excerpt (tense, modal, conditional, passive, articles, etc.) suitable for the learner's level.
Return JSON: {"topic":"","explanation_uz":"clear explanation in Uzbek with formula","rules":["short rule","..."],"examples":[{"en":"sentence from excerpt if possible","uz":""}],"common_mistakes":["typical mistake of Uzbek speakers + correction"],"exercises_title":"Mashq","exercises":[{"q":"sentence with a gap ____ or a question","options":["A","B","C","D"],"answer":0,"why":"Uzbek explanation"}]}
Provide 6 exercises.`,

  reading: (text) => `Excerpt from the book:\n"""${text}"""\n
Create reading comprehension support.
Return JSON: {"summary_uz":"3-4 sentence summary in Uzbek","key_ideas":["..."],"glossary":[{"word":"","uz":""}],${MCQ.replace('"questions"', '"questions"')},"discussion":["open question in English","..."]}
Provide 6 questions and 6-8 glossary items.`,

  listening: (text) => `Excerpt from the book:\n"""${text}"""\n
Create a listening lesson. The learner will HEAR the script via text-to-speech.
Return JSON: {"script":"a clear spoken script 120-180 words adapted from the excerpt to the learner's level","dictation":["5 short sentences (6-12 words) from the script for dictation"],${MCQ}}
Provide 5 questions.`,

  speaking: (text) => `Excerpt from the book:\n"""${text}"""\n
Create a speaking lesson.
Return JSON: {"shadowing":["6 sentences from/inspired by the excerpt to repeat aloud, increasing length"],"prompts":[{"prompt":"speaking question related to the excerpt","sample_answer":"model answer 40-60 words","useful_phrases":["phrase","phrase","phrase"]}],"pronunciation_tips":["Uzbek-speaker specific tips for tricky sounds in these sentences (e.g. th, w/v, short/long vowels)"]}
Provide 3 prompts.`,

  writing: (text) => `Excerpt from the book:\n"""${text}"""\n
Create a writing lesson.
Return JSON: {"task":"clear writing task in English related to the excerpt","task_uz":"same task in Uzbek","requirements":["word count / use these words / use this grammar"],"useful_phrases":["..."],"model_answer":"model text at learner's level","checklist":["self-check item in Uzbek"]}`,
};

export async function generateSection(section, excerpt, level) {
  const text = excerpt.slice(0, 7000);
  return callJSON(baseSystem(level), SECTION_PROMPTS[section](text), 5000);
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
