"use client";

import { useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Columns3, Grid2x2, List, Printer, Search } from "lucide-react";
import { compareTasks, quadrantOf, urgencyOf, type Quadrant } from "@/lib/task-logic";
import {
  LEVEL_LABEL,
  LEVEL_RANK,
  LEVELS,
  STATUS_LABEL,
  STATUSES,
  type Level,
  type Task,
  type TaskStatus,
} from "@/lib/types";
import { useApp } from "./app-provider";
import { QuickAdd } from "./quick-add";
import { StatusSelect, TaskChips, TaskRow } from "./task-row";
import { btn, card, compactField, Empty, field, LevelChip, OwnerChip } from "./ui";

const VIEWS = [
  { key: "list", label: "List", icon: List },
  { key: "board", label: "Board", icon: Columns3 },
  { key: "matrix", label: "Matrix", icon: Grid2x2 },
] as const;

const SHOW = [
  { key: "open", label: "Open" },
  { key: "overdue", label: "Overdue" },
  { key: "today", label: "Due today" },
  { key: "in_progress", label: "In progress" },
  { key: "done", label: "Done" },
  { key: "all", label: "All" },
];

const SORTS = [
  { key: "smart", label: "Most pressing" },
  { key: "due", label: "Due date" },
  { key: "priority", label: "Priority" },
  { key: "title", label: "Title" },
];

const QUADRANTS: { key: Quadrant; label: string; hint: string }[] = [
  { key: "now", label: "Do now", hint: "Important and urgent" },
  { key: "schedule", label: "Schedule", hint: "Important, not urgent" },
  { key: "quick", label: "Handle quickly", hint: "Urgent, less important" },
  { key: "later", label: "Later", hint: "Neither" },
];

function matches(task: Task, show: string, today: string): boolean {
  if (show === "all") return true;
  if (show === "done") return task.status === "done";
  if (task.status === "done") return false;
  if (show === "overdue") return Boolean(task.dueDate && task.dueDate < today);
  if (show === "today") return task.dueDate === today;
  if (show === "in_progress") return task.status === "in_progress";
  return true;
}

function sorter(sort: string, show: string, today: string) {
  if (show === "done") return (a: Task, b: Task) => (b.completedAt ?? "").localeCompare(a.completedAt ?? "");
  const smart = compareTasks(today);
  if (sort === "due") return (a: Task, b: Task) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || smart(a, b);
  if (sort === "priority") return (a: Task, b: Task) => LEVEL_RANK[a.priority] - LEVEL_RANK[b.priority] || smart(a, b);
  if (sort === "title") return (a: Task, b: Task) => a.title.localeCompare(b.title);
  return smart;
}

