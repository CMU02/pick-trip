import { PAGE_CLASS } from "@/components/PageHeading";
import { cn } from "@/lib/utils";

const BAR_CLASS = "rounded-md bg-muted";

export default function Loading() {
  return (
    <main className={cn(PAGE_CLASS, "md:pt-8")}>
      <div role="status" className="motion-safe:animate-pulse">
        <span className="sr-only">일정을 불러오고 있어요</span>
        <div className={cn(BAR_CLASS, "h-7 w-28")} />
        <div className="mt-10 border-b border-border pb-6 md:mt-14">
          <div className={cn(BAR_CLASS, "h-9 w-72 max-w-full")} />
          <div className={cn(BAR_CLASS, "mt-2 h-5 w-56")} />
        </div>
        <div className="mt-6 flex flex-col gap-6 md:mt-8 lg:grid lg:grid-cols-2 lg:gap-8">
          <div
            className={cn(BAR_CLASS, "h-60 rounded-xl lg:order-1 lg:h-96")}
          />
          <div className="flex flex-col gap-6">
            {["w-40", "w-52", "w-36"].map((width) => (
              <div key={width} className="flex items-center gap-4">
                <div className={cn(BAR_CLASS, "h-14 w-[72px]")} />
                <div className={cn(BAR_CLASS, "h-5", width)} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
