import { pinKey, type ScenePin } from "@/types/mapScene";

import styles from "./map-stage.module.css";

interface PinEntry {
  overlay: kakao.maps.CustomOverlay;
  button: HTMLButtonElement;
  dot: HTMLSpanElement;
  name: HTMLSpanElement;
  pin: ScenePin;
  zIndex: number;
  // 이름표를 그리면 다른 핀을 덮는다.
  isNameCovered: boolean;
}

// 핀을 가리키는 값은 모두 pinKey다. 한 장소가 두 번 나올 수 있다.
export interface PinLayer {
  /** 늘거나 줄거나 바뀐 핀만 고친다. */
  update(pins: ScenePin[]): void;
  highlight(hotKey: string | null, selectedKey: string | null): void;
  /** 확대·축소하면 핀 사이 거리가 달라지므로 이름표를 다시 가린다. */
  layoutNames(mapWidth: number): void;
  focus(key: string): void;
}

const Z_SMALL = 1;
const Z_CURRENT = 100;
const Z_HOT = 101;
const Z_SELECTED = 102;
// 이름표는 앞 번호의 것이 남으므로 원도 앞 번호가 위에 온다. 아니면 2번 옆에 1번의
// 이름이 붙어 보인다.
function baseZIndex({ number, hasName, isCurrent }: ScenePin): number {
  if (isCurrent) return Z_CURRENT;
  if (number !== null) return Math.max(Z_SMALL + 1, 100 - number);
  return hasName ? Z_SMALL + 1 : Z_SMALL;
}

const isNamed = ({ number, hasName }: ScenePin) =>
  number !== null || hasName === true;

// 이름표 자리를 잡는 차례. 자리가 모자라면 앞의 것이 남는다.
function nameOrder({ number, hasName, isCurrent }: ScenePin): number {
  if (number !== null) return number;
  if (!hasName) return Number.MAX_VALUE;
  return isCurrent ? 1e6 : 2e6;
}

// 핀 한가운데에서 이름표까지. map-stage.module.css의 --name-gap과 같다.
function nameGap({ number, hasName, isCurrent }: ScenePin): number {
  if (isCurrent) return 18;
  return number === null && hasName ? 15 : 20;
}

// 그리기 전이라 폭은 글자 수로 어림한다.
const nameWidth = ({ content }: ScenePin) =>
  Math.min(content.name.length * 13 + 22, 180);

function dotRadius({ number, isCurrent }: ScenePin): number {
  if (isCurrent) return 10;
  return number === null ? 7 : 14;
}

function pinLabel(pin: ScenePin): string {
  const { content, number, isInBasket, status, isCurrent } = pin;
  if (number === null) {
    return isCurrent ? `${content.name}, 지금 보고 있는 곳` : content.name;
  }
  const state = status ?? (isInBasket ? "바구니에 담음" : "담이 추천");
  return `${number} ${content.name}, ${state}`;
}

