import { GoogleGenAI, Type } from '@google/genai';

function getClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseModelJson<T>(raw: string | undefined, fallback: T): T {
  const text = (raw ?? '')
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  if (!text) return fallback;
  return JSON.parse(text) as T;
}

async function generateWithModelFallback(
  ai: GoogleGenAI,
  models: string[],
  buildRequest: (model: string) => Parameters<typeof ai.models.generateContent>[0]
) {
  let lastError: unknown;
  for (const model of models) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await ai.models.generateContent(buildRequest(model));
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        const isTransient =
          msg.includes('503') ||
          msg.includes('UNAVAILABLE') ||
          msg.includes('429') ||
          msg.includes('404') ||
          msg.includes('NOT_FOUND');
        if (!isTransient) {
          throw err;
        }
        if (attempt === 1) {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }
  }
  throw lastError;
}

export interface GeneratedQuestion {
  id: string;
  studentPersona: 'Maya' | 'Leo' | 'Priya' | 'Sam';
  question: string;
  focusPoint: string;
}

export interface QuestionGenerationResult {
  sufficient: boolean;
  guidance: string;
  detectedTopic: string;
  questions: GeneratedQuestion[];
  demoMode: boolean;
}

export interface AnswerEvaluation {
  questionId: string;
  isCorrect: boolean;
  note: string;
}

export interface FeedbackReport {
  conceptUnderstanding: string;
  accuracy: string;
  explanationClarity: string;
  communication: string;
  strengths: string[];
  areasForImprovement: string[];
  suggestions: string[];
  summary: string;
  assessmentBasis: string;
  evaluations: AnswerEvaluation[];
  correctCount: number;
  totalQuestions: number;
  demoMode: boolean;
}

export interface TranscriptionResult {
  transcript: string;
  demoMode: boolean;
}

export async function transcribeExplanationAudio(
  base64Audio: string,
  mimeType: string
): Promise<TranscriptionResult> {
  const ai = getClient();
  if (!ai) {
    return {
      transcript:
        '[Demo Mode — No API Key Configured] Sample transcription: Photosynthesis is the process plants use to convert light energy from the sun into chemical energy stored as glucose, using carbon dioxide and water while releasing oxygen as a byproduct.',
      demoMode: true,
    };
  }

  const cleanMime = (mimeType || 'audio/webm').split(';')[0].trim();

  const response = await generateWithModelFallback(
    ai,
    ['gemini-3.5-transcribe', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: cleanMime,
              data: base64Audio,
            },
          },
          {
            text: 'Transcribe the student explanation accurately into clean English text. Preserve technical terms and do not add commentary.',
          },
        ],
      },
    })
  );

  const transcript = (response.text ?? '').trim();
  if (!transcript) {
    throw new Error(
      'No speech was detected in the recording. Please speak clearly or type your explanation in the text box.'
    );
  }

  return { transcript, demoMode: false };
}

