import { ArrowRight, BookOpen, Clock, GraduationCap, Users } from 'lucide-react';
import { AI_STUDENTS, CLASSROOM_HERO_IMAGE, NavSection, ProgressData, StudentProfile } from '../types';
import { ResilientImage } from './ResilientImage';

interface DashboardViewProps {
  student: StudentProfile;
  progress: ProgressData | null;
  hasGeminiKey: boolean | null;
  onNavigate: (section: NavSection) => void;
  onQuickStartTeach: () => void;
}

function formatMinutes(totalSeconds: number): string {
  const mins = Math.round(totalSeconds / 60);
  return `${mins} min`;
}

export function DashboardView({
  student,
  progress,
  hasGeminiKey,
  onNavigate,
  onQuickStartTeach,
}: DashboardViewProps) {
  return (
    <div className="space-y-12">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-6 flex flex-col justify-between bg-white border border-slate-200 rounded-2xl p-8 lg:p-10">
          <div className="space-y-6">
            <div className="text-sm font-medium text-indigo-700">
              E³ · Explain. Explore. Evolve.
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-[2.75rem] font-bold tracking-tight text-slate-900 leading-[1.12] [text-wrap:balance]">
              Don&apos;t just learn it. Teach it. Make every study session less lonely.
            </h1>

            <p className="text-base text-slate-600 leading-relaxed max-w-xl">
              Master what you study by explaining it out loud to attentive AI classmates who wait
              patiently until you finish—or join a live study room to keep focused alongside peers.
            </p>

            {hasGeminiKey === false && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Running in <span className="font-semibold">Demo Mode</span> because no Gemini API
                key is configured. Sample questions and feedback will be clearly labeled.
              </div>
            )}
          </div>

          <div className="pt-8 flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={onQuickStartTeach}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 text-white font-medium text-sm hover:bg-indigo-700 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Teaching Now
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('study')}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl border border-slate-200 bg-white text-slate-800 font-medium text-sm hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join Study Together
            </button>
          </div>
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col">
          <div className="relative flex-1 min-h-[260px]">
            <ResilientImage
              src={CLASSROOM_HERO_IMAGE}
              alt="E³ virtual classroom with four students studying attentively"
              className="w-full h-full object-cover"
              fallbackLabel="E³ Virtual Classroom"
            />
          </div>
          <div className="px-6 py-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
            <span>Signed in as {student.name}</span>
            <span className="text-slate-400" aria-hidden="true">·</span>
            <span>{student.level}{student.focus_subject ? ` · ${student.focus_subject}` : ''}</span>
          </div>
        </div>
      </section>

      {/* Real Stored Progress Summary Strip */}
      <section aria-label="Your Study Snapshot" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Teaching Sessions</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {progress ? progress.totalSessions : 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">Completed with feedback</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Time Spent Teaching</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {progress ? formatMinutes(progress.totalTeachingSeconds) : '0 min'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Active explanation time</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Questions Answered</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {progress ? `${progress.questionsCorrect} / ${progress.totalQuestions}` : '0 / 0'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Verified understanding</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs font-medium text-slate-500">Focus Sessions</div>
          <div className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {progress ? progress.focusSessionsCompleted : 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {progress ? `${progress.focusMinutesTotal} min studied together` : '0 min studied together'}
          </div>
        </div>
      </section>

      {/* Core Platform Pillars */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-5">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div className="text-xs font-medium text-indigo-600 mb-1">01 · Learn by Teaching</div>
            <h2 className="text-xl font-bold text-slate-900">Teach AI Classroom</h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Step into the teacher&apos;s seat for a 10-minute explanation session. Your four AI
              student listeners stay completely silent while you speak or write—no interruptions,
              no mid-sentence hints. Once you finish, they ask targeted questions based on your
              actual explanation and deliver a grounded 7-point feedback report.
            </p>
            <div className="mt-5 flex items-center gap-3">
              {AI_STUDENTS.map((avatar) => (
                <div key={avatar.name} className="flex items-center gap-2">
                  <ResilientImage
                    src={avatar.imagePath}
                    alt={avatar.name}
                    className="w-8 h-8 rounded-full object-cover border border-slate-200"
                    fallbackLabel={avatar.name}
                  />
                  <span className="text-xs font-medium text-slate-700">{avatar.name}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('teach')}
              className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
            >
              Open Teach AI Studio
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col justify-between">
          <div>
            <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-5">
              <Users className="w-5 h-5" />
            </div>
            <div className="text-xs font-medium text-blue-600 mb-1">02 · Collaborative Focus</div>
            <h2 className="text-xl font-bold text-slate-900">Study Together Rooms</h2>
            <p className="mt-3 text-sm text-slate-600 leading-relaxed">
              Create or join a shared virtual study room using a simple 6-character code. Study
              your own subject—whether Java, Organic Chemistry, or Macroeconomics—alongside peers
              working on theirs, synchronized around a shared Pomodoro focus &amp; break timer and
              supportive room chat.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 text-blue-600" />
                Customizable Pomodoro Timer
              </span>
              <span className="inline-flex items-center gap-1.5">
                <BookOpen className="w-3.5 h-3.5 text-blue-600" />
                Any Subject Together
              </span>
            </div>
          </div>

          <div className="pt-6 mt-6 border-t border-slate-100">
            <button
              type="button"
              onClick={() => onNavigate('study')}
              className="inline-flex items-center gap-2 text-sm font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
            >
              Browse Study Rooms
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
