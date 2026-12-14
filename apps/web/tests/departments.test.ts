import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
vi.mock("@/lib/categories", () => ({ getAllCategoryNodes: async () => [] }));
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));

import { DEPARTMENTS, departmentCountLabel, sortDepartments, type DepartmentKey } from "@/lib/departments";

// The 36 top-level category stable keys in the database on 2026-12-14.
const ROOTS = (
  "antiques-art audio-tv-photo cars car-parts car-misc books caravans-camping cd-dvd computers-software contacts-messages " +
  "services-trades animals-supplies diy-renovation bikes-mopeds hobbies-leisure home-interior houses-rooms children-babies " +
  "womens-clothing mens-clothing motorcycles music-instruments stamps-coins jewelry-bags-beauty consoles-games sports-fitness " +
  "telecom tickets garden-patio jobs holidays collectibles watersports-boats whitegoods-appliances business-goods miscellaneous"
).split(" ");

describe("DEPARTMENTS", () => {
  it("puts every top-level category in exactly one department", () => {
    const used = DEPARTMENTS.flatMap((d) => [...d.roots]);
    expect(new Set(used).size).toBe(used.length);
    expect([...used].sort()).toEqual([...ROOTS].sort());
    expect(DEPARTMENTS).toHaveLength(16);
  });
});

describe("sortDepartments", () => {
  const list = DEPARTMENTS.map((d) => ({ key: d.key as DepartmentKey, count: 0 }));
  it("moves phones and property up for visitors in Africa", () => {
    expect(sortDepartments(list, "CM").slice(0, 3).map((d) => d.key)).toEqual(["vehicles", "phones", "property"]);
    expect(sortDepartments(list, "NL").slice(0, 3).map((d) => d.key)).toEqual(["vehicles", "property", "phones"]);
    expect(sortDepartments(list, null)[0].key).toBe("vehicles");
  });
  it("lets real volume take over once departments are big", () => {
    const withVolume = list.map((d) => (d.key === "jobs" ? { ...d, count: 500 } : d));
    expect(sortDepartments(withVolume, "NL")[0].key).toBe("jobs");
  });
});

describe("departmentCountLabel", () => {
  it("hides small counts so the site doesn't look empty", () => {
    expect(departmentCountLabel(3, (n) => `${n} ads`)).toBeNull();
    expect(departmentCountLabel(12, (n) => `${n} ads`)).toBe("12 ads");
  });
});
