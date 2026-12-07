import { useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  Mic,
  PenLine,
  RotateCcw,
  Square,
  Volume2,
  XCircle,
} from 'lucide-react';
import {
  AI_STUDENTS,
  FeedbackReport,
  GeneratedQuestion,
  StudentProfile,
  TeachingSessionRecord,
} from '../types';
import { ResilientImage } from './ResilientImage';

interface TeachAIViewProps {
  student: StudentProfile;
  autoStartSignal: number;
  onSessionCompleted: () => void;
}

type TeachStage = 'lobby' | 'teaching' | 'questions' | 'feedback';

const SESSION_DURATION_SEC = 10 * 60; // 10 minutes

const SILENT_GESTURES: Record<string, string[]> = {
  Maya: [
    'Looking directly at you and nodding silently',
    'Leaning in and taking notes on your explanation',
    'Following your definitions with quiet focus',
  ],
  Leo: [
    'Listening attentively and nodding along',
    'Sketching your mental model in his notebook',
    'Watching closely as you explain step by step',
  ],
  Priya: [
    'Connecting your big-picture ideas silently',
    'Nodding thoughtfully without interrupting',
    'Jotting down how each part fits together',
  ],
  Sam: [
    'Listening calmly and tracking every detail',
    'Holding follow-up questions until you finish',
    'Following along quietly at his desk',
  ],
};

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return iso;
  }
}

function cleanErrorMessage(raw: string): string {
  try {
    const parsed = JSON.parse(raw);
    if (parsed?.error?.message) return String(parsed.error.message);
    if (parsed?.message) return String(parsed.message);
  } catch {
    // not JSON
  }
  return raw;
}

