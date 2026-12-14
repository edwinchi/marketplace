import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/categories", () => ({ getAllCategoryNodes: async () => [] }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("next-intl/server", () => ({ getLocale: async () => "en" }));

import { DEPARTMENTS, departmentCountLabel, iconSrc } from "@/lib/departments";

const messages = JSON.parse(fs.readFileSync(path.join(__dirname, "../messages/en.json"), "utf8")) as { Departments: Record<string, string> };

describe("DEPARTMENTS", () => {
  it("has the 17 reference departments plus Tickets & Events and Other, each named", () => {
    expect(DEPARTMENTS).toHaveLength(19);
    for (const d of DEPARTMENTS) expect(messages.Departments[d.key], d.key).toBeTruthy();
  });
  it("lists no subcategory twice within a department", () => {
    for (const d of DEPARTMENTS) {
      const keys = d.links.map((l) => l.key);
      expect(new Set(keys).size, d.key).toBe(keys.length);
    }
  });
  it("has an icon file for every department and subcategory", () => {
    const icons = new Set(DEPARTMENTS.flatMap((d) => [d.icon, ...d.links.map((l) => l.icon)]));
    for (const icon of icons) expect(fs.existsSync(path.join(__dirname, "../public", iconSrc(icon))), icon).toBe(true);
  });
});

describe("departmentCountLabel", () => {
  it("hides small counts so the site doesn't look empty", () => {
    expect(departmentCountLabel(3, (n) => `${n} ads`)).toBeNull();
    expect(departmentCountLabel(12, (n) => `${n} ads`)).toBe("12 ads");
  });
});

describe("department labels", () => {
  it("are translated into every language", async () => {
    const { DEPARTMENT_LABELS } = await import("@/lib/department-labels");
    const labels = new Set(
      DEPARTMENTS.flatMap((d) => d.links.flatMap((l) => [l.label, ...("subs" in l ? l.subs.map((x) => x.label) : [])])),
    );
    for (const label of labels) expect(DEPARTMENT_LABELS[label], label).toHaveLength(4);
  });
});
