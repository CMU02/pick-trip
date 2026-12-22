import {
  overrideContentImage,
  overrideContentName,
} from "@/lib/contentOverrides";
import { COMPANION_FROM_SERVER } from "@/lib/dami/actions";
import {
  CONTENT_CATEGORIES,
  type VisitorStats,
  type VisitorStatsSource,
} from "@/types/content";
import type {
  DamiCompanion,
  DamiPart,
  DamiPlace,
  DamiSurface,
} from "@/types/dami";
import { REGIONS } from "@/types/region";

// 담이 응답의 a2ui(A2UI v1.0 메시지 배열)를 DamiSurface로 바꾼다.
// 구조가 깨진 surface는 통째로 버리고(null → 고정 화면), 규칙을 어긴 부품은 그 부품만 건너뛴다.
// 서버 출력 모양은 server DamiUiAssembler가 기준이다.

export const DAMI_CATALOG_ID = "pick-trip:dami-travel/1";

type JsonObject = Record<string, unknown>;

const VERSION = "1.0";
const ALL_COMPANIONS: DamiCompanion[] = [
  "WITH_KIDS",
  "WITH_PARENTS",
  "WHOLE_FAMILY",
];
const MAX_COMPARE_FACTS = 3;
const MAX_QUESTION_LENGTH = 30;
const MAX_REASON_LENGTH = 40;
// 서버 규칙과 같다: 같은 부품은 한 번만, 묻기만 두 개까지.
const MAX_ASK_DAMI = 2;
// 서버 hasLineBreak와 같은 목록이다.
const LINE_BREAKS = ["\n", "\r", "\u000B", "\f", "\u0085", "\u2028", "\u2029"];

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

// JSON에서 온 객체라도 프로토타입 키(constructor 등)를 읽지 않도록 자기 속성만 본다.
const own = (object: JsonObject, key: string): unknown =>
  Object.hasOwn(object, key) ? object[key] : undefined;

const companionFromServer = (value: unknown): DamiCompanion | null =>
  typeof value === "string" && Object.hasOwn(COMPANION_FROM_SERVER, value)
    ? (COMPANION_FROM_SERVER[value] ?? null)
    : null;

// RFC 6901 JSON Pointer 읽기. 없는 경로는 undefined다.
export function readPointer(root: unknown, pointer: string): unknown {
  if (pointer === "") return root;
  if (!pointer.startsWith("/")) return undefined;
  let current = root;
  for (const token of pointer.slice(1).split("/")) {
    const key = token.replace(/~1/g, "/").replace(/~0/g, "~");
    if (Array.isArray(current)) {
      if (!/^(0|[1-9]\d*)$/.test(key)) return undefined;
      current = current[Number(key)];
    } else if (isObject(current)) {
      current = own(current, key);
    } else {
      return undefined;
    }
  }
  return current;
}

// trim 후 코드 포인트 수가 범위 안이고 줄바꿈이 없으면 trim한 문장, 아니면 null.
function oneLine(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  const length = [...text].length;
  if (length < 1 || length > max || LINE_BREAKS.some((c) => text.includes(c)))
    return null;
  return text;
}

// {"@path": 포인터}가 가리키는 dataModel 값을 읽는다.
function readBinding(binding: unknown, dataModel: JsonObject): unknown {
  if (!isObject(binding)) return undefined;
  const pointer = own(binding, "@path");
  return typeof pointer === "string"
    ? readPointer(dataModel, pointer)
    : undefined;
}

function eventOf(action: unknown): JsonObject | null {
  if (!isObject(action)) return null;
  const event = own(action, "event");
  return isObject(event) ? event : null;
}

const hasEvent = (action: unknown, name: string): boolean =>
  eventOf(action)?.name === name;

// root에서 모든 Stack의 자식을 깊이 우선으로 따라가며 끊긴 참조·순환·빈 Stack을 찾는다.
export function isTreeValid(
  rootId: string,
  byId: Map<string, JsonObject>,
): boolean {
  const done = new Set<string>();
  const onPath = new Set<string>();
  const visit = (id: string): boolean => {
    if (done.has(id)) return true;
    const node = byId.get(id);
    if (!node) return false;
    if (node.component === "Stack") {
      const children = node.children;
      if (!isStringArray(children) || children.length === 0) return false;
      onPath.add(id);
      for (const child of children) {
        if (onPath.has(child) || !visit(child)) return false;
      }
      onPath.delete(id);
    }
    done.add(id);
    return true;
  };
  return visit(rootId);
}

const VISITOR_SOURCES: VisitorStatsSource[] = [
  "한국관광공사 지역별 방문자수",
  "PickTrip 내부 지표",
];

