import { usePathname } from "next/navigation";

// Vercel에서 ISR로 첫 화면을 다시 만들 때는 usePathname()이 "/" 대신 "/index"를
// 돌려준다. 하이드레이션은 어긋난 className을 고치지 않으므로 서버에서부터 맞춘다.
export function useRoutePathname(): string {
  const pathname = usePathname();
  return pathname === "/index" ? "/" : pathname;
}
