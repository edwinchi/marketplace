import { niceMax } from "@/lib/performance";

// Single-series bar chart in plain HTML: one hue (brand green, passes the 3:1 contrast check on
// white), thin bars with rounded tops anchored to the baseline, recessive gridlines, and a
// value readout on hover and on keyboard focus (each bar is focusable). The values are also in
// the table view the page renders below it.
export function BarChart({ labels, values, valueLabel }: { labels: string[]; values: number[]; valueLabel: (v: number) => string }) {
  const max = niceMax(Math.max(0, ...values));
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(max * f * 100) / 100);
  const dense = labels.length > 12;

  return (
    <div className="flex gap-2 pt-3" role="group">
      <div aria-hidden className="relative h-56 w-8 shrink-0 text-end text-[11px] text-muted-foreground tabular-nums">
        {ticks.map((v) => (
          <span key={v} className="absolute end-0 -translate-y-1/2" style={{ bottom: `${(v / max) * 100}%` }}>
            {v}
          </span>
        ))}
      </div>
      <div className="min-w-0 flex-1">
        <div className="relative h-56">
          {ticks.map((v) => (
            <div key={v} aria-hidden className={`absolute inset-x-0 border-t ${v === 0 ? "border-foreground/30" : "border-dashed border-foreground/10"}`} style={{ bottom: `${(v / max) * 100}%` }} />
          ))}
          <ol className="absolute inset-0 flex items-end gap-0.5 sm:gap-1">
            {values.map((v, i) => (
              <li
                key={labels[i]}
                tabIndex={0}
                aria-label={`${labels[i]}: ${valueLabel(v)}`}
                className="group relative flex h-full flex-1 cursor-default items-end justify-center rounded-md outline-none hover:bg-[#008848]/5 focus-visible:bg-[#008848]/10 focus-visible:ring-2 focus-visible:ring-[#008848]/50"
              >
                <span
                  className="block w-full max-w-7 rounded-t-[4px] bg-[#008848] transition-[height,filter] duration-500 group-hover:brightness-110"
                  style={{ height: v > 0 ? `max(${(v / max) * 100}%, 3px)` : "0px" }}
                />
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-lg bg-[#082040] px-2.5 py-1.5 text-center whitespace-nowrap text-white shadow-lg group-hover:block group-focus-visible:block">
                  <span className="block text-sm font-semibold tabular-nums">{valueLabel(v)}</span>
                  <span className="block text-[11px] text-white/70">{labels[i]}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
        <ol aria-hidden className="mt-1.5 flex gap-0.5 sm:gap-1">
          {labels.map((l, i) => (
            <li key={l} className={`flex-1 truncate text-center text-[10px] text-muted-foreground sm:text-[11px] ${dense && i % 2 === 1 ? "max-sm:invisible" : ""}`}>
              {l}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
