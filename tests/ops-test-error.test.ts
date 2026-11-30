import { describe, expect, it } from "vitest";
import { canTriggerTestError, OpsTestError } from "@/lib/ops";

// Тестову помилку сервера можна викликати лише на staging і лише адміністратору (технічна перевірка, без AC).
describe("canTriggerTestError", () => {
  it("лише staging і лише admin", () => {
    expect(canTriggerTestError("staging", "admin")).toBe(true);
    expect(canTriggerTestError(" staging ", "admin")).toBe(true);
  });

  it("прод, preview без APP_ENV і локально — ні, навіть для admin", () => {
    expect(canTriggerTestError(undefined, "admin")).toBe(false);
    expect(canTriggerTestError("", "admin")).toBe(false);
    expect(canTriggerTestError("production", "admin")).toBe(false);
  });

  it("на staging — ні для інших ролей і без входу", () => {
    for (const role of ["scheduler", "therapist", null, undefined]) expect(canTriggerTestError("staging", role)).toBe(false);
  });

  it("назва помилки без тексту користувача", () => {
    const error = new OpsTestError();
    expect(error.name).toBe("OpsTestError");
    expect(error.message).toBe("ops test error");
  });
});