function TaskTable({ tasks }: { tasks: Task[] }) {
  const { patchTask, setOpenTaskId, today } = useApp();
  return (
    <table className="hidden w-full text-left text-sm lg:table print:table">
      <thead className="text-muted">
        <tr>
          {["Task", "Status", "Priority", "Urgency", "Due", "Owner"].map((heading) => (
            <th key={heading} scope="col" className="px-2 pb-2 font-medium">
              {heading}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {tasks.map((task) => (
          <tr key={task.id} className="border-t border-line hover:bg-raised">
            <td className="min-w-48 px-2 py-2">
              <button
                type="button"
                onClick={() => setOpenTaskId(task.id)}
                className={`min-h-9 text-left font-medium underline-offset-4 hover:underline ${
                  task.status === "done" ? "text-muted line-through" : ""
                }`}
              >
                {task.title}
              </button>
            </td>
            <td className="px-2 py-2">
              <StatusSelect task={task} />
            </td>
            <td className="px-2 py-2">
              <select
                aria-label={`Priority of ${task.title}`}
                className={compactField}
                value={task.priority}
                onChange={(event) => void patchTask(task.id, { priority: event.target.value as Level }, "Priority changed")}
              >
                {LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {LEVEL_LABEL[level]}
                  </option>
                ))}
              </select>
            </td>
            <td className="px-2 py-2">
              {task.status !== "done" && <LevelChip level={urgencyOf(task, today)} />}
            </td>
            <td className="px-2 py-2">
              <input
                type="date"
                aria-label={`Due date of ${task.title}`}
                className={`${compactField} ${
                  task.dueDate && task.dueDate < today && task.status !== "done" ? "border-danger text-danger" : ""
                }`}
                value={task.dueDate ?? ""}
                onChange={(event) => void patchTask(task.id, { dueDate: event.target.value || null }, "Due date changed")}
              />
            </td>
            <td className="px-2 py-2">
              <span className="flex flex-wrap gap-1">
                {task.owners.map((name) => (
                  <OwnerChip key={name} name={name} />
                ))}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Board({ tasks }: { tasks: Task[] }) {
  const { patchTask, setOpenTaskId } = useApp();
  const [over, setOver] = useState<TaskStatus | null>(null);

  return (
    <div className="grid items-start gap-4 md:grid-cols-3">
      {STATUSES.map((status) => {
        const column = tasks.filter((task) => task.status === status);
        return (
          <section
            key={status}
            aria-label={STATUS_LABEL[status]}
            onDragOver={(event) => {
              event.preventDefault();
              setOver(status);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
            }}
            onDrop={(event) => {
              event.preventDefault();
              setOver(null);
              const task = tasks.find((item) => item.id === event.dataTransfer.getData("text/plain"));
              if (task && task.status !== status) {
                void patchTask(task.id, { status }, `Moved to ${STATUS_LABEL[status]}`);
              }
            }}
            className={`rounded-2xl border-2 bg-raised p-3 transition-colors ${
              over === status ? "border-accent" : "border-transparent"
            }`}
          >
            <h2 className="flex items-baseline gap-2 px-1 text-sm font-semibold">
              {STATUS_LABEL[status]} <span className="font-normal text-muted">{column.length}</span>
            </h2>
            <ul className="mt-3 min-h-16 space-y-2">
              {column.map((task) => (
                <li
                  key={task.id}
                  draggable
                  onDragStart={(event) => event.dataTransfer.setData("text/plain", task.id)}
                  className="animate-rise cursor-grab rounded-xl border border-line bg-surface p-3 active:cursor-grabbing"
                >
                  <button type="button" onClick={() => setOpenTaskId(task.id)} className="block w-full text-left">
                    <span className="block break-words font-medium">{task.title}</span>
                    <span className="mt-2 block">
                      <TaskChips task={task} />
                    </span>
                  </button>
                  <StatusSelect task={task} className="mt-3 w-full" />
                </li>
              ))}
              {column.length === 0 && <li className="px-1 py-4 text-sm text-muted">Nothing here.</li>}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function Matrix({ tasks }: { tasks: Task[] }) {
  const { today } = useApp();
  const open = tasks.filter((task) => task.status !== "done");
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      {QUADRANTS.map(({ key, label, hint }) => {
        const group = open.filter((task) => quadrantOf(task, today) === key);
        return (
          <section key={key} className={`${card} ${key === "now" ? "border-accent" : ""}`}>
            <h2 className="flex items-baseline gap-2 font-semibold">
              {label} <span className="text-sm font-normal text-muted">{group.length}</span>
            </h2>
            <p className="text-sm text-muted">{hint}</p>
            {group.length > 0 ? (
              <ul className="mt-2">
                {group.map((task) => (
                  <TaskRow key={task.id} task={task} />
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">Nothing here.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

export function TasksView() {
  const { tasks, owners, today } = useApp();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [query, setQuery] = useState("");

  const view = params.get("view") ?? "list";
  const show = params.get("show") ?? (view === "board" ? "all" : "open");
  const priority = params.get("priority") ?? "";
  const owner = params.get("owner") ?? "";
  const sort = params.get("sort") ?? "smart";

  const set = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    router.replace(`${pathname}?${next}`, { scroll: false });
  };

  const wanted = query.trim().toLowerCase();
  const visible = tasks
    .filter((task) => matches(task, show, today))
    .filter((task) => !priority || task.priority === priority)
    .filter((task) => !owner || task.owners.includes(owner))
    .filter((task) => !wanted || `${task.title} ${task.description} ${task.owners.join(" ")}`.toLowerCase().includes(wanted))
    .sort(sorter(sort, show, today));
  const filtered = Boolean(wanted || priority || owner || params.get("show"));

  return (
    <>
      <header className="no-print mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Tasks</h1>
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-raised p-1">
          {VIEWS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => set({ view: key === "list" ? "" : key, show: "" })}
              className="flex min-h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-muted aria-pressed:bg-surface aria-pressed:text-ink aria-pressed:shadow-sm"
            >
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </button>
          ))}
        </div>
      </header>

      <div className="no-print">
        <QuickAdd />
        <div className="my-4 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <div className="relative col-span-2 sm:min-w-48 sm:flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" aria-hidden />
            <input
              id="task-search"
              type="search"
              aria-label="Search tasks"
              placeholder="Search tasks"
              className={`${field} pl-9`}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <select aria-label="Show" className={`${compactField} min-h-10`} value={show} onChange={(e) => set({ show: e.target.value })}>
            {SHOW.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          <select
            aria-label="Priority"
            className={`${compactField} min-h-10`}
            value={priority}
            onChange={(e) => set({ priority: e.target.value })}
          >
            <option value="">Any priority</option>
            {LEVELS.map((level) => (
              <option key={level} value={level}>
                {LEVEL_LABEL[level]}
              </option>
            ))}
          </select>
          <select
            aria-label="Owner"
            className={`${compactField} min-h-10`}
            value={owner}
            onChange={(e) => set({ owner: e.target.value })}
          >
            <option value="">Any owner</option>
            {owners.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <select aria-label="Sort by" className={`${compactField} min-h-10`} value={sort} onChange={(e) => set({ sort: e.target.value })}>
            {SORTS.map(({ key, label }) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
          {view === "list" && (
            <button type="button" className={`${btn.secondary} max-sm:hidden`} onClick={() => window.print()}>
              <Printer className="h-4 w-4" aria-hidden /> Print
            </button>
          )}
        </div>
      </div>

      {view === "board" ? (
        <Board tasks={visible} />
      ) : view === "matrix" ? (
        <Matrix tasks={visible} />
      ) : (
        <section className={card} aria-label="Task list">
          {visible.length === 0 ? (
            <Empty title={filtered ? "No tasks match" : "No open tasks"}>
              {filtered ? (
                <button
                  type="button"
                  className={`${btn.secondary} mt-2`}
                  onClick={() => {
                    setQuery("");
                    set({ show: "", priority: "", owner: "" });
                  }}
                >
                  Clear filters
                </button>
              ) : (
                <p>Type one above, or record a note.</p>
              )}
            </Empty>
          ) : (
            <>
              <TaskTable tasks={visible} />
              <ul className="lg:hidden print:hidden">
                {visible.map((task) => (
                  <TaskRow key={task.id} task={task} />
                ))}
              </ul>
            </>
          )}
        </section>
      )}
    </>
  );
}
