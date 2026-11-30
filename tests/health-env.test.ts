// WS11: /api/health показує середовище (appEnv) і базу (supabaseRef), щоб staging на чужій базі було видно ззовні.
import { describe, expect, it } from "vitest";
import { appEnvFrom, supabaseRefFromUrl } from "@/lib/health";

describe("supabaseRefFromUrl (/api/health)", () => {
  it("бере ref з адреси проєкту Supabase", () => {
    expect(supabaseRefFromUrl("https://abcdefghijklmnopqrst.supabase.co")).toBe("abcdefghijklmnopqrst");
    expect(supabaseRefFromUrl("https://abcdefghijklmnopqrst.supabase.co/")).toBe("abcdefghijklmnopqrst");
  });

  it("показує й хибний ref з одним зміненим символом: так у health видно, що адреса бази не та", () => {
    expect(supabaseRefFromUrl("https://abcdefghijklmnopqrsx.supabase.co")).toBe("abcdefghijklmnopqrsx");
  });

  it("повертає null без адреси, для не-Supabase хоста й для зіпсованого рядка", () => {
    expect(supabaseRefFromUrl(undefined)).toBeNull();
    expect(supabaseRefFromUrl("")).toBeNull();
    expect(supabaseRefFromUrl("http://127.0.0.1:54321")).toBeNull();
    expect(supabaseRefFromUrl("not a url")).toBeNull();
  });
});

describe("appEnvFrom (/api/health)", () => {
  it("повертає значення APP_ENV або null, коли змінної немає", () => {
    expect(appEnvFrom("staging")).toBe("staging");
    expect(appEnvFrom(" staging ")).toBe("staging");
    expect(appEnvFrom(undefined)).toBeNull();
    expect(appEnvFrom("")).toBeNull();
  });
});
