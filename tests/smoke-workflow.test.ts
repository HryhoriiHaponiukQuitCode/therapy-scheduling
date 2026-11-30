import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Дія з postmortem дрілу #77 (технічна перевірка, без AC): Redeploy гілки staging на старішому коміті ставив статус
// Vercel = success на коміт, який main уже МІСТИТЬ, і job prod слав хибний алерт про прод. Job prod на подію status
// має запускатися лише для поточного HEAD main.

const workflow = readFileSync(new URL("../.github/workflows/smoke.yml", import.meta.url), "utf8");

/** Текст умови `if:` job з такою назвою (блок `>-` до першого рядка з меншим відступом). */
function jobCondition(job: string): string {
  const lines = workflow.split("\n");
  const start = lines.findIndex((line) => line === `  ${job}:`);
  expect(start, `job ${job} у smoke.yml`).toBeGreaterThanOrEqual(0);
  const ifLine = lines.findIndex((line, index) => index > start && line.startsWith("    if: >-"));
  expect(ifLine, `умова if: >- job ${job}`).toBeGreaterThan(start);
  const body: string[] = [];
  for (const line of lines.slice(ifLine + 1)) {
    if (!line.startsWith("      ")) break;
    body.push(line.trim());
  }
  return body.join(" ").replace(/\s+/g, " ");
}

/** Гілка умови для події status (від `github.event_name == 'status'` до закриття її дужок). */
function statusClause(condition: string): string {
  const start = condition.indexOf("(github.event_name == 'status'");
  expect(start, "гілка умови для події status").toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let index = start; index < condition.length; index += 1) {
    if (condition[index] === "(") depth += 1;
    if (condition[index] === ")") depth -= 1;
    if (depth === 0) return condition.slice(start, index + 1);
  }
  throw new Error("незакрита дужка в умові status");
}

describe("smoke.yml: job prod на подію status", () => {
  const clause = statusClause(jobCondition("prod"));

  it("запускається лише для коміту, що є HEAD main (не для старішого коміту з staging чи preview)", () => {
    expect(clause).toContain("github.event.sha == github.sha");
  });

  it("лишає попередні умови: статус Vercel, success, коміт у main", () => {
    expect(clause).toContain("github.event.context == 'Vercel'");
    expect(clause).toContain("github.event.state == 'success'");
    expect(clause).toContain("contains(github.event.branches.*.name, github.event.repository.default_branch)");
  });

  it("умову HEAD поєднано через && (а не || чи поза дужками)", () => {
    expect(clause).toMatch(/&&\s*github\.event\.sha == github\.sha\s*\)$/);
    expect(clause).not.toMatch(/\|\|/);
  });
});
