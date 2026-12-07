import { useState } from 'react';
import { Check, Download, Loader2, UserPlus, Users } from 'lucide-react';
import { StudentProfile } from '../types';

interface ProfileViewProps {
  student: StudentProfile;
  allStudents: StudentProfile[];
  onSelectStudent: (student: StudentProfile) => void;
  onUpdateStudent: (updated: StudentProfile) => void;
  onCreatedStudent: (created: StudentProfile) => void;
}

export function ProfileView({
  student,
  allStudents,
  onSelectStudent,
  onUpdateStudent,
  onCreatedStudent,
}: ProfileViewProps) {
  const [name, setName] = useState(student.name);
  const [level, setLevel] = useState(student.level);
  const [focusSubject, setFocusSubject] = useState(student.focus_subject);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const [newName, setNewName] = useState('');
  const [newLevel, setNewLevel] = useState('Undergraduate');
  const [newSubject, setNewSubject] = useState('');
  const [creating, setCreating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await fetch(`/api/students/${encodeURIComponent(student.id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, level, focusSubject }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update profile.');
      }
      onUpdateStudent(data.student);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2000);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateProfile(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const res = await fetch('/api/students', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          level: newLevel,
          focusSubject: newSubject.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Could not create student profile.');
      }
      setNewName('');
      setNewSubject('');
      onCreatedStudent(data.student);
      setName(data.student.name);
      setLevel(data.student.level);
      setFocusSubject(data.student.focus_subject);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Creation failed.');
    } finally {
      setCreating(false);
    }
  }

  function handleSwitch(target: StudentProfile) {
    setName(target.name);
    setLevel(target.level);
    setFocusSubject(target.focus_subject);
    onSelectStudent(target);
  }

  return (
    <div className="space-y-10">
      <div>
        <div className="text-xs font-semibold text-indigo-600">Account &amp; Workspace</div>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Student Profile</h1>
        <p className="mt-1 text-sm text-slate-600">
          Each profile keeps its own isolated teaching history, feedback, and study progress.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3.5 text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Edit Active Student */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-slate-900">Active Profile Details</h2>
            <span className="text-xs font-mono text-slate-400">{student.id}</span>
          </div>

          <div>
            <label htmlFor="prof-name" className="block text-xs font-medium text-slate-600 mb-1.5">
              Student Name
            </label>
            <input
              id="prof-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
              required
            />
          </div>

          <div>
            <label htmlFor="prof-level" className="block text-xs font-medium text-slate-600 mb-1.5">
              Academic Level
            </label>
            <select
              id="prof-level"
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            >
              <option value="High School">High School</option>
              <option value="Undergraduate">Undergraduate</option>
              <option value="Graduate">Graduate</option>
              <option value="Self-Learner">Self-Learner</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="prof-subject"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Primary Study Focus
            </label>
            <input
              id="prof-subject"
              type="text"
              value={focusSubject}
              onChange={(e) => setFocusSubject(e.target.value)}
              placeholder="e.g., Computer Science, Biology, Economics"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Save Changes
            </button>
            {savedNotice && (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <Check className="w-4 h-4" />
                Saved
              </span>
            )}
          </div>
        </form>

        {/* Switch or Create Profile */}
        <div className="lg:col-span-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2">
              <Users className="w-4 h-4 text-indigo-600" />
              Switch Student Profile
            </h2>
            <p className="text-xs text-slate-500">
              Switching profiles isolates teaching history and progress per student—handy when
              testing multi-student Study Together sessions.
            </p>
            <div className="divide-y divide-slate-100">
              {allStudents.map((s) => {
                const isActive = s.id === student.id;
                return (
                  <div
                    key={s.id}
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="text-sm font-semibold text-slate-900">{s.name}</div>
                      <div className="text-xs text-slate-500">
                        {s.level}
                        {s.focus_subject ? ` · ${s.focus_subject}` : ''}
                      </div>
                    </div>
                    {isActive ? (
                      <span className="text-xs font-semibold text-indigo-700">Active</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleSwitch(s)}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Switch to {s.name.split(' ')[0]}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleCreateProfile}
            className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4"
          >
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-indigo-600" />
              Create New Student Profile
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Student name"
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
                required
              />
              <select
                value={newLevel}
                onChange={(e) => setNewLevel(e.target.value)}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900"
              >
                <option value="High School">High School</option>
                <option value="Undergraduate">Undergraduate</option>
                <option value="Graduate">Graduate</option>
                <option value="Self-Learner">Self-Learner</option>
              </select>
            </div>
            <input
              type="text"
              value={newSubject}
              onChange={(e) => setNewSubject(e.target.value)}
              placeholder="Primary subject (optional)"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              {creating ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
              Create &amp; Switch Profile
            </button>
          </form>
        </div>
      </div>

      {/* Google Colab Notebook Export */}
      <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-base font-bold text-slate-900">
            Google Colab &amp; Gradio MVP Notebook (.ipynb)
          </h2>
          <p className="text-sm text-slate-600">
            Download the self-contained Python + Gradio + SQLite + Gemini Google Colab notebook
            package to run or demonstrate E³ directly inside Google Colab as well.
          </p>
        </div>
        <a
          href="/api/colab-notebook"
          download="E3_Colab_MVP.ipynb"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white text-sm font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" />
          Download E3_Colab_MVP.ipynb
        </a>
      </section>
    </div>
  );
}
