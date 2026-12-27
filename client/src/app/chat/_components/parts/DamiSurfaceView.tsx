"use client";

import { DatePart } from "@/components/DatePart";
import { Button } from "@/components/ui/button";
import { placeCardPlaces } from "@/lib/dami/surfaceRules";
import { cn } from "@/lib/utils";
import type { Content } from "@/types/content";
import type {
  DamiCompanion,
  DamiPart,
  DamiSnapshot,
  DamiSurface,
  TripDate,
} from "@/types/dami";

import { AskPart } from "./AskPart";
import { CompanionPart } from "./CompanionPart";
import { ComparePart } from "./ComparePart";
import { PlaceList } from "./PlaceList";
import { PlanPreviewPart } from "./PlanPreviewPart";

const PART_STAGGER_MS = 60;
const TRIP_PARTS = new Set<DamiPart["kind"]>(["DatePicker", "CompanionPicker"]);

interface DamiSurfaceViewProps {
  surface: DamiSurface;
  // 뒤에 사용자 말이 없는 마지막 답인지
  active: boolean;
  pending: boolean;
  // 다시 연 대화. 여행 조건은 보기만 하고, 담기와 묻기는 된다.
  isReopened: boolean;
  // 이 화면이 열린 뒤 도착한 답만 부품을 차례로 띄운다
  animate: boolean;
  snapshot: DamiSnapshot;
  basketIds: Set<string>;
  numbers: Map<string, number>;
  showPlanButton: boolean;
  today: string;
  onDate(t: TripDate): void;
  onCompanion(c: DamiCompanion): void;
  onToggle(c: Content): void;
  onAddAll(c: Content[]): void;
  onAsk(text: string): void;
  onPlan(): void;
}

export function DamiSurfaceView(props: DamiSurfaceViewProps) {
  const { surface, active, pending, isReopened, animate, snapshot } = props;
  const disabled = !active || pending;
  const isTripLocked = disabled || isReopened;
  const isBasketLocked = pending || (!active && !isReopened);
  const isDimmed = !active && !isReopened;
  const firstAskId = surface.parts.find((part) => part.kind === "AskDami")?.id;

  const renderPart = (part: DamiPart) => {
    switch (part.kind) {
      case "PlaceCard": {
        const places = placeCardPlaces(surface, part);
        if (places.length === 0) return null;
        return (
          <PlaceList
            places={places}
            numbers={props.numbers}
            basketIds={props.basketIds}
            disabled={isBasketLocked}
            showPlanButton={props.showPlanButton && !isReopened}
            onToggle={props.onToggle}
            onAddAll={props.onAddAll}
            onPlan={props.onPlan}
          />
        );
      }
      case "DatePicker":
        return (
          <DatePart
            tripDate={snapshot.trip.tripDate}
            today={props.today}
            disabled={isTripLocked}
            onDate={props.onDate}
          />
        );
      case "CompanionPicker":
        return (
          <CompanionPart
            value={snapshot.trip.companion}
            options={part.options}
            disabled={isTripLocked}
            onCompanion={props.onCompanion}
          />
        );
      case "PlaceCompare":
        return (
          <ComparePart
            surface={surface}
            part={part}
            numbers={props.numbers}
            basketIds={props.basketIds}
            disabled={isBasketLocked}
            onToggle={props.onToggle}
          />
        );
      case "PlanPreview":
        return <PlanPreviewPart snapshot={snapshot} />;
      case "AskDami":
        return (
          <AskPart
            question={part.question}
            showHeading={part.id === firstAskId}
            disabled={disabled}
            onAsk={() => props.onAsk(part.userMessage)}
          />
        );
      case "PrimaryButton":
        if (isReopened) return null;
        return (
          <Button
            type="button"
            size="lg"
            disabled={disabled}
            className="w-full rounded-lg disabled:opacity-100"
            onClick={props.onPlan}
          >
            이 일정으로 만들기
          </Button>
        );
    }
  };

  return (
    // 흐림은 등장 효과가 붙은 칸이 아니라 바깥에 준다. 겹치면 애니메이션이 투명도를 덮는다.
    <div className={cn("flex flex-col gap-3", isDimmed && "opacity-60")}>
      {surface.parts.map((part, index) => (
        <div
          key={part.id}
          className={cn(
            "empty:hidden",
            isReopened && TRIP_PARTS.has(part.kind) && "opacity-60",
            part.kind === "AskDami" && part.id !== firstAskId && "-mt-1.5",
            animate &&
              "fade-in slide-in-from-bottom-2 animate-in fill-mode-backwards duration-300 motion-reduce:animate-none",
          )}
          style={
            animate
              ? { animationDelay: `${index * PART_STAGGER_MS}ms` }
              : undefined
          }
        >
          {renderPart(part)}
        </div>
      ))}
    </div>
  );
}
