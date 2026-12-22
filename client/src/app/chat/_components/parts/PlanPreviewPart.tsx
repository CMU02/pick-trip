import { tripRegionOf } from "@/lib/dami/snapshot";
import { formatTripRange } from "@/lib/dami/surfaceRules";
import type { DamiSnapshot } from "@/types/dami";
import { TRAVEL_MODE_LABELS } from "@/types/itinerary";
import { COMPANION_CONDITION_LABELS } from "@/types/travel-condition";

const UNDECIDED = "아직 안 정함";

// 일정 시각은 생성해야 나오므로, 정해진 조건과 담은 장소만 보여 준다.
export function PlanPreviewPart({ snapshot }: { snapshot: DamiSnapshot }) {
  const { trip, basket } = snapshot;
  const region = tripRegionOf(snapshot);
  const rows = [
    ["날짜", trip.tripDate && formatTripRange(trip.tripDate)],
    ["동행", trip.companion && COMPANION_CONDITION_LABELS[trip.companion]],
    [
      "이동",
      trip.travelModes.map((mode) => TRAVEL_MODE_LABELS[mode]).join("·"),
    ],
    [
      "장소",
      basket
        .filter((item) => item.content.region === region)
        .map((item) => item.content.name)
        .join(", "),
    ],
  ] as const;

  return (
    <div className="flex flex-col gap-2">
      <dl className="grid grid-cols-[56px_1fr] gap-y-2 rounded-[10px] bg-muted p-3.5 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium">{value || UNDECIDED}</dd>
          </div>
        ))}
      </dl>
      <p className="text-center text-[13px] text-muted-foreground">
        정확한 시간은 일정을 만들면 나와요
      </p>
    </div>
  );
}
