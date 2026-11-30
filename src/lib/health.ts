// D0: чи відповіла база на запит /api/health. Чиста функція — щоб перевірити всі гілки тестом без мережі.
// Запит — публічним ключем до таблиці без доступу для anon: «немає прав» (42501) теж означає, що Postgres живий.

/** Код SQLSTATE Postgres, напр. 42501 «permission denied»: запит дійшов до бази. */
const SQLSTATE = /^[0-9A-Z]{5}$/;
/** PostgREST не може під'єднатися до бази. */
const PGRST_DB_DOWN = /^PGRST00[0-3]$/;
/** Supabase відповідає 540, коли безкоштовний проєкт призупинено (Dashboard → Resume project). */
const SUPABASE_PAUSED = 540;

export type DbProbe = { status: number; error: { code?: string; message?: string } | null };
export type DbHealth = { db: "ok" | "down"; reason: string };

export function classifyDbProbe({ status, error }: DbProbe): DbHealth {
  if (status === SUPABASE_PAUSED) return { db: "down", reason: "paused" };
  const code = error?.code ?? "";
  // 0 — мережа, 5xx — збій PostgREST чи Postgres (напр. 08006 «обрив з'єднання»): база недоступна навіть із SQLSTATE.
  if (status === 0 || status >= 500) return { db: "down", reason: `status-${status}${code ? `-${code}` : ""}` };
  if (!error || SQLSTATE.test(code) || (code.startsWith("PGRST") && !PGRST_DB_DOWN.test(code))) {
    return { db: "ok", reason: "" };
  }
  if (/api key/i.test(error.message ?? "")) return { db: "down", reason: "invalid-api-key" };
  // PGRST000–003 та інші помилки без SQLSTATE (4xx): PostgREST не дістав до бази.
  return { db: "down", reason: `status-${status}${code ? `-${code}` : ""}` };
}

/** Ref проєкту Supabase — перша частина хоста `<ref>.supabase.co`. Не секрет: та сама адреса є в браузері. */
const SUPABASE_HOST = /^([a-z0-9]+)\.supabase\.(co|in)$/;

/**
 * WS11: у яку базу ходить цей деплой. Ref береться лише з NEXT_PUBLIC_SUPABASE_URL, тож хибна адреса бази
 * (не той проєкт чи один змінений символ) видна в /api/health і в журналі smoke. Не адреса Supabase — null.
 */
export function supabaseRefFromUrl(url: string | undefined): string | null {
  if (!url) return null;
  try {
    return SUPABASE_HOST.exec(new URL(url).hostname)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** WS11: середовище застосунку зі змінної APP_ENV (на гілці staging VERCEL_ENV теж preview). Немає — null. */
export function appEnvFrom(value: string | undefined): string | null {
  const env = value?.trim();
  return env ? env : null;
}