export function createPinLayer(
  maps: typeof kakao.maps,
  map: kakao.maps.Map,
  handlers: {
    onSelect(key: string): void;
    onHover(key: string | null): void;
  },
): PinLayer {
  const entries = new Map<string, PinEntry>();
  let hot: string | null = null;
  let selected: string | null = null;
  let width = Number.POSITIVE_INFINITY;

  const pointOf = ({ lat, lng }: ScenePin) =>
    map.getProjection().containerPointFromCoords(new maps.LatLng(lat, lng));

  function paint({ button, dot, name, pin }: PinEntry): void {
    const isNumbered = pin.number !== null;
    button.dataset.kind = isNumbered ? "number" : "small";
    button.dataset.inBasket = String(pin.isInBasket);
    button.toggleAttribute("data-named", !isNumbered && isNamed(pin));
    button.toggleAttribute("data-current", pin.isCurrent === true);
    button.toggleAttribute("data-faint", pin.isFaint === true);
    dot.textContent = isNumbered ? String(pin.number) : "";
    name.textContent = pin.content.name;
    if (isNumbered) {
      button.removeAttribute("tabindex");
      button.removeAttribute("aria-hidden");
      button.setAttribute("aria-label", pinLabel(pin));
    } else {
      // 수백 개를 키보드와 낭독기로 지나지 않게 뺀다. 같은 곳을 목록에서 볼 수 있다.
      button.tabIndex = -1;
      button.setAttribute("aria-hidden", "true");
      button.removeAttribute("aria-label");
    }
  }

  function emphasize(entry: PinEntry): void {
    const { overlay, button, name, pin } = entry;
    const key = pinKey(pin);
    const isSelected = key === selected;
    const isRaised = isSelected || key === hot;
    button.toggleAttribute("data-raised", isRaised);
    button.toggleAttribute("data-selected", isSelected);
    name.hidden = !isRaised && (!isNamed(pin) || entry.isNameCovered);

    const zIndex = isSelected ? Z_SELECTED : isRaised ? Z_HOT : baseZIndex(pin);
    if (entry.zIndex !== zIndex) {
      entry.zIndex = zIndex;
      overlay.setZIndex(zIndex);
    }
    if (isRaised) {
      const right = pointOf(pin).x + nameGap(pin) + nameWidth(pin);
      button.toggleAttribute("data-flipped", right > width);
    } else {
      button.removeAttribute("data-flipped");
    }
  }

  // 누르는 자리는 원보다 넓어 옆 핀의 원까지 덮는다. 누른 곳에서 가장 가까운 핀을 고른다.
  function pressedKey(event: MouseEvent, own: PinEntry): string {
    const isKeyboard = event.detail === 0;
    if (isKeyboard || event.target === own.name) return pinKey(own.pin);
    const distanceTo = ({ dot }: PinEntry) => {
      const { left, right, top, bottom } = dot.getBoundingClientRect();
      return Math.hypot(
        event.clientX - (left + right) / 2,
        event.clientY - (top + bottom) / 2,
      );
    };
    let nearest = own;
    let shortest = distanceTo(own);
    if (shortest > dotRadius(own.pin)) {
      for (const entry of entries.values()) {
        const distance = distanceTo(entry);
        if (distance >= shortest) continue;
        nearest = entry;
        shortest = distance;
      }
    }
    return pinKey(nearest.pin);
  }

  function create(pin: ScenePin): PinEntry {
    const root = document.createElement("div");
    root.className = styles.anchor;
    const button = document.createElement("button");
    button.type = "button";
    button.className = styles.pin;
    const dot = document.createElement("span");
    dot.className = styles.dot;
    const name = document.createElement("span");
    name.className = styles.name;
    button.append(dot, name);
    root.append(button);

    const zIndex = baseZIndex(pin);
    const overlay = new maps.CustomOverlay({
      position: new maps.LatLng(pin.lat, pin.lng),
      content: root,
      xAnchor: 0,
      yAnchor: 0,
      zIndex,
      clickable: true,
    });
    const entry: PinEntry = {
      overlay,
      button,
      dot,
      name,
      pin,
      zIndex,
      isNameCovered: true,
    };
    button.onclick = (event) => handlers.onSelect(pressedKey(event, entry));
    // 간단 정보를 닫으면 작은 핀도 포커스를 돌려받는다. 그동안에는 낭독기가 읽게 한다.
    button.onfocus = () => {
      button.removeAttribute("aria-hidden");
      if (entry.pin.number === null) {
        button.setAttribute("aria-label", pinLabel(entry.pin));
      }
    };
    button.onblur = () => paint(entry);
    button.onpointerenter = () => handlers.onHover(pinKey(pin));
    button.onpointerleave = () => handlers.onHover(null);
    paint(entry);
    emphasize(entry);
    overlay.setMap(map);
    return entry;
  }

  function layoutNames(mapWidth: number): void {
    width = mapWidth;
    const all = [...entries.values()].sort(
      (a, b) => nameOrder(a.pin) - nameOrder(b.pin),
    );
    let points: kakao.maps.Point[];
    try {
      points = all.map(({ pin }) => pointOf(pin));
    } catch {
      return;
    }
    const shown: { left: number; right: number; y: number }[] = [];
    const isNear = (y: number, otherY: number) => Math.abs(otherY - y) < 28;
    all.forEach((entry, i) => {
      if (!isNamed(entry.pin)) return;
      const { x, y } = points[i];
      const left = x + nameGap(entry.pin);
      const right = left + nameWidth(entry.pin);
      entry.isNameCovered =
        right > mapWidth ||
        points.some((other, j) => {
          const radius = dotRadius(all[j].pin);
          return (
            j !== i &&
            other.x + radius > left &&
            other.x - radius < right &&
            isNear(y, other.y)
          );
        }) ||
        shown.some(
          (other) =>
            other.right > left && other.left < right && isNear(y, other.y),
        );
      if (!entry.isNameCovered) shown.push({ left, right, y });
    });
    all.forEach(emphasize);
  }

  // 핀은 지도에 붙인 차례대로 문서에 놓이고 키보드도 그 차례로 지난다. 번호의 차례와
  // 어긋난 핀부터 다시 붙인다. entries의 차례는 늘 문서의 차례와 같다.
  function alignOrder(pins: ScenePin[]): void {
    const isNumbered = ({ number }: ScenePin) => number !== null;
    const wanted = [...new Set(pins.filter(isNumbered).map(pinKey))];
    const placed = [...entries.values()].map(({ pin }) => pin);
    const current = placed.filter(isNumbered).map(pinKey);
    const from = wanted.findIndex((key, i) => key !== current[i]);
    if (from === -1) return;

    const focused = document.activeElement;
    for (const key of wanted.slice(from)) {
      const entry = entries.get(key);
      if (!entry) continue;
      entry.overlay.setMap(null);
      entry.overlay.setMap(map);
      entries.delete(key);
      entries.set(key, entry);
      // 문서에서 떼면 포커스를 잃는다.
      if (entry.button === focused) entry.button.focus({ preventScroll: true });
    }
  }

  return {
    update(pins) {
      const keys = new Set(pins.map(pinKey));
      for (const [key, { overlay }] of entries) {
        if (keys.has(key)) continue;
        overlay.setMap(null);
        entries.delete(key);
      }
      for (const pin of pins) {
        const key = pinKey(pin);
        const entry = entries.get(key);
        if (!entry) {
          entries.set(key, create(pin));
          continue;
        }
        const before = entry.pin;
        entry.pin = pin;
        if (before.lat !== pin.lat || before.lng !== pin.lng) {
          entry.overlay.setPosition(new maps.LatLng(pin.lat, pin.lng));
        }
        if (
          before.number !== pin.number ||
          before.isInBasket !== pin.isInBasket ||
          before.status !== pin.status ||
          before.hasName !== pin.hasName ||
          before.isCurrent !== pin.isCurrent ||
          before.isFaint !== pin.isFaint ||
          before.content.name !== pin.content.name
        ) {
          paint(entry);
        }
      }
      alignOrder(pins);
    },

    highlight(hotKey, selectedKey) {
      const changed = new Set([hot, selected, hotKey, selectedKey]);
      hot = hotKey;
      selected = selectedKey;
      for (const key of changed) {
        const entry = key === null ? undefined : entries.get(key);
        if (entry) emphasize(entry);
      }
    },

    layoutNames,

    // 지도 상자가 스크롤되면 핀 자리가 어긋난다.
    focus: (key) => entries.get(key)?.button.focus({ preventScroll: true }),
  };
}
