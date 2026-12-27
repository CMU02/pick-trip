import { parseApiError } from "@/lib/errors";
import {
  addBasketItem,
  getBasket,
  removeBasketItem,
  updateBasketConditions,
  updateBasketItem,
} from "@/services/basketService";
import {
  BASKET_PRIORITY_TO_SERVER,
  type BasketItem,
  type BasketItemResponse,
  priorityOf,
  type UpdateBasketConditionsRequest,
} from "@/types/basket";

async function addItem(item: BasketItem, token?: string) {
  try {
    await addBasketItem(
      {
        contentId: item.content.id,
        priority: BASKET_PRIORITY_TO_SERVER[priorityOf(item)],
        title: item.content.name,
        ...(item.content.imageUrl
          ? { thumbnailUrl: item.content.imageUrl }
          : {}),
        ...(item.desiredStayMinutes
          ? { desiredStayMinutes: item.desiredStayMinutes }
          : {}),
      },
      token,
    );
  } catch (err) {
    if (parseApiError(err).code !== "BASKET_ITEM_DUPLICATE") throw err;
  }
}

async function matchItem(
  item: BasketItem,
  server: BasketItemResponse,
  token?: string,
) {
  const stay = item.desiredStayMinutes ?? null;
  const serverStay = server.desiredStayMinutes ?? null;
  // 서버는 null을 "그대로 둠"으로 읽어, 정해 둔 시간을 고쳐서는 비울 수 없다.
  if (stay === null && serverStay !== null) {
    await removeBasketItem(server.itemId, token);
    await addItem(item, token);
    return;
  }
  const priority = BASKET_PRIORITY_TO_SERVER[priorityOf(item)];
  const patch = {
    ...(priority !== server.priority && { priority }),
    ...(stay !== null && stay !== serverStay && { desiredStayMinutes: stay }),
  };
  if (Object.keys(patch).length === 0) return;
  await updateBasketItem(server.itemId, patch, token);
}

// 한꺼번에 보내면 서버 바구니의 순서가 담은 순서와 달라지고, 하나가 실패해도
// 나머지가 이미 나가 버린다.
async function matchBasket(
  conditions: UpdateBasketConditionsRequest,
  items: BasketItem[],
  token: string | undefined,
  run: { isAbandoned: boolean },
) {
  const checkTurn = () => {
    if (run.isAbandoned) throw new Error("다음 맞추기가 먼저 시작했다");
  };
  await updateBasketConditions(conditions, token);
  checkTurn();
  const server = await getBasket(token);
  const localIds = new Set(items.map((item) => item.content.id));
  for (const { itemId, contentId } of server.items) {
    checkTurn();
    if (!localIds.has(contentId)) await removeBasketItem(itemId, token);
  }
  const serverItems = new Map(
    server.items.map((item) => [item.contentId, item]),
  );
  for (const item of items) {
    checkTurn();
    const known = serverItems.get(item.content.id);
    if (known) await matchItem(item, known, token);
    else await addItem(item, token);
  }
}

// 앞의 요청이 멈춰 있으면 끝없이 기다리지 않는다. 뒤늦게 풀려도 남은 것을 보내지 않게
// 그만두게 한다.
const MAX_WAIT_MS = 10_000;

let previous = { isAbandoned: false, done: Promise.resolve() };

function waitFor(run: typeof previous): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      run.isAbandoned = true;
      resolve();
    }, MAX_WAIT_MS);
    void run.done.then(() => {
      clearTimeout(timer);
      resolve();
    });
  });
}

/**
 * 서버 바구니를 이 기기의 바구니와 같게 맞춘다. 서버는 저장된 바구니를 읽어 일정을
 * 만들므로 만들기 직전에 부른다. 하나라도 실패하면 던진다.
 */
export function syncBasket(
  conditions: UpdateBasketConditionsRequest,
  items: BasketItem[],
  token?: string,
): Promise<void> {
  // 만들다 그만두고 곧바로 다시 만들면 두 번이 서로의 항목을 지우고 더한다.
  const run = { isAbandoned: false, done: Promise.resolve() };
  const current = waitFor(previous).then(() =>
    matchBasket(conditions, items, token, run),
  );
  run.done = current.catch(() => {});
  previous = run;
  return current;
}