function parseVisitorStats(value: unknown): VisitorStats | null {
  if (!isObject(value)) return null;
  const { totalVisitors, dailyAverageVisitors, period, baseDate } = value;
  const source = VISITOR_SOURCES.find((s) => s === value.source);
  if (
    typeof totalVisitors !== "number" ||
    typeof baseDate !== "string" ||
    !source
  )
    return null;
  return {
    totalVisitors,
    dailyAverageVisitors:
      typeof dailyAverageVisitors === "number" ? dailyAverageVisitors : null,
    period: typeof period === "string" ? period : null,
    source,
    baseDate,
    approximate: true,
  };
}

// 좌표를 모르면 0으로 둔다. 지도는 0 좌표를 무효로 보고 핀을 찍지 않는다.
const coordinate = (value: unknown): number =>
  typeof value === "number" && Number.isFinite(value) ? value : 0;

export function parseDamiPlace(value: unknown): DamiPlace | null {
  if (!isObject(value) || !isObject(value.content)) return null;
  const { content, reason } = value;
  const { contentId, title, address, firstImage, summary, indoor } = content;
  const region = REGIONS.find((r) => r === content.region);
  if (typeof contentId !== "string" || typeof title !== "string" || !region)
    return null;
  return {
    content: {
      id: contentId,
      name: overrideContentName(contentId, title),
      region,
      category: CONTENT_CATEGORIES.find((c) => c === content.category),
      imageUrl: overrideContentImage(
        contentId,
        typeof firstImage === "string" && firstImage ? firstImage : null,
      ),
      address: typeof address === "string" ? address : "",
      summary: typeof summary === "string" ? summary : undefined,
      indoor: typeof indoor === "boolean" ? indoor : undefined,
      visitorStats: parseVisitorStats(content.visitorStats),
      latitude: coordinate(content.latitude),
      longitude: coordinate(content.longitude),
    },
    reason: typeof reason === "string" ? reason : "",
  };
}

function findCreateSurface(a2ui: unknown): JsonObject | null {
  if (!Array.isArray(a2ui)) return null;
  for (const message of a2ui) {
    if (!isObject(message) || message.version !== VERSION) continue;
    const create = own(message, "createSurface");
    if (isObject(create) && create.catalogId === DAMI_CATALOG_ID) return create;
  }
  return null;
}

function parsePlaces(value: unknown): DamiSurface["places"] {
  if (!isObject(value)) return {};
  // fromEntries는 __proto__ 같은 키도 자기 속성으로 만든다.
  return Object.fromEntries(
    Object.entries(value).flatMap(([key, entry]) => {
      const place = parseDamiPlace(entry);
      return place?.content.id === key ? [[key, place] as const] : [];
    }),
  );
}

function parseCompareFacts(value: unknown): Record<string, string[]> {
  if (!isObject(value)) return {};
  return Object.fromEntries(
    Object.entries(value).map(([key, facts]) => [
      key,
      isStringArray(facts) ? facts.slice(0, MAX_COMPARE_FACTS) : [],
    ]),
  );
}

interface PartData {
  dataModel: JsonObject;
  places: DamiSurface["places"];
  // 비교 부품이 자기 facts 경로에서 읽은 비교 줄을 여기에 덮어쓴다.
  compareFacts: Record<string, string[]>;
}

// 여행 값은 화면의 상태로 그리므로 경로는 키가 있는지만 본다(값은 null이어도 된다).
const bindsTo = (node: JsonObject, key: string, data: PartData): boolean =>
  readBinding(own(node, key), data.dataModel) !== undefined;

function parseCompanionOptions(value: unknown): DamiCompanion[] | null {
  if (value === undefined || value === null) return ALL_COMPANIONS;
  if (!Array.isArray(value)) return null;
  const options = new Set(
    value.flatMap((item) => companionFromServer(item) ?? []),
  );
  return options.size > 0 ? [...options] : null;
}

