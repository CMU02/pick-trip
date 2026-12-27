import { DAMI_CATALOG_ID } from '../../../constants/damiCatalog';
import { type ContentSummaryResponse, toContent } from '../../../services/contentService';
import { COMPANION_FROM_API } from '../../../services/damiActions';
import type { CompanionType } from '../../../types/companion';
import type { Content } from '../../../types/content';
import type { DamiPart, DamiSurface, DamiSurfaceTrip } from '../../../types/damiSurface';
import type { TravelMode } from '../../../types/itinerary';
import { fromDateString, toDateString } from '../../../utils/tripDate';

// 담이 응답의 a2ui(A2UI v1.0 메시지 배열)를 앱이 그릴 수 있는 DamiSurface로 바꾼다.
// 구조가 깨진 surface는 통째로 버리고(null → 고정 화면), 규칙을 어긴 부품은 그 부품만 건너뛴다.
// 서버 출력 모양은 server DamiUiAssembler의 message()·component()·TripState.toDataModel()이 기준이다.

type JsonObject = Record<string, unknown>;

const VERSION = '1.0';
const ALL_COMPANIONS: CompanionType[] = ['with_kids', 'with_parents', 'whole_family'];
const MAX_NIGHTS = 30;
const MAX_COMPARE_FACTS = 3;
const MAX_QUESTION_LENGTH = 30;
const MAX_REASON_LENGTH = 40;
// 서버 규칙과 같다: 같은 부품은 한 번만, 묻기만 두 개까지.
const MAX_ASK_DAMI = 2;
// 서버 hasLineBreak와 같은 목록이다. 화면에서 줄을 나누는 유니코드 줄 구분자까지 본다.
const LINE_BREAKS = ['\n', '\r', '\u000B', '\f', '\u0085', '\u2028', '\u2029'];

const isObject = (value: unknown): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === 'string');

// JSON에서 온 객체라도 프로토타입 키(constructor 등)를 읽지 않도록 자기 속성만 본다.
const own = (object: JsonObject, key: string): unknown =>
  Object.hasOwn(object, key) ? object[key] : undefined;

const companionFromApi = (value: unknown): CompanionType | null =>
  typeof value === 'string' && Object.hasOwn(COMPANION_FROM_API, value)
    ? COMPANION_FROM_API[value]
    : null;

// RFC 6901 JSON Pointer 읽기. 없는 경로는 undefined다.
export function readPointer(root: unknown, pointer: string): unknown {
  if (pointer === '') return root;
  if (!pointer.startsWith('/')) return undefined;
  let current = root;
  for (const token of pointer.slice(1).split('/')) {
    const key = token.replace(/~1/g, '/').replace(/~0/g, '~');
    if (Array.isArray(current)) {
      if (!/^(0|[1-9]\d*)$/.test(key)) return undefined;
      const index = Number(key);
      if (index >= current.length) return undefined;
      current = current[index];
    } else if (isObject(current)) {
      if (!Object.hasOwn(current, key)) return undefined;
      current = current[key];
    } else {
      return undefined;
    }
  }
  return current;
}

// trim 후 코드 포인트 수가 범위 안이고 줄바꿈이 없으면 trim한 문장, 아니면 null.
function oneLine(value: unknown, min: number, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  const length = [...text].length;
  if (length < min || length > max || LINE_BREAKS.some((c) => text.includes(c))) return null;
  return text;
}

// {"@path": 포인터}가 가리키는 dataModel 값을 읽는다. 포인터가 아니거나 없는 경로면 undefined다.
function readBinding(binding: unknown, dataModel: JsonObject): unknown {
  if (!isObject(binding)) return undefined;
  const pointer = own(binding, '@path');
  if (typeof pointer !== 'string' || (pointer !== '' && !pointer.startsWith('/'))) {
    return undefined;
  }
  return readPointer(dataModel, pointer);
}

function eventOf(action: unknown): JsonObject | null {
  if (!isObject(action)) return null;
  const event = own(action, 'event');
  return isObject(event) ? event : null;
}

const hasEvent = (action: unknown, name: string): boolean =>
  own(eventOf(action) ?? {}, 'name') === name;

