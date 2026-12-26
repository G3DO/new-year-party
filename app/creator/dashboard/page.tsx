
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createHmac, timingSafeEqual } from "crypto";
import ParticipantsManager from "./participants-manager";
import InvitationsManager from "./invitations-manager";
import JoinRequestsManager from "./join-requests-manager";

// Панель использует динамические данные авторизации.
export const instant = false;

export default async function CreatorDashboard() {
  const secret = process.env.CREATOR_ACCESS_CODE;
  const cookieStore = await cookies();
  const session = cookieStore.get("creator_session")?.value;

  let authorized = false;

  if (secret && session) {
    const parts = session.split(":");

    if (parts.length === 3 && parts[0] === "creator") {
      const expires = Number(parts[1]);
      const payload = `creator:${parts[1]}`;

      const expected = createHmac("sha256", secret)
        .update(payload)
        .digest("hex");

      const actualBuffer = Buffer.from(parts[2], "hex");
      const expectedBuffer = Buffer.from(expected, "hex");

      authorized =
        Number.isSafeInteger(expires) &&
        expires > Math.floor(Date.now() / 1000) &&
        actualBuffer.length === expectedBuffer.length &&
        timingSafeEqual(actualBuffer, expectedBuffer);
    }
  }

  if (!authorized) {
    redirect("/creator");
  }

  return (
    <main className="min-h-screen bg-[#10090d] px-6 py-10 text-white">
      <div className="mx-auto max-w-6xl">
        <p className="mb-3 text-sm tracking-[0.3em] text-[#c8aa77]">
          PRIVATE PARTY · 2027
        </p>

        <h1 className="mb-3 text-4xl font-semibold">
          Панель организатора
        </h1>

        <p className="mb-10 text-white/55">
          Добро пожаловать, Кирилл!
        </p>

        <div className="rounded-2xl border border-[#c8aa77]/30 bg-[#24151d]/70 p-6">
          <h2 className="mb-2 text-xl font-medium">
            Управление вечеринкой
          </h2>
          <p className="text-sm text-white/55">
            Здесь будут инструменты управления участниками,
            приглашениями и модулями NEW YEAR PARTY.
          </p>
        </div>

        <ParticipantsManager />

        <InvitationsManager />

        <JoinRequestsManager />
      </div>
    </main>
  );
}