function parsePlaceCompare(
  id: string,
  node: JsonObject,
  data: PartData,
): DamiPart | null {
  const placeIds = own(node, "placeIds");
  if (
    !isStringArray(placeIds) ||
    placeIds.length !== 2 ||
    placeIds[0] === placeIds[1] ||
    !placeIds.every((placeId) => Object.hasOwn(data.places, placeId)) ||
    !hasEvent(own(node, "addAction"), "add_place")
  ) {
    return null;
  }
  const factsSource = readBinding(own(node, "facts"), data.dataModel);
  if (!isObject(factsSource)) return null;
  const rawReason = own(node, "reason") ?? "";
  // 서버처럼 trim 후 빈 문장은 이유 없음으로 본다.
  const blank = typeof rawReason === "string" && rawReason.trim() === "";
  const reason = blank ? null : oneLine(rawReason, MAX_REASON_LENGTH);
  if (!blank && reason === null) return null;
  const recommendId = own(node, "recommendId");
  const facts = parseCompareFacts(factsSource);
  for (const placeId of placeIds) {
    // __proto__ 같은 id도 자기 속성으로 둔다.
    Object.defineProperty(data.compareFacts, placeId, {
      value: Object.hasOwn(facts, placeId) ? facts[placeId] : [],
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return {
    kind: "PlaceCompare",
    id,
    placeIds: [placeIds[0], placeIds[1]],
    recommendId:
      typeof recommendId === "string" && placeIds.includes(recommendId)
        ? recommendId
        : null,
    reason,
  };
}

function parsePart(
  id: string,
  node: JsonObject,
  data: PartData,
): DamiPart | null {
  switch (node.component) {
    case "PlaceCard": {
      const list = readBinding(own(node, "places"), data.dataModel);
      if (
        !isStringArray(list) ||
        !hasEvent(own(node, "addAction"), "add_place") ||
        !hasEvent(own(node, "addAllAction"), "add_all") ||
        !hasEvent(own(node, "planAction"), "make_plan")
      ) {
        return null;
      }
      const placeIds = [...new Set(list)].filter((placeId) =>
        Object.hasOwn(data.places, placeId),
      );
      return placeIds.length > 0 ? { kind: "PlaceCard", id, placeIds } : null;
    }
    case "DatePicker":
      return bindsTo(node, "startDate", data) &&
        bindsTo(node, "nights", data) &&
        hasEvent(own(node, "action"), "set_trip_date")
        ? { kind: "DatePicker", id }
        : null;
    case "CompanionPicker": {
      if (
        !bindsTo(node, "value", data) ||
        !hasEvent(own(node, "action"), "set_companion")
      ) {
        return null;
      }
      const options = parseCompanionOptions(own(node, "options"));
      return options ? { kind: "CompanionPicker", id, options } : null;
    }
    case "PlaceCompare":
      return parsePlaceCompare(id, node, data);
    case "PlanPreview":
      return bindsTo(node, "trip", data) ? { kind: "PlanPreview", id } : null;
    case "AskDami": {
      const question = oneLine(own(node, "question"), MAX_QUESTION_LENGTH);
      const action = own(node, "action");
      if (question === null || !hasEvent(action, "ask_dami")) return null;
      // 보낼 문장이 공백뿐이면 전송이 거절되므로 질문 문장으로 대신 보낸다.
      const userMessage = eventOf(action)?.userMessage;
      return {
        kind: "AskDami",
        id,
        question,
        userMessage:
          typeof userMessage === "string" && userMessage.trim() !== ""
            ? userMessage
            : question,
      };
    }
    case "PrimaryButton":
      return own(node, "intent") === "MAKE_PLAN" &&
        hasEvent(own(node, "action"), "make_plan")
        ? { kind: "PrimaryButton", id }
        : null;
    default:
      // 중첩 Stack(그 하위 전체)과 모르는 부품은 건너뛴다.
      return null;
  }
}

function parse(a2ui: unknown): DamiSurface | null {
  const create = findCreateSurface(a2ui);
  if (!create) return null;
  const surfaceId = own(create, "surfaceId");
  const components = own(create, "components");
  if (
    typeof surfaceId !== "string" ||
    surfaceId === "" ||
    !Array.isArray(components)
  )
    return null;

  const byId = new Map<string, JsonObject>();
  for (const component of components) {
    if (!isObject(component)) return null;
    const id = own(component, "id");
    // id가 없거나 겹치면 자식 참조를 하나로 풀 수 없다.
    if (typeof id !== "string" || byId.has(id)) return null;
    byId.set(id, component);
  }
  const root = byId.get("root");
  if (root?.component !== "Stack" || !isTreeValid("root", byId)) return null;
  const rootChildren = isStringArray(root.children) ? root.children : [];

  const rawModel = own(create, "dataModel");
  const dataModel = isObject(rawModel) ? rawModel : {};
  const places = parsePlaces(own(dataModel, "places"));
  const compareFacts = parseCompareFacts(own(dataModel, "compare"));

  const data: PartData = { dataModel, places, compareFacts };
  const parts: DamiPart[] = [];
  for (const childId of new Set(rootChildren)) {
    const node = byId.get(childId);
    const part = node ? parsePart(childId, node, data) : null;
    if (!part) continue;
    const count = parts.filter((p) => p.kind === part.kind).length;
    if (count < (part.kind === "AskDami" ? MAX_ASK_DAMI : 1)) parts.push(part);
  }
  if (parts.length === 0) return null;

  return { surfaceId, parts, places, compareFacts };
}

export function parseDamiSurface(a2ui: unknown): DamiSurface | null {
  try {
    return parse(a2ui);
  } catch {
    // 해석 중 예외는 surface 없음으로 보고 대화는 이어 간다.
    return null;
  }
}
