import {
  clampRows,
  fitTitle,
  SHARE_CARD_SIZE,
  type ShareCard,
  type TitleLayout,
} from "../_lib/shareCard";

const CORAL = "#DA4339";
const INK = "#0a0a0a";
const MUTED = "#696969";

const PHOTO_WIDTH = 688;
const GAP = 8;
const MAIN_PHOTO_HEIGHT = 420;
const TEXT_PADDING = 44;

interface ShareCardImageProps {
  card: ShareCard;
  photos: ArrayBuffer[];
  wordmark: ArrayBuffer;
}

interface PhotoProps {
  data: ArrayBuffer;
  width: number;
  height: number;
}

function Photo({ data, width, height }: PhotoProps) {
  return (
    // biome-ignore lint/performance/noImgElement: ImageResponse는 next/image를 그리지 못한다
    <img
      // satori는 ArrayBuffer를 받는다. data URI로 넘기면 전역 캐시(500개)에 사진이
      // 통째로 쌓인다.
      src={data as unknown as string}
      alt=""
      width={width}
      height={height}
      style={{ objectFit: "cover" }}
    />
  );
}

function Photos({ photos }: { photos: ArrayBuffer[] }) {
  const [main, ...others] = photos;
  const mainHeight =
    others.length > 0 ? MAIN_PHOTO_HEIGHT : SHARE_CARD_SIZE.height;
  const otherWidth =
    (PHOTO_WIDTH - GAP * (others.length - 1)) / Math.max(others.length, 1);

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: PHOTO_WIDTH,
        gap: GAP,
      }}
    >
      <Photo data={main} width={PHOTO_WIDTH} height={mainHeight} />
      {others.length > 0 && (
        <div style={{ display: "flex", gap: GAP }}>
          {others.map((photo, i) => (
            <Photo
              // biome-ignore lint/suspicious/noArrayIndexKey: 한 번 그리고 끝나는 그림이라 순서가 바뀌지 않는다
              key={i}
              data={photo}
              width={otherWidth}
              height={SHARE_CARD_SIZE.height - MAIN_PHOTO_HEIGHT - GAP}
            />
          ))}
        </div>
      )}
    </div>
  );
}

const MAX_TITLE_LINES = 4;
const TITLE_SIZES = [
  { fontSize: 76, maxLines: 2 },
  { fontSize: 64, maxLines: 3 },
  { fontSize: 56, maxLines: 3 },
  { fontSize: 50, maxLines: MAX_TITLE_LINES },
];
const TITLE_SIZES_WITHOUT_PHOTOS = [
  { fontSize: 104, maxLines: 2 },
  { fontSize: 76, maxLines: 3 },
  { fontSize: 62, maxLines: MAX_TITLE_LINES },
];

// 글자 크기 × 줄 수가 이보다 크면 장소 세 줄이 출발일에 맞붙는다.
const MAX_TITLE_HEIGHT_WITH_PLACES = 160;

const PLACE_STYLE = {
  display: "block",
  fontSize: 26,
  lineHeight: 1.3,
  lineClamp: 1,
  wordBreak: "break-all",
} as const;

interface PlacesProps {
  places: string[];
  maxRows: number;
}

function Places({ places, maxRows }: PlacesProps) {
  if (places.length === 0) return null;
  if (maxRows === 1) {
    return (
      <div style={{ display: "flex", gap: 8 }}>
        <div style={{ ...PLACE_STYLE, flexShrink: 1 }}>{places[0]}</div>
        {places.length > 1 && (
          <div style={{ ...PLACE_STYLE, flexShrink: 0, color: MUTED }}>
            {`외 ${places.length - 1}곳`}
          </div>
        )}
      </div>
    );
  }

  const names = places.length > maxRows ? places.slice(0, maxRows - 1) : places;
  const restCount = places.length - names.length;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {names.map((name) => (
        <div key={name} style={PLACE_STYLE}>
          {name}
        </div>
      ))}
      {restCount > 0 && (
        <div style={{ ...PLACE_STYLE, color: MUTED }}>
          {`외 ${restCount}곳`}
        </div>
      )}
    </div>
  );
}

interface TitleProps {
  title: string;
  layout: TitleLayout;
  width: number;
}

function Title({ title, layout, width }: TitleProps) {
  const style = {
    marginTop: 14,
    fontSize: layout.fontSize,
    lineHeight: 1.24,
    letterSpacing: "-0.025em",
  };
  if (layout.breaksWords) {
    return (
      <div
        style={{
          ...style,
          display: "block",
          wordBreak: "break-all",
          lineClamp: MAX_TITLE_LINES,
        }}
      >
        {title}
      </div>
    );
  }
  // 그림 엔진은 "2일"도 숫자와 글자 사이에서 끊으므로 나눠 둔 줄을 그대로 그린다.
  const rows = clampRows(layout, MAX_TITLE_LINES, width);
  return (
    <div style={{ ...style, display: "flex", flexDirection: "column" }}>
      {rows.map((row, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 한 번 그리고 끝나는 그림이라 순서가 바뀌지 않는다
        <div key={i} style={{ whiteSpace: "nowrap" }}>
          {row}
        </div>
      ))}
    </div>
  );
}

export function ShareCardImage({
  card,
  photos,
  wordmark,
}: ShareCardImageProps) {
  const hasPhotos = photos.length > 0;
  const textWidth =
    SHARE_CARD_SIZE.width - (hasPhotos ? PHOTO_WIDTH : 0) - TEXT_PADDING * 2;
  const title = fitTitle(
    card.title,
    hasPhotos ? TITLE_SIZES : TITLE_SIZES_WITHOUT_PHOTOS,
    textWidth,
  );

  return (
    <div
      style={{
        display: "flex",
        width: "100%",
        height: "100%",
        backgroundColor: "#ffffff",
        color: INK,
      }}
    >
      {hasPhotos && <Photos photos={photos} />}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: textWidth + TEXT_PADDING * 2,
          padding: TEXT_PADDING,
        }}
      >
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 32, color: CORAL }}>{card.trip}</div>
          <Title title={card.title} layout={title} width={textWidth} />
          <div style={{ marginTop: 16, fontSize: 28, color: MUTED }}>
            {card.departure}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          {/* 제목이 높으면 장소를 한 줄로 줄여 자리를 내준다. */}
          <Places
            places={card.places}
            maxRows={
              title.lines * title.fontSize <= MAX_TITLE_HEIGHT_WITH_PLACES
                ? 3
                : 1
            }
          />
          {/* biome-ignore lint/performance/noImgElement: ImageResponse는 next/image를 그리지 못한다 */}
          <img
            src={wordmark as unknown as string}
            alt=""
            width={165}
            height={48}
            style={{ marginTop: 24, marginLeft: -6 }}
          />
        </div>
      </div>
    </div>
  );
}
