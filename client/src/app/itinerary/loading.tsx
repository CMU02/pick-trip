import { PAGE_CLASS } from "@/components/PageHeading";
import { CARD_CLASS } from "@/components/surfaceStyles";
import { cn } from "@/lib/utils";

const BAR_CLASS = "rounded-md bg-muted";

// 만들기 전 화면(PreGenerateView)과 같은 자리를 잡아 두어 내용이 나올 때 튀지 않게 한다.
export default function Loading() {
  return (
    <main className={PAGE_CLASS}>
      <div role="status" className="motion-safe:animate-pulse">
        <span className="sr-only">불러오고 있어요</span>
        <div className={cn(BAR_CLASS, "h-9 w-64 max-w-full")} />
        <div className={cn(BAR_CLASS, "mt-2 h-5 w-96 max-w-full")} />
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_348px] lg:gap-8">
          <div
            className={cn(CARD_CLASS, "divide-y divide-border px-5 md:px-6")}
          >
            {["w-40", "w-52", "w-36"].map((width) => (
              <div key={width} className="flex items-center gap-4 py-5">
                <div className={cn(BAR_CLASS, "h-14 w-[72px]")} />
                <div className={cn(BAR_CLASS, "h-5", width)} />
              </div>
            ))}
          </div>
          <div className={cn(CARD_CLASS, "flex flex-col gap-4 p-5 md:p-6")}>
            <div className={cn(BAR_CLASS, "h-6 w-24")} />
            <div className={cn(BAR_CLASS, "h-5")} />
            <div className={cn(BAR_CLASS, "h-5")} />
            <div className={cn(BAR_CLASS, "h-5")} />
            <div className={cn(BAR_CLASS, "h-11")} />
          </div>
        </div>
      </div>
    </main>
  );
}
