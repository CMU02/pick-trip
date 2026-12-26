import { Button } from "@/components/ui/button";
import { withRo } from "@/lib/dami/conditions";
import { jongseongOf } from "@/lib/dami/surfaceRules";
import { REGION_LABELS, type Region } from "@/types/region";

interface ReopenedNoteProps {
  tripRegion: Region;
  talkRegion: Region;
  isDisabled: boolean;
  onSwitch: () => void;
}

const withIeyo = (word: string) =>
  jongseongOf(word) === 0 ? `${word}예요` : `${word}이에요`;

/** 다시 연 대화가 지금 여행과 다른 지역의 이야기일 때의 안내. */
export function ReopenedNote({
  tripRegion,
  talkRegion,
  isDisabled,
  onSwitch,
}: ReopenedNoteProps) {
  const trip = REGION_LABELS[tripRegion];
  const talk = REGION_LABELS[talkRegion];
  return (
    <div
      role="note"
      className="mx-5 mt-3 flex flex-none items-center gap-3 rounded-[10px] bg-muted py-2 pr-2 pl-3.5"
    >
      <p className="min-w-0 flex-1 text-[13px] leading-[19px]">
        지금 여행은 {withIeyo(trip)}. 이 대화는 {talk} 이야기예요. 이어서 물으면{" "}
        {trip} 여행으로 답해요.
      </p>
      <Button
        variant="outline"
        className="rounded-lg"
        disabled={isDisabled}
        onClick={onSwitch}
      >
        {withRo(talk)} 바꾸기
      </Button>
    </div>
  );
}
