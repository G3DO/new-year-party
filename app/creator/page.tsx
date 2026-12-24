
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function CreatorLoginPage() {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("/api/creator/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ code }),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "Неверный код");
        return;
      }

      // Убираем сохранённую сессию обычного участника.
      sessionStorage.removeItem("guest_session_token");

      // Открываем основную комнату как Creator.
      router.replace("/room");
    } catch {
      setError("Не удалось подключиться к серверу");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen flex items-center justify-center bg-[#10090d] px-5 text-white">
      <form
        onSubmit={handleLogin}
        className="w-full max-w-md rounded-2xl border border-[#b99a65]/40 bg-[#24151d]/80 p-8 shadow-2xl"
      >
        <p className="mb-3 text-center text-xs tracking-[0.3em] text-[#c8aa77]">
          PRIVATE PARTY · 2027
        </p>

        <h1 className="mb-2 text-center text-3xl font-semibold">
          Панель организатора
        </h1>

        <p className="mb-8 text-center text-sm text-white/55">
          Введи секретный код для входа
        </p>

        <input
          type="password"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Секретный код"
          autoComplete="current-password"
          required
          className="mb-4 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-4 outline-none transition focus:border-[#c8aa77]"
        />

        {error && (
          <p className="mb-4 text-sm text-red-400">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full rounded-xl bg-[#c8aa77] px-4 py-4 font-semibold text-[#1b1115] transition hover:bg-[#dfc18d] disabled:opacity-50"
        >
          {loading ? "ВХОД..." : "ВОЙТИ"}
        </button>
      </form>
    </main>
  );
}
