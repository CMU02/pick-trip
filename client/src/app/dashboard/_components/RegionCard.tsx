import { MapsIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import Image from "next/image";
import Link from "next/link";

import { ContentImage } from "@/components/ContentImage";
import {
  CARD_CLASS,
  CARD_HEAD_CLASS,
  FOCUS_CLASS,
  SMALL_BUTTON_CLASS,
} from "@/components/surfaceStyles";
import { COVER_REGIONS, type CoverRegion } from "@/lib/coverRegions";
import { cn } from "@/lib/utils";
import {
  MAP_CENTER,
  MAP_IMAGE,
  MAP_SCALE,
  REGION_PLACES,
  type RegionPlace,
  toStage,
} from "../_lib/regionMap";
import styles from "./home.module.css";

const LABEL_HEIGHT = 58;

interface PlacedRegion {
  region: CoverRegion;
  place: RegionPlace;
}

// 위에서 아래로 읽히게 놓는다. 위치가 없는 지역이 하나라도 있으면 null이다.
function placeRegions(
  regions: CoverRegion[],
  places: Partial<Record<string, RegionPlace>>,
): PlacedRegion[] | null {
  const placed = regions.flatMap((region) => {
    const place = places[region.id];
    return place ? [{ region, place }] : [];
  });
  return placed.length === regions.length
    ? placed.sort((a, b) => a.place.labelY - b.place.labelY)
    : null;
}

function RegionPhoto({ region }: { region: CoverRegion }) {
  return (
    <span className="relative size-10 flex-none overflow-hidden rounded-md bg-muted">
      <ContentImage src={region.imageUrl} alt="" size="sm" sizes="40px" />
    </span>
  );
}

function RegionMap({ placed }: { placed: PlacedRegion[] }) {
  return (
    <div
      className={cn(
        styles.stage,
        "relative min-h-0 flex-1 overflow-hidden bg-[#d4d4d4]",
      )}
    >
      <div className={styles.anchor}>
        <Image
          src={MAP_IMAGE.src}
          alt=""
          width={MAP_IMAGE.width}
          height={MAP_IMAGE.height}
          className="absolute max-w-none"
          style={{
            left: -MAP_CENTER.x * MAP_SCALE,
            top: -MAP_CENTER.y * MAP_SCALE,
          }}
        />
        <svg
          width="2"
          height="2"
          aria-hidden="true"
          className="absolute overflow-visible"
        >
          <g
            transform={`scale(${MAP_SCALE}) translate(${-MAP_CENTER.x} ${-MAP_CENTER.y})`}
            fill="#0a0a0a"
            fillOpacity="0.14"
            stroke="#0a0a0a"
          >
            {placed.map(({ region, place }) => (
              <path
                key={region.id}
                d={place.outline}
                vectorEffect="non-scaling-stroke"
              />
            ))}
          </g>
          {placed.map(({ region, place }, i) => {
            const { x, y } = toStage(place.point);
            return (
              <g key={region.id}>
                <path
                  d={`M0 ${place.labelY}H${place.elbowX}L${x} ${y}`}
                  fill="none"
                  stroke="#0a0a0a"
                  strokeWidth="1.25"
                />
                <circle
                  cx={x}
                  cy={y}
                  r="4"
                  stroke="#ffffff"
                  strokeWidth="1.5"
                  className={cn(styles.point, "fill-primary")}
                  style={{ animationDelay: `${300 + i * 90}ms` }}
                />
              </g>
            );
          })}
        </svg>
      </div>
      <ul>
        {placed.map(({ region, place }) => (
          <li key={region.id}>
            <Link
              href={`/explore?region=${region.id}`}
              className={cn(
                styles.label,
                FOCUS_CLASS,
                "flex items-center gap-3 rounded-lg border border-border bg-white px-2.5 shadow-md transition-colors hover:bg-accent @min-[320px]:w-[220px]",
              )}
              style={{
                top: `calc(50% + ${place.labelY - LABEL_HEIGHT / 2}px)`,
                height: LABEL_HEIGHT,
              }}
            >
              <RegionPhoto region={region} />
              <span className="min-w-0">
                <span className="block text-sm leading-5 font-medium">
                  {region.name}
                </span>
                {/* 아주 좁은 화면에서는 이름만 둬야 지도 위 지역을 가리지 않는다. */}
                <span className="hidden truncate text-xs leading-[18px] text-muted-foreground @min-[320px]:block">
                  {region.highlights.join(" · ")}
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <p className="absolute bottom-1.5 left-2 max-w-[90px] text-[11px] leading-[14px] text-[#404040] [text-shadow:0_0_3px_#fff,0_0_3px_#fff] @min-[320px]:max-w-[170px] @sm:max-w-none">
        지도 데이터{" "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
          className={cn(FOCUS_CLASS, "underline underline-offset-2")}
        >
          © OpenStreetMap contributors
        </a>
      </p>
    </div>
  );
}

function RegionList({ regions }: { regions: CoverRegion[] }) {
  return (
    <ul className="min-h-0 flex-1 divide-y divide-border overflow-y-auto border-t border-border">
      {regions.map((region) => (
        <li key={region.id}>
          <Link
            href={`/explore?region=${region.id}`}
            className={cn(
              FOCUS_CLASS,
              "flex items-center gap-3 px-5 py-3 transition-colors hover:bg-accent focus-visible:-outline-offset-2 @sm:px-6",
            )}
          >
            <RegionPhoto region={region} />
            <span className="min-w-0">
              <span className="block text-sm leading-5 font-medium">
                {region.name}
              </span>
              <span className="block truncate text-[13px] leading-[18px] text-muted-foreground">
                {region.highlights.join(" · ")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

interface RegionCardProps {
  regions?: CoverRegion[];
  places?: Partial<Record<string, RegionPlace>>;
}

export function RegionCard({
  regions = COVER_REGIONS,
  places = REGION_PLACES,
}: RegionCardProps) {
  const placed = placeRegions(regions, places);

  return (
    <section
      aria-labelledby="home-region-title"
      className={cn(CARD_CLASS, "@container flex h-full flex-col")}
    >
      <div className={CARD_HEAD_CLASS}>
        <div className="min-w-0 flex-1">
          <h2
            id="home-region-title"
            className="text-base leading-6 font-semibold"
          >
            어디로 갈까요?
          </h2>
          <p className="truncate text-sm leading-5 text-muted-foreground">
            {regions.map((region) => region.name).join(", ")}
          </p>
        </div>
        <Link href="/chat" className={SMALL_BUTTON_CLASS}>
          <HugeiconsIcon icon={MapsIcon} size={16} strokeWidth={2} />
          지도로 보기
        </Link>
      </div>
      {placed ? (
        <RegionMap placed={placed} />
      ) : (
        <RegionList regions={regions} />
      )}
    </section>
  );
}