// ① 구조: root에서 모든 Stack의 자식을 깊이 우선으로 따라가며 끊긴 참조·순환·빈 Stack을 찾는다.
export function isTreeValid(rootId: string, byId: Map<string, JsonObject>): boolean {
  const done = new Set<string>();
  const onPath = new Set<string>();
  const visit = (id: string): boolean => {
    if (done.has(id)) return true;
    const node = byId.get(id);
    if (!node) return false;
    if (node.component === 'Stack') {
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

function findCreateSurface(a2ui: unknown): JsonObject | null {
  if (!Array.isArray(a2ui)) return null;
  for (const message of a2ui) {
    if (!isObject(message) || message.version !== VERSION) continue;
    const create = own(message, 'createSurface');
    if (isObject(create) && create.catalogId === DAMI_CATALOG_ID) return create;
  }
  return null;
}

// ② 데이터
function parsePlaces(value: unknown): DamiSurface['places'] {
  if (!isObject(value)) return {};
  const entries: [string, { content: Content; reason: string }][] = [];
  for (const [key, entry] of Object.entries(value)) {
    if (!isObject(entry)) continue;
    const content = own(entry, 'content');
    if (
      !isObject(content) ||
      content.contentId !== key ||
      typeof content.title !== 'string' ||
      typeof content.region !== 'string' ||
      typeof content.category !== 'string'
    ) {
      continue;
    }
    const reason = own(entry, 'reason');
    entries.push([
      key,
      {
        content: toContent(content as unknown as ContentSummaryResponse),
        reason: typeof reason === 'string' ? reason : '',
      },
    ]);
  }
  // fromEntries는 __proto__ 같은 키도 자기 속성으로 만든다.
  return Object.fromEntries(entries);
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

function parseTrip(value: unknown): DamiSurfaceTrip {
  const trip = isObject(value) ? value : {};
  const startDate = own(trip, 'startDate');
  const nights = own(trip, 'nights');
  const hasNights =
    typeof nights === 'number' && Number.isInteger(nights) && nights >= 0 && nights <= MAX_NIGHTS;
  const hasDate =
    hasNights &&
    typeof startDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(startDate) &&
    // 2027-02-31처럼 달력에 없는 날은 Date가 다음 달로 넘기므로 되돌려 같은지 본다.
    toDateString(fromDateString(startDate)) === startDate;
  const modes = own(trip, 'travelModes');
  return {
    startDate: hasDate ? startDate : null,
    // 떠나는 날 없이 박 수만 오면 달력에서 떠나는 날만 고르게 한다.
    nights: hasNights && (hasDate || startDate === null) ? nights : null,
    companion: companionFromApi(own(trip, 'companion')),
    travelModes: Array.isArray(modes)
      ? modes.filter((m): m is TravelMode => m === 'CAR' || m === 'TRANSIT')
      : [],
  };
}

// ③ 부품
interface PartData {
  dataModel: JsonObject;
  places: DamiSurface['places'];
  // 비교 부품이 자기 facts 경로에서 읽은 비교 줄을 여기에 덮어쓴다.
  compareFacts: Record<string, string[]>;
}

// 여행 값은 surface.trip(앱 상태 초기값)으로 그리므로, 경로는 키가 있는지만 본다(값은 null이어도 된다).
const bindsTo = (node: JsonObject, key: string, data: PartData): boolean =>
  readBinding(own(node, key), data.dataModel) !== undefined;

function setFacts(target: Record<string, string[]>, placeId: string, facts: string[]): void {
  // __proto__ 같은 id도 자기 속성으로 둔다.
  Object.defineProperty(target, placeId, {
    value: facts,
    enumerable: true,
    writable: true,
    configurable: true,
  });
}

function parseCompanionOptions(value: unknown): CompanionType[] | null {
  if (value === undefined || value === null) return ALL_COMPANIONS;
  if (!Array.isArray(value)) return null;
  const options: CompanionType[] = [];
  for (const item of value) {
    const companion = companionFromApi(item);
    if (companion && !options.includes(companion)) options.push(companion);
  }
  return options.length > 0 ? options : null;
}

function parsePlaceCompare(id: string, node: JsonObject, data: PartData): DamiPart | null {
  const placeIds = own(node, 'placeIds');
  if (
    !isStringArray(placeIds) ||
    placeIds.length !== 2 ||
    placeIds[0] === placeIds[1] ||
    !placeIds.every((placeId) => Object.hasOwn(data.places, placeId)) ||
    !hasEvent(own(node, 'addAction'), 'add_place')
  ) {
    return null;
  }
  const factsSource = readBinding(own(node, 'facts'), data.dataModel);
  if (!isObject(factsSource)) return null;
  const rawReason = own(node, 'reason');
  let reason: string | null = null;
  if (rawReason !== undefined && rawReason !== null) {
    // 서버처럼 trim 후 빈 문장은 이유 없음으로 본다.
    if (typeof rawReason === 'string' && rawReason.trim() === '') {
      reason = null;
    } else {
      reason = oneLine(rawReason, 1, MAX_REASON_LENGTH);
      if (reason === null) return null;
    }
  }
  const recommendId = own(node, 'recommendId');
  const facts = parseCompareFacts(factsSource);
  for (const placeId of placeIds) {
    setFacts(data.compareFacts, placeId, Object.hasOwn(facts, placeId) ? facts[placeId] : []);
  }
  return {
    kind: 'PlaceCompare',
    id,
    placeIds: [placeIds[0], placeIds[1]],
    recommendId:
      typeof recommendId === 'string' && placeIds.includes(recommendId) ? recommendId : null,
    reason,
  };
}

function parsePart(id: string, node: JsonObject, data: PartData): DamiPart | null {
  switch (node.component) {
    case 'PlaceCard': {
      const list = readBinding(own(node, 'places'), data.dataModel);
      if (
        !isStringArray(list) ||
        !hasEvent(own(node, 'addAction'), 'add_place') ||
        !hasEvent(own(node, 'addAllAction'), 'add_all') ||
        !hasEvent(own(node, 'planAction'), 'make_plan')
      ) {
        return null;
      }
      const placeIds: string[] = [];
      for (const placeId of list) {
        if (Object.hasOwn(data.places, placeId) && !placeIds.includes(placeId)) {
          placeIds.push(placeId);
        }
      }
      return placeIds.length > 0 ? { kind: 'PlaceCard', id, placeIds } : null;
    }
    case 'DatePicker':
      return bindsTo(node, 'startDate', data) &&
        bindsTo(node, 'nights', data) &&
        hasEvent(own(node, 'action'), 'set_trip_date')
        ? { kind: 'DatePicker', id }
        : null;
    case 'CompanionPicker': {
      if (!bindsTo(node, 'value', data) || !hasEvent(own(node, 'action'), 'set_companion')) {
        return null;
      }
      const options = parseCompanionOptions(own(node, 'options'));
      return options ? { kind: 'CompanionPicker', id, options } : null;
    }
    case 'PlaceCompare':
      return parsePlaceCompare(id, node, data);
    case 'PlanPreview':
      return bindsTo(node, 'trip', data) ? { kind: 'PlanPreview', id } : null;
    case 'AskDami': {
      const question = oneLine(own(node, 'question'), 1, MAX_QUESTION_LENGTH);
      const action = own(node, 'action');
      if (question === null || !hasEvent(action, 'ask_dami')) return null;
      // 보낼 문장이 공백뿐이면 send가 거절하므로 질문 문장으로 대신 보낸다.
      const userMessage = own(eventOf(action) ?? {}, 'userMessage');
      return {
        kind: 'AskDami',
        id,
        question,
        userMessage:
          typeof userMessage === 'string' && userMessage.trim() !== '' ? userMessage : question,
      };
    }
    case 'PrimaryButton':
      return own(node, 'intent') === 'MAKE_PLAN' && hasEvent(own(node, 'action'), 'make_plan')
        ? { kind: 'PrimaryButton', id }
        : null;
    default:
      // 중첩 Stack(그 하위 전체)과 모르는 부품은 건너뛴다.
      return null;
  }
}

function parse(a2ui: unknown): DamiSurface | null {
  const create = findCreateSurface(a2ui);
  if (!create) return null;
  const surfaceId = own(create, 'surfaceId');
  const components = own(create, 'components');
  if (typeof surfaceId !== 'string' || surfaceId === '' || !Array.isArray(components)) return null;

  // ① 구조
  const byId = new Map<string, JsonObject>();
  for (const component of components) {
    if (!isObject(component)) return null;
    const id = own(component, 'id');
    // id가 없거나 겹치면 자식 참조를 하나로 풀 수 없으니 구조가 깨진 것으로 본다.
    if (typeof id !== 'string' || byId.has(id)) return null;
    byId.set(id, component);
  }
  const root = byId.get('root');
  if (root?.component !== 'Stack' || !isTreeValid('root', byId)) return null;
  const rootChildren = root.children as string[];

  // ② 데이터
  const dataModel = isObject(own(create, 'dataModel')) ? (create.dataModel as JsonObject) : {};
  const places = parsePlaces(own(dataModel, 'places'));
  const compareFacts = parseCompareFacts(own(dataModel, 'compare'));
  const trip = parseTrip(own(dataModel, 'trip'));

  // ③ 부품
  const data: PartData = { dataModel, places, compareFacts };
  const parts: DamiPart[] = [];
  const seen = new Set<string>();
  const countOf = (kind: DamiPart['kind']) => parts.filter((part) => part.kind === kind).length;
  for (const childId of rootChildren) {
    if (seen.has(childId)) continue;
    seen.add(childId);
    const node = byId.get(childId);
    const part = node ? parsePart(childId, node, data) : null;
    // 같은 부품이 여러 번 오면 앞의 것만 쓴다(일정 만들기 버튼 등이 겹쳐 그려지지 않게).
    if (part && countOf(part.kind) < (part.kind === 'AskDami' ? MAX_ASK_DAMI : 1)) {
      parts.push(part);
    }
  }
  if (parts.length === 0) return null;

  return { surfaceId, parts, places, compareFacts, trip };
}

export function parseDamiSurface(a2ui: unknown): DamiSurface | null {
  try {
    return parse(a2ui);
  } catch {
    // 해석 중 예외는 surface 없음으로 보고 대화는 이어 간다.
    return null;
  }
}
