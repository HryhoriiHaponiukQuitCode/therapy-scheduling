import { canTriggerTestError, OpsTestError } from "@/lib/ops";
import { getCurrentUser } from "@/lib/roles";
import { createClient } from "@/lib/supabase/server";

// Навмисна помилка сервера для перевірки трекера помилок (src/instrumentation.ts → Telegram). Лише staging і лише
// адміністратор (canTriggerTestError); інакше 404, наче маршруту немає.
export const dynamic = "force-dynamic";

export async function GET() {
  const appEnv = process.env.APP_ENV;
  if (appEnv?.trim() !== "staging") return new Response("Not found", { status: 404 });
  const user = await getCurrentUser(await createClient());
  if (!canTriggerTestError(appEnv, user?.role)) return new Response("Not found", { status: 404 });
  throw new OpsTestError();
}
