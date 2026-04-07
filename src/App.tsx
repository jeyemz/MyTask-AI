/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { BrowserRouter as Router, Routes, Route, Link, useNavigate, Outlet, useLocation, useParams } from 'react-router-dom';
import { apiRequest, getToken, setToken } from './api/client';
import { ProjectRouteErrorBoundary } from './ProjectRouteErrorBoundary';
import { 
  Eye, EyeOff, LayoutDashboard, Folder, Plus, 
  HelpCircle, LogOut, User, Bot, Sparkles, Mic, 
  Send, CheckCircle2, Briefcase, Calendar, CheckSquare, Square,
  X, Clock, ChevronDown, UserPlus, ChevronLeft, ChevronRight,
  Users, Check, Star, Link as LinkIcon, Copy, Pencil,
  ListFilter, Megaphone, Rocket, Smartphone, Globe, ClipboardList,
  Microscope, PenTool, AtSign, TrendingUp, MoreVertical, Mail, Trash2
} from 'lucide-react';

/** Singapore — all Your Tasks calendar / datetime-local values use this zone. */
const SINGAPORE_TZ = "Asia/Singapore";

/** Calendar YYYY-MM-DD for an instant, in Singapore. */
function dateKeyInSingapore(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: SINGAPORE_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    })
      .formatToParts(d)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  ) as { year: string; month: string; day: string };
  return `${parts.year}-${parts.month}-${parts.day}`;
}

/** Value for <input type="datetime-local"> — wall clock in Singapore. */
function toDatetimeLocalSingapore(d: Date): string {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: SINGAPORE_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(d)
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, p.value]),
  ) as { year: string; month: string; day: string; hour: string; minute: string };
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/** Parse datetime-local string as Singapore wall time → ISO UTC for the API. */
function datetimeLocalSingaporeToISO(local: string): string {
  const [datePart, timePart = "00:00"] = local.trim().split("T");
  const dm = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const tm = timePart.match(/^(\d{1,2}):(\d{2})/);
  if (!dm || !tm) return new Date(local).toISOString();
  const [, y, mo, da] = dm;
  const hh = tm[1].padStart(2, "0");
  const mimi = tm[2];
  return new Date(`${y}-${mo}-${da}T${hh}:${mimi}:00+08:00`).toISOString();
}

