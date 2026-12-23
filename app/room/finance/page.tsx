
"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";

type FinanceItem = {
  id: string;
  participant_id: string;
  amount: number;
  description: string;
  category?: string;
  receipt_url?: string | null;
  created_at: string;
  participants: {
    nickname: string;
    avatar_url: string | null;
  } | null;
};

type FinanceData = {
  contributions: FinanceItem[];
  expenses: FinanceItem[];
  summary: {
    totalContributions: number;
    totalExpenses: number;
    balance: number;
  };
};

const categories = [
  "Продукты",
  "Напитки",
  "Украшения",
  "Аренда",
  "Развлечения",
  "Доставка",
  "Другое",
];

function getHeaders(): HeadersInit {
  const token = sessionStorage.getItem("guest_session_token");
  return token ? { "x-guest-session": token } : {};
}

function formatMoney(value: number) {
  return new Intl.NumberFormat("ru-RU", {
    style: "currency",
    currency: "RUB",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(value: string) {
  return new Date(value).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "long",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function FinancePage() {
  const router = useRouter();

  const [data, setData] = useState<FinanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<"contribution" | "expense" | null>(null);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [contributionAmount, setContributionAmount] = useState("");
  const [contributionDescription, setContributionDescription] = useState("");

  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseCategory, setExpenseCategory] = useState("Продукты");
  const [expenseDescription, setExpenseDescription] = useState("");

  const loadFinance = useCallback(async () => {
    try {
      const response = await fetch("/api/finance", {
        cache: "no-store",
        headers: getHeaders(),
      });

      if (!response.ok) {
        throw new Error("Не удалось загрузить финансовую информацию");
      }

      const result = await response.json();
      setData(result);
      setError("");
    } catch (err) {
      console.error("FINANCE LOAD ERROR:", err);
      setError("Не удалось загрузить финансы. Попробуй обновить страницу.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFinance();

    const interval = setInterval(loadFinance, 7000);

    return () => clearInterval(interval);
  }, [loadFinance]);

  async function addContribution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving("contribution");
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/finance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          type: "contribution",
          amount: Number(contributionAmount),
          description: contributionDescription,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Не удалось добавить взнос");
      }

      setContributionAmount("");
      setContributionDescription("");
      setSuccess("Взнос успешно добавлен!");

      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка добавления взноса");
    } finally {
      setSaving(null);
    }
  }

  async function addExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving("expense");
    setError("");
    setSuccess("");

    try {
      const response = await fetch("/api/finance", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...getHeaders(),
        },
        body: JSON.stringify({
          type: "expense",
          amount: Number(expenseAmount),
          category: expenseCategory,
          description: expenseDescription,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Не удалось добавить расход");
      }

      setExpenseAmount("");
      setExpenseDescription("");
      setSuccess("Расход успешно добавлен!");

      await loadFinance();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ошибка добавления расхода");
    } finally {
      setSaving(null);
    }
  }

  return (
    <main className="relative min-h-screen overflow-hidden bg-[#10090d] bg-[url('/images/new-year-bg.png')] bg-cover bg-center bg-fixed px-4 py-8 text-white sm:px-6">
      <div className="pointer-events-none fixed inset-0 bg-[#10090d]/60" />
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,#54233355,transparent_65%)]" />

      <div className="relative mx-auto max-w-5xl">
        <button
          type="button"
          onClick={() => router.push("/room")}
          className="mb-8 rounded-xl border border-[#c8aa77]/30 bg-[#24151d]/70 px-4 py-2 text-sm text-[#e4c995] transition hover:bg-[#39232b]"
        >
          ← Назад в комнату
        </button>

        <div className="text-center">
          <p className="text-xs tracking-[0.4em] text-[#c8aa77]">
            NEW YEAR PARTY · 2027
          </p>

          <h1 className="mt-3 text-4xl font-semibold text-[#e4c995] sm:text-5xl">
            Общий бюджет
          </h1>

          <p className="mt-4 text-sm text-white/50">
            Все взносы и расходы нашей вечеринки в одном месте.
          </p>
        </div>

        {error && (
          <p className="mt-6 rounded-xl border border-red-400/20 bg-red-950/40 p-3 text-center text-sm text-red-200">
            {error}
          </p>
        )}

        {success && (
          <p className="mt-6 rounded-xl border border-green-400/20 bg-green-950/30 p-3 text-center text-sm text-green-200">
            {success}
          </p>
        )}

        {loading ? (
          <p className="mt-16 text-center text-[#c8aa77]">
            Загружаем бюджет...
          </p>
        ) : (
          <>
            <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/85 p-6 text-center backdrop-blur-md">
                <p className="text-xs tracking-wider text-white/45">
                  СОБРАНО
                </p>
                <p className="mt-3 text-2xl font-semibold text-emerald-300">
                  {formatMoney(data?.summary.totalContributions || 0)}
                </p>
              </div>

              <div className="rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/85 p-6 text-center backdrop-blur-md">
                <p className="text-xs tracking-wider text-white/45">
                  ПОТРАЧЕНО
                </p>
                <p className="mt-3 text-2xl font-semibold text-red-300">
                  {formatMoney(data?.summary.totalExpenses || 0)}
                </p>
              </div>

              <div className="rounded-2xl border border-[#c8aa77]/40 bg-[#39232b]/85 p-6 text-center shadow-xl backdrop-blur-md">
                <p className="text-xs tracking-wider text-white/45">
                  ОСТАЛОСЬ
                </p>
                <p className="mt-3 text-2xl font-semibold text-[#e4c995]">
                  {formatMoney(data?.summary.balance || 0)}
                </p>
              </div>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <form
                onSubmit={addContribution}
                className="rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/85 p-6 shadow-xl backdrop-blur-md"
              >
                <p className="text-xs tracking-[0.25em] text-emerald-300">
                  CONTRIBUTIONS
                </p>

                <h2 className="mt-3 text-2xl text-[#e4c995]">
                  + Добавить взнос
                </h2>

                <p className="mt-2 text-sm text-white/45">
                  Укажи, сколько денег ты внёс в общий бюджет.
                </p>

                <label className="mt-6 block text-sm text-[#e4c995]">
                  Сумма, ₽
                </label>

                <input
                  required
                  type="number"
                  min="0.01"
                  max="1000000000"
                  step="0.01"
                  value={contributionAmount}
                  onChange={(e) => setContributionAmount(e.target.value)}
                  placeholder="Например, 2000"
                  className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
                />

                <label className="mt-4 block text-sm text-[#e4c995]">
                  Комментарий
                </label>

                <input
                  value={contributionDescription}
                  onChange={(e) => setContributionDescription(e.target.value)}
                  maxLength={300}
                  placeholder="Например, первый взнос"
                  className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
                />

                <button
                  type="submit"
                  disabled={saving !== null || !contributionAmount}
                  className="mt-6 w-full rounded-xl bg-[#b99a68] px-5 py-3 font-medium text-[#1b1015] transition hover:bg-[#d3b77f] disabled:opacity-50"
                >
                  {saving === "contribution" ? "Сохраняем..." : "Добавить взнос"}
                </button>
              </form>

              <form
                onSubmit={addExpense}
                className="rounded-3xl border border-[#c8aa77]/30 bg-[#24151d]/85 p-6 shadow-xl backdrop-blur-md"
              >
                <p className="text-xs tracking-[0.25em] text-red-300">
                  EXPENSES
                </p>

                <h2 className="mt-3 text-2xl text-[#e4c995]">
                  − Добавить расход
                </h2>

                <p className="mt-2 text-sm text-white/45">
                  Запиши покупку или другую трату на вечеринку.
                </p>

                <label className="mt-6 block text-sm text-[#e4c995]">
                  Сумма, ₽
                </label>

                <input
                  required
                  type="number"
                  min="0.01"
                  max="1000000000"
                  step="0.01"
                  value={expenseAmount}
                  onChange={(e) => setExpenseAmount(e.target.value)}
                  placeholder="Например, 3500"
                  className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
                />

                <label className="mt-4 block text-sm text-[#e4c995]">
                  Категория
                </label>

                <select
                  value={expenseCategory}
                  onChange={(e) => setExpenseCategory(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d] px-4 py-3 text-white outline-none focus:border-[#c8aa77]"
                >
                  {categories.map((category) => (
                    <option key={category} value={category}>
                      {category}
                    </option>
                  ))}
                </select>

                <label className="mt-4 block text-sm text-[#e4c995]">
                  Описание покупки
                </label>

                <input
                  required
                  maxLength={300}
                  value={expenseDescription}
                  onChange={(e) => setExpenseDescription(e.target.value)}
                  placeholder="Например, продукты для стола"
                  className="mt-2 w-full rounded-xl border border-[#c8aa77]/25 bg-[#10090d]/70 px-4 py-3 text-white outline-none placeholder:text-white/25 focus:border-[#c8aa77]"
                />

                <button
                  type="submit"
                  disabled={saving !== null || !expenseAmount || !expenseDescription.trim()}
                  className="mt-6 w-full rounded-xl bg-[#b99a68] px-5 py-3 font-medium text-[#1b1015] transition hover:bg-[#d3b77f] disabled:opacity-50"
                >
                  {saving === "expense" ? "Сохраняем..." : "Добавить расход"}
                </button>
              </form>
            </div>

            <div className="mt-12 grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section>
                <h2 className="mb-5 text-2xl text-[#e4c995]">
                  История взносов
                </h2>

                {!data?.contributions.length ? (
                  <div className="rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/70 p-6 text-center text-sm text-white/40">
                    Пока взносов нет.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {data.contributions.map((item) => (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-emerald-400/15 bg-[#24151d]/85 p-4 backdrop-blur-md"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-medium text-white">
                            {item.participants?.nickname || "Участник"}
                          </p>
                          <p className="font-semibold text-emerald-300">
                            +{formatMoney(Number(item.amount))}
                          </p>
                        </div>

                        {item.description && (
                          <p className="mt-2 text-sm text-white/55">
                            {item.description}
                          </p>
                        )}

                        <p className="mt-3 text-xs text-white/30">
                          {formatDate(item.created_at)}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>

              <section>
                <h2 className="mb-5 text-2xl text-[#e4c995]">
                  История расходов
                </h2>

                {!data?.expenses.length ? (
                  <div className="rounded-2xl border border-[#c8aa77]/20 bg-[#24151d]/70 p-6 text-center text-sm text-white/40">
                    Пока расходов нет.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {data.expenses.map((item) => (
                      <article
                        key={item.id}
                        className="rounded-2xl border border-red-400/15 bg-[#24151d]/85 p-4 backdrop-blur-md"
                      >
                        <div className="flex items-center justify-between gap-3">
                          <p className="font-medium text-white">
                            {item.description}
                          </p>
                          <p className="font-semibold text-red-300">
                            −{formatMoney(Number(item.amount))}
                          </p>
                        </div>

                        <p className="mt-2 text-xs text-[#c8aa77]">
                          {item.category}
                        </p>

                        <p className="mt-2 text-xs text-white/45">
                          Добавил: {item.participants?.nickname || "Участник"}
                        </p>

                        {item.receipt_url && (
                          <a
                            href={item.receipt_url}
                            target="_blank"
                            rel="noreferrer"
                            className="mt-2 inline-block text-xs text-[#e4c995] underline"
                          >
                            Посмотреть чек
                          </a>
                        )}

                        <p className="mt-3 text-xs text-white/30">
                          {formatDate(item.created_at)}
                        </p>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </>
        )}

        <p className="mt-14 text-center text-xs tracking-widest text-white/30">
          NEW YEAR PARTY · 2027
        </p>
      </div>
    </main>
  );
}
