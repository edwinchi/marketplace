"use client";

import { useCallback, useMemo } from "react";

// Country names in the visitor's language (Intl.DisplayNames, built into every browser), with the
// list's own English name as the fallback for an engine without it.
export function useRegionName(locale: string) {
  const names = useMemo(() => {
    try {
      return new Intl.DisplayNames([locale], { type: "region" });
    } catch {
      return null;
    }
  }, [locale]);
  return useCallback(
    (code: string, fallback: string) => {
      try {
        return names?.of(code) ?? fallback;
      } catch {
        return fallback;
      }
    },
    [names],
  );
}
