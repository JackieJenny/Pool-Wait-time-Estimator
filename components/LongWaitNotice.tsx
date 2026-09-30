import type { WaitReason } from "@/lib/timeline";

const REASON_LABELS: Record<WaitReason, string> = {
  weekend: "Weekend",
  "school-holiday": "School holidays",
  "public-holiday": "Public holiday",
  "teacher-only": "Teacher-only day",
  hot: "Hot weather forecast",
  rain: "Rain forecast",
};

interface LongWaitNoticeProps {
  /** Empty when the day has no long wait; the notice is then not shown. */
  reasons: WaitReason[];
  /** "Today", "Tomorrow" or "Sat 3 Oct". */
  dayLabel: string;
}

/** Yellow notice explaining why the selected day has long waits. */
export function LongWaitNotice({ reasons, dayLabel }: LongWaitNoticeProps) {
  if (reasons.length === 0) return null;

  const when = dayLabel === "Today" || dayLabel === "Tomorrow" ? dayLabel.toLowerCase() : `on ${dayLabel}`;

  return (
    <div role="note" className="flex gap-3 rounded-xl border border-notice-line bg-notice px-3 py-2.5 text-notice-ink">
      <svg aria-hidden="true" viewBox="0 0 20 20" className="mt-0.5 h-5 w-5 shrink-0 fill-current">
        <path d="M10 1.8 19 17.5H1L10 1.8Zm-1 5.7v5h2v-5H9Zm0 6.5v2h2v-2H9Z" />
      </svg>
      <div className="text-sm">
        <p className="font-semibold">Long waits expected {when}</p>
        <p className="mt-0.5">Why: {reasons.map((reason) => REASON_LABELS[reason]).join(" · ")}</p>
      </div>
    </div>
  );
}