export async function generatePostSessionQuestions(
  topic: string,
  transcript: string
): Promise<QuestionGenerationResult> {
  const cleaned = transcript.trim();
  const wordCount = cleaned.split(/\s+/).filter(Boolean).length;

  if (wordCount < 15) {
    return {
      sufficient: false,
      guidance: `Your explanation was only ${wordCount} word${wordCount === 1 ? '' : 's'} long. To give you meaningful follow-up questions instead of guessing, please explain the core idea, how it works, or an example in at least 2–3 sentences.`,
      detectedTopic: topic || 'Unspecified Topic',
      questions: [],
      demoMode: !getClient(),
    };
  }

  const ai = getClient();
  if (!ai) {
    const label = topic.trim() || 'the topic you explained';
    return {
      sufficient: true,
      guidance: '',
      detectedTopic: label,
      demoMode: true,
      questions: [
        {
          id: 'q1',
          studentPersona: 'Maya',
          question: `[Demo Mode Sample] When you explained ${label}, what is the single most important mechanism or rule that makes it work?`,
          focusPoint: 'Core mechanism',
        },
        {
          id: 'q2',
          studentPersona: 'Leo',
          question: `[Demo Mode Sample] Could you walk me through a concrete real-world example of ${label} so I can picture it?`,
          focusPoint: 'Practical analogy',
        },
        {
          id: 'q3',
          studentPersona: 'Priya',
          question: `[Demo Mode Sample] What happens if one of the main conditions or inputs in ${label} changes or breaks?`,
          focusPoint: 'Edge cases & reasoning',
        },
      ],
    };
  }

  const prompt = `You are a panel of curious, supportive AI students (Maya, Leo, Priya, Sam) who just listened SILENTLY to a student teacher explain a topic.
Topic entered by student: "${topic.trim() || 'Not specified — infer from explanation'}"
Student's explanation transcript:
"""
${cleaned}
"""

First, check if the explanation actually contains enough real conceptual substance to ask meaningful comprehension questions.
If the explanation is nonsensical, off-topic filler, or too vague/short to understand what is being taught, set sufficient=false and write helpful guidance asking the student to expand on their explanation instead of inventing generic textbook questions.

If sufficient=true:
1. Identify the detectedTopic cleanly.
2. Generate 3 to 5 thoughtful follow-up questions directly grounded in what the student actually said (reference their concepts, analogies, or gaps—never generic textbook trivia).
3. Assign each question to one of the 4 student personas:
   - Maya (curious, detail-oriented, checks definitions and exact steps)
   - Leo (visual thinker, asks for examples, analogies, or mental models)
   - Priya (big-picture thinker, asks why it matters or how parts connect)
   - Sam (careful clarifier, tests edge cases or "what if" scenarios)`;

  const response = await generateWithModelFallback(
    ai,
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            sufficient: { type: Type.BOOLEAN },
            guidance: { type: Type.STRING },
            detectedTopic: { type: Type.STRING },
            questions: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING },
                  studentPersona: { type: Type.STRING },
                  question: { type: Type.STRING },
                  focusPoint: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    })
  );

  const parsed = parseModelJson<{
    sufficient?: boolean;
    guidance?: string;
    detectedTopic?: string;
    questions?: Array<{
      id?: string;
      studentPersona?: string;
      question?: string;
      focusPoint?: string;
    }>;
  }>(response.text, {});

  const validPersonas = new Set(['Maya', 'Leo', 'Priya', 'Sam']);
  const personas: Array<'Maya' | 'Leo' | 'Priya' | 'Sam'> = ['Maya', 'Leo', 'Priya', 'Sam'];

  const normalizedQuestions: GeneratedQuestion[] = (parsed.questions ?? [])
    .slice(0, 5)
    .map((q, idx) => ({
      id: q.id || `q${idx + 1}`,
      studentPersona: validPersonas.has(q.studentPersona ?? '')
        ? (q.studentPersona as 'Maya' | 'Leo' | 'Priya' | 'Sam')
        : personas[idx % personas.length],
      question: (q.question ?? '').trim(),
      focusPoint: (q.focusPoint ?? 'Concept check').trim(),
    }))
    .filter((q) => q.question.length > 0);

  return {
    sufficient: Boolean(parsed.sufficient) && normalizedQuestions.length > 0,
    guidance:
      parsed.guidance ||
      'Please share a bit more detail about how the concept works so your AI students can ask meaningful follow-up questions.',
    detectedTopic: (parsed.detectedTopic || topic || 'General Topic').trim(),
    questions: normalizedQuestions,
    demoMode: false,
  };
}

