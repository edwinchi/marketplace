"use client";

import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

// The homepage's tabs above the listings grid (Most viewed / Featured, owner 2026-12-20). The
// grids themselves are rendered on the server and passed in.
export function HomeTabs({ tabs }: { tabs: { value: string; label: string; content: ReactNode }[] }) {
  if (!tabs.length) return null;
  return (
    <Tabs defaultValue={tabs[0].value} className="mb-12 rounded-2xl border bg-card p-4 shadow-sm sm:p-6" data-testid="home-tabs">
      <TabsList className="grid gap-0" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
        {tabs.map((tab) => (
          <TabsTrigger key={tab.value} value={tab.value} className="pb-3 text-base">
            {tab.label}
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.value} value={tab.value} className="pt-5" data-testid={`tab-${tab.value}`}>
          {tab.content}
        </TabsContent>
      ))}
    </Tabs>
  );
}
