"use client";

import {
  Children,
  isValidElement,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import type { CSSProperties, KeyboardEvent, ReactNode } from "react";

type SelectOption = { value: string; label: ReactNode; disabled?: boolean };

export function ViSelect({
  id,
  label,
  value,
  onValueChange,
  children,
  disabled = false,
}: {
  id?: string;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  const generatedId = useId();
  const triggerId = id || generatedId;
  const menuId = `${triggerId}-list`;
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLUListElement>(null);
  const typeahead = useRef({ text: "", time: 0 });
  const options: SelectOption[] = Children.toArray(children).flatMap(
    (child) => {
      if (
        !isValidElement<{
          value: string;
          children: ReactNode;
          disabled?: boolean;
        }>(child)
      )
        return [];
      return [
        {
          value: child.props.value,
          label: child.props.children,
          disabled: child.props.disabled,
        },
      ];
    },
  );
  const selectedIndex = options.findIndex((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const [placement, setPlacement] = useState({ side: "bottom", height: 260 });
  const expanded = open && !disabled;

  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  function updatePlacement() {
    const bounds = trigger.current?.getBoundingClientRect();
    if (!bounds) return;
    const below = window.innerHeight - bounds.bottom - 16;
    const above = bounds.top - 16;
    const side = below < 220 && above > below ? "top" : "bottom";
    setPlacement({
      side,
      height: Math.max(44, Math.min(260, side === "top" ? above : below)),
    });
  }

  function showMenu(index = selectedIndex) {
    updatePlacement();
    setActiveIndex(
      index >= 0 && !options[index]?.disabled
        ? index
        : options.findIndex((option) => !option.disabled),
    );
    setOpen(true);
  }

  function choose(index: number) {
    const option = options[index];
    if (!option || option.disabled) return;
    onValueChange(option.value);
    setOpen(false);
    trigger.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key === "Escape") {
      setOpen(false);
      event.preventDefault();
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (expanded) choose(activeIndex);
      else showMenu();
      return;
    }
    const enabled = options
      .map((option, index) => (option.disabled ? -1 : index))
      .filter((index) => index >= 0);
    if (["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const current = enabled.indexOf(activeIndex);
      let next = activeIndex;
      if (event.key === "Home") next = enabled[0];
      if (event.key === "End") next = enabled[enabled.length - 1];
      if (event.key === "ArrowDown")
        next = enabled[Math.min(enabled.length - 1, current + 1)];
      if (event.key === "ArrowUp") next = enabled[Math.max(0, current - 1)];
      if (expanded) setActiveIndex(next);
      else
        showMenu(
          event.key === "Home" || event.key === "End" ? next : selectedIndex,
        );
      return;
    }
    if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const now = Date.now();
      typeahead.current = {
        text:
          now - typeahead.current.time < 700
            ? typeahead.current.text + event.key
            : event.key,
        time: now,
      };
      const match = options.findIndex(
        (option) =>
          !option.disabled &&
          String(option.label)
            .toLowerCase()
            .startsWith(typeahead.current.text.toLowerCase()),
      );
      if (match >= 0) {
        event.preventDefault();
        if (expanded) setActiveIndex(match);
        else showMenu(match);
      }
    }
  }

  useEffect(() => {
    if (!expanded) return;
    function dismiss(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    window.addEventListener("resize", updatePlacement);
    window.addEventListener("scroll", updatePlacement, true);
    return () => {
      document.removeEventListener("pointerdown", dismiss);
      window.removeEventListener("resize", updatePlacement);
      window.removeEventListener("scroll", updatePlacement, true);
    };
  }, [expanded]);

  useEffect(() => {
    if (!expanded) return;
    const item = menu.current?.children[activeIndex] as HTMLElement | undefined;
    const list = menu.current;
    if (!item || !list) return;
    if (item.offsetTop < list.scrollTop) list.scrollTop = item.offsetTop;
    if (
      item.offsetTop + item.offsetHeight >
      list.scrollTop + list.clientHeight
    ) {
      list.scrollTop = item.offsetTop + item.offsetHeight - list.clientHeight;
    }
  }, [expanded, activeIndex]);

  return (
    <div className="vi-select" ref={root}>
      <button
        id={triggerId}
        ref={trigger}
        type="button"
        className="vi-select-trigger"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={expanded}
        aria-controls={expanded ? menuId : undefined}
        aria-activedescendant={
          expanded && activeIndex >= 0 ? `${menuId}-${activeIndex}` : undefined
        }
        disabled={disabled}
        onClick={() => (expanded ? setOpen(false) : showMenu())}
        onKeyDown={handleKeyDown}
        onBlur={(event) => {
          if (!root.current?.contains(event.relatedTarget as Node))
            setOpen(false);
        }}
      >
        <span>{options[selectedIndex]?.label ?? "请选择"}</span>
      </button>
      {expanded && (
        <ul
          id={menuId}
          ref={menu}
          className="vi-select-menu"
          role="listbox"
          aria-label={label}
          data-side={placement.side}
          style={
            { "--select-height": `${placement.height}px` } as CSSProperties
          }
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${menuId}-${index}`}
              role="option"
              className="vi-select-option"
              aria-selected={option.value === value}
              aria-disabled={Boolean(option.disabled)}
              data-focused={index === activeIndex}
              onPointerMove={() => !option.disabled && setActiveIndex(index)}
              onPointerDown={(event) => event.preventDefault()}
              onClick={(event) => {
                event.preventDefault();
                choose(index);
              }}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
