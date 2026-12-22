"use client";

import { cva, type VariantProps } from "class-variance-authority";
import { Slot } from "radix-ui";
import * as React from "react";

import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { cn } from "@/lib/utils";

const SIDEBAR_NAME = "사이드바";
const EDITABLE_SELECTOR =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])";

interface SidebarContextValue {
  isCollapsed: boolean;
  isMobile: boolean;
  isMobileOpen: boolean;
  setIsMobileOpen: (isOpen: boolean) => void;
  // 서랍을 닫으면 초점을 돌려줄 버튼.
  mobileTriggerRef: React.RefObject<HTMLButtonElement | null>;
  toggleSidebar: () => void;
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null);

function useSidebar() {
  const context = React.useContext(SidebarContext);
  if (!context) {
    throw new Error("useSidebar는 SidebarProvider 안에서만 쓸 수 있습니다");
  }
  return context;
}

// 접힌 모습은 모두 <html data-sidebar="collapsed">를 보고 CSS로 정한다. React
// 상태로 정하면 하이드레이션 전까지 펼친 모습이 보인다. isCollapsed는 이름과 도움말에만 쓴다.
function SidebarProvider({
  isCollapsed,
  onCollapsedChange,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  isCollapsed: boolean;
  onCollapsedChange: (isCollapsed: boolean) => void;
}) {
  const isMobile = useIsMobile();
  const [isMobileOpen, setIsMobileOpen] = React.useState(false);
  const mobileTriggerRef = React.useRef<HTMLButtonElement>(null);

  // 서랍을 연 채 화면이 넓어지면, 다시 좁아졌을 때 저절로 열리지 않게 닫는다.
  if (!isMobile && isMobileOpen) setIsMobileOpen(false);

  const toggleSidebar = () => {
    if (isMobile) setIsMobileOpen(!isMobileOpen);
    else onCollapsedChange(!isCollapsed);
  };

  return (
    <SidebarContext.Provider
      value={{
        isCollapsed,
        isMobile,
        isMobileOpen,
        setIsMobileOpen,
        mobileTriggerRef,
        toggleSidebar,
      }}
    >
      <div
        data-slot="sidebar-wrapper"
        className={cn(
          "flex [--sidebar-width:256px] in-data-[sidebar=collapsed]:[--sidebar-width:64px]",
          className,
        )}
        {...props}
      />
    </SidebarContext.Provider>
  );
}

function Sidebar({ children }: { children: React.ReactNode }) {
  const {
    isMobile,
    isMobileOpen,
    setIsMobileOpen,
    mobileTriggerRef,
    toggleSidebar,
  } = useSidebar();

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "b") return;
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) {
        return;
      }
      // 글을 쓰는 중에는 굵게 같은 편집 단축키를 가로채지 않는다.
      const { target } = event;
      if (target instanceof Element && target.closest(EDITABLE_SELECTOR)) {
        return;
      }
      event.preventDefault();
      toggleSidebar();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [toggleSidebar]);

  if (isMobile) {
    return (
      <Sheet open={isMobileOpen} onOpenChange={setIsMobileOpen}>
        <SheetContent
          aria-describedby={undefined}
          className="theme-next bg-sidebar p-3"
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            mobileTriggerRef.current?.focus();
          }}
        >
          <SheetTitle className="sr-only">{SIDEBAR_NAME}</SheetTitle>
          {children}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <aside
      aria-label={SIDEBAR_NAME}
      data-slot="sidebar"
      className="theme-next sticky top-0 z-20 hidden h-dvh w-(--sidebar-width) flex-none flex-col self-start overflow-hidden border-r border-border bg-sidebar p-3 transition-[width] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none md:flex"
    >
      {children}
    </aside>
  );
}

function SidebarMenu({ className, ...props }: React.ComponentProps<"ul">) {
  return (
    <ul
      data-slot="sidebar-menu"
      className={cn("flex flex-col gap-1", className)}
      {...props}
    />
  );
}

// 접혔을 때 눈에는 안 보여도 이름은 남긴다.
function SidebarLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="sidebar-label"
      className={cn(
        "truncate md:in-data-[sidebar=collapsed]:sr-only",
        className,
      )}
      {...props}
    />
  );
}

const sidebarButtonVariants = cva(
  "relative flex flex-none items-center rounded-md text-left text-sm font-medium whitespace-nowrap outline-none transition-colors focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-inset motion-reduce:transition-none [&_svg]:size-[18px] [&_svg]:flex-none",
  {
    variants: {
      variant: {
        default:
          "h-11 w-full gap-3 px-[11px] text-sidebar-foreground hover:bg-[#f0f0f0] aria-[current=page]:bg-sidebar-accent aria-[current=page]:text-sidebar-accent-foreground md:h-10",
        outline:
          "h-11 w-full gap-3 border border-input bg-background px-2.5 text-foreground shadow-xs hover:bg-accent md:h-10",
        icon: "size-11 justify-center text-foreground hover:bg-accent md:size-9",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

// tooltip은 접혀서 이름이 안 보일 때만 뜬다.
function SidebarButton({
  asChild = false,
  variant,
  tooltip,
  className,
  ...props
}: React.ComponentProps<"button"> &
  VariantProps<typeof sidebarButtonVariants> & {
    asChild?: boolean;
    tooltip: string;
  }) {
  const Comp = asChild ? Slot.Root : "button";
  const { isCollapsed, isMobile } = useSidebar();

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Comp
          data-slot="sidebar-button"
          type={asChild ? undefined : "button"}
          className={cn(sidebarButtonVariants({ variant }), className)}
          {...props}
        />
      </TooltipTrigger>
      {isCollapsed && !isMobile && (
        <TooltipContent
          side="right"
          className="bg-[#0a0a0a] font-medium text-white [&_svg]:fill-[#0a0a0a]"
        >
          {tooltip}
        </TooltipContent>
      )}
    </Tooltip>
  );
}

export {
  Sidebar,
  SidebarButton,
  SidebarLabel,
  SidebarMenu,
  SidebarProvider,
  useSidebar,
};
