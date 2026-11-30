// Тестова помилка сервера (WS11 B): перевірка, що onRequestError (src/instrumentation.ts) надсилає повідомлення в
// Telegram. Маршрут /api/ops/test-error працює лише на staging (APP_ENV=staging) і лише для адміністратора; деінде —
// 404, тож у проді його немає навіть для адміністратора.
export function canTriggerTestError(appEnv: string | undefined, role: string | null | undefined): boolean {
  return appEnv?.trim() === "staging" && role === "admin";
}

export class OpsTestError extends Error {
  constructor() {
    super("ops test error");
    this.name = "OpsTestError";
  }
}
