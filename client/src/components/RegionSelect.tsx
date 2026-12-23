"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { groupByArea, type RegionOption } from "@/lib/regions";
import { cn } from "@/lib/utils";

interface RegionSelectProps {
  options: RegionOption[];
  /** 고른 지역의 id. null이면 전체. */
  value: string | null;
  onChange: (id: string | null) => void;
  className?: string;
}

const ALL_LABEL = "모든 지역";

// 검색해서 고르는 지역 선택. 지역이 늘어도 자리를 더 차지하지 않는다.
// 초점은 검색창에 둔 채 화살표로 옮기고(aria-activedescendant) Enter로 고른다.
export function RegionSelect({
  options,
  value,
  onChange,
  className,
}: RegionSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const keyword = query.trim().toLowerCase();
  const groups = groupByArea(
    options.filter((option) => option.name.toLowerCase().includes(keyword)),
  );
  const hasAll = keyword === "";
  // 화면에 보이는 순서. 전체는 검색하지 않을 때만 맨 위에 있다.
  const visible: { id: string | null; name: string }[] = [
    ...(hasAll ? [{ id: null, name: ALL_LABEL }] : []),
    ...groups.flatMap((group) => group.regions),
  ];
  // 열어 둔 채 목록이 줄어도 없는 항목을 가리키지 않게 한다.
  const currentIndex = Math.min(activeIndex, Math.max(0, visible.length - 1));
  const selected = options.find((option) => option.id === value);
  const optionId = (index: number) => `${id}-option-${index}`;

  function handleOpenChange(open: boolean) {
    setIsOpen(open);
    if (!open) return;
    setQuery("");
    const all: (string | null)[] = [
      null,
      ...groupByArea(options).flatMap((group) =>
        group.regions.map((region) => region.id),
      ),
    ];
    setActiveIndex(Math.max(0, all.indexOf(value)));
  }

  function choose(next: string | null) {
    onChange(next);
    setIsOpen(false);
  }

  function moveTo(index: number) {
    setActiveIndex(index);
    listRef.current
      ?.querySelector(`[id="${optionId(index)}"]`)
      ?.scrollIntoView?.({ block: "nearest" });
  }

  function handleKeyDown(event: KeyboardEvent) {
    // 한글을 조합하는 중의 Enter는 글자를 확정하는 것이라 고르지 않는다.
    if (event.nativeEvent.isComposing || visible.length === 0) return;
    const last = visible.length - 1;
    if (event.key === "ArrowDown") {
      moveTo(currentIndex >= last ? 0 : currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      moveTo(currentIndex <= 0 ? last : currentIndex - 1);
    } else if (event.key === "Enter") {
      choose(visible[currentIndex].id);
    } else {
      return;
    }
    event.preventDefault();
  }

  function renderOption(option: { id: string | null; name: string }) {
    const index = visible.findIndex((item) => item.id === option.id);
    const isSelected = option.id === value;
    return (
      // biome-ignore lint/a11y/useKeyWithClickEvents: 키보드는 초점이 있는 검색창이 맡는다
      // biome-ignore lint/a11y/useFocusableInteractive: 초점은 검색창에 두고 aria-activedescendant로 알린다
      <div
        key={option.id ?? "all"}
        id={optionId(index)}
        role="option"
        aria-selected={isSelected}
        onClick={() => choose(option.id)}
        onPointerMove={(event) => {
          // 손가락으로 목록을 넘길 때는 옮기지 않는다.
          if (event.pointerType === "mouse") setActiveIndex(index);
        }}
        className={cn(
          "flex min-h-11 cursor-pointer items-center justify-between rounded-md px-2.5 text-sm md:min-h-9",
          index === currentIndex && "bg-accent",
          isSelected && "font-semibold",
        )}
      >
        {option.name}
        {isSelected && <Icon name="check" size={16} />}
      </div>
    );
  }

  return (
    <Popover open={isOpen} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          aria-label={`지역 선택, ${selected?.name ?? ALL_LABEL}`}
          className={cn("min-w-36 justify-between", className)}
        >
          {selected?.name ?? ALL_LABEL}
          <Icon
            name="chevron-down"
            size={16}
            className="text-muted-foreground"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="지역 선택">
        <div className="flex h-12 items-center gap-2 border-b border-border px-3 has-focus-visible:border-foreground md:h-11">
          <Icon
            name="search"
            size={16}
            className="flex-none text-muted-foreground"
          />
          <input
            type="text"
            role="combobox"
            aria-label="지역 검색"
            aria-expanded="true"
            aria-controls={`${id}-list`}
            aria-activedescendant={
              visible.length > 0 ? optionId(currentIndex) : undefined
            }
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="지역 이름 검색"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            // 16px보다 작으면 iOS가 화면을 확대한다.
            className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm pointer-coarse:text-base"
          />
        </div>
        <div
          ref={listRef}
          id={`${id}-list`}
          role="listbox"
          aria-label="지역"
          className="max-h-72 overflow-y-auto overscroll-contain p-1"
        >
          {hasAll && renderOption({ id: null, name: ALL_LABEL })}
          {groups.map((group) => (
            // biome-ignore lint/a11y/useSemanticElements: listbox 안의 묶음은 fieldset으로 쓸 수 없다
            <div key={group.area} role="group" aria-label={group.area}>
              <p
                aria-hidden="true"
                className="px-2.5 pt-3 pb-1 text-xs font-medium text-muted-foreground"
              >
                {group.area}
              </p>
              {group.regions.map(renderOption)}
            </div>
          ))}
        </div>
        {/* 내용이 바뀔 때 낭독기가 읽도록 자리는 늘 둔다. */}
        <p
          role="status"
          className="px-3 text-center text-sm text-muted-foreground not-empty:pt-1 not-empty:pb-6"
        >
          {visible.length === 0 && `'${query.trim()}' 지역은 아직 없어요`}
        </p>
      </PopoverContent>
    </Popover>
  );
}
