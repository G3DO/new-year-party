
"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

type Participant = {
  id: string;
  nickname: string;
  avatar_url: string | null;
  role: string;
  status: string;
};

type Assignee = {
  id: string;
  participant_id: string;
  is_responsible: boolean;
  participants: {
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type Task = {
  id: string;
  title: string;
  description: string;
  created_by: string;
  due_date: string | null;
  status: "open" | "in_progress" | "completed";
  created_at: string;
  creator: {
    nickname: string;
    avatar_url: string | null;
  } | null;
  task_assignees: Assignee[];
};

const statusLabels = {
  open: "Открыта",
  in_progress: "В работе",
  completed: "Выполнена",
};

const statusColors = {
  open: "border-amber-400/30 text-amber-200 bg-amber-400/10",
  in_progress: "border-blue-400/30 text-blue-200 bg-blue-400/10",
  completed: "border-emerald-400/30 text-emerald-200 bg-emerald-400/10",
};

export default function TasksPage() {
  const router = useRouter();

  const [tasks, setTasks] = useState<Task[]>([]);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [currentUser, setCurrentUser] = useState<Participant | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingTask, setEditingTask] = useState<Task | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [responsibleId, setResponsibleId] = useState("");
  const [assigneeIds, setAssigneeIds] = useState<string[]>([]);

  const getHeaders = useCallback(() => {
    const token =
      typeof window !== "undefined"
        ? sessionStorage.getItem("guest_session_token")
        : null;

    return {
      "Content-Type": "application/json",
      ...(token ? { "x-guest-session": token } : {}),
    };
  }, []);

  const loadTasks = useCallback(async () => {
    try {
      setError("");

      const response = await fetch("/api/tasks", {
        headers: getHeaders(),
        cache: "no-store",
      });

      if (response.status === 401) {
        router.replace("/invite");
        return;
      }

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось загрузить задачи");
      }

      setTasks(data.tasks || []);
      setParticipants(data.participants || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка загрузки задач"
      );
    } finally {
      setLoading(false);
    }
  }, [getHeaders, router]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const response = await fetch("/api/guest/me", {
          headers: getHeaders(),
          cache: "no-store",
        });

        if (!response.ok) {
          router.replace("/invite");
          return;
        }

        const data = await response.json();

        if (active && data.participant) {
          setCurrentUser(data.participant);
        }

        if (active) {
          await loadTasks();
        }
      } catch {
        if (active) {
          setError("Не удалось проверить доступ");
          setLoading(false);
        }
      }
    }

    initialize();

    return () => {
      active = false;
    };
  }, [getHeaders, loadTasks, router]);

  useEffect(() => {
    const interval = setInterval(() => {
      loadTasks();
    }, 7000);

    return () => clearInterval(interval);
  }, [loadTasks]);

  const isOrganizer = currentUser?.role === "CREATOR";

  function resetForm() {
    setTitle("");
    setDescription("");
    setDueDate("");
    setResponsibleId("");
    setAssigneeIds([]);
    setEditingTask(null);
    setShowForm(false);
  }

  function toggleAssignee(id: string) {
    setAssigneeIds((previous) => {
      const next = previous.includes(id)
        ? previous.filter((item) => item !== id)
        : [...previous, id];

      if (responsibleId === id && !next.includes(id)) {
        setResponsibleId("");
      }

      return next;
    });
  }

  function openCreate() {
    resetForm();
    setShowForm(true);
  }

  function openEdit(task: Task) {
    setEditingTask(task);
    setTitle(task.title);
    setDescription(task.description || "");
    setDueDate(task.due_date ? task.due_date.slice(0, 10) : "");

    const ids = task.task_assignees.map(
      (item) => item.participant_id
    );

    setAssigneeIds(ids);

    const responsible = task.task_assignees.find(
      (item) => item.is_responsible
    );

    setResponsibleId(responsible?.participant_id || "");
    setShowForm(true);
  }

  async function createTask(event: React.FormEvent) {
    event.preventDefault();

    if (!title.trim()) {
      setError("Введите название задачи");
      return;
    }

    if (responsibleId && !assigneeIds.includes(responsibleId)) {
      setError("Ответственный должен быть выбран среди исполнителей");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: getHeaders(),
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          due_date: dueDate
            ? new Date(`${dueDate}T23:59:00`).toISOString()
            : null,
          responsible_id: responsibleId || null,
          assignee_ids: assigneeIds,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось создать задачу");
      }

      resetForm();
      await loadTasks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка создания задачи"
      );
    } finally {
      setSaving(false);
    }
  }

  async function saveAssignments(event: React.FormEvent) {
    event.preventDefault();

    if (!editingTask) return;

    if (!isOrganizer && editingTask.created_by !== currentUser?.id) {
      setError("Нет прав на редактирование этой задачи");
      return;
    }

    if (
      isOrganizer &&
      responsibleId &&
      !assigneeIds.includes(responsibleId)
    ) {
      setError("Ответственный должен быть выбран среди исполнителей");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const body: Record<string, unknown> = {
        title: title.trim(),
        description: description.trim(),
        due_date: dueDate
          ? new Date(`${dueDate}T23:59:00`).toISOString()
          : null,
      };

      // Только CREATOR может менять назначения.
      if (isOrganizer) {
        body.assignee_ids = assigneeIds;
        body.responsible_id = responsibleId || null;
      }

      const response = await fetch(`/api/tasks/${editingTask.id}`, {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify(body),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось сохранить задачу");
      }

      resetForm();
      await loadTasks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка сохранения"
      );
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(task: Task, status: Task["status"]) {
    try {
      setError("");

      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: getHeaders(),
        body: JSON.stringify({ status }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось изменить статус");
      }

      await loadTasks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка изменения статуса"
      );
    }
  }

  async function toggleParticipation(task: Task) {
    const alreadyAssigned = task.task_assignees.some(
      (item) => item.participant_id === currentUser?.id
    );

    try {
      setError("");

      const response = await fetch(`/api/tasks/${task.id}/assign`, {
        method: alreadyAssigned ? "DELETE" : "POST",
        headers: getHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось изменить назначение");
      }

      await loadTasks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка назначения"
      );
    }
  }

  async function deleteTask(task: Task) {
    if (!confirm(`Удалить задачу «${task.title}»?`)) return;

    try {
      setError("");

      const response = await fetch(`/api/tasks/${task.id}`, {
        method: "DELETE",
        headers: getHeaders(),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Не удалось удалить задачу");
      }

      await loadTasks();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Ошибка удаления"
      );
    }
  }

  function formatDate(date: string) {
    return new Date(date).toLocaleDateString("ru-RU", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  const responsibleFor = (task: Task) =>
    task.task_assignees.find((item) => item.is_responsible);

  const isAssigned = (task: Task) =>
    task.task_assignees.some(
      (item) => item.participant_id === currentUser?.id
    );

  const completedCount = tasks.filter(
    (task) => task.status === "completed"
  ).length;

  return (
    <main className="min-h-screen bg-[#160b12] text-white px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <button
          onClick={() => router.push("/room")}
          className="mb-7 text-sm text-amber-200/70 transition hover:text-amber-100"
        >
          ← Назад в комнату
        </button>

        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="mb-2 text-xs uppercase tracking-[0.3em] text-amber-300/60">
              NEW YEAR PARTY
            </p>
            <h1 className="text-3xl font-semibold sm:text-4xl">
              Общие задачи
            </h1>
            <p className="mt-2 text-sm text-white/50">
              Вместе готовим праздник
            </p>
          </div>

          <button
            onClick={openCreate}
            className="rounded-xl border border-amber-300/40 bg-amber-400/10 px-5 py-3 text-sm text-amber-100 transition hover:bg-amber-400/20"
          >
            + Создать задачу
          </button>
        </div>

        <div className="mb-7 grid grid-cols-3 gap-3">
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-xs text-white/45">Всего задач</p>
            <p className="mt-2 text-2xl font-semibold">{tasks.length}</p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-xs text-white/45">В работе</p>
            <p className="mt-2 text-2xl font-semibold">
              {tasks.filter((task) => task.status === "in_progress").length}
            </p>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4">
            <p className="text-xs text-white/45">Выполнено</p>
            <p className="mt-2 text-2xl font-semibold">{completedCount}</p>
          </div>
        </div>

        {error && (
          <div className="mb-5 rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200">
            {error}
            <button
              onClick={() => setError("")}
              className="ml-3 text-red-100 underline"
            >
              Закрыть
            </button>
          </div>
        )}

        {showForm && (
          <div className="mb-7 rounded-2xl border border-amber-300/20 bg-[#28131e] p-5 sm:p-6">
            <h2 className="mb-5 text-xl font-medium">
              {editingTask ? "Редактирование задачи" : "Новая задача"}
            </h2>

            <form
              onSubmit={editingTask ? saveAssignments : createTask}
              className="space-y-5"
            >
              <div>
                <label className="mb-2 block text-sm text-white/65">
                  Название задачи *
                </label>
                <input
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  maxLength={150}
                  required
                  placeholder="Например, купить украшения"
                  className="w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 outline-none transition focus:border-amber-300/50"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-white/65">
                  Описание
                </label>
                <textarea
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  maxLength={1000}
                  rows={3}
                  placeholder="Дополнительная информация..."
                  className="w-full resize-none rounded-xl border border-white/10 bg-black/20 px-4 py-3 outline-none focus:border-amber-300/50"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm text-white/65">
                  Срок выполнения
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(event) => setDueDate(event.target.value)}
                  className="w-full rounded-xl border border-white/10 bg-black/20 px-4 py-3 text-white outline-none focus:border-amber-300/50"
                />
              </div>

              {(!editingTask || isOrganizer) && (
                <>
                  <div>
                    <label className="mb-3 block text-sm text-white/65">
                      Исполнители
                    </label>

                    <div className="grid gap-2 sm:grid-cols-2">
                      {participants.map((person) => (
                        <label
                          key={person.id}
                          className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-3 transition hover:border-amber-300/30"
                        >
                          <input
                            type="checkbox"
                            checked={assigneeIds.includes(person.id)}
                            onChange={() => toggleAssignee(person.id)}
                            className="accent-amber-400"
                          />
                          <span className="text-sm">{person.nickname}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="mb-2 block text-sm text-white/65">
                      Ответственный
                    </label>
                    <select
                      value={responsibleId}
                      onChange={(event) => setResponsibleId(event.target.value)}
                      className="w-full rounded-xl border border-white/10 bg-[#1d1018] px-4 py-3 text-white outline-none focus:border-amber-300/50"
                    >
                      <option value="">Не назначен</option>
                      {participants
                        .filter((person) => assigneeIds.includes(person.id))
                        .map((person) => (
                          <option key={person.id} value={person.id}>
                            {person.nickname}
                          </option>
                        ))}
                    </select>
                    <p className="mt-2 text-xs text-white/40">
                      Ответственный выбирается среди исполнителей. Можно назначить позже.
                    </p>
                  </div>
                </>
              )}

              {editingTask && !isOrganizer && (
                <p className="text-xs text-white/40">
                  Назначения исполнителей может менять только организатор.
                </p>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-amber-300 px-6 py-3 text-sm font-medium text-[#24121a] transition hover:bg-amber-200 disabled:opacity-50"
                >
                  {saving
                    ? "Сохраняем..."
                    : editingTask
                      ? "Сохранить изменения"
                      : "Создать задачу"}
                </button>

                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl border border-white/10 px-6 py-3 text-sm text-white/70 hover:bg-white/5"
                >
                  Отмена
                </button>
              </div>
            </form>
          </div>
        )}

        {loading ? (
          <div className="py-16 text-center text-white/50">
            Загружаем задачи...
          </div>
        ) : tasks.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-16 text-center">
            <div className="mb-4 text-4xl">✦</div>
            <h2 className="text-lg">Пока нет задач</h2>
            <p className="mt-2 text-sm text-white/45">
              Здесь появятся дела по подготовке к празднику.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {tasks.map((task) => {
              const responsible = responsibleFor(task);
              const assigned = isAssigned(task);
              const canEdit = isOrganizer || task.created_by === currentUser?.id;

              return (
                <article
                  key={task.id}
                  className="rounded-2xl border border-amber-200/10 bg-white/[0.035] p-5 transition hover:border-amber-200/25 sm:p-6"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <h2 className="break-words text-lg font-medium">
                        {task.title}
                      </h2>

                      {task.description && (
                        <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-white/55">
                          {task.description}
                        </p>
                      )}
                    </div>

                    <span
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs ${
                        statusColors[task.status]
                      }`}
                    >
                      {statusLabels[task.status]}
                    </span>
                  </div>

                  <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
                    <div className="text-sm">
                      <span className="text-white/40">Ответственный: </span>
                      <span className="text-amber-100">
                        {responsible?.participants?.nickname || "Не назначен"}
                      </span>
                    </div>

                    <div className="text-sm">
                      <span className="text-white/40">Соисполнители: </span>
                      <span className="text-white/75">
                        {task.task_assignees
                          .filter((item) => !item.is_responsible)
                          .map((item) => item.participants?.nickname)
                          .filter(Boolean)
                          .join(", ") || "Нет"}
                      </span>
                    </div>

                    <div className="text-sm">
                      <span className="text-white/40">Создал: </span>
                      <span className="text-white/75">
                        {task.creator?.nickname || "Участник"}
                      </span>
                    </div>

                    {task.due_date && (
                      <div className="text-sm">
                        <span className="text-white/40">Срок: </span>
                        <span className="text-white/75">
                          {formatDate(task.due_date)}
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2">
                    {task.status !== "completed" && (
                      <button
                        onClick={() => toggleParticipation(task)}
                        className="rounded-xl border border-amber-300/25 bg-amber-300/10 px-4 py-2 text-xs text-amber-100 transition hover:bg-amber-300/20"
                      >
                        {assigned ? "Отказаться от задачи" : "Взять задачу"}
                      </button>
                    )}

                    {(assigned || isOrganizer) && (
                      <select
                        value={task.status}
                        onChange={(event) =>
                          changeStatus(
                            task,
                            event.target.value as Task["status"]
                          )
                        }
                        className="rounded-xl border border-white/10 bg-[#24121a] px-3 py-2 text-xs text-white/80 outline-none"
                      >
                        <option value="open">Открыта</option>
                        <option value="in_progress">В работе</option>
                        <option value="completed">Выполнена</option>
                      </select>
                    )}

                    {canEdit && (
                      <button
                        onClick={() => openEdit(task)}
                        className="rounded-xl border border-white/10 px-4 py-2 text-xs text-white/70 transition hover:bg-white/10"
                      >
                        Редактировать
                      </button>
                    )}

                    {isOrganizer && (
                      <button
                        onClick={() => deleteTask(task)}
                        className="rounded-xl border border-red-400/20 px-4 py-2 text-xs text-red-200/70 transition hover:bg-red-400/10"
                      >
                        Удалить
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
