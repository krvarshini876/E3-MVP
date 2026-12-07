import { BookOpen, CheckCircle2, Clock, GraduationCap, Users } from 'lucide-react';
import { NavSection, ProgressData, StudentProfile } from '../types';

interface ProgressViewProps {
  student: StudentProfile;
  progress: ProgressData | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
}

function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `${secs}s`;
  return `${mins}m ${secs}s`;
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

export function ProgressView({ student, progress, loading, onNavigate }: ProgressViewProps) {
  if (loading && !progress) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
        Loading your stored progress...
      </div>
    );
  }

  const accuracyPct =
    progress && progress.totalQuestions > 0
      ? Math.round((progress.questionsCorrect / progress.totalQuestions) * 100)
      : null;

  return (
    <div className="space-y-10">
      <section className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-indigo-600">
            Student Progress · {student.name}
          </div>
          <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">My Progress</h1>
          <p className="mt-1 text-sm text-slate-600">
            Live metrics computed directly from your saved teaching sessions and study-room focus
            logs.
          </p>
        </div>
        <div className="text-xs text-slate-500">
          Profile ID: <span className="font-mono">{student.id}</span>
        </div>
      </section>

      {/* Primary KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Teaching Sessions</span>
            <GraduationCap className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums">
            {progress?.totalSessions ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500">Completed sessions</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Time Spent Teaching</span>
            <Clock className="w-4 h-4 text-indigo-600" />
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums">
            {formatDuration(progress?.totalTeachingSeconds ?? 0)}
          </div>
          <div className="mt-1 text-xs text-slate-500">Across all explanations</div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Questions Answered</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums">
            {progress ? `${progress.questionsCorrect} / ${progress.totalQuestions}` : '0 / 0'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {accuracyPct !== null ? `${accuracyPct}% clear responses` : 'No Q&A recorded yet'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-6">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Focus Sessions</span>
            <Users className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900 tabular-nums">
            {progress?.focusSessionsCompleted ?? 0}
          </div>
          <div className="mt-1 text-xs text-slate-500 tabular-nums">
            {progress?.focusMinutesTotal ?? 0} focus min · {progress?.studyRoomsCount ?? 0} study
            room{progress?.studyRoomsCount === 1 ? '' : 's'}
          </div>
        </div>
      </section>

      {/* Topics Explained + Recent Feedback */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-600" />
              Topics Explained
            </h2>
            <span className="text-xs text-slate-500 tabular-nums">
              {progress?.topicsExplained.length ?? 0} total
            </span>
          </div>

          {!progress || progress.topicsExplained.length === 0 ? (
            <div className="text-sm text-slate-600 space-y-3">
              <p>You haven&apos;t taught a topic yet under this profile.</p>
              <button
                type="button"
                onClick={() => onNavigate('teach')}
                className="text-sm font-semibold text-indigo-600 hover:text-indigo-700 cursor-pointer"
              >
                Start your first teaching session
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {progress.topicsExplained.map((topic, idx) => (
                <li key={topic} className="py-2.5 first:pt-0 last:pb-0 text-sm text-slate-800">
                  <span className="text-xs font-mono text-slate-400 mr-2 tabular-nums">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  {topic}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-bold text-slate-900">Recent Feedback Summaries</h2>

          {!progress || progress.recentFeedback.length === 0 ? (
            <p className="text-sm text-slate-600">
              Feedback summaries will appear here once you complete a Teach AI session and answer
              your AI students&apos; follow-up questions.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {progress.recentFeedback.map((item) => (
                <div key={item.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                    <span>{formatDate(item.createdAt)}</span>
                    <span className="tabular-nums">
                      {item.correctCount} / {item.totalQuestions} questions clear
                    </span>
                  </div>
                  <div className="text-sm font-bold text-slate-900">{item.topic}</div>
                  {item.summary && <p className="text-sm text-slate-600">{item.summary}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Focus Session Log */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">Study Together Focus Log</h2>
          <button
            type="button"
            onClick={() => onNavigate('study')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            Open Study Together
          </button>
        </div>

        {!progress || progress.focusLogs.length === 0 ? (
          <p className="text-sm text-slate-600">
            No completed Pomodoro focus sessions yet. Join or create a study room and complete a
            focus sprint to log it here.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs text-slate-500">
                  <th className="py-2 pr-4 font-medium">Completed</th>
                  <th className="py-2 pr-4 font-medium">Room Code</th>
                  <th className="py-2 pr-4 font-medium">Subject</th>
                  <th className="py-2 font-medium text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {progress.focusLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 text-slate-600">{formatDate(log.completed_at)}</td>
                    <td className="py-2.5 pr-4 font-mono text-xs text-indigo-700">
                      {log.room_code}
                    </td>
                    <td className="py-2.5 pr-4 text-slate-800">{log.subject || 'General Study'}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums text-slate-900">
                      {log.minutes} min
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
