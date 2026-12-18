import { describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ unstable_cache: (fn: unknown) => fn }));
vi.mock("@/lib/supabase/service", () => ({ createServiceClient: () => ({}) }));
import { NEW_THIS_WEEK_MIN, SECOND_LIFE_MIN, pulseToShow } from "@/lib/site-pulse";

describe("site pulse", () => {
  it("hides counts too small to help", () => {
    expect(pulseToShow({ newThisWeek: 2, secondLife: 0 })).toEqual({ newThisWeek: null, secondLife: null });
  });
  it("shows real counts once they are big enough", () => {
    expect(pulseToShow({ newThisWeek: NEW_THIS_WEEK_MIN, secondLife: SECOND_LIFE_MIN + 5 })).toEqual({ newThisWeek: NEW_THIS_WEEK_MIN, secondLife: SECOND_LIFE_MIN + 5 });
  });
});
