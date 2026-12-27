import { cn } from "@/lib/utils";

const BAR_CLASS = "rounded-md bg-muted";

/** 일정이 나올 자리. 제목, 날 단추, 시간표의 자리를 잡아 두어 내용이 나올 때 튀지 않게 한다. */
export function ItinerarySkeleton() {
  return (
    <div
      role="status"
      className="mx-auto w-full max-w-[720px] px-4 pt-6 pb-10 motion-safe:animate-pulse md:px-8 lg:px-6 xl:px-10"
    >
      <span className="sr-only">일정을 불러오고 있어요</span>
      <div className={cn(BAR_CLASS, "h-9 w-56 max-w-full")} />
      <div className={cn(BAR_CLASS, "mt-2 h-5 w-72 max-w-full")} />
      <div className={cn(BAR_CLASS, "mt-6 h-10 w-52 max-w-full")} />
      <div className="mt-8 flex flex-col gap-8">
        {["w-40", "w-52", "w-36"].map((width) => (
          <div key={width} className="flex items-center gap-4">
            <div className={cn(BAR_CLASS, "h-5 w-11")} />
            <div className={cn(BAR_CLASS, "h-14 w-[72px]")} />
            <div className={cn(BAR_CLASS, "h-5", width)} />
          </div>
        ))}
      </div>
    </div>
  );
}