export function TeachAIView({ student, autoStartSignal, onSessionCompleted }: TeachAIViewProps) {
  const [stage, setStage] = useState<TeachStage>('lobby');
  const [showTopicPicker, setShowTopicPicker] = useState(false);
  const [topicInput, setTopicInput] = useState('');
  const [activeTopic, setActiveTopic] = useState('');
  const [listenerCount, setListenerCount] = useState<2 | 4>(2);

  // Teaching session timer & input
  const [secondsLeft, setSecondsLeft] = useState(SESSION_DURATION_SEC);
  const [transcript, setTranscript] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [voiceLevel, setVoiceLevel] = useState(0);
  const [isTypingActive, setIsTypingActive] = useState(false);
  const [gestureTick, setGestureTick] = useState(0);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcriptionDemoMode, setTranscriptionDemoMode] = useState(false);

  // Post-session Q&A
  const [isGeneratingQuestions, setIsGeneratingQuestions] = useState(false);
  const [insufficientGuidance, setInsufficientGuidance] = useState<string | null>(null);
  const [questions, setQuestions] = useState<GeneratedQuestion[]>([]);
  const [questionDemoMode, setQuestionDemoMode] = useState(false);
  const [currentQIndex, setCurrentQIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);

  // Feedback
  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackReport | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // History
  const [history, setHistory] = useState<TeachingSessionRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [selectedHistorySession, setSelectedHistorySession] =
    useState<TeachingSessionRecord | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<BlobPart[]>([]);
  const stopPromiseResolveRef = useRef<((blob: Blob) => void) | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRafRef = useRef<number | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const lastAutoStartRef = useRef(0);

  async function fetchHistory() {
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/teach/history?studentId=${encodeURIComponent(student.id)}`);
      const data = await res.json();
      if (res.ok) {
        setHistory(data.sessions || []);
      }
    } catch {
      // keep existing history on transient error
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    setSelectedHistorySession(null);
    fetchHistory();
  }, [student.id]);

  // Quick start from Dashboard CTA
  useEffect(() => {
    if (autoStartSignal > lastAutoStartRef.current) {
      lastAutoStartRef.current = autoStartSignal;
      beginTeachingSession('');
    }
  }, [autoStartSignal]);

  // 10-minute session countdown
  useEffect(() => {
    if (stage !== 'teaching') return;
    if (secondsLeft <= 0) return;

    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [stage, secondsLeft]);

  // Rotate silent gesture cues quietly every 5 seconds while teaching
  useEffect(() => {
    if (stage !== 'teaching') return;
    const interval = window.setInterval(() => {
      setGestureTick((t) => t + 1);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [stage]);

  // Recording elapsed seconds ticker
  useEffect(() => {
    if (!isRecording) return;
    const t = window.setInterval(() => {
      setRecordSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(t);
  }, [isRecording]);

  function stopMicAnalyser() {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setVoiceLevel(0);
  }

  function stopMicStream() {
    stopMicAnalyser();
    if (mediaRecorderRef.current) {
      try {
        if (mediaRecorderRef.current.state !== 'inactive') {
          mediaRecorderRef.current.stop();
        }
        mediaRecorderRef.current.stream.getTracks().forEach((tr) => tr.stop());
      } catch {
        // ignore cleanup error
      }
    }
    setIsRecording(false);
  }

  function beginTeachingSession(chosenTopic: string) {
    stopMicStream();
    if (recordedAudioUrl) {
      URL.revokeObjectURL(recordedAudioUrl);
    }
    setActiveTopic(chosenTopic.trim());
    setSecondsLeft(SESSION_DURATION_SEC);
    setTranscript('');
    setRecordedAudioUrl(null);
    setRecordedBlob(null);
    setRecordSeconds(0);
    setGestureTick(0);
    setTranscriptionDemoMode(false);
    setInsufficientGuidance(null);
    setQuestions([]);
    setAnswers([]);
    setCurrentQIndex(0);
    setFeedback(null);
    setErrorMsg(null);
    setStage('teaching');
  }

  async function startRecording() {
    setErrorMsg(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(
        'Microphone recording is unavailable in this browser. Please type your explanation below.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const recorder = new MediaRecorder(stream, { mimeType });
      audioChunksRef.current = [];

      // Attach live volume meter so the cartoon students react silently to your voice
      try {
        const audioCtx = new AudioContext();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        audioCtxRef.current = audioCtx;

        const sample = () => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          setVoiceLevel(Math.min(1, avg / 55));
          analyserRafRef.current = requestAnimationFrame(sample);
        };
        sample();
      } catch {
        // volume meter optional
      }

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stopMicAnalyser();
        const blob = new Blob(audioChunksRef.current, { type: mimeType });
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setRecordedAudioUrl(url);
        stream.getTracks().forEach((tr) => tr.stop());
        if (stopPromiseResolveRef.current) {
          stopPromiseResolveRef.current(blob);
          stopPromiseResolveRef.current = null;
        }
      };

      mediaRecorderRef.current = recorder;
      setRecordSeconds(0);
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg(
        'Could not access microphone. Allow microphone permissions or use the text explanation box.'
      );
    }
  }

  function stopRecording(): Promise<Blob | null> {
    if (!mediaRecorderRef.current || mediaRecorderRef.current.state === 'inactive') {
      setIsRecording(false);
      stopMicAnalyser();
      return Promise.resolve(recordedBlob);
    }

    return new Promise((resolve) => {
      stopPromiseResolveRef.current = resolve;
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
    });
  }

  async function transcribeBlob(blob: Blob): Promise<string | null> {
    setIsTranscribing(true);
    setErrorMsg(null);
    try {
      const base64Audio = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          const base64 = result.includes(',') ? result.split(',')[1] : result;
          resolve(base64);
        };
        reader.onerror = () => reject(new Error('Failed to read recorded audio.'));
        reader.readAsDataURL(blob);
      });

      const res = await fetch('/api/teach/transcribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          audioBase64: base64Audio,
          mimeType: blob.type || 'audio/webm',
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(cleanErrorMessage(data.error || 'Audio transcription failed.'));
      }
      setTranscriptionDemoMode(Boolean(data.demoMode));
      return data.transcript || '';
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Transcription error.');
      return null;
    } finally {
      setIsTranscribing(false);
    }
  }

  async function handleTranscribeNow() {
    if (!recordedBlob) return;
    const text = await transcribeBlob(recordedBlob);
    if (text) {
      setTranscript((prev) => (prev.trim() ? `${prev.trim()}\n\n${text}` : text));
    }
  }

  async function handleEndSessionAndSubmit() {
    setErrorMsg(null);
    setInsufficientGuidance(null);

    let activeBlob = recordedBlob;
    if (isRecording) {
      activeBlob = await stopRecording();
    }

    let finalExplanation = transcript.trim();

    if (!finalExplanation && activeBlob) {
      const transcribed = await transcribeBlob(activeBlob);
      if (!transcribed) return;
      finalExplanation = transcribed.trim();
      setTranscript(finalExplanation);
    }

    if (!finalExplanation) {
      setErrorMsg('Please record your explanation or type it in the explanation box before submitting.');
      return;
    }

    setIsGeneratingQuestions(true);
    try {
      const res = await fetch('/api/teach/questions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topic: activeTopic,
          transcript: finalExplanation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(cleanErrorMessage(data.error || 'Failed to generate follow-up questions.'));
      }

      if (!data.sufficient) {
        setInsufficientGuidance(
          data.guidance ||
            'Your explanation was too short or unclear. Please add more detail so your AI students can ask relevant questions.'
        );
        return;
      }

      setActiveTopic(data.detectedTopic || activeTopic || 'General Topic');
      setQuestions(data.questions || []);
      setAnswers((data.questions || []).map(() => ''));
      setCurrentQIndex(0);
      setQuestionDemoMode(Boolean(data.demoMode));
      setStage('questions');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to process session.');
    } finally {
      setIsGeneratingQuestions(false);
    }
  }

  async function handleSubmitAnswers() {
    const unanswered = answers.some((a) => !a.trim());
    if (unanswered) {
      setErrorMsg('Please answer every student question before generating your feedback report.');
      return;
    }

    setErrorMsg(null);
    setIsGeneratingFeedback(true);
    const elapsedSeconds = Math.max(15, SESSION_DURATION_SEC - secondsLeft);

    try {
      const res = await fetch('/api/teach/feedback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          studentId: student.id,
          topic: activeTopic,
          transcript,
          durationSeconds: elapsedSeconds,
          questions,
          answers,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(cleanErrorMessage(data.error || 'Failed to generate personalised feedback.'));
      }

      setFeedback(data.feedback);
      setStage('feedback');
      await fetchHistory();
      onSessionCompleted();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to generate feedback.');
    } finally {
      setIsGeneratingFeedback(false);
    }
  }

  function handleTranscriptChange(val: string) {
    setTranscript(val);
    setIsTypingActive(true);
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
    }
    typingTimerRef.current = window.setTimeout(() => setIsTypingActive(false), 1200);
  }

  function renderFeedbackReport(
    report: FeedbackReport,
    topicLabel: string,
    sessionQuestions: GeneratedQuestion[],
    sessionQaPairs: Array<{ id: string; studentPersona: string; question: string; answer: string }>,
    showTeachAgain: boolean
  ) {
    return (
      <div className="space-y-8">
        {report.demoMode && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="font-semibold">Demo Mode (No API Key Configured) — Sample Output:</span>{' '}
            This feedback is a structured placeholder because no Gemini API key is set on the server.
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-xs font-medium text-indigo-600">Personalised Teaching Report</div>
            <h2 className="mt-1 text-2xl font-bold text-slate-900">{topicLabel}</h2>
            <p className="mt-2 text-sm text-slate-600 max-w-2xl">{report.summary}</p>
          </div>
          <div className="text-left sm:text-right">
            <div className="text-xs font-medium text-slate-500">Follow-Up Check</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {report.correctCount} / {report.totalQuestions}
            </div>
            <div className="text-xs text-slate-500">Questions answered clearly</div>
          </div>
        </div>

        {/* Basis for assessment */}
        <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 text-sm text-slate-700">
          <div className="font-semibold text-slate-900 mb-1">Basis for this assessment</div>
          <p className="leading-relaxed">{report.assessmentBasis}</p>
        </div>

        {/* 4 Core Dimensions */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">1. Concept Understanding</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {report.conceptUnderstanding}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">2. Accuracy</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{report.accuracy}</p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">3. Explanation Clarity</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {report.explanationClarity}
            </p>
          </div>
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">4. Communication</h3>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">{report.communication}</p>
          </div>
        </div>

        {/* Strengths, Areas for Improvement, Suggestions */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">5. Strengths</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-600">
              {report.strengths.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">6. Areas for Improvement</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-600">
              {report.areasForImprovement.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h3 className="text-sm font-bold text-slate-900">7. Suggestions for Next Time</h3>
            <ul className="mt-3 space-y-2.5 text-sm text-slate-600">
              {report.suggestions.map((item, i) => (
                <li key={i} className="flex items-start gap-2">
                  <ArrowRight className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Question & Answer Review */}
        {sessionQaPairs.length > 0 && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6">
            <h3 className="text-base font-bold text-slate-900 mb-4">Follow-Up Q&amp;A Breakdown</h3>
            <div className="divide-y divide-slate-100">
              {sessionQaPairs.map((qa, idx) => {
                const evalItem = report.evaluations?.find((e) => e.questionId === qa.id);
                const qMeta = sessionQuestions[idx];
                return (
                  <div key={qa.id || idx} className="py-4 first:pt-0 last:pb-0 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>
                        Asked by <strong className="text-slate-800">{qa.studentPersona}</strong>
                        {qMeta?.focusPoint ? ` · ${qMeta.focusPoint}` : ''}
                      </span>
                      {evalItem && (
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
                            evalItem.isCorrect ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {evalItem.isCorrect ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Clear Understanding
                            </>
                          ) : (
                            <>
                              <XCircle className="w-3.5 h-3.5" />
                              Needs Clarification
                            </>
                          )}
                        </span>
                      )}
                    </div>
                    <p className="text-sm font-semibold text-slate-900">{qa.question}</p>
                    <p className="text-sm text-slate-700 bg-slate-50 rounded-lg px-3.5 py-2.5">
                      Your answer: {qa.answer}
                    </p>
                    {evalItem?.note && <p className="text-xs text-slate-600">{evalItem.note}</p>}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {showTeachAgain && (
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => setStage('lobby')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Teach Again
            </button>
          </div>
        )}
      </div>
    );
  }

  // ---------- STAGE: TEACHING SESSION ----------
  if (stage === 'teaching') {
    const isTimeUp = secondsLeft === 0;
    const activeStudents = AI_STUDENTS.slice(0, listenerCount);
    const isTeacherActive = isRecording || isTypingActive;
    const nodScale = isRecording ? 1 + voiceLevel * 0.03 : isTypingActive ? 1.015 : 1;

    return (
      <div className="space-y-6">
        {/* Top Teacher Bar */}
        <div className="bg-white border border-slate-200 rounded-2xl px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-xs font-semibold text-indigo-600">
              You&apos;re the teacher! · Silent AI Classroom
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
              {activeTopic ? `Teaching: ${activeTopic}` : 'Open Teaching Session'}
            </h1>
            <p className="text-xs text-slate-600">
              Your students are watching and listening silently—they will not interrupt until you
              submit.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setListenerCount(2)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  listenerCount === 2
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                2 Students (Front Row)
              </button>
              <button
                type="button"
                onClick={() => setListenerCount(4)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  listenerCount === 4
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                4 Students
              </button>
            </div>

            <div className="px-3.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200 text-right">
              <div className="text-[11px] text-slate-500">Time Left</div>
              <div
                className={`text-lg font-mono font-bold tabular-nums ${
                  secondsLeft <= 60 ? 'text-amber-700' : 'text-slate-900'
                }`}
              >
                {formatCountdown(secondsLeft)}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                stopMicStream();
                setStage('lobby');
              }}
              className="px-3.5 py-2 rounded-xl border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              Cancel
            </button>
          </div>
        </div>

        {isTimeUp && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-5 py-4 text-sm text-indigo-900">
            Your 10-minute teaching timer has finished! Review your explanation below and click{' '}
            <span className="font-semibold">End &amp; Submit Session</span> to hear your students&apos;
            follow-up questions.
          </div>
        )}

        {/* BIG Full-Stage Cartoon Student Listeners with Silent Live Gestures */}
        <section aria-label="AI Student Listeners Stage">
          <div
            className={`grid grid-cols-1 ${
              listenerCount === 2 ? 'md:grid-cols-2' : 'sm:grid-cols-2 lg:grid-cols-4'
            } gap-6`}
          >
            {activeStudents.map((avatar, idx) => {
              const gestures = SILENT_GESTURES[avatar.name] || [avatar.listeningNote];
              const currentGesture = gestures[(gestureTick + idx) % gestures.length];

              return (
                <div
                  key={avatar.name}
                  className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col"
                >
                  {/* Large Eye-Contact Portrait Stage */}
                  <div
                    className={`relative overflow-hidden ${avatar.accentBg} ${
                      listenerCount === 2 ? 'h-72 sm:h-96 lg:h-[420px]' : 'h-60 sm:h-64'
                    }`}
                  >
                    <motion.div
                      className="w-full h-full"
                      animate={{
                        y: isTeacherActive ? [0, -6, 0, -4, 0] : [0, -3, 0],
                        rotate: isTeacherActive
                          ? idx % 2 === 0
                            ? [-0.6, 0.9, -0.4]
                            : [0.6, -0.9, 0.4]
                          : idx % 2 === 0
                          ? [-0.3, 0.3, -0.3]
                          : [0.3, -0.3, 0.3],
                        scale: nodScale,
                      }}
                      transition={{
                        y: {
                          duration: isTeacherActive ? 1.9 : 3.6,
                          repeat: Infinity,
                          ease: 'easeInOut',
                          delay: idx * 0.35,
                        },
                        rotate: {
                          duration: isTeacherActive ? 2.8 : 5.2,
                          repeat: Infinity,
                          ease: 'easeInOut',
                          delay: idx * 0.4,
                        },
                        scale: { duration: 0.18 },
                      }}
                    >
                      <ResilientImage
                        src={avatar.imagePath}
                        alt={`${avatar.name} looking at you and listening silently`}
                        className="w-full h-full object-cover object-top"
                        fallbackLabel={avatar.name}
                      />
                    </motion.div>

                    {/* Subtle note-taking pen gesture motion in bottom-right corner */}
                    <motion.div
                      aria-hidden="true"
                      animate={{
                        x: isTeacherActive ? [0, 3, -2, 2, 0] : [0, 1.5, 0],
                        y: isTeacherActive ? [0, -2, 1, -1, 0] : [0, -1, 0],
                        rotate: isTeacherActive ? [-6, 4, -4, 0] : [-2, 2, -2],
                      }}
                      transition={{
                        duration: isTeacherActive ? 1.4 : 3.2,
                        repeat: Infinity,
                        ease: 'easeInOut',
                      }}
                      className="absolute bottom-3 right-3 bg-white/90 backdrop-blur border border-slate-200 rounded-xl px-2.5 py-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 shadow-sm"
                    >
                      <PenLine className="w-3.5 h-3.5 text-indigo-600" />
                      <span>{isTeacherActive ? 'Taking notes' : 'Listening'}</span>
                    </motion.div>
                  </div>

                  {/* Desk Nameplate & Silent Gesture Caption */}
                  <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100">
                    <div>
                      <div className="text-base font-bold text-slate-900">
                        {avatar.name}{' '}
                        <span className="text-xs font-medium text-indigo-600">· {avatar.role}</span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">{currentGesture}</p>
                    </div>
                    <span className="text-xs font-medium text-slate-500">Silent mode</span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Teacher Explanation Dock (Microphone + Text Alternative) */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div className="flex flex-wrap items-center gap-3">
              {!isRecording ? (
                <button
                  type="button"
                  onClick={startRecording}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Mic className="w-4 h-4" />
                  {recordedBlob ? 'Record Again' : 'Start Microphone'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => stopRecording()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-rose-600 text-white text-sm font-medium hover:bg-rose-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Square className="w-4 h-4" />
                  Stop Recording ({formatCountdown(recordSeconds)})
                </button>
              )}

              {recordedBlob && !isRecording && (
                <button
                  type="button"
                  onClick={handleTranscribeNow}
                  disabled={isTranscribing}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isTranscribing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Transcribing...
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-4 h-4" />
                      Transcribe Audio
                    </>
                  )}
                </button>
              )}

              {isRecording && (
                <div className="flex items-center gap-2 text-xs text-slate-600">
                  <span>Listening to your voice</span>
                  <div className="w-24 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 transition-all duration-75"
                      style={{ width: `${Math.max(8, Math.round(voiceLevel * 100))}%` }}
                    />
                  </div>
                </div>
              )}
            </div>

            <span className="text-xs text-slate-500 tabular-nums">
              {transcript.trim() ? transcript.trim().split(/\s+/).length : 0} words
            </span>
          </div>

          {recordedAudioUrl && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <span className="text-xs font-medium text-slate-500 shrink-0">Audio preview:</span>
              <audio controls src={recordedAudioUrl} className="w-full h-9" />
            </div>
          )}

          {transcriptionDemoMode && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              Demo Mode transcription inserted. You can edit the text freely below.
            </div>
          )}

          <div className="space-y-2">
            <label
              htmlFor="teach-transcript"
              className="block text-xs font-medium text-slate-600"
            >
              Your explanation (type directly here, or transcribe your microphone recording above)
            </label>
            <textarea
              id="teach-transcript"
              rows={5}
              value={transcript}
              onChange={(e) => handleTranscriptChange(e.target.value)}
              placeholder="Explain the topic as if you are teaching Maya and Leo sitting in front of you. Cover how it works, why it matters, and give an example..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-indigo-500 focus:outline-none leading-relaxed"
            />
          </div>

          {insufficientGuidance && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <div className="font-semibold mb-1">Please add a little more detail</div>
              <p>{insufficientGuidance}</p>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4">
            <span className="text-xs text-slate-500">
              Your students will ask follow-up questions only after you submit.
            </span>
            <button
              type="button"
              onClick={handleEndSessionAndSubmit}
              disabled={isGeneratingQuestions || isTranscribing}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {isTranscribing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Transcribing audio...
                </>
              ) : isGeneratingQuestions ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Students preparing questions...
                </>
              ) : (
                <>
                  End &amp; Submit Session
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </div>
        </section>
      </div>
    );
  }

  // ---------- STAGE: POST-SESSION QUESTIONS ----------
  if (stage === 'questions') {
    const q = questions[currentQIndex];
    const personaAvatar = AI_STUDENTS.find((a) => a.name === q?.studentPersona) || AI_STUDENTS[0];
    const isLast = currentQIndex === questions.length - 1;

    return (
      <div className="max-w-3xl mx-auto space-y-6">
        {questionDemoMode && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <span className="font-semibold">Demo Mode (No API Key Configured) — Sample Questions:</span>{' '}
            These follow-up questions are sample prompts because no Gemini API key is configured.
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <div className="text-xs font-medium text-indigo-600">
                Post-Session Questions · {activeTopic}
              </div>
              <h1 className="mt-1 text-xl font-bold text-slate-900">
                Question {currentQIndex + 1} of {questions.length}
              </h1>
            </div>
            <div className="text-xs text-slate-500 tabular-nums">
              {answers.filter((a) => a.trim().length > 0).length} / {questions.length} answered
            </div>
          </div>

          {q && (
            <div className="space-y-5">
              <div className="flex items-start gap-5">
                <ResilientImage
                  src={personaAvatar.imagePath}
                  alt={personaAvatar.name}
                  className="w-20 h-20 rounded-2xl object-cover border border-slate-200 shrink-0"
                  fallbackLabel={personaAvatar.name}
                />
                <div className="space-y-1">
                  <div className="text-xs text-slate-500">
                    <span className="font-semibold text-slate-900">{personaAvatar.name}</span> asks
                    {q.focusPoint ? ` · ${q.focusPoint}` : ''}
                  </div>
                  <p className="text-lg font-semibold text-slate-900 leading-snug">{q.question}</p>
                </div>
              </div>

              <div className="space-y-2">
                <label
                  htmlFor={`answer-${q.id}`}
                  className="block text-xs font-medium text-slate-600"
                >
                  Your response as the teacher
                </label>
                <textarea
                  id={`answer-${q.id}`}
                  rows={5}
                  value={answers[currentQIndex] || ''}
                  onChange={(e) => {
                    const next = [...answers];
                    next[currentQIndex] = e.target.value;
                    setAnswers(next);
                  }}
                  placeholder={`Answer ${personaAvatar.name}'s question clearly in your own words...`}
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
              {errorMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => setCurrentQIndex((i) => Math.max(0, i - 1))}
              disabled={currentQIndex === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Previous
            </button>

            <div className="flex items-center gap-3">
              {!isLast ? (
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    setCurrentQIndex((i) => Math.min(questions.length - 1, i + 1));
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Next Question
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmitAnswers}
                  disabled={isGeneratingFeedback}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isGeneratingFeedback ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Generating feedback...
                    </>
                  ) : (
                    <>
                      Submit Answers &amp; Get Feedback
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ---------- STAGE: FEEDBACK ----------
  if (stage === 'feedback' && feedback) {
    const qaPairs = questions.map((q, idx) => ({
      id: q.id,
      studentPersona: q.studentPersona,
      question: q.question,
      answer: answers[idx] || '',
    }));
    return renderFeedbackReport(feedback, activeTopic, questions, qaPairs, true);
  }

  // ---------- STAGE: LOBBY / TEACHING DASHBOARD + HISTORY ----------
  return (
    <div className="space-y-12">
      {/* Teaching Dashboard Hero */}
      <section className="bg-white border border-slate-200 rounded-2xl p-8 lg:p-10 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-5">
            <div className="text-xs font-semibold text-indigo-600">
              E³ · Explain. Explore. Evolve.
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
              Don&apos;t just learn it. Teach it.
            </h1>
            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Become the teacher. Let AI students become your listeners. Explain any concept freely
              for up to 10 minutes while your virtual class listens quietly without interrupting.
            </p>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={() => beginTeachingSession('')}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Start Teaching
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setShowTopicPicker((v) => !v)}
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-200 bg-white text-slate-800 text-sm font-medium hover:bg-slate-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                Choose a Topic
              </button>
            </div>

            {showTopicPicker && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  beginTeachingSession(topicInput);
                }}
                className="pt-2 flex flex-col sm:flex-row gap-3 max-w-xl"
              >
                <input
                  type="text"
                  value={topicInput}
                  onChange={(e) => setTopicInput(e.target.value)}
                  placeholder="Enter a topic (e.g., Photosynthesis, Binary Search, Supply & Demand)"
                  className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                  required
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Begin with Topic
                </button>
              </form>
            )}
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-4">
            {AI_STUDENTS.map((avatar) => (
              <div
                key={avatar.name}
                className="border border-slate-200 rounded-2xl overflow-hidden bg-slate-50/70 flex flex-col"
              >
                <div className={`h-36 sm:h-44 overflow-hidden ${avatar.accentBg}`}>
                  <ResilientImage
                    src={avatar.imagePath}
                    alt={`${avatar.name} student avatar`}
                    className="w-full h-full object-cover object-top"
                    fallbackLabel={avatar.name}
                  />
                </div>
                <div className="p-3.5 space-y-1 bg-white border-t border-slate-100 flex-1">
                  <div className="text-sm font-bold text-slate-900">{avatar.name}</div>
                  <div className="text-xs text-indigo-700 font-medium">{avatar.role}</div>
                  <p className="text-xs text-slate-600 leading-snug">{avatar.personality}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Teaching History Section */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <History className="w-5 h-5 text-indigo-600" />
              Teaching History · {student.name}
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Completed teaching sessions, dates, questions answered, and feedback reports.
            </p>
          </div>
          {history.length > 0 && (
            <div className="text-xs text-slate-500 tabular-nums">
              {history.length} session{history.length === 1 ? '' : 's'} recorded
            </div>
          )}
        </div>

        {selectedHistorySession && selectedHistorySession.feedback ? (
          <div className="space-y-4">
            <button
              type="button"
              onClick={() => setSelectedHistorySession(null)}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              Back to all past sessions
            </button>
            {renderFeedbackReport(
              selectedHistorySession.feedback,
              selectedHistorySession.topic,
              selectedHistorySession.questions,
              selectedHistorySession.qaPairs,
              false
            )}
          </div>
        ) : loadingHistory ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500 flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            Loading teaching history...
          </div>
        ) : history.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-600">
            No teaching sessions completed yet for {student.name}. Click{' '}
            <span className="font-semibold">Start Teaching</span> above to record your first
            explanation!
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-2xl divide-y divide-slate-100">
            {history.map((item) => (
              <div
                key={item.id}
                className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
              >
                <div className="space-y-1.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span>{formatDate(item.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {Math.max(1, Math.round(item.durationSeconds / 60))} min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">
                      {item.correctCount} / {item.totalQuestions} questions clear
                    </span>
                    {item.demoMode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="text-amber-700 font-medium">Demo Mode</span>
                      </>
                    )}
                  </div>
                  <h3 className="text-base font-bold text-slate-900">{item.topic}</h3>
                  {item.feedback?.summary && (
                    <p className="text-sm text-slate-600">{item.feedback.summary}</p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedHistorySession(item)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  View Feedback
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