function anchorNoonSingapore(y: number, m: number, d: number): Date {
  return new Date(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}T12:00:00+08:00`);
}

function mondayOffsetSingapore(y: number, m: number, d: number): number {
  const anchor = anchorNoonSingapore(y, m, d);
  const w = new Intl.DateTimeFormat("en-GB", { timeZone: SINGAPORE_TZ, weekday: "long" }).format(anchor);
  const idx: Record<string, number> = {
    Monday: 0,
    Tuesday: 1,
    Wednesday: 2,
    Thursday: 3,
    Friday: 4,
    Saturday: 5,
    Sunday: 6,
  };
  return idx[w] ?? 0;
}

function startOfWeekMondaySingapore(anchor: Date): Date {
  const key = dateKeyInSingapore(anchor);
  const [y, m, d] = key.split("-").map((x) => parseInt(x, 10));
  const off = mondayOffsetSingapore(y, m, d);
  const t = new Date(anchorNoonSingapore(y, m, d).getTime() - off * 86400000);
  const [y2, m2, d2] = dateKeyInSingapore(t).split("-").map((x) => parseInt(x, 10));
  return anchorNoonSingapore(y2, m2, d2);
}

function addCalendarDaysSingapore(anchor: Date, delta: number): Date {
  const k = dateKeyInSingapore(anchor);
  const [y, m, d] = k.split("-").map((x) => parseInt(x, 10));
  return new Date(anchorNoonSingapore(y, m, d).getTime() + delta * 86400000);
}

// --- Layouts ---

function AuthLayout() {
  return (
    <div className="min-h-screen flex flex-col bg-[#F8F9FA] font-sans text-slate-900">
      <header className="flex items-center justify-between px-8 py-5 bg-white border-b border-slate-200">
        <div className="text-xl font-bold text-[#007AFF]">MyTask AI</div>
        <div className="flex items-center space-x-8">
          <a href="#" className="text-sm font-medium text-slate-700 hover:text-slate-900">Product</a>
          <a href="#" className="text-sm font-medium text-slate-700 hover:text-slate-900">Resources</a>
          <Link to="/signup" className="px-5 py-2 text-sm font-medium text-white bg-[#007AFF] rounded-lg hover:bg-blue-600 transition-colors">
            Sign Up
          </Link>
        </div>
      </header>

      <main className="flex-grow flex flex-col items-center justify-center px-4 py-12">
        <Outlet />
        <div className="mt-8 text-[13px] text-slate-400 font-medium">
          Securely encrypted via Enterprise Shield™ Protocol
        </div>
      </main>

      <footer className="border-t border-slate-200 py-8 px-8 flex flex-col md:flex-row items-center justify-between text-[13px] text-slate-500 bg-[#F8F9FA]">
        <div className="mb-4 md:mb-0 flex flex-col items-center md:items-start">
          <div className="font-bold text-slate-900 mb-1 text-sm">MyTask AI</div>
          <div>© 2024 MyTask AI. Engineered for Cognitive Flow.</div>
        </div>
        <div className="flex space-x-8 font-medium">
          <a href="#" className="hover:text-slate-800 transition-colors">Privacy Policy</a>
          <a href="#" className="hover:text-slate-800 transition-colors">Terms of Service</a>
          <a href="#" className="hover:text-slate-800 transition-colors">Help Center</a>
        </div>
      </footer>
    </div>
  );
}

function DashboardLayout() {
  const location = useLocation();
  const [accountName, setAccountName] = useState("Account");

  useEffect(() => {
    if (!getToken()) return;
    apiRequest<{ full_name?: string }>("/api/me", { method: "GET" })
      .then((me) => {
        const name = (me?.full_name ?? "").trim();
        if (name) setAccountName(name);
      })
      .catch(() => {
        // keep default label if profile fetch fails
      });
  }, []);

  return (
    <div className="flex h-screen bg-white font-sans text-slate-900 overflow-hidden">
      {/* Sidebar */}
      <aside className="w-[260px] bg-[#F8F9FA] border-r border-slate-200 flex flex-col flex-shrink-0">
        <div className="p-6">
          <div className="text-xl font-bold text-slate-900">MyTask AI</div>
          <div className="text-sm text-slate-500 font-medium">Productivity Partner</div>
        </div>

        <nav className="flex-1 px-4 py-4 space-y-1">
          <Link to="/dashboard" className={`flex items-center px-4 py-3 rounded-xl font-medium transition-colors ${location.pathname === '/dashboard' ? 'text-[#007AFF] bg-blue-50' : 'text-slate-600 hover:bg-slate-100'}`}>
            <LayoutDashboard size={20} className="mr-3" />
            Dashboard
          </Link>
          <Link to="/your-tasks" className={`flex items-center px-4 py-3 rounded-xl font-medium transition-colors ${location.pathname === '/your-tasks' ? 'text-[#007AFF] bg-blue-50' : 'text-slate-600 hover:bg-slate-100'}`}>
            <CheckSquare size={20} className="mr-3" />
            Your Tasks
          </Link>
          <Link to="/projects" className={`flex items-center px-4 py-3 rounded-xl font-medium transition-colors ${location.pathname === '/projects' ? 'text-[#007AFF] bg-blue-50' : 'text-slate-600 hover:bg-slate-100'}`}>
            <Folder size={20} className="mr-3" />
            Projects
          </Link>
        </nav>

        <div className="p-4 border-t border-slate-200 space-y-4">
          <div className="space-y-1 pt-4">
            <a href="#" className="flex items-center px-4 py-2 text-sm text-slate-600 hover:text-slate-900 font-medium">
              <HelpCircle size={18} className="mr-3" />
              Help
            </a>
            <Link to="/" className="flex items-center px-4 py-2 text-sm text-slate-600 hover:text-slate-900 font-medium">
              <LogOut size={18} className="mr-3" />
              Logout
            </Link>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Navigation */}
        <header className="h-[72px] border-b border-slate-200 flex items-center justify-between px-8 flex-shrink-0">
          <div />
          
          <div className="flex items-center space-x-3">
            <span className="text-sm font-semibold text-slate-700">{accountName}</span>
            <button className="w-8 h-8 rounded-full bg-orange-200 flex items-center justify-center text-orange-700">
              <User size={16} />
            </button>
          </div>
        </header>

        {/* Scrollable Content */}
        <main className="flex-1 overflow-y-auto p-8 bg-[#FAFAFA]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

// --- Components ---

function NewTaskModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [title, setTitle] = useState("");
  const [dueAtLocal, setDueAtLocal] = useState<string>("");
  const [emailReminderEnabled, setEmailReminderEnabled] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    // datetime-local expects a local-time string like "YYYY-MM-DDTHH:mm"
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    setDueAtLocal(local.toISOString().slice(0, 16));
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = async () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest("/api/tasks", {
        method: "POST",
        body: {
          title: trimmed,
          due_at: dueAtLocal ? new Date(dueAtLocal).toISOString() : null,
          email_reminder_enabled: emailReminderEnabled,
        },
      });
      onClose();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg =
          detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to save task";
        setError(msg);
        return;
      }
      setError(err?.details?.message ?? "Failed to save task");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-[460px] p-8 relative">
        <button 
          onClick={onClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors"
        >
          <X size={20} />
        </button>

        <h2 className="text-2xl font-bold text-slate-900 mb-6">Create New Task</h2>

        <div className="space-y-6">
          {/* Task Title */}
          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
              Task Title
            </label>
            <input 
              type="text" 
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="What do you need to do?" 
              className="w-full text-lg placeholder:text-slate-300 border border-slate-100 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all"
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">
              Due Date/Time
            </label>
            <div className="bg-[#F8F9FA] rounded-2xl p-4">
              <input
                type="datetime-local"
                value={dueAtLocal}
                onChange={(e) => setDueAtLocal(e.target.value)}
                className="w-full bg-[#F8F9FA] border border-transparent rounded-xl px-4 py-3 text-sm font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex space-x-3 pt-2">
            <div className="flex items-center gap-3 px-2">
              <input
                id="emailReminder"
                type="checkbox"
                checked={emailReminderEnabled}
                onChange={(e) => setEmailReminderEnabled(e.target.checked)}
                className="w-4 h-4 accent-[#007AFF]"
              />
              <label htmlFor="emailReminder" className="text-sm font-medium text-slate-700 select-none">
                Email reminder (SMTP)
              </label>
            </div>
            <button
              disabled={saving || !title.trim()}
              onClick={handleSave}
              className="flex-1 bg-[#007AFF] hover:bg-blue-600 disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-bold py-3.5 rounded-xl transition-colors"
            >
              {saving ? "Saving..." : "Save Task"}
            </button>
            <button className="w-12 h-[52px] bg-[#F8F9FA] hover:bg-slate-100 text-slate-600 rounded-xl flex items-center justify-center transition-colors">
              <UserPlus size={20} />
            </button>
          </div>
          {error && <div className="text-sm text-red-600 font-medium text-center pt-1">{error}</div>}
        </div>
      </div>
    </div>
  );
}

// --- Pages ---

function YourTasksPage() {
  const [tasks, setTasks] = useState<
    Array<{
      id: number;
      title: string;
      description?: string | null;
      status: string;
      due_at?: string | null;
      project_id?: number | null;
      email_reminder_enabled?: boolean;
    }>
  >([]);
  const [isCreateTaskOpen, setIsCreateTaskOpen] = useState(false);
  const [selectedTask, setSelectedTask] = useState<null | {
    id: number;
    title: string;
    description?: string | null;
    status: string;
    due_at?: string | null;
    email_reminder_enabled?: boolean;
  }>(null);
  const [editingTask, setEditingTask] = useState(false);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState<"TODO" | "COMPLETED">("TODO");
  const [editDueAtLocal, setEditDueAtLocal] = useState("");
  const [editEmailReminderEnabled, setEditEmailReminderEnabled] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingTask, setDeletingTask] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newDueAtLocal, setNewDueAtLocal] = useState("");
  const [newEmailReminderEnabled, setNewEmailReminderEnabled] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creatingTask, setCreatingTask] = useState(false);

  const [selectedDate, setSelectedDate] = useState<Date>(() => {
    const k = dateKeyInSingapore(new Date());
    const [y, m, d] = k.split("-").map((x) => parseInt(x, 10));
    return anchorNoonSingapore(y, m, d);
  });
  const [weekStart, setWeekStart] = useState<Date>(() => {
    const k = dateKeyInSingapore(new Date());
    const [y, m, d] = k.split("-").map((x) => parseInt(x, 10));
    return startOfWeekMondaySingapore(anchorNoonSingapore(y, m, d));
  });

  const refreshTasks = () => {
    return apiRequest("/api/tasks", { method: "GET" })
      .then((data) => setTasks(data as any))
      .catch(() => setTasks([]));
  };

  useEffect(() => {
    refreshTasks();
  }, []);

  const parseApiDate = (value?: string | null) => {
    if (!value) return null;
    const hasZone = /([zZ]|[+\-]\d{2}:\d{2})$/.test(value);
    const parsed = new Date(hasZone ? value : `${value}Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const selectedKey = dateKeyInSingapore(selectedDate);
  const todayKey = dateKeyInSingapore(new Date());

  const tasksForSelectedDay = tasks.filter((t) => {
    if (t.project_id != null) return false;
    if (!t.due_at) {
      return selectedKey === todayKey;
    }
    const ins = parseApiDate(t.due_at);
    if (!ins) return false;
    return dateKeyInSingapore(ins) === selectedKey;
  });

  const sortByDue = (list: typeof tasks) =>
    [...list].sort((a, b) => {
      if (!a.due_at && !b.due_at) return 0;
      if (!a.due_at) return 1;
      if (!b.due_at) return -1;
      const da = parseApiDate(a.due_at)?.getTime() ?? 0;
      const db = parseApiDate(b.due_at)?.getTime() ?? 0;
      return da - db;
    });

  const ongoing = sortByDue(tasksForSelectedDay.filter((t) => t.status !== "COMPLETED"));
  const completed = sortByDue(tasksForSelectedDay.filter((t) => t.status === "COMPLETED"));

  const weekDays = Array.from({ length: 7 }, (_, i) => addCalendarDaysSingapore(weekStart, i));

  const formatDue = (dueAt?: string | null) => {
    if (!dueAt) return "No due date";
    const d = parseApiDate(dueAt);
    if (!d) return "—";
    return d.toLocaleString("en-SG", { timeZone: SINGAPORE_TZ });
  };

  const isOverdueTodo = (t: { due_at?: string | null; status: string }) => {
    if (t.status === "COMPLETED" || !t.due_at) return false;
    const d = parseApiDate(t.due_at);
    if (!d) return false;
    return d.getTime() < Date.now();
  };

  const toggleTaskStatus = async (taskId: number, currentStatus: string) => {
    try {
      const next = currentStatus === "COMPLETED" ? "TODO" : "COMPLETED";
      await apiRequest(`/api/tasks/${taskId}`, { method: "PATCH", body: { status: next } });
      refreshTasks();
    } catch {
      // keep UI unchanged if update fails
    }
  };

  const openCreateTask = () => {
    setNewTitle("");
    setNewDescription("");
    setNewDueAtLocal(toDatetimeLocalSingapore(new Date()));
    setNewEmailReminderEnabled(false);
    setCreateError(null);
    setIsCreateTaskOpen(true);
  };

  const handleCreateTask = async () => {
    const title = newTitle.trim();
    if (!title) {
      setCreateError("Task title is required");
      return;
    }
    setCreatingTask(true);
    setCreateError(null);
    try {
      await apiRequest("/api/tasks", {
        method: "POST",
        body: {
          title,
          description: newDescription.trim() || null,
          due_at: newDueAtLocal ? datetimeLocalSingaporeToISO(newDueAtLocal) : null,
          email_reminder_enabled: newEmailReminderEnabled,
        },
      });
      setIsCreateTaskOpen(false);
      // Align week header with the new task’s due date when set.
      if (newDueAtLocal && newDueAtLocal.includes("T")) {
        const datePart = newDueAtLocal.split("T")[0];
        const parts = datePart.split("-").map((n) => parseInt(n, 10));
        if (parts.length === 3 && parts.every((n) => !Number.isNaN(n))) {
          const [y, mo, day] = parts;
          const align = anchorNoonSingapore(y, mo, day);
          setSelectedDate(align);
          setWeekStart(startOfWeekMondaySingapore(align));
        }
      } else {
        const k = dateKeyInSingapore(new Date());
        const [y, mo, day] = k.split("-").map((x) => parseInt(x, 10));
        const align = anchorNoonSingapore(y, mo, day);
        setSelectedDate(align);
        setWeekStart(startOfWeekMondaySingapore(align));
      }
      await refreshTasks();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setCreateError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg = detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to create task";
        setCreateError(msg);
        return;
      }
      setCreateError(err?.details?.message ?? "Failed to create task");
    } finally {
      setCreatingTask(false);
    }
  };

  const startEditTask = () => {
    if (!selectedTask) return;
    const parsedDue = parseApiDate(selectedTask.due_at);
    const dueLocal = parsedDue ? toDatetimeLocalSingapore(parsedDue) : "";
    setEditTitle(selectedTask.title);
    setEditDescription(selectedTask.description ?? "");
    setEditStatus((selectedTask.status === "COMPLETED" ? "COMPLETED" : "TODO") as "TODO" | "COMPLETED");
    setEditDueAtLocal(dueLocal);
    setEditEmailReminderEnabled(Boolean(selectedTask.email_reminder_enabled));
    setEditError(null);
    setEditingTask(true);
  };

  const saveTaskEdits = async () => {
    if (!selectedTask) return;
    const title = editTitle.trim();
    if (!title) {
      setEditError("Task title is required");
      return;
    }
    setEditSaving(true);
    setEditError(null);
    try {
      await apiRequest(`/api/tasks/${selectedTask.id}`, {
        method: "PATCH",
        body: {
          title,
          description: editDescription.trim() || null,
          status: editStatus,
          due_at: editDueAtLocal ? datetimeLocalSingaporeToISO(editDueAtLocal) : null,
          email_reminder_enabled: editEmailReminderEnabled,
        },
      });
      setEditingTask(false);
      setSelectedTask(null);
      refreshTasks();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setEditError(detail);
        return;
      }
      setEditError(err?.details?.message ?? "Failed to update task");
    } finally {
      setEditSaving(false);
    }
  };

  const deleteSelectedTask = async () => {
    if (!selectedTask) return;
    const ok = window.confirm(`Delete task "${selectedTask.title}"?`);
    if (!ok) return;
    setDeletingTask(true);
    setEditError(null);
    try {
      await apiRequest(`/api/tasks/${selectedTask.id}`, { method: "DELETE" });
      setSelectedTask(null);
      setEditingTask(false);
      refreshTasks();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setEditError(detail);
        return;
      }
      setEditError(err?.details?.message ?? "Failed to delete task");
    } finally {
      setDeletingTask(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto bg-white flex flex-col">
      {/* Header / Date Picker */}
      <div className="border-b border-slate-100">
        <div className="flex items-center justify-between px-8 py-6">
          <button
            className="p-2 text-slate-400 hover:text-slate-900 transition-colors"
            onClick={() => {
              const nextSelected = addCalendarDaysSingapore(selectedDate, -1);
              setSelectedDate(nextSelected);
              setWeekStart(startOfWeekMondaySingapore(nextSelected));
            }}
            aria-label="Previous day"
          >
            <ChevronLeft size={16} />
          </button>
          <h2 className="text-sm font-bold text-slate-900 tracking-widest uppercase">
            {selectedDate.toLocaleDateString("en-SG", {
              timeZone: SINGAPORE_TZ,
              weekday: "long",
              month: "long",
              day: "numeric",
            })}
          </h2>
          <button
            className="p-2 text-slate-400 hover:text-slate-900 transition-colors"
            onClick={() => {
              const nextSelected = addCalendarDaysSingapore(selectedDate, 1);
              setSelectedDate(nextSelected);
              setWeekStart(startOfWeekMondaySingapore(nextSelected));
            }}
            aria-label="Next day"
          >
            <ChevronRight size={16} />
          </button>
        </div>
        
        {/* Week Days */}
        <div className="flex justify-between px-16 pb-6">
          {weekDays.map((d, i) => {
            const key = dateKeyInSingapore(d);
            const isActive = key === selectedKey;
            const dayLabel = d
              .toLocaleDateString("en-SG", { timeZone: SINGAPORE_TZ, weekday: "short" })
              .toUpperCase();
            return (
              <div key={i} className="flex flex-col items-center">
                <span
                  className={`text-[10px] font-bold mb-3 ${
                    isActive ? "text-[#007AFF]" : "text-slate-400"
                  } uppercase tracking-wider`}
                >
                  {dayLabel}
                </span>
                <button
                  className={`w-10 h-10 rounded-full flex items-center justify-center text-sm font-bold transition-colors ${
                    isActive
                      ? "bg-[#007AFF] text-white shadow-md shadow-blue-500/20"
                      : "text-slate-600 hover:bg-slate-100"
                  }`}
                  onClick={() => setSelectedDate(d)}
                >
                  {parseInt(dateKeyInSingapore(d).split("-")[2], 10)}
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Main Content */}
      <div className="p-10 max-w-5xl mx-auto w-full">
        <div className="flex items-center justify-between mb-12">
          <div>
            <h1 className="text-3xl font-bold text-slate-900 mb-2">Your Tasks</h1>
            <p className="text-slate-500 font-medium">
              {ongoing.length} ongoing · {completed.length} completed for this day
            </p>
          </div>
          <div className="flex items-center space-x-4">
            <button className="flex items-center px-4 py-2.5 border border-slate-200 rounded-xl text-sm font-bold text-slate-600 hover:bg-slate-50 transition-colors">
              <ListFilter size={16} className="mr-2" /> Filter
            </button>
            <button
              onClick={openCreateTask}
              className="flex items-center px-5 py-2.5 bg-[#007AFF] text-white rounded-xl text-sm font-bold hover:bg-blue-600 transition-colors shadow-sm shadow-blue-500/20"
            >
              <Plus size={16} className="mr-2" /> Create Task
            </button>
          </div>
        </div>

        {/* ONGOING */}
        <div className="mb-12">
          <div className="flex items-center mb-6">
            <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Ongoing</h3>
          </div>
          
          <div className="space-y-2">
            {ongoing.length === 0 ? (
              <div className="text-sm font-medium text-slate-400">No ongoing tasks yet.</div>
            ) : (
              ongoing.map((t) => {
                const overdue = isOverdueTodo(t);
                return (
                  <div
                    key={t.id}
                    className="flex items-start p-4 hover:bg-slate-50 rounded-2xl transition-colors group cursor-pointer"
                    onClick={() => setSelectedTask(t)}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleTaskStatus(t.id, t.status);
                      }}
                      className="mt-1 mr-4 w-5 h-5 rounded border-2 border-slate-200 flex items-center justify-center text-transparent hover:border-[#007AFF] transition-colors"
                    >
                      <Check size={12} />
                    </button>
                    <div>
                      <h4 className={`font-bold mb-1.5 group-hover:text-[#007AFF] transition-colors ${overdue ? "text-red-600" : "text-slate-900"}`}>
                        {t.title}
                      </h4>
                      {t.description && (
                        <div className="text-xs text-slate-500 mb-1.5 max-w-xl line-clamp-2">{t.description}</div>
                      )}
                      <div className={`flex items-center text-xs font-medium ${overdue ? "text-red-500" : "text-slate-400"}`}>
                        <Clock size={14} className="mr-1.5" />
                        {formatDue(t.due_at)}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* COMPLETED */}
        <div>
          <div className="flex items-center mb-6">
            <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest">Completed</h3>
          </div>
          
          <div className="space-y-2">
            {completed.length === 0 ? (
              <div className="text-sm font-medium text-slate-400">No completed tasks yet.</div>
            ) : (
              completed.map((t) => (
                <div
                  key={t.id}
                  className="flex items-start p-4 opacity-40 cursor-pointer hover:bg-slate-50 rounded-2xl transition-colors"
                  onClick={() => setSelectedTask(t)}
                >
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleTaskStatus(t.id, t.status);
                    }}
                    className="mt-1 mr-4 w-5 h-5 rounded bg-slate-200 text-white flex items-center justify-center"
                  >
                    <Check size={12} />
                  </button>
                  <div>
                    <h4 className="font-bold text-slate-400 line-through mb-1.5">{t.title}</h4>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {isCreateTaskOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
            <button
              onClick={() => setIsCreateTaskOpen(false)}
              className="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X size={20} />
            </button>
            <h2 className="text-2xl font-bold text-slate-900 mb-1">Create Task</h2>
            <p className="text-sm text-slate-500 mb-6">Add a personal task quickly and clearly.</p>
            <div className="space-y-5">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Task title"
                className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
              />
              <textarea
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Task description"
                rows={3}
                className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
              />

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Date & Time (Singapore, SGT)</label>
                <input
                  type="datetime-local"
                  value={newDueAtLocal}
                  onChange={(e) => setNewDueAtLocal(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setNewDueAtLocal(toDatetimeLocalSingapore(new Date()))}
                    className="px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Now (SGT)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = newDueAtLocal
                        ? new Date(datetimeLocalSingaporeToISO(newDueAtLocal))
                        : new Date();
                      setNewDueAtLocal(toDatetimeLocalSingapore(new Date(cur.getTime() + 3600000)));
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    +1 hour
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextDay = addCalendarDaysSingapore(new Date(), 1);
                      const key = dateKeyInSingapore(nextDay);
                      setNewDueAtLocal(`${key}T09:00`);
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Tomorrow 9:00 SGT
                  </button>
                </div>
              </div>
              <label className="flex items-center gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={newEmailReminderEnabled}
                  onChange={(e) => setNewEmailReminderEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#007AFF]"
                />
                Send email reminder to my Gmail
              </label>
              {createError && <div className="text-sm text-red-600">{createError}</div>}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setIsCreateTaskOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateTask}
                  disabled={creatingTask}
                  className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold hover:bg-blue-600 disabled:bg-blue-300"
                >
                  {creatingTask ? "Creating..." : "Create Task"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
            <button
              onClick={() => setSelectedTask(null)}
              className="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X size={20} />
            </button>
            {!editingTask ? (
              <>
                <div className="mb-5 pb-4 border-b border-slate-100">
                  <h2 className="text-xl font-bold text-slate-900">{selectedTask.title}</h2>
                  <p className="text-sm text-slate-500 mt-1">Task Preview</p>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm mb-5">
                  <div className="rounded-xl bg-slate-50 p-3 col-span-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Status</div>
                    <div className="font-semibold text-slate-800">{selectedTask.status}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 col-span-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Date & Time</div>
                    <div className="font-semibold text-slate-800">{formatDue(selectedTask.due_at)}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 col-span-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Description</div>
                    <div className="text-slate-700 whitespace-pre-wrap">{selectedTask.description || "No description"}</div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3 col-span-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Email Reminder</div>
                    <div className="font-semibold text-slate-800">{selectedTask.email_reminder_enabled ? "Enabled" : "Disabled"}</div>
                  </div>
                </div>
                <div className="pt-2 flex justify-end gap-3">
                  <button
                    onClick={deleteSelectedTask}
                    disabled={deletingTask}
                    className="px-4 py-2.5 rounded-xl border border-red-200 text-red-700 font-semibold hover:bg-red-50 disabled:opacity-60"
                  >
                    {deletingTask ? "Deleting..." : "Delete Task"}
                  </button>
                  <button
                    onClick={() => setSelectedTask(null)}
                    className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                  >
                    Close
                  </button>
                  <button
                    onClick={startEditTask}
                    className="px-4 py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold hover:bg-blue-600"
                  >
                    Edit Task
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="mb-5 pb-4 border-b border-slate-100">
                  <h2 className="text-xl font-bold text-slate-900">Edit Task</h2>
                  <p className="text-sm text-slate-500 mt-1">Update details below</p>
                </div>
                <div className="space-y-5">
                  <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Title</label>
                    <input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} placeholder="Task title" className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20" />
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Description</label>
                    <textarea value={editDescription} onChange={(e) => setEditDescription(e.target.value)} rows={3} placeholder="Optional notes" className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm bg-white resize-none focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Status</label>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setEditStatus("TODO")} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${editStatus === "TODO" ? "border-[#007AFF] bg-blue-50 text-[#007AFF]" : "border-slate-200 text-slate-600 bg-white hover:bg-slate-50"}`}>To do</button>
                      <button type="button" onClick={() => setEditStatus("COMPLETED")} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${editStatus === "COMPLETED" ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600 bg-white hover:bg-slate-50"}`}>Done</button>
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                    <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Date & time (Singapore, SGT)</label>
                    <input type="datetime-local" value={editDueAtLocal} onChange={(e) => setEditDueAtLocal(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20" />
                    <div className="mt-2 flex flex-wrap gap-2">
                      <button type="button" onClick={() => setEditDueAtLocal(toDatetimeLocalSingapore(new Date()))} className="px-3 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">Now (SGT)</button>
                      <button type="button" onClick={() => { const cur = editDueAtLocal ? new Date(datetimeLocalSingaporeToISO(editDueAtLocal)) : new Date(); setEditDueAtLocal(toDatetimeLocalSingapore(new Date(cur.getTime() + 3600000))); }} className="px-3 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">+1 hour</button>
                      <button type="button" onClick={() => { const nextDay = addCalendarDaysSingapore(new Date(), 1); const key = dateKeyInSingapore(nextDay); setEditDueAtLocal(`${key}T09:00`); }} className="px-3 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">Tomorrow 9:00 SGT</button>
                    </div>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-4 border border-slate-100 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Email reminder</div>
                      <div className="text-sm text-slate-600 mt-0.5">Notify before deadline (SMTP)</div>
                    </div>
                    <label className="relative inline-flex cursor-pointer items-center">
                      <input type="checkbox" checked={editEmailReminderEnabled} onChange={(e) => setEditEmailReminderEnabled(e.target.checked)} className="peer sr-only" />
                      <div className="h-7 w-12 rounded-full bg-slate-200 peer-checked:bg-[#007AFF] after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:transition-all peer-checked:after:translate-x-5" />
                    </label>
                  </div>
                  {editError && <div className="text-sm text-red-600 rounded-xl bg-red-50 border border-red-100 px-4 py-3">{editError}</div>}
                  <div className="pt-1 flex flex-wrap justify-end gap-3">
                    <button onClick={() => setEditingTask(false)} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50">Back</button>
                    <button onClick={deleteSelectedTask} disabled={deletingTask} className="px-4 py-2.5 rounded-xl border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50 disabled:opacity-60">{deletingTask ? "Deleting..." : "Delete"}</button>
                    <button onClick={saveTaskEdits} disabled={editSaving} className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white text-sm font-semibold hover:bg-blue-600 disabled:bg-blue-300">{editSaving ? "Saving..." : "Save"}</button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function DashboardPage() {
  const [dashboard, setDashboard] = useState<null | {
    own_tasks?: number;
    project_tasks?: number;
    recent?: Array<{
      id: number;
      title: string;
      status: "TODO" | "COMPLETED" | string;
      due_at?: string | null;
      project_id?: number | null;
    }>;
  }>(null);

  const refreshDashboard = async () => {
    try {
      const data = await apiRequest("/api/dashboard", { method: "GET" });
      setDashboard(data);
    } catch {
      setDashboard(null);
    }
  };

  useEffect(() => {
    refreshDashboard();
  }, []);

  const ownTasksCount = dashboard?.own_tasks ?? 0;
  const projectTasksCount = dashboard?.project_tasks ?? 0;
  const recent = dashboard?.recent ?? [];

  const parseApiDate = (value?: string | null) => {
    if (!value) return null;
    const hasZone = /([zZ]|[+\-]\d{2}:\d{2})$/.test(value);
    const parsed = new Date(hasZone ? value : `${value}Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const formatDue = (dueAt?: string | null) => {
    if (!dueAt) return "—";
    const d = parseApiDate(dueAt);
    if (!d) return "—";
    return d.toLocaleString();
  };

  type ChatMessage = { id: string; role: "user" | "assistant"; content: string };
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  const [suggestedTaskTitle, setSuggestedTaskTitle] = useState<string | null>(null);
  const [suggestedProjectTitle, setSuggestedProjectTitle] = useState<string | null>(null);
  const [suggestedTargetTitle, setSuggestedTargetTitle] = useState<string | null>(null);
  const [suggestedNewTitle, setSuggestedNewTitle] = useState<string | null>(null);
  const [selectedAction, setSelectedAction] = useState<
    | "TASK"
    | "PROJECT_SHARED"
    | "PROJECT_SOLO"
    | "TASK_COMPLETE"
    | "TASK_DELETE"
    | "TASK_RENAME"
    | "PROJECT_RENAME"
    | "PROJECT_DELETE"
  >("TASK");
  const [suggestedDueAt, setSuggestedDueAt] = useState<string | null>(null);

  const sendChat = async () => {
    const text = chatInput.trim();
    if (!text || chatSending) return;

    setChatError(null);
    setChatInput("");

    const userMsg: ChatMessage = { id: `u-${Date.now()}`, role: "user", content: text };
    setChatMessages((prev) => [...prev, userMsg]);
    setChatSending(true);

    try {
      const data = await apiRequest<{
        reply: string;
        suggested_action?:
          | "TASK"
          | "PROJECT_SHARED"
          | "PROJECT_SOLO"
          | "TASK_COMPLETE"
          | "TASK_DELETE"
          | "TASK_RENAME"
          | "PROJECT_RENAME"
          | "PROJECT_DELETE"
          | null;
        suggested_task_title?: string | null;
        suggested_project_title?: string | null;
        suggested_target_title?: string | null;
        suggested_new_title?: string | null;
        suggested_due_at?: string | null;
      }>("/api/ai/chat", {
        method: "POST",
        body: { message: text },
      });

      const botMsg: ChatMessage = {
        id: `a-${Date.now()}`,
        role: "assistant",
        content: data.reply || "Got it!",
      };
      setChatMessages((prev) => [...prev, botMsg]);

      setSuggestedTaskTitle(data.suggested_task_title ?? null);
      setSuggestedProjectTitle(data.suggested_project_title ?? null);
      setSuggestedTargetTitle(data.suggested_target_title ?? null);
      setSuggestedNewTitle(data.suggested_new_title ?? null);
      setSelectedAction(data.suggested_action ?? "TASK");
      setSuggestedDueAt(data.suggested_due_at ?? null);
    } catch (err: any) {
      setChatError(err?.details?.message ?? "AI request failed");
    } finally {
      setChatSending(false);
    }
  };

  const saveTaskFromChat = async () => {
    setChatError(null);

    const token = getToken();
    if (!token) {
      setChatError("Please sign in to save tasks.");
      return;
    }

    try {
      const lastUserMessage = [...chatMessages].reverse().find((m) => m.role === "user")?.content;
      const title = suggestedTaskTitle ?? lastUserMessage ?? "New task";
      await apiRequest("/api/tasks", {
        method: "POST",
        body: {
          title,
          due_at: suggestedDueAt ?? null,
        },
      });
      setChatError(null);
      // Refresh counts/recent tasks so the user sees the result immediately.
      await refreshDashboard();
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: "Task saved successfully.",
        },
      ]);
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setChatError(detail);
        return;
      }
      setChatError(err?.details?.message ?? "Failed to save task");
    }
  };

  const saveProjectFromChat = async (projectType: "SHARED" | "SOLO") => {
    setChatError(null);

    const token = getToken();
    if (!token) {
      setChatError("Please sign in to save projects.");
      return;
    }

    try {
      const lastUserMessage = [...chatMessages].reverse().find((m) => m.role === "user")?.content;
      const title = suggestedProjectTitle ?? suggestedTaskTitle ?? lastUserMessage ?? "New project";
      await apiRequest("/api/projects", {
        method: "POST",
        body: {
          title,
          description: "Created from AI Assistant",
          project_type: projectType,
        },
      });
      setChatError(null);
      await refreshDashboard();
      setChatMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: projectType === "SHARED" ? "Shared project saved successfully." : "Solo project saved successfully.",
        },
      ]);
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setChatError(detail);
        return;
      }
      setChatError(err?.details?.message ?? "Failed to save project");
    }
  };

  const normalize = (v: string) => v.trim().toLowerCase();
  const compactNormalize = (v: string) => normalize(v).replace(/["'`]/g, "").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
  const extractQuoted = (v: string) => {
    const out: string[] = [];
    const re = /["'`]([^"'`]{2,})["'`]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(v)) !== null) out.push(m[1].trim());
    return out;
  };
  const extractRenameTitles = (v: string) => {
    const text = v.trim();
    const patterns = [
      /rename\s+project\s+(.+?)\s+to\s+(.+)/i,
      /rename\s+(.+?)\s+project\s+to\s+(.+)/i,
      /change\s+project\s+name\s+from\s+(.+?)\s+to\s+(.+)/i,
      /change\s+name\s+of\s+project\s+(.+?)\s+to\s+(.+)/i,
    ];
    for (const p of patterns) {
      const match = text.match(p);
      if (match) return { oldTitle: match[1].trim(), newTitle: match[2].trim() };
    }
    return { oldTitle: null as string | null, newTitle: null as string | null };
  };

  const extractTaskRenameTitles = (v: string) => {
    const text = v.trim();
    const patterns = [
      /rename\s+task\s+(.+?)\s+to\s+(.+)/i,
      /rename\s+my\s+task\s+(.+?)\s+to\s+(.+)/i,
      /change\s+task\s+name\s+from\s+(.+?)\s+to\s+(.+)/i,
      /change\s+name\s+of\s+task\s+(.+?)\s+to\s+(.+)/i,
    ];
    for (const p of patterns) {
      const match = text.match(p);
      if (match) return { oldTitle: match[1].trim(), newTitle: match[2].trim() };
    }
    return { oldTitle: null as string | null, newTitle: null as string | null };
  };

  const manageExistingFromChat = async (
    action: "TASK_COMPLETE" | "TASK_DELETE" | "TASK_RENAME" | "PROJECT_RENAME" | "PROJECT_DELETE",
  ) => {
    setChatError(null);
    const lastUserMessage = [...chatMessages].reverse().find((m) => m.role === "user")?.content ?? "";
    const parsedProjectRename = extractRenameTitles(lastUserMessage);
    const parsedTaskRename = extractTaskRenameTitles(lastUserMessage);
    const targetTitleRaw =
      suggestedTargetTitle ??
      suggestedTaskTitle ??
      suggestedProjectTitle ??
      parsedProjectRename.oldTitle ??
      parsedTaskRename.oldTitle;
    const targetTitle = (targetTitleRaw ?? "").trim();
    if (!targetTitle) {
      setChatError("No target title detected. Please mention the exact task/project title.");
      return;
    }

    const renameNewTitle = (
      suggestedNewTitle ??
      parsedTaskRename.newTitle ??
      parsedProjectRename.newTitle ??
      ""
    ).trim();

    const renameCandidates = (): string[] =>
      Array.from(
        new Set(
          [targetTitle, ...extractQuoted(lastUserMessage), parsedProjectRename.oldTitle, parsedTaskRename.oldTitle]
            .filter((v): v is string => Boolean(v && String(v).trim()))
            .map((v) => compactNormalize(String(v))),
        ),
      );

    const findTaskMatchFromCandidates = (
      tasks: Array<{ id: number; title: string; status?: string }>,
      uniqueCandidates: string[],
    ) =>
      tasks.find((t) => uniqueCandidates.some((c) => compactNormalize(t.title) === c)) ??
      tasks.find((t) =>
        uniqueCandidates.some((c) => compactNormalize(t.title).includes(c) || c.includes(compactNormalize(t.title))),
      );

    try {
      if (action === "TASK_COMPLETE" || action === "TASK_DELETE" || action === "TASK_RENAME") {
        const tasks = await apiRequest<Array<{ id: number; title: string; status?: string }>>(
          "/api/tasks?scope=assistant",
          { method: "GET" },
        );
        const uniqueCandidates = renameCandidates();
        const match = findTaskMatchFromCandidates(tasks, uniqueCandidates);
        if (!match) {
          setChatError(`Task not found: ${targetTitle}`);
          return;
        }
        if (action === "TASK_RENAME") {
          if (!renameNewTitle) {
            setChatError("No new task name detected. Please mention the new name.");
            return;
          }
          await apiRequest(`/api/tasks/${match.id}`, { method: "PATCH", body: { title: renameNewTitle } });
          setChatMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: "assistant",
              content: `Task renamed to "${renameNewTitle}".`,
            },
          ]);
          await refreshDashboard();
          return;
        }
        if (action === "TASK_COMPLETE") {
          if ((match.status ?? "").toUpperCase() === "COMPLETED") {
            setChatMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                content: "Task already done.",
              },
            ]);
            return;
          }
          await apiRequest(`/api/tasks/${match.id}`, { method: "PATCH", body: { status: "COMPLETED" } });
          setChatMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: "assistant",
              content: "Task marked as done.",
            },
          ]);
        } else {
          await apiRequest(`/api/tasks/${match.id}`, { method: "DELETE" });
          setChatMessages((prev) => [
            ...prev,
            {
              id: `a-${Date.now()}`,
              role: "assistant",
              content: "Task deleted successfully.",
            },
          ]);
        }
        await refreshDashboard();
        return;
      }

      const projects = await apiRequest<Array<{ id: number; title: string }>>("/api/projects", { method: "GET" });
      const uniqueCandidates = renameCandidates();
      const projectMatch =
        projects.find((p) => uniqueCandidates.some((c) => compactNormalize(p.title) === c)) ??
        projects.find((p) =>
          uniqueCandidates.some((c) => compactNormalize(p.title).includes(c) || c.includes(compactNormalize(p.title))),
        );

      if (!projectMatch) {
        if (action === "PROJECT_RENAME") {
          const tasks = await apiRequest<Array<{ id: number; title: string; status?: string }>>(
            "/api/tasks?scope=assistant",
            { method: "GET" },
          );
          const taskMatch = findTaskMatchFromCandidates(tasks, uniqueCandidates);
          if (taskMatch && renameNewTitle) {
            await apiRequest(`/api/tasks/${taskMatch.id}`, { method: "PATCH", body: { title: renameNewTitle } });
            setChatMessages((prev) => [
              ...prev,
              {
                id: `a-${Date.now()}`,
                role: "assistant",
                content: `Task renamed to "${renameNewTitle}".`,
              },
            ]);
            await refreshDashboard();
            return;
          }
          if (taskMatch && !renameNewTitle) {
            setChatError("No new name detected. Please mention the new name.");
            return;
          }
        }
        setChatError(`Project not found: ${targetTitle}`);
        return;
      }

      if (action === "PROJECT_RENAME") {
        if (!renameNewTitle) {
          setChatError("No new project name detected. Please mention the new name.");
          return;
        }
        await apiRequest(`/api/projects/${projectMatch.id}`, { method: "PATCH", body: { title: renameNewTitle } });
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: `Project renamed to "${renameNewTitle}".`,
          },
        ]);
      } else {
        await apiRequest(`/api/projects/${projectMatch.id}`, { method: "DELETE" });
        setChatMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            content: "Project deleted successfully.",
          },
        ]);
      }
      await refreshDashboard();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setChatError(detail);
        return;
      }
      setChatError(err?.details?.message ?? "Failed to apply action");
    }
  };

  const isTaskCreateAction = selectedAction === "TASK";
  const isProjectCreateAction = selectedAction === "PROJECT_SHARED" || selectedAction === "PROJECT_SOLO";
  const isManageAction =
    selectedAction === "TASK_COMPLETE" ||
    selectedAction === "TASK_DELETE" ||
    selectedAction === "TASK_RENAME" ||
    selectedAction === "PROJECT_RENAME" ||
    selectedAction === "PROJECT_DELETE";

  const lastUserForPreview = [...chatMessages].reverse().find((m) => m.role === "user")?.content ?? "";
  const parsedTaskRenamePreview = extractTaskRenameTitles(lastUserForPreview);
  const parsedProjectRenamePreview = extractRenameTitles(lastUserForPreview);
  const renameNewTitlePreview =
    (suggestedNewTitle ?? parsedTaskRenamePreview.newTitle ?? parsedProjectRenamePreview.newTitle ?? "").trim() ||
    null;

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <h1 className="text-[32px] font-bold text-slate-900">AI Assistant</h1>

      {/* AI Chat Section */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-6 flex flex-col space-y-6">
        <div className="flex flex-col space-y-4">
          {chatMessages.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="flex justify-end">
                <div className="bg-[#007AFF] text-white px-6 py-4 rounded-2xl rounded-tr-sm max-w-[80%] shadow-sm">
                  {m.content}
                </div>
              </div>
            ) : (
              <div key={m.id} className="flex items-start space-x-4">
                <div className="w-8 h-8 rounded-full bg-[#007AFF] flex items-center justify-center flex-shrink-0 mt-1">
                  <Bot size={18} className="text-white" />
                </div>
                <div className="flex flex-col space-y-3 max-w-[80%]">
                  <div className="bg-[#F1F5F9] text-slate-800 px-6 py-4 rounded-2xl rounded-tl-sm">
                    {m.content}
                  </div>
                  {m.id === chatMessages[chatMessages.length - 1]?.id && (
                    <>
                      <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
                        <span className="font-semibold text-slate-900">Preview:</span>{" "}
                        Action{" "}
                        <span className="font-semibold text-slate-900">
                          {selectedAction === "TASK"
                            ? "Create Task"
                            : selectedAction === "PROJECT_SHARED"
                              ? "Create Shared Project"
                              : selectedAction === "PROJECT_SOLO"
                                ? "Create Solo Project"
                                : selectedAction === "TASK_COMPLETE"
                                  ? "Complete Task"
                                  : selectedAction === "TASK_DELETE"
                                    ? "Delete Task"
                                    : selectedAction === "TASK_RENAME"
                                      ? "Rename Task"
                                    : selectedAction === "PROJECT_RENAME"
                                      ? "Rename Project"
                                      : "Delete Project"}
                        </span>
                        {(selectedAction === "TASK_COMPLETE" ||
                          selectedAction === "TASK_DELETE" ||
                          selectedAction === "TASK_RENAME" ||
                          selectedAction === "PROJECT_RENAME" ||
                          selectedAction === "PROJECT_DELETE") &&
                          (suggestedTargetTitle || suggestedTaskTitle || suggestedProjectTitle) && (
                            <>
                              {" "}
                              | Target{" "}
                              <span className="font-semibold text-slate-900">
                                {suggestedTargetTitle ?? suggestedTaskTitle ?? suggestedProjectTitle}
                              </span>
                            </>
                          )}
                        {(selectedAction === "TASK_RENAME" || selectedAction === "PROJECT_RENAME") &&
                          renameNewTitlePreview && (
                          <>
                            {" "}
                            | New Name{" "}
                            <span className="font-semibold text-slate-900">
                              {renameNewTitlePreview}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-3">
                        {isProjectCreateAction && (
                          <>
                            <button
                              type="button"
                              onClick={() => setSelectedAction("PROJECT_SHARED")}
                              className={`px-4 py-2 text-sm font-medium rounded-full transition-colors ${
                                selectedAction === "PROJECT_SHARED"
                                  ? "bg-[#007AFF] text-white"
                                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              Shared Project
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedAction("PROJECT_SOLO")}
                              className={`px-4 py-2 text-sm font-medium rounded-full transition-colors ${
                                selectedAction === "PROJECT_SOLO"
                                  ? "bg-[#007AFF] text-white"
                                  : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
                              }`}
                            >
                              Solo Project
                            </button>
                          </>
                        )}

                        {isManageAction && (
                          <div className="px-3 py-2 text-xs font-medium rounded-lg bg-amber-50 text-amber-700 border border-amber-200">
                            Confirm this action below.
                          </div>
                        )}

                        <button
                        type="button"
                        onClick={() => {
                          if (selectedAction === "TASK") {
                            void saveTaskFromChat();
                          } else if (selectedAction === "PROJECT_SHARED") {
                            void saveProjectFromChat("SHARED");
                          } else if (selectedAction === "PROJECT_SOLO") {
                            void saveProjectFromChat("SOLO");
                          } else {
                            void manageExistingFromChat(selectedAction);
                          }
                        }}
                        className="px-4 py-2 bg-[#007AFF] text-white text-sm font-medium rounded-full hover:bg-blue-600 transition-colors flex items-center"
                      >
                        <CheckCircle2 size={16} className="mr-2" />
                        {selectedAction === "TASK"
                          ? "Save Task"
                          : selectedAction === "PROJECT_SHARED"
                            ? "Save Shared Project"
                            : selectedAction === "PROJECT_SOLO"
                              ? "Save Solo Project"
                              : selectedAction === "TASK_COMPLETE"
                                ? "Complete Task"
                                : selectedAction === "TASK_DELETE"
                                  ? "Delete Task"
                                  : selectedAction === "TASK_RENAME"
                                    ? "Rename Task"
                                  : selectedAction === "PROJECT_RENAME"
                                    ? "Rename Project"
                                    : "Delete Project"}
                      </button>
                      </div>
                    </>
                  )}
                </div>
              </div>
            )
          )}
        </div>

        {/* Input Area */}
        <div className="mt-4">
          <div className="relative flex items-center bg-[#F1F5F9] rounded-2xl p-2">
            <div className="pl-4 pr-2 text-[#007AFF]">
              <Sparkles size={20} />
            </div>
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Remind me to send the report tomorrow at 9 AM."
              className="flex-1 bg-transparent border-none focus:ring-0 text-slate-600 placeholder:text-slate-400 py-3"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  sendChat();
                }
              }}
            />
            <div className="flex items-center pr-2 space-x-2">
              <button className="p-2 text-slate-500 hover:text-slate-700 transition-colors">
                <Mic size={20} />
              </button>
              <button
                onClick={sendChat}
                disabled={chatSending}
                className="w-10 h-10 bg-[#007AFF] text-white rounded-xl flex items-center justify-center hover:bg-blue-600 transition-colors shadow-sm disabled:bg-blue-300 disabled:cursor-not-allowed"
              >
                <Send size={18} className="ml-1" />
              </button>
            </div>
          </div>
          <div className="text-center mt-3 text-[11px] font-medium text-slate-400 tracking-wider uppercase">
            AI can make mistakes. Verify important info.
          </div>
          {chatError && (
            <div className="text-center mt-2 text-[13px] font-medium text-red-600">
              {chatError}
            </div>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#1D4ED8] rounded-2xl p-6 text-white relative overflow-hidden shadow-sm">
          <CheckSquare size={120} className="absolute -right-6 -bottom-6 text-white opacity-10" />
          <div className="relative z-10">
            <div className="text-sm font-bold tracking-wider opacity-90 mb-1 uppercase">Your tasks</div>
            <div className="text-3xl font-bold">{ownTasksCount} Tasks</div>
            <div className="text-xs font-medium opacity-80 mt-1">Standalone tasks (not in a project)</div>
          </div>
        </div>

        <div className="bg-[#0F766E] rounded-2xl p-6 text-white relative overflow-hidden shadow-sm">
          <ClipboardList size={120} className="absolute -right-6 -bottom-6 text-white opacity-10" />
          <div className="relative z-10">
            <div className="text-sm font-bold tracking-wider opacity-90 mb-1 uppercase">Project tasks</div>
            <div className="text-3xl font-bold">{projectTasksCount} Tasks</div>
            <div className="text-xs font-medium opacity-80 mt-1">Tasks inside your projects</div>
          </div>
        </div>
      </div>

      {/* Recent Tasks */}
      <div className="bg-white rounded-3xl shadow-sm border border-slate-100 p-8">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-bold text-slate-900">Recent Tasks</h2>
          <a href="#" className="text-sm font-semibold text-[#007AFF] hover:text-blue-700">View All</a>
        </div>

        <div className="space-y-6">
          {recent.length === 0 ? (
            <div className="text-sm font-medium text-slate-400">No tasks yet. Create one to see it here.</div>
          ) : (
            recent.map((t) => {
              const isCompleted = t.status === "COMPLETED";
              const isProject = t.project_id != null && t.project_id !== undefined;
              const badge = isProject ? "bg-teal-50 text-teal-700" : "bg-blue-50 text-[#007AFF]";
              const badgeText = isProject ? "Project" : "Your task";

              return (
                <div key={t.id} className="flex items-start space-x-4">
                  <button
                    className={`mt-1 transition-colors ${isCompleted ? "text-slate-400" : "text-[#007AFF] hover:text-[#007AFF]"}`}
                  >
                    {isCompleted ? <CheckSquare size={22} strokeWidth={2.5} /> : <Square size={22} strokeWidth={2.5} />}
                  </button>
                  <div className={`flex-1 ${isCompleted ? "opacity-60" : ""}`}>
                    <div className={`text-[15px] font-semibold text-slate-900 mb-2 ${isCompleted ? "line-through" : ""}`}>
                      {t.title}
                    </div>
                    <div className="flex items-center space-x-4">
                      <span className={`px-2.5 py-1 ${badge} text-[11px] font-bold uppercase tracking-wider rounded-md`}>
                        {badgeText}
                      </span>
                      <div className="flex items-center text-slate-500 text-xs font-medium">
                        <Calendar size={14} className="mr-1.5" />
                        {formatDue(t.due_at)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function LoginPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const data = await apiRequest<{ access_token: string }>("/api/auth/login", {
        method: "POST",
        body: {
          email,
          password,
        },
      });
      setToken(data.access_token);
      navigate("/dashboard");
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg = detail
          .map((d: any) => d?.msg)
          .filter(Boolean)
          .join(", ") || "Sign in failed";
        setError(msg);
        return;
      }
      setError(err?.details?.message ?? "Sign in failed");
    }
  };

  return (
    <div className="w-full max-w-[440px]">
      <div className="bg-white rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden">
        <div className="h-2 bg-[#007AFF] w-full"></div>
        
        <div className="pt-10 pb-8 px-10">
          <div className="text-center mb-8">
            <h1 className="text-[28px] font-bold mb-2 text-slate-900">Welcome Back</h1>
            <p className="text-slate-500 text-[15px]">Continue your high-performance cognitive flow.</p>
          </div>

          <form className="space-y-5" onSubmit={handleSignIn}>
            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-2">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all placeholder:text-slate-400 text-[15px]"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="block text-sm font-semibold text-slate-900">
                  Password
                </label>
                <a href="#" className="text-sm font-semibold text-[#007AFF] hover:text-blue-700">
                  Forgot Password?
                </a>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all placeholder:text-slate-400 text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-4 bg-[#007AFF] hover:bg-blue-600 text-white font-semibold rounded-xl transition-colors mt-2 text-[15px]"
            >
              Sign In
            </button>
          </form>
          {error && <div className="mt-4 text-center text-sm text-red-600 font-medium">{error}</div>}

          <div className="mt-8 text-center text-[15px] text-slate-600">
            New to MyTask AI?{' '}
            <Link to="/signup" className="font-semibold text-[#007AFF] hover:text-blue-700">
              Create an account
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function SignupPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const data = await apiRequest<{ access_token: string }>("/api/auth/signup", {
        method: "POST",
        body: { full_name: fullName, email, password },
      });
      setToken(data.access_token);
      navigate("/onboarding");
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg =
          detail
            .map((d: any) => d?.msg)
            .filter(Boolean)
            .join(", ") || "Sign up failed";
        setError(msg);
        return;
      }
      setError(err?.details?.message ?? "Sign up failed");
    }
  };

  return (
    <div className="w-full max-w-[440px]">
      <div className="bg-white rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] overflow-hidden">
        <div className="h-2 bg-[#007AFF] w-full"></div>
        
        <div className="pt-10 pb-8 px-10">
          <div className="text-center mb-8">
            <h1 className="text-[28px] font-bold mb-2 text-slate-900">Create an Account</h1>
            <p className="text-slate-500 text-[15px]">Start your high-performance cognitive flow.</p>
          </div>

          <form className="space-y-5" onSubmit={handleSignUp}>
            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-2">
                Full Name
              </label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Jane Doe"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all placeholder:text-slate-400 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-2">
                Email address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@company.com"
                className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all placeholder:text-slate-400 text-[15px]"
              />
            </div>

            <div>
              <label className="block text-sm font-semibold text-slate-900 mb-2">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all placeholder:text-slate-400 text-[15px]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="w-full py-3.5 px-4 bg-[#007AFF] hover:bg-blue-600 text-white font-semibold rounded-xl transition-colors mt-2 text-[15px]"
            >
              Sign Up
            </button>
          </form>

          {error && <div className="mt-4 text-center text-sm text-red-600 font-medium">{error}</div>}

          <div className="mt-8 text-center text-[15px] text-slate-600">
            Already have an account?{' '}
            <Link to="/" className="font-semibold text-[#007AFF] hover:text-blue-700">
              Sign In
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

function OnboardingPage() {
  const [step, setStep] = useState(1);
  const [selectedOption, setSelectedOption] = useState<'personal' | 'team'>('team');
  const [teamName, setTeamName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [permissions, setPermissions] = useState({
    viewOnly: true,
    canEdit: false,
    canComplete: false,
    notify: true
  });
  const navigate = useNavigate();

  const handleForMyself = async () => {
    if (creatingWorkspace) return;
    setError(null);
    setSelectedOption("personal");
    setCreatingWorkspace(true);
    try {
      await apiRequest("/api/onboarding/workspace", {
        method: "POST",
        body: {
          name: "My Personal Tasks",
          email_reminders_enabled: permissions.notify,
        },
      });
      navigate("/dashboard");
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg = detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to create workspace";
        setError(msg);
        return;
      }
      setError(err?.details?.message ?? "Failed to create workspace");
    } finally {
      setCreatingWorkspace(false);
    }
  };

  const handleContinue = async () => {
    setError(null);
    if (step === 1) {
      setStep(2);
    } else if (step === 2) {
      setStep(3);
    } else {
      try {
        await apiRequest("/api/onboarding/workspace", {
          method: "POST",
          body: {
            name: teamName.trim() || "My Workspace",
            email_reminders_enabled: permissions.notify,
          },
        });
        navigate("/dashboard");
      } catch (err: any) {
        const detail = err?.details?.detail;
        if (typeof detail === "string") {
          setError(detail);
          return;
        }
        if (Array.isArray(detail)) {
          const msg =
            detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to create workspace";
          setError(msg);
          return;
        }
        setError(err?.details?.message ?? "Failed to create workspace");
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F4F7F9] font-sans text-slate-900 relative overflow-hidden">
      {/* Background decorative elements */}
      <div className="absolute top-[-20%] left-[-10%] w-[60%] h-[60%] rounded-full bg-blue-50/50 blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-[-20%] right-[-10%] w-[60%] h-[60%] rounded-full bg-blue-50/50 blur-[120px] pointer-events-none"></div>

      <header className="flex items-center justify-center py-10 relative z-10">
        {step > 1 && (
          <button 
            onClick={() => setStep(step - 1)}
            className="absolute left-8 text-slate-500 hover:text-slate-800 flex items-center font-medium transition-colors"
          >
            <ChevronLeft size={20} className="mr-1" /> Back
          </button>
        )}
        <div className="text-2xl font-bold text-[#007AFF]">MyTask AI</div>
      </header>

      <main className="flex-grow flex flex-col items-center justify-center px-4 py-8 relative z-10">
        {step === 1 && (
          <>
            <div className="text-center mb-12">
              <h1 className="text-[32px] font-bold text-slate-900 mb-4">How do you plan to use MyTask AI?</h1>
              <p className="text-lg text-slate-500">We'll help you get set up based on your primary focus.</p>
            </div>

            <div className="flex flex-col md:flex-row gap-6 mb-12 max-w-4xl w-full justify-center">
              {/* Personal Card */}
              <button 
                onClick={handleForMyself}
                className={`relative flex flex-col text-left p-8 rounded-2xl border-2 transition-all w-full md:w-[380px] h-[240px] bg-white overflow-hidden ${
                  selectedOption === 'personal' 
                    ? 'border-[#007AFF] shadow-[0_8px_30px_rgb(0,122,255,0.12)]' 
                    : 'border-transparent shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-slate-200'
                }`}
              >
                {selectedOption === 'personal' && (
                  <div className="absolute top-4 right-4 w-6 h-6 bg-[#007AFF] rounded-full flex items-center justify-center text-white z-20">
                    <Check size={14} strokeWidth={3} />
                  </div>
                )}
                <div className="w-12 h-12 bg-slate-100 rounded-xl flex items-center justify-center text-slate-600 mb-6 relative z-10">
                  <User size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3 relative z-10">For myself</h3>
                <p className="text-slate-500 text-[15px] leading-relaxed relative z-10">
                  I want a personal space to organize my work and life.
                </p>
                {/* Decorative background icon */}
                <User size={140} className="absolute right-[-20px] top-[-20px] text-slate-100 pointer-events-none z-0" />
              </button>

              {/* Team Card */}
              <button 
                onClick={() => setSelectedOption('team')}
                className={`relative flex flex-col text-left p-8 rounded-2xl border-2 transition-all w-full md:w-[380px] h-[240px] bg-white overflow-hidden ${
                  selectedOption === 'team' 
                    ? 'border-[#007AFF] shadow-[0_8px_30px_rgb(0,122,255,0.12)]' 
                    : 'border-transparent shadow-[0_8px_30px_rgb(0,0,0,0.04)] hover:border-slate-200'
                }`}
              >
                {selectedOption === 'team' && (
                  <div className="absolute top-4 right-4 w-6 h-6 bg-[#007AFF] rounded-full flex items-center justify-center text-white z-20">
                    <Check size={14} strokeWidth={3} />
                  </div>
                )}
                <div className="w-12 h-12 bg-blue-50 rounded-xl flex items-center justify-center text-[#007AFF] mb-6 relative z-10">
                  <Users size={24} />
                </div>
                <h3 className="text-xl font-bold text-slate-900 mb-3 relative z-10">With my team</h3>
                <p className="text-slate-500 text-[15px] leading-relaxed mb-4 relative z-10">
                  I want a simple yet powerful home for my team's work.
                </p>
                <div className="mt-auto inline-flex items-center text-[#007AFF] text-sm font-bold relative z-10">
                  Recommended for Collaboration <Star size={14} className="ml-1.5 fill-current" />
                </div>
                {/* Decorative background icon */}
                <Users size={140} className="absolute right-[-20px] top-[-20px] text-blue-50 pointer-events-none z-0" />
              </button>
            </div>
          </>
        )}
        
        {step === 2 && (
          <div className="flex flex-col items-center w-full max-w-md mb-12">
            <div className="w-16 h-16 bg-blue-50 rounded-2xl flex items-center justify-center text-[#007AFF] mb-8">
              {selectedOption === 'team' ? <Users size={32} /> : <User size={32} />}
            </div>
            <h1 className="text-[32px] font-bold text-slate-900 mb-4 text-center">
              {selectedOption === 'team' ? "What's your team's name?" : "Name your workspace"}
            </h1>
            <p className="text-lg text-slate-500 mb-8 text-center">
              {selectedOption === 'team' 
                ? "This will be the name of your shared workspace." 
                : "You can always change this later in settings."}
            </p>
            <input
              type="text"
              value={teamName}
              onChange={(e) => setTeamName(e.target.value)}
              placeholder={selectedOption === 'team' ? "e.g. Acme Corp, Design Team..." : "e.g. My Personal Tasks"}
              className="w-full px-6 py-4 rounded-2xl border-2 border-slate-200 bg-white focus:outline-none focus:ring-4 focus:ring-[#007AFF]/10 focus:border-[#007AFF] transition-all text-lg placeholder:text-slate-300 shadow-sm"
              autoFocus
            />
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col items-center w-full max-w-2xl mb-8">
            <div className="text-center mb-8">
              <h1 className="text-[32px] font-bold text-slate-900 mb-4">Invite your team</h1>
              <p className="text-lg text-slate-500">Manage who can access and edit {teamName || 'your workspace'}.</p>
            </div>

            <div className="bg-white rounded-2xl shadow-[0_8px_30px_rgb(0,0,0,0.04)] border border-slate-100 p-8 w-full text-left">
              <div className="mb-6">
                <label className="block text-sm font-bold text-slate-700 mb-2">Invite via Email</label>
                <div className="flex gap-3">
                  <input 
                    type="email" 
                    placeholder="Enter email address" 
                    className="flex-1 px-4 py-3 rounded-xl border border-slate-200 bg-[#FAFAFA] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 focus:border-[#007AFF] transition-all text-[15px]"
                  />
                  <button className="px-6 py-3 bg-[#007AFF] hover:bg-blue-600 text-white font-bold rounded-xl transition-colors">
                    Invite
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between bg-[#FAFAFA] border border-slate-200 rounded-xl p-4 mb-8">
                <div className="flex items-center text-slate-500 text-sm overflow-hidden whitespace-nowrap">
                  <LinkIcon size={16} className="mr-2 flex-shrink-0" />
                  <span className="truncate">mytask.ai/share/tk-8821-x9z...</span>
                </div>
                <button className="flex items-center text-[#007AFF] text-sm font-bold hover:text-blue-700 flex-shrink-0 ml-4">
                  <Copy size={16} className="mr-1.5" /> Copy Link
                </button>
              </div>

              <div className="mb-4">
                <h3 className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-4">Permissions</h3>
                
                <div className="space-y-3">
                  {/* View Only */}
                  <div className="flex items-center justify-between p-4 rounded-xl border border-slate-100 bg-white">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-[#007AFF]">
                        <Eye size={20} />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 text-sm">View Only</div>
                        <div className="text-slate-500 text-xs">Can only read task details</div>
                      </div>
                    </div>
                    <button 
                      onClick={() => setPermissions({...permissions, viewOnly: !permissions.viewOnly})}
                      className={`w-11 h-6 rounded-full flex items-center px-1 transition-colors ${permissions.viewOnly ? 'bg-[#007AFF]' : 'bg-slate-200'}`}
                    >
                      <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${permissions.viewOnly ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Can Edit */}
                  <div className="flex items-center justify-between p-4 rounded-xl border border-slate-100 bg-white">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-[#007AFF]">
                        <Pencil size={20} />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 text-sm">Can Edit</div>
                        <div className="text-slate-500 text-xs">Can modify title and description</div>
                      </div>
                    </div>
                    <button 
                      onClick={() => setPermissions({...permissions, canEdit: !permissions.canEdit})}
                      className={`w-11 h-6 rounded-full flex items-center px-1 transition-colors ${permissions.canEdit ? 'bg-[#007AFF]' : 'bg-slate-200'}`}
                    >
                      <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${permissions.canEdit ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>

                  {/* Can Complete */}
                  <div className="flex items-center justify-between p-4 rounded-xl border border-slate-100 bg-white">
                    <div className="flex items-center gap-4">
                      <div className="w-10 h-10 rounded-full bg-blue-50 flex items-center justify-center text-[#007AFF]">
                        <CheckCircle2 size={20} />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 text-sm">Can Complete</div>
                        <div className="text-slate-500 text-xs">Can mark the task as finished</div>
                      </div>
                    </div>
                    <button 
                      onClick={() => setPermissions({...permissions, canComplete: !permissions.canComplete})}
                      className={`w-11 h-6 rounded-full flex items-center px-1 transition-colors ${permissions.canComplete ? 'bg-[#007AFF]' : 'bg-slate-200'}`}
                    >
                      <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${permissions.canComplete ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                  </div>
                </div>
              </div>

              <div className="mt-8 pt-6 border-t border-slate-100 flex items-center justify-between">
                <div>
                  <div className="font-bold text-slate-900 text-sm">Email reminders (SMTP)</div>
                  <div className="text-slate-500 text-xs">Send email reminders for due tasks</div>
                </div>
                <button 
                  onClick={() => setPermissions({...permissions, notify: !permissions.notify})}
                  className={`w-11 h-6 rounded-full flex items-center px-1 transition-colors ${permissions.notify ? 'bg-[#007AFF]' : 'bg-slate-200'}`}
                >
                  <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform ${permissions.notify ? 'translate-x-5' : 'translate-x-0'}`} />
                </button>
              </div>
            </div>
          </div>
        )}

        {step === 3 ? (
          <div className="flex items-center gap-4">
            <button 
              onClick={() => navigate('/dashboard')}
              className="px-8 py-4 text-slate-500 hover:text-slate-800 font-bold rounded-xl transition-colors text-lg"
            >
              Skip for now
            </button>
            <button 
              onClick={handleContinue}
              className="px-12 py-4 bg-[#007AFF] hover:bg-blue-600 text-white font-bold rounded-xl transition-colors text-lg shadow-[0_8px_20px_rgb(0,122,255,0.24)]"
            >
              Done
            </button>
          </div>
        ) : (
          <button 
            onClick={handleContinue}
            disabled={step === 2 && !teamName.trim()}
            className="px-16 py-4 bg-[#007AFF] hover:bg-blue-600 disabled:bg-blue-300 disabled:cursor-not-allowed text-white font-bold rounded-xl transition-colors text-lg shadow-[0_8px_20px_rgb(0,122,255,0.24)]"
          >
            Continue
          </button>
        )}
        {error && <div className="mt-4 text-center text-sm text-red-600 font-medium">{error}</div>}
      </main>

      <footer className="py-12 flex justify-center space-x-2 relative z-10">
        <div className={`h-1.5 rounded-full transition-all duration-300 ${step >= 1 ? 'w-12 bg-[#007AFF]' : 'w-8 bg-blue-200'}`}></div>
        <div className={`h-1.5 rounded-full transition-all duration-300 ${step >= 2 ? 'w-12 bg-[#007AFF]' : 'w-8 bg-blue-200'}`}></div>
        <div className={`h-1.5 rounded-full transition-all duration-300 ${step >= 3 ? 'w-12 bg-[#007AFF]' : 'w-8 bg-blue-200'}`}></div>
      </footer>
    </div>
  );
}

function NewProjectModal({
  isOpen,
  onClose,
  onCreated,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCreated?: () => void;
}) {
  const [projectType, setProjectType] = useState<'solo' | 'team'>('team');
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [memberInput, setMemberInput] = useState("");
  const [memberEmails, setMemberEmails] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const isTeam = projectType === 'team';
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

  const addMemberEmail = () => {
    const email = memberInput.trim().toLowerCase();
    if (!email) return;
    if (!emailRegex.test(email)) {
      setError("Please enter a valid email address");
      return;
    }
    if (memberEmails.includes(email)) {
      setMemberInput("");
      return;
    }
    setError(null);
    setMemberEmails((prev) => [...prev, email]);
    setMemberInput("");
  };

  const removeMemberEmail = (email: string) => {
    setMemberEmails((prev) => prev.filter((e) => e !== email));
  };

  const handleCreateProject = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) return;
    setSaving(true);
    setError(null);
    try {
      const created = await apiRequest<{ id: number }>("/api/projects", {
        method: "POST",
        body: {
          title: trimmedTitle,
          description: description.trim() ? description.trim() : null,
          project_type: isTeam ? "SHARED" : "SOLO",
        },
      });

      const inviteIssues: string[] = [];
      if (isTeam && memberEmails.length > 0 && created?.id) {
        for (const email of memberEmails) {
          try {
            const res = await apiRequest<{
              email_sent?: boolean;
              email_error?: string | null;
            }>(`/api/projects/${created.id}/members`, {
              method: "POST",
              body: { email, role: "member" },
            });
            if (res?.email_sent === false) {
              inviteIssues.push(`${email}: ${res.email_error ?? "SMTP / email failed"}`);
            }
          } catch (err: any) {
            const detail = err?.details?.detail;
            const msg = typeof detail === "string" ? detail : err?.message ?? "Could not add member";
            inviteIssues.push(`${email}: ${msg}`);
          }
        }
      }

      if (inviteIssues.length > 0) {
        window.alert(
          `Project was created, but some invites could not send email or failed:\n\n${inviteIssues.join("\n")}\n\nCheck backend logs and SMTP settings in .env (SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD).`,
        );
      }

      onCreated?.();
      setTitle("");
      setDescription("");
      setMemberInput("");
      setMemberEmails([]);
      onClose();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg =
          detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to create project";
        setError(msg);
        return;
      }
      setError(err?.details?.message ?? "Failed to create project");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
      <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
        <button
          onClick={onClose}
          className="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors"
        >
          <X size={20} />
        </button>

        <h2 className="text-2xl font-bold text-slate-900 mb-1">Create Project</h2>
        <p className="text-sm text-slate-500 mb-6">Set up a solo or shared project in one simple form.</p>

        <div className="space-y-5">
          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">Project Type</label>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setProjectType('solo')}
                className={`rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                  !isTeam ? "border-[#007AFF] bg-blue-50 text-[#007AFF]" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Solo Project
              </button>
              <button
                type="button"
                onClick={() => setProjectType('team')}
                className={`rounded-xl border px-4 py-3 text-sm font-semibold transition-colors ${
                  isTeam ? "border-[#007AFF] bg-blue-50 text-[#007AFF]" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                }`}
              >
                Shared Project
              </button>
            </div>
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">Project Name</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Q2 Product Launch"
              className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
            />
          </div>

          <div>
            <label className="block text-sm font-bold text-slate-700 mb-2">Project Description</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what this project is for..."
              rows={4}
              className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20 resize-none"
            />
          </div>

          {isTeam && (
            <div>
              <label className="block text-sm font-bold text-slate-700 mb-2">Add Team Members</label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <AtSign size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="email"
                    value={memberInput}
                    onChange={(e) => setMemberInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addMemberEmail();
                      }
                    }}
                    placeholder="member@email.com"
                    className="w-full border border-slate-200 rounded-xl pl-9 pr-3 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
                  />
                </div>
                <button
                  type="button"
                  onClick={addMemberEmail}
                  className="px-4 py-3 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
                >
                  Add
                </button>
              </div>
              {memberEmails.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {memberEmails.map((email) => (
                    <span key={email} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                      {email}
                      <button
                        type="button"
                        onClick={() => removeMemberEmail(email)}
                        className="text-slate-500 hover:text-slate-700"
                        aria-label={`Remove ${email}`}
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {error && <div className="text-sm text-red-600">{error}</div>}

          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              onClick={handleCreateProject}
              disabled={saving || !title.trim()}
              className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold hover:bg-blue-600 disabled:bg-blue-300"
            >
              {saving ? "Creating..." : "Create Project"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function ProjectsPage() {
  const [isNewProjectModalOpen, setIsNewProjectModalOpen] = useState(false);
  const [projects, setProjects] = useState<Array<any>>([]);
  const [refreshTick, setRefreshTick] = useState(0);

  const refreshProjects = () => {
    apiRequest<Array<any>>("/api/projects", { method: "GET" })
      .then((data) =>
        setProjects(
          [...data].sort((a, b) => {
            // Keep consistent order and ensure both SOLO/SHARED are rendered as-is.
            // Prefer recently created first when ids are available.
            const ai = Number(a?.id ?? 0);
            const bi = Number(b?.id ?? 0);
            return bi - ai;
          }),
        ),
      )
      .catch(() => setProjects([]));
  };

  useEffect(() => {
    refreshProjects();
  }, [refreshTick]);

  const iconBgClasses = (projectType?: string, status?: string) => {
    if (status === "URGENT") return "bg-red-100";
    if (projectType === "SOLO") return "bg-slate-100";
    return "bg-blue-100";
  };

  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-col md:flex-row md:items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 mb-2">Projects</h1>
          <p className="text-slate-500">Manage your active workstreams and team velocity.</p>
        </div>
        <div className="flex items-center space-x-4 mt-4 md:mt-0">
          <button className="px-5 py-2.5 bg-white border border-slate-200 rounded-xl text-sm font-bold text-slate-700 flex items-center hover:bg-slate-50 transition-colors shadow-sm">
            <ListFilter size={18} className="mr-2" /> Filters
          </button>
          <button 
            onClick={() => setIsNewProjectModalOpen(true)}
            className="px-5 py-2.5 bg-[#007AFF] text-white rounded-xl text-sm font-bold flex items-center hover:bg-blue-600 transition-colors shadow-sm"
          >
            <Plus size={18} className="mr-2" /> New Project
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {projects.length === 0 && (
          <div className="md:col-span-2 lg:col-span-3 text-sm font-medium text-slate-400">
            No projects yet. Create a Solo or Shared project to get started.
          </div>
        )}
        {projects.map(project => (
          <Link 
            to={`/projects/${project.id}`} 
            key={project.id} 
            className="bg-white rounded-2xl p-6 border border-slate-100 shadow-[0_2px_10px_rgb(0,0,0,0.02)] hover:shadow-[0_8px_30px_rgb(0,0,0,0.04)] transition-all flex flex-col h-full block"
          >
            <div className="flex items-start justify-between mb-6">
              <div className={`w-12 h-12 rounded-2xl flex items-center justify-center ${iconBgClasses(project.project_type, project.status)}`}>
                {project.project_type === 'SOLO' ? (
                  <User size={20} className="text-slate-500" />
                ) : (
                  <Briefcase size={20} className="text-[#007AFF]" />
                )}
              </div>
            </div>
            
            <h3 className="text-xl font-bold text-slate-900 mb-6">{project.title}</h3>
            
            <div className="mb-6 mt-auto" />
            
            <div className="flex items-center justify-between pt-6 border-t border-slate-100">
              <div className="flex items-center text-xs font-bold uppercase tracking-wider text-slate-500">
                {project.project_type === 'SOLO' ? (
                  <><User size={14} className="mr-1.5" /> Solo Project</>
                ) : (
                  <><Users size={14} className="mr-1.5" /> Shared Project</>
                )}
              </div>
              <div className="flex items-center text-sm font-bold text-slate-500">
                <ClipboardList size={16} className="mr-1.5" />
                {project.tasks ?? 0} Tasks
              </div>
            </div>
          </Link>
        ))}
      </div>

      <NewProjectModal
        isOpen={isNewProjectModalOpen}
        onClose={() => setIsNewProjectModalOpen(false)}
        onCreated={() => setRefreshTick((t) => t + 1)}
      />
    </div>
  );
}

function SharedProjectPage() {
  const navigate = useNavigate();
  const params = useParams();
  const projectId = Number(params.id);
  const safeProjectId = Number.isFinite(projectId) ? projectId : 0;
  const [detail, setDetail] = useState<null | {
    project?: { title?: string; description?: string | null; project_type?: "SOLO" | "SHARED" | string };
    is_owner?: boolean;
    is_workspace_owner?: boolean;
    members?: Array<{ user_id: number; name: string; role: string }>;
    tasks?: Array<{
      id: number;
      title: string;
      description?: string | null;
      status: string;
      due_at?: string | null;
      assigned_user_name?: string | null;
      created_by_user_name?: string | null;
    }>;
  }>(null);
  const [isNewTaskOpen, setIsNewTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDescription, setTaskDescription] = useState("");
  const [taskDueAtLocal, setTaskDueAtLocal] = useState("");
  const [taskEmailReminderEnabled, setTaskEmailReminderEnabled] = useState(false);
  const [taskSaving, setTaskSaving] = useState(false);
  const [taskError, setTaskError] = useState<string | null>(null);
  const [selectedProjectTask, setSelectedProjectTask] = useState<null | any>(null);
  const [editingProjectTask, setEditingProjectTask] = useState<null | any>(null);
  const [editProjectTaskTitle, setEditProjectTaskTitle] = useState("");
  const [editProjectTaskDescription, setEditProjectTaskDescription] = useState("");
  const [editProjectTaskStatus, setEditProjectTaskStatus] = useState<"TODO" | "COMPLETED">("TODO");
  const [editProjectTaskDueAtLocal, setEditProjectTaskDueAtLocal] = useState("");
  const [editProjectTaskSaving, setEditProjectTaskSaving] = useState(false);
  const [editProjectTaskError, setEditProjectTaskError] = useState<string | null>(null);
  const [deletingProjectTask, setDeletingProjectTask] = useState(false);
  const [memberEmail, setMemberEmail] = useState("");
  const [addingMember, setAddingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);
  const [memberSuccess, setMemberSuccess] = useState<string | null>(null);
  const [isEditProjectOpen, setIsEditProjectOpen] = useState(false);
  const [editProjectTitle, setEditProjectTitle] = useState("");
  const [editProjectDescription, setEditProjectDescription] = useState("");
  const [editProjectSaving, setEditProjectSaving] = useState(false);
  const [editProjectError, setEditProjectError] = useState<string | null>(null);
  const [leavingProject, setLeavingProject] = useState(false);
  const [leaveProjectError, setLeaveProjectError] = useState<string | null>(null);

  const refreshDetail = () => {
    if (!safeProjectId) return;
    apiRequest(`/api/projects/${safeProjectId}`, { method: "GET" })
      .then((data) => setDetail(data))
      .catch(() => setDetail(null));
  };

  useEffect(() => {
    refreshDetail();
  }, [safeProjectId]);

  const parseApiDate = (value?: string | null) => {
    if (!value) return null;
    const hasZone = /([zZ]|[+\-]\d{2}:\d{2})$/.test(value);
    const parsed = new Date(hasZone ? value : `${value}Z`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  };

  const isProjectTaskOverdue = (task: { due_at?: string | null; status: string }) => {
    if (task.status === "COMPLETED" || !task.due_at) return false;
    const d = parseApiDate(task.due_at);
    if (!d) return false;
    return d.getTime() < Date.now();
  };

  const toggleProjectTaskStatus = async (task: { id: number; status: string }) => {
    try {
      const next = task.status === "COMPLETED" ? "TODO" : "COMPLETED";
      await apiRequest(`/api/tasks/${task.id}`, { method: "PATCH", body: { status: next } });
      refreshDetail();
    } catch {
      // keep UI unchanged on failure
    }
  };

  const tasks = Array.isArray(detail?.tasks) ? detail!.tasks : [];
  const members = Array.isArray(detail?.members) ? detail!.members : [];
  const projectTitle = typeof detail?.project?.title === "string" ? detail.project.title : "Project";
  const projectDescription =
    typeof detail?.project?.description === "string" && detail.project.description.trim()
      ? detail.project.description.trim()
      : "No project description yet.";
  const canDeleteProject = Boolean(detail?.is_owner);
  const canInviteWorkspaceMembers = Boolean(detail?.is_workspace_owner);
  const isSoloProject = detail?.project?.project_type === "SOLO";
  const canLeaveProject = !isSoloProject && !canDeleteProject;

  const formatDue = (dueAt?: string | null) => {
    if (!dueAt) return "—";
    const d = parseApiDate(dueAt);
    if (!d) return "—";
    return d.toLocaleString();
  };

  const ongoingTasks = tasks.filter((t) => t.status !== "COMPLETED");
  const completedTasks = tasks.filter((t) => t.status === "COMPLETED");

  const openNewTaskModal = () => {
    const now = new Date();
    const local = new Date(now.getTime() - now.getTimezoneOffset() * 60000);
    setTaskTitle("");
    setTaskDescription("");
    setTaskDueAtLocal(local.toISOString().slice(0, 16));
    setTaskEmailReminderEnabled(false);
    setTaskError(null);
    setIsNewTaskOpen(true);
  };

  const handleCreateProjectTask = async () => {
    const title = taskTitle.trim();
    if (!title) {
      setTaskError("Task title is required");
      return;
    }
    setTaskSaving(true);
    setTaskError(null);
    try {
      await apiRequest("/api/tasks", {
        method: "POST",
        body: {
          title,
          description: taskDescription.trim() || null,
          due_at: taskDueAtLocal ? new Date(taskDueAtLocal).toISOString() : null,
          project_id: safeProjectId,
          email_reminder_enabled: taskEmailReminderEnabled,
        },
      });
      setIsNewTaskOpen(false);
      refreshDetail();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setTaskError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg = detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to create task";
        setTaskError(msg);
        return;
      }
      setTaskError(err?.details?.message ?? "Failed to create task");
    } finally {
      setTaskSaving(false);
    }
  };

  const handleAddMember = async () => {
    const email = memberEmail.trim();
    if (!email) {
      setMemberError("Member email is required");
      return;
    }
    setAddingMember(true);
    setMemberError(null);
    setMemberSuccess(null);
    try {
      const res = await apiRequest<{
        invite_requires_signup?: boolean;
        invited_existing_user?: boolean;
        email_sent?: boolean;
        email_error?: string | null;
      }>(`/api/projects/${safeProjectId}/members`, {
        method: "POST",
        body: { email, role: "member" },
      });
      setMemberEmail("");
      if (res?.email_sent === false) {
        setMemberSuccess(`Member added/invited, but email failed: ${res.email_error ?? "SMTP error"}`);
      } else if (res?.invite_requires_signup) {
        setMemberSuccess("Invite email sent. They need to sign up with that email, then the project will appear in their account.");
      } else {
        setMemberSuccess("Member added and notified by email.");
      }
      refreshDetail();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setMemberError(detail);
        return;
      }
      if (Array.isArray(detail)) {
        const msg = detail.map((d: any) => d?.msg).filter(Boolean).join(", ") || "Failed to add member";
        setMemberError(msg);
        return;
      }
      setMemberError(err?.details?.message ?? "Failed to add member");
    } finally {
      setAddingMember(false);
    }
  };

  const openEditProjectTask = (task: any) => {
    const parsedDue = parseApiDate(task.due_at);
    const dueLocal = parsedDue
      ? new Date(parsedDue.getTime() - parsedDue.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : "";
    setEditingProjectTask(task);
    setEditProjectTaskTitle(task.title ?? "");
    setEditProjectTaskDescription(task.description ?? "");
    setEditProjectTaskStatus((task.status === "COMPLETED" ? "COMPLETED" : "TODO") as "TODO" | "COMPLETED");
    setEditProjectTaskDueAtLocal(dueLocal);
    setEditProjectTaskError(null);
  };

  const openProjectTaskDetails = (task: any) => {
    setSelectedProjectTask(task);
  };

  const saveProjectTaskEdits = async () => {
    if (!editingProjectTask) return;
    const title = editProjectTaskTitle.trim();
    if (!title) {
      setEditProjectTaskError("Task title is required");
      return;
    }
    setEditProjectTaskSaving(true);
    setEditProjectTaskError(null);
    try {
      await apiRequest(`/api/tasks/${editingProjectTask.id}`, {
        method: "PATCH",
        body: {
          title,
          description: editProjectTaskDescription.trim() || null,
          status: editProjectTaskStatus,
          due_at: editProjectTaskDueAtLocal ? new Date(editProjectTaskDueAtLocal).toISOString() : null,
        },
      });
      setEditingProjectTask(null);
      refreshDetail();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setEditProjectTaskError(detail);
        return;
      }
      setEditProjectTaskError(err?.details?.message ?? "Failed to update task");
    } finally {
      setEditProjectTaskSaving(false);
    }
  };

  const deleteProjectTask = async (task: any) => {
    if (!task) return;
    const ok = window.confirm(`Delete task "${task.title}"?`);
    if (!ok) return;
    setDeletingProjectTask(true);
    try {
      await apiRequest(`/api/tasks/${task.id}`, { method: "DELETE" });
      setSelectedProjectTask(null);
      setEditingProjectTask(null);
      refreshDetail();
    } catch (err: any) {
      const detail = err?.details?.detail;
      const msg = typeof detail === "string" ? detail : err?.details?.message ?? "Failed to delete task";
      setEditProjectTaskError(msg);
      setMemberError(msg);
    } finally {
      setDeletingProjectTask(false);
    }
  };

  const openEditProject = () => {
    if (!detail?.is_owner) return;
    setEditProjectTitle(detail?.project?.title ?? "");
    setEditProjectDescription(detail?.project?.description ?? "");
    setEditProjectError(null);
    setIsEditProjectOpen(true);
  };

  const saveProjectEdits = async () => {
    const title = editProjectTitle.trim();
    if (!title) {
      setEditProjectError("Project title is required");
      return;
    }
    setEditProjectSaving(true);
    setEditProjectError(null);
    try {
      await apiRequest(`/api/projects/${safeProjectId}`, {
        method: "PATCH",
        body: { title, description: editProjectDescription.trim() || null },
      });
      setIsEditProjectOpen(false);
      refreshDetail();
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setEditProjectError(detail);
        return;
      }
      setEditProjectError(err?.details?.message ?? "Failed to update project");
    } finally {
      setEditProjectSaving(false);
    }
  };

  const deleteProject = async () => {
    if (!canDeleteProject) return;
    const ok = window.confirm(`Delete project "${projectTitle}"? This cannot be undone.`);
    if (!ok) return;
    try {
      await apiRequest(`/api/projects/${safeProjectId}`, { method: "DELETE" });
      navigate("/projects");
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setEditProjectError(detail);
        return;
      }
      setEditProjectError(err?.details?.message ?? "Failed to delete project");
    }
  };

  const leaveProject = async () => {
    if (!canLeaveProject) return;
    const ok = window.confirm(`Leave project "${projectTitle}"?`);
    if (!ok) return;
    setLeavingProject(true);
    setLeaveProjectError(null);
    try {
      await apiRequest(`/api/projects/${safeProjectId}/leave`, { method: "POST" });
      navigate("/projects");
    } catch (err: any) {
      const detail = err?.details?.detail;
      if (typeof detail === "string") {
        setLeaveProjectError(detail);
        return;
      }
      setLeaveProjectError(err?.details?.message ?? "Failed to leave project");
    } finally {
      setLeavingProject(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto">
      {/* Header */}
      <div className="mb-10 flex flex-col md:flex-row md:items-start justify-between gap-6">
        <div>
          <h1 className="text-[32px] font-bold text-slate-900 mb-3 tracking-tight">{projectTitle}</h1>
          <p className="text-slate-500 text-base leading-relaxed max-w-2xl">
            {projectDescription}
          </p>
        </div>
        <div className="flex gap-3">
          {canLeaveProject && (
            <button
              onClick={leaveProject}
              disabled={leavingProject}
              className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-5 py-2.5 rounded-xl flex items-center font-bold text-sm transition-colors shadow-sm shrink-0 disabled:opacity-60"
            >
              <LogOut size={16} className="mr-2" /> {leavingProject ? "Leaving..." : "Leave Project"}
            </button>
          )}
          {canDeleteProject && (
            <button
              onClick={deleteProject}
              className="bg-red-50 border border-red-200 hover:bg-red-100 text-red-700 px-5 py-2.5 rounded-xl flex items-center font-bold text-sm transition-colors shadow-sm shrink-0"
            >
              <Trash2 size={16} className="mr-2" /> Delete Project
            </button>
          )}
          {canDeleteProject && (
            <button
              onClick={openEditProject}
              className="bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 px-5 py-2.5 rounded-xl flex items-center font-bold text-sm transition-colors shadow-sm shrink-0"
            >
              <Pencil size={16} className="mr-2" /> Edit Project
            </button>
          )}
          <button
            onClick={openNewTaskModal}
            className="bg-[#007AFF] hover:bg-blue-600 text-white px-5 py-2.5 rounded-xl flex items-center font-bold text-sm transition-colors shadow-sm shrink-0"
          >
            <CheckCircle2 size={18} className="mr-2" /> New Task
          </button>
        </div>
      </div>
      {leaveProjectError && (
        <div className="mb-6 text-sm text-red-600 rounded-xl bg-red-50 border border-red-100 px-4 py-3">{leaveProjectError}</div>
      )}

      {/* Content Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Tasks Column */}
        <div className="lg:col-span-2">
          <h2 className="text-xl font-bold text-slate-900 mb-6">Team Tasks</h2>
          <div className="space-y-3">
            {ongoingTasks.length === 0 ? (
              <div className="text-sm font-medium text-slate-400">No tasks yet.</div>
            ) : (
              ongoingTasks.map((task) => {
                const completed = task.status === "COMPLETED";
                const overdue = isProjectTaskOverdue(task);
                return (
                  <div
                    key={task.id}
                    onClick={() => openProjectTaskDetails(task)}
                    className={`bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center justify-between group transition-all hover:shadow-md ${completed ? "opacity-60" : ""}`}
                  >
                    <div className="flex items-center gap-4 flex-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleProjectTaskStatus(task);
                        }}
                        className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors ${completed ? "bg-[#007AFF] border-[#007AFF] text-white" : "border-slate-300 hover:border-[#007AFF]"}`}
                      >
                        {completed && <Check size={14} strokeWidth={3} />}
                      </button>
                      <div>
                        <h3 className={`font-bold text-[15px] mb-1 ${completed ? "text-slate-500 line-through" : overdue ? "text-red-600" : "text-slate-900"}`}>
                          {task.title}
                        </h3>
                        <div className={`flex items-center text-xs font-medium ${overdue ? "text-red-500" : "text-slate-400"}`}>
                          {completed ? (
                            <>
                              <CheckCircle2 size={12} className="mr-1.5" /> Completed
                            </>
                          ) : (
                            <>
                              <Calendar size={12} className="mr-1.5" /> {formatDue(task.due_at)}
                            </>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-sm font-bold text-slate-600">{task.assigned_user_name ?? ""}</div>
                        <div className="text-[11px] text-slate-400">Created by {task.created_by_user_name ?? "Unknown"}</div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditProjectTask(task);
                        }}
                        className="text-slate-300 hover:text-slate-600 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Pencil size={16} />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-10">
            <h3 className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mb-4">Completed</h3>
            <div className="space-y-3">
              {completedTasks.length === 0 ? (
                <div className="text-sm font-medium text-slate-400">No completed tasks yet.</div>
              ) : (
                completedTasks.map((task) => (
                  <div
                    key={task.id}
                    onClick={() => openProjectTaskDetails(task)}
                    className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center justify-between group opacity-60 transition-all hover:shadow-md"
                  >
                    <div className="flex items-center gap-4 flex-1">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          void toggleProjectTaskStatus(task);
                        }}
                        className="w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors bg-[#007AFF] border-[#007AFF] text-white"
                      >
                        <Check size={14} strokeWidth={3} />
                      </button>
                      <div>
                        <h3 className="font-bold text-[15px] mb-1 text-slate-500 line-through">{task.title}</h3>
                        <div className="flex items-center text-xs font-medium text-slate-400">
                          <CheckCircle2 size={12} className="mr-1.5" /> Completed
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-4">
                      <div className="text-right">
                        <div className="text-sm font-bold text-slate-600">{task.assigned_user_name ?? ""}</div>
                        <div className="text-[11px] text-slate-400">Created by {task.created_by_user_name ?? "Unknown"}</div>
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditProjectTask(task);
                        }}
                        className="text-slate-300 hover:text-slate-600 transition-colors opacity-0 group-hover:opacity-100"
                      >
                        <Pencil size={16} />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Sidebar Column */}
        {!isSoloProject && (
          <div>
            <div className="bg-white rounded-2xl border border-slate-100 shadow-sm overflow-hidden">
              <div className="p-6 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-lg font-bold text-slate-900">Project Members</h2>
                <span className="px-2.5 py-1 bg-blue-50 text-[#007AFF] text-[11px] font-bold rounded-full">{members.length} Members</span>
              </div>
              <div className="p-2">
                {members.map((member) => (
                  <div key={member.user_id} className="flex items-center justify-between p-4 hover:bg-slate-50 rounded-xl transition-colors group">
                    <div>
                      <div className="font-bold text-slate-900 text-sm mb-0.5">{member.name}</div>
                      <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{member.role}</div>
                    </div>
                    <button className="w-8 h-8 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center hover:bg-[#007AFF] hover:text-white transition-colors">
                      <Mail size={14} />
                    </button>
                  </div>
                ))}
              </div>
              {canInviteWorkspaceMembers ? (
                <div className="p-4 border-t border-slate-100">
                  <div className="space-y-3">
                    <input
                      type="email"
                      value={memberEmail}
                      onChange={(e) => setMemberEmail(e.target.value)}
                      placeholder="member@email.com"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
                    />
                    <button
                      onClick={handleAddMember}
                      disabled={addingMember}
                      className="w-full py-3 border-2 border-dashed border-slate-200 rounded-xl flex items-center justify-center text-sm font-bold text-slate-600 hover:bg-slate-50 hover:border-slate-300 transition-all disabled:opacity-50"
                    >
                      <UserPlus size={16} className="mr-2" /> {addingMember ? "Adding..." : "Add Member"}
                    </button>
                    {memberError && <div className="text-xs text-red-600">{memberError}</div>}
                    {memberSuccess && <div className="text-xs text-emerald-600">{memberSuccess}</div>}
                  </div>
                </div>
              ) : (
                <div className="p-4 border-t border-slate-100 text-xs text-slate-500">
                  Only a workspace owner can invite people; invites add members to this project&apos;s workspace.
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {isNewTaskOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
            <button
              onClick={() => setIsNewTaskOpen(false)}
              className="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X size={20} />
            </button>
            <h2 className="text-2xl font-bold text-slate-900 mb-1">Create Project Task</h2>
            <p className="text-sm text-slate-500 mb-6">Add a task for this project with clear details.</p>
            <div className="space-y-5">
              <input
                type="text"
                value={taskTitle}
                onChange={(e) => setTaskTitle(e.target.value)}
                placeholder="Task title"
                className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
              />
              <textarea
                value={taskDescription}
                onChange={(e) => setTaskDescription(e.target.value)}
                placeholder="Task description"
                rows={3}
                className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
              />

              <div>
                <label className="block text-sm font-bold text-slate-700 mb-2">Date & Time</label>
                <input
                  type="datetime-local"
                  value={taskDueAtLocal}
                  onChange={(e) => setTaskDueAtLocal(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-4 py-3 focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20"
                />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
                      setTaskDueAtLocal(local.toISOString().slice(0, 16));
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Now
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setHours(d.getHours() + 1);
                      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
                      setTaskDueAtLocal(local.toISOString().slice(0, 16));
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    +1 hour
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const d = new Date();
                      d.setDate(d.getDate() + 1);
                      d.setHours(9, 0, 0, 0);
                      const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
                      setTaskDueAtLocal(local.toISOString().slice(0, 16));
                    }}
                    className="px-3 py-1.5 text-xs font-semibold rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
                  >
                    Tomorrow 9:00
                  </button>
                </div>
              </div>
              <label className="flex items-center gap-3 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={taskEmailReminderEnabled}
                  onChange={(e) => setTaskEmailReminderEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#007AFF]"
                />
                Email reminder (SMTP)
              </label>
              {taskError && <div className="text-sm text-red-600">{taskError}</div>}
              <div className="flex justify-end gap-3 pt-2">
                <button
                  onClick={() => setIsNewTaskOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleCreateProjectTask}
                  disabled={taskSaving}
                  className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold hover:bg-blue-600 disabled:bg-blue-300"
                >
                  {taskSaving ? "Creating..." : "Create Task"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {selectedProjectTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
            <button
              onClick={() => setSelectedProjectTask(null)}
              className="absolute top-6 right-6 text-slate-400 hover:text-slate-600 transition-colors"
            >
              <X size={20} />
            </button>
            <div className="mb-5 pb-4 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-900">{selectedProjectTask.title}</h2>
              <p className="text-sm text-slate-500 mt-1">Project Task Preview</p>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-xl bg-slate-50 p-3 col-span-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Status</div>
                <div className="font-semibold text-slate-800">{selectedProjectTask.status}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Due</div>
                <div className="font-semibold text-slate-800">{formatDue(selectedProjectTask.due_at)}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Created By</div>
                <div className="font-semibold text-slate-800">{selectedProjectTask.created_by_user_name ?? "Unknown"}</div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3 col-span-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1">Description</div>
                <div className="text-slate-700 whitespace-pre-wrap">{selectedProjectTask.description || "No description"}</div>
              </div>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => void deleteProjectTask(selectedProjectTask)}
                disabled={deletingProjectTask}
                className="px-4 py-2.5 rounded-xl border border-red-200 text-red-700 font-semibold hover:bg-red-50 disabled:opacity-60"
              >
                {deletingProjectTask ? "Deleting..." : "Delete Task"}
              </button>
              <button
                onClick={() => setSelectedProjectTask(null)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                Close
              </button>
              <button
                onClick={() => {
                  openEditProjectTask(selectedProjectTask);
                  setSelectedProjectTask(null);
                }}
                className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold hover:bg-blue-600"
              >
                Edit Task
              </button>
            </div>
          </div>
        </div>
      )}

      {editingProjectTask && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
            <button onClick={() => setEditingProjectTask(null)} className="absolute top-6 right-6 text-slate-400 hover:text-slate-600">
              <X size={20} />
            </button>
            <div className="mb-5 pb-4 border-b border-slate-100">
              <h2 className="text-xl font-bold text-slate-900">Edit Project Task</h2>
              <p className="text-sm text-slate-500 mt-1">Update details below</p>
            </div>
            <div className="space-y-5">
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Title</label>
                <input value={editProjectTaskTitle} onChange={(e) => setEditProjectTaskTitle(e.target.value)} placeholder="Task title" className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20" />
              </div>
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Description</label>
                <textarea value={editProjectTaskDescription} onChange={(e) => setEditProjectTaskDescription(e.target.value)} rows={3} placeholder="Optional notes" className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm bg-white resize-none focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20" />
              </div>
              <div>
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Status</label>
                <div className="grid grid-cols-2 gap-2">
                  <button type="button" onClick={() => setEditProjectTaskStatus("TODO")} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${editProjectTaskStatus === "TODO" ? "border-[#007AFF] bg-blue-50 text-[#007AFF]" : "border-slate-200 text-slate-600 bg-white hover:bg-slate-50"}`}>To do</button>
                  <button type="button" onClick={() => setEditProjectTaskStatus("COMPLETED")} className={`rounded-xl border px-4 py-2.5 text-sm font-semibold transition-colors ${editProjectTaskStatus === "COMPLETED" ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-slate-200 text-slate-600 bg-white hover:bg-slate-50"}`}>Done</button>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-4 border border-slate-100">
                <label className="text-xs font-semibold uppercase tracking-wider text-slate-400 block mb-2">Date & time</label>
                <input type="datetime-local" value={editProjectTaskDueAtLocal} onChange={(e) => setEditProjectTaskDueAtLocal(e.target.value)} className="w-full border border-slate-200 rounded-xl px-4 py-3 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#007AFF]/20" />
                <div className="mt-2 flex flex-wrap gap-2">
                  <button type="button" onClick={() => { const d = new Date(); setEditProjectTaskDueAtLocal(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)); }} className="px-3 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">Now</button>
                  <button type="button" onClick={() => { const d = new Date(); d.setHours(d.getHours() + 1); setEditProjectTaskDueAtLocal(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)); }} className="px-3 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">+1 hour</button>
                  <button type="button" onClick={() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); setEditProjectTaskDueAtLocal(new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)); }} className="px-3 py-1.5 text-xs font-semibold rounded-full bg-white border border-slate-200 text-slate-600 hover:bg-slate-50">Tomorrow 9:00</button>
                </div>
              </div>
              {editProjectTaskError && <div className="text-sm text-red-600 rounded-xl bg-red-50 border border-red-100 px-4 py-3">{editProjectTaskError}</div>}
              <div className="flex flex-wrap justify-end gap-3 pt-1">
                <button onClick={() => setEditingProjectTask(null)} className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-sm font-semibold hover:bg-slate-50">Cancel</button>
                <button onClick={() => void deleteProjectTask(editingProjectTask)} disabled={deletingProjectTask} className="px-4 py-2.5 rounded-xl border border-red-200 text-red-700 text-sm font-semibold hover:bg-red-50 disabled:opacity-60">{deletingProjectTask ? "Deleting..." : "Delete"}</button>
                <button onClick={saveProjectTaskEdits} disabled={editProjectTaskSaving} className="px-5 py-2.5 rounded-xl bg-[#007AFF] text-white text-sm font-semibold hover:bg-blue-600 disabled:bg-blue-300">{editProjectTaskSaving ? "Saving..." : "Save"}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {isEditProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/20 backdrop-blur-sm p-4">
          <div className="bg-white rounded-3xl shadow-xl w-full max-w-[560px] p-8 relative">
            <button onClick={() => setIsEditProjectOpen(false)} className="absolute top-6 right-6 text-slate-400 hover:text-slate-600">
              <X size={20} />
            </button>
            <h2 className="text-2xl font-bold text-slate-900 mb-6">Edit Project</h2>
            <div className="space-y-4">
              <input value={editProjectTitle} onChange={(e) => setEditProjectTitle(e.target.value)} placeholder="Project title" className="w-full border border-slate-200 rounded-xl px-4 py-3" />
              <textarea value={editProjectDescription} onChange={(e) => setEditProjectDescription(e.target.value)} rows={4} placeholder="Project description" className="w-full border border-slate-200 rounded-xl px-4 py-3" />
              {editProjectError && <div className="text-sm text-red-600">{editProjectError}</div>}
              <div className="flex justify-end gap-3">
                <button onClick={() => setIsEditProjectOpen(false)} className="px-4 py-2.5 border border-slate-200 rounded-xl text-slate-600">Cancel</button>
                <button onClick={saveProjectEdits} disabled={editProjectSaving} className="px-4 py-2.5 rounded-xl bg-[#007AFF] text-white font-semibold disabled:bg-blue-300">
                  {editProjectSaving ? "Saving..." : "Save Project"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        {/* Auth Routes */}
        <Route element={<AuthLayout />}>
          <Route path="/" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
        </Route>
        
        <Route path="/onboarding" element={<OnboardingPage />} />
        
        {/* Dashboard Routes */}
        <Route element={<DashboardLayout />}>
          <Route path="/dashboard" element={<DashboardPage />} />
          <Route path="/your-tasks" element={<YourTasksPage />} />
          <Route path="/projects" element={<ProjectsPage />} />
          <Route
            path="/projects/:id"
            element={
              <ProjectRouteErrorBoundary>
                <SharedProjectPage />
              </ProjectRouteErrorBoundary>
            }
          />
        </Route>
      </Routes>
    </Router>
  );
}
