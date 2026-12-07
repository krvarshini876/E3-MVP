import { useEffect, useState } from 'react';
import { Loader2, Menu, X } from 'lucide-react';
import { DashboardView } from './components/DashboardView';
import { ProfileView } from './components/ProfileView';
import { ProgressView } from './components/ProgressView';
import { StudyTogetherView } from './components/StudyTogetherView';
import { TeachAIView } from './components/TeachAIView';
import { NavSection, ProgressData, StudentProfile } from './types';

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'teach', label: 'Teach AI' },
  { id: 'study', label: 'Study Together' },
  { id: 'progress', label: 'My Progress' },
  { id: 'profile', label: 'Profile' },
];

const STORAGE_KEY = 'e3_active_student_id';

export default function App() {
  const [activeNav, setActiveNav] = useState<NavSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [activeStudent, setActiveStudent] = useState<StudentProfile | null>(null);
  const [progress, setProgress] = useState<ProgressData | null>(null);
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [autoStartTeachSignal, setAutoStartTeachSignal] = useState(0);

  async function loadProgress(studentId: string) {
    setLoadingProgress(true);
    try {
      const res = await fetch(`/api/progress?studentId=${encodeURIComponent(studentId)}`);
      const data = await res.json();
      if (res.ok) {
        setProgress(data);
      }
    } catch {
      // ignore transient network error
    } finally {
      setLoadingProgress(false);
    }
  }

  useEffect(() => {
    async function bootstrap() {
      try {
        const [statusRes, studentsRes] = await Promise.all([
          fetch('/api/status'),
          fetch('/api/students'),
        ]);
        const statusData = await statusRes.json();
        setHasGeminiKey(Boolean(statusData.hasGeminiKey));

        const studentsData = await studentsRes.json();
        let list: StudentProfile[] = studentsData.students || [];

        if (list.length === 0) {
          const createRes = await fetch('/api/students', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              name: 'Student Teacher',
              level: 'Undergraduate',
              focusSubject: '',
            }),
          });
          const created = await createRes.json();
          if (createRes.ok && created.student) {
            list = [created.student];
          }
        }

        setStudents(list);
        const savedId = window.localStorage.getItem(STORAGE_KEY);
        const matched = list.find((s) => s.id === savedId) || list[0] || null;
        setActiveStudent(matched);
        if (matched) {
          window.localStorage.setItem(STORAGE_KEY, matched.id);
          await loadProgress(matched.id);
        }
      } finally {
        setInitializing(false);
      }
    }
    bootstrap();
  }, []);

  function handleSelectStudent(next: StudentProfile) {
    setActiveStudent(next);
    window.localStorage.setItem(STORAGE_KEY, next.id);
    loadProgress(next.id);
  }

  function handleQuickStartTeach() {
    setActiveNav('teach');
    setAutoStartTeachSignal((n) => n + 1);
  }

  if (initializing || !activeStudent) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-600 text-sm gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
        Preparing your E³ workspace...
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* 3-Zone Top Bar Contract: Brand Wordmark — 5 Single-Line Nav Links — 1 Primary Action */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveNav('dashboard')}
            className="text-xl font-extrabold tracking-tight text-indigo-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            E³
          </button>

          {/* Zone 2: Concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7" aria-label="Main Navigation">
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  className={`py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'text-indigo-700 border-indigo-600'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 Primary Action (+ mobile menu button on small screens) */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleQuickStartTeach}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Start Teaching
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            className="md:hidden border-t border-slate-100 bg-white px-4 py-3 flex flex-col gap-1"
            aria-label="Mobile Navigation"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                    active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {activeNav === 'dashboard' && (
          <DashboardView
            student={activeStudent}
            progress={progress}
            hasGeminiKey={hasGeminiKey}
            onNavigate={setActiveNav}
            onQuickStartTeach={handleQuickStartTeach}
          />
        )}

        {activeNav === 'teach' && (
          <TeachAIView
            student={activeStudent}
            autoStartSignal={autoStartTeachSignal}
            onSessionCompleted={() => loadProgress(activeStudent.id)}
          />
        )}

        {activeNav === 'study' && (
          <StudyTogetherView
            student={activeStudent}
            onProgressChanged={() => loadProgress(activeStudent.id)}
          />
        )}

        {activeNav === 'progress' && (
          <ProgressView
            student={activeStudent}
            progress={progress}
            loading={loadingProgress}
            onNavigate={setActiveNav}
          />
        )}

        {activeNav === 'profile' && (
          <ProfileView
            student={activeStudent}
            allStudents={students}
            onSelectStudent={handleSelectStudent}
            onUpdateStudent={(updated) => {
              setActiveStudent(updated);
              setStudents((prev) => prev.map((s) => (s.id === updated.id ? updated : s)));
            }}
            onCreatedStudent={(created) => {
              setStudents((prev) => [...prev, created]);
              handleSelectStudent(created);
            }}
          />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white py-5">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>E³ · Explain. Explore. Evolve.</span>
          <a
            href="/api/colab-notebook"
            download="E3_Colab_MVP.ipynb"
            className="text-indigo-600 hover:text-indigo-700 font-medium"
          >
            Download Google Colab Notebook (.ipynb)
          </a>
        </div>
      </footer>
    </div>
  );
}