export async function generateSessionFeedback(
  topic: string,
  transcript: string,
  qaPairs: Array<{ id: string; studentPersona: string; question: string; answer: string }>
): Promise<FeedbackReport> {
  const ai = getClient();
  if (!ai) {
    const answered = qaPairs.filter((q) => q.answer.trim().length > 8);
    const evaluations: AnswerEvaluation[] = qaPairs.map((q) => ({
      questionId: q.id,
      isCorrect: q.answer.trim().length > 15,
      note:
        q.answer.trim().length > 15
          ? '[Demo Mode Sample] Clear response addressing the question.'
          : '[Demo Mode Sample] Response is brief; add a bit more reasoning.',
    }));
    const correctCount = evaluations.filter((e) => e.isCorrect).length;
    return {
      conceptUnderstanding:
        '[Demo Mode Sample] You outlined the core idea clearly, though deeper causal links can be developed further.',
      accuracy:
        '[Demo Mode Sample] No major contradictions detected in sample mode; verify technical terminology when running with a live Gemini key.',
      explanationClarity:
        '[Demo Mode Sample] Your explanation followed a readable flow for peer learners.',
      communication:
        '[Demo Mode Sample] Steady pacing. Adding explicit signposts ("first", "because", "for example") makes teaching even easier to follow.',
      strengths: [
        'Stayed focused on explaining the main concept in your own words.',
        `Responded to ${answered.length} of ${qaPairs.length} student follow-up questions.`,
      ],
      areasForImprovement: [
        'Include a concrete step-by-step example to anchor abstract steps.',
        'Clarify boundary cases or common misconceptions.',
      ],
      suggestions: [
        'Open your next teaching session with a one-sentence plain-English summary before diving into details.',
        'Connect each new term to something everyday students already recognize.',
      ],
      summary:
        '[Demo Mode Sample] Solid foundational explanation with room to deepen concrete examples and edge-case reasoning.',
      assessmentBasis:
        'Demo Mode estimate based on word count and answer completeness because GEMINI_API_KEY is not configured.',
      evaluations,
      correctCount,
      totalQuestions: qaPairs.length,
      demoMode: true,
    };
  }

  const qaText = qaPairs
    .map(
      (qa, idx) =>
        `Q${idx + 1} (${qa.studentPersona}, id=${qa.id}): ${qa.question}\nStudent Teacher Answer: ${qa.answer || '(No answer submitted)'}`
    )
    .join('\n\n');

  const prompt = `You are an encouraging, rigorous pedagogical coach evaluating a student who just taught a topic to AI student listeners and answered their follow-up questions.

Topic: "${topic}"
Original Explanation:
"""
${transcript}
"""

Follow-Up Q&A:
"""
${qaText}
"""

Instructions:
- Be constructive, honest, and student-friendly.
- Do NOT give arbitrary praise or inflated assessments. Ground every point in specific evidence from the student's explanation and Q&A answers.
- For each question id, determine honestly whether the student's answer demonstrates correct understanding (isCorrect: true/false) and write a brief 1-sentence note.
- Write detailed, grounded feedback across all 7 dimensions:
  1. conceptUnderstanding: How well did the student grasp the underlying concept and relationships?
  2. accuracy: Were the explanations and answers factually correct? Point out any inaccuracies or gaps explicitly.
  3. explanationClarity: How understandable was the explanation for peer students?
  4. communication: How well-structured, logical, and easy to follow was the delivery?
  5. strengths: 2–4 specific strengths citing what the student actually explained or answered well.
  6. areasForImprovement: 2–4 honest gaps, unclear steps, or missed details.
  7. suggestions: 2–4 actionable tips for how to teach this topic even better next time.
- Write assessmentBasis explaining specifically what parts of their explanation and Q&A determined this evaluation.
- Write a concise 1–2 sentence summary for their session history.`;

  const response = await generateWithModelFallback(
    ai,
    ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    (model) => ({
      model,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            conceptUnderstanding: { type: Type.STRING },
            accuracy: { type: Type.STRING },
            explanationClarity: { type: Type.STRING },
            communication: { type: Type.STRING },
            strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
            areasForImprovement: { type: Type.ARRAY, items: { type: Type.STRING } },
            suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            summary: { type: Type.STRING },
            assessmentBasis: { type: Type.STRING },
            evaluations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  questionId: { type: Type.STRING },
                  isCorrect: { type: Type.BOOLEAN },
                  note: { type: Type.STRING },
                },
              },
            },
          },
        },
      },
    })
  );

  const parsed = parseModelJson<Partial<FeedbackReport>>(response.text, {});
  const evaluations: AnswerEvaluation[] = qaPairs.map((qa) => {
    const match = parsed.evaluations?.find((e) => e.questionId === qa.id);
    return {
      questionId: qa.id,
      isCorrect: Boolean(match?.isCorrect),
      note: match?.note || 'Evaluated against your explanation.',
    };
  });

  const correctCount = evaluations.filter((e) => e.isCorrect).length;

  return {
    conceptUnderstanding: parsed.conceptUnderstanding || 'Assessment completed.',
    accuracy: parsed.accuracy || 'Reviewed against core principles.',
    explanationClarity: parsed.explanationClarity || 'Reviewed for clarity.',
    communication: parsed.communication || 'Reviewed for structure.',
    strengths: parsed.strengths ?? [],
    areasForImprovement: parsed.areasForImprovement ?? [],
    suggestions: parsed.suggestions ?? [],
    summary: parsed.summary || 'Session evaluated.',
    assessmentBasis: parsed.assessmentBasis || 'Based directly on your explanation and Q&A responses.',
    evaluations,
    correctCount,
    totalQuestions: qaPairs.length,
    demoMode: false,
  };
}
