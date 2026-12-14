import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

const getOptionValue = (option, valueKey) => {
  if (option == null) return "";
  if (typeof option !== "object") return option;
  return option[valueKey] ?? option.value;
};

const getOptionLabel = (option, labelKey) => {
  if (option == null) return "";
  if (typeof option !== "object") return option;
  return option[labelKey] ?? option.label;
};

const CustomSelect = ({
  id,
  ariaLabel,
  value,
  onChange,
  options = [],
  placeholder = "Select option",
  disabled = false,
  valueKey = "id",
  labelKey = "name",
  className = "",
  buttonClassName = "",
  menuClassName = "",
  optionClassName = "",
  emptyMessage = "No options available",
  menuPlacement = "bottom",
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const menuId = useId();
  const dropdownRef = useRef(null);
  const menuRef = useRef(null);
  const positionFrameRef = useRef(null);
  const [menuStyle, setMenuStyle] = useState(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      const clickedInsideTrigger = dropdownRef.current?.contains(event.target);
      const clickedInsideMenu = menuRef.current?.contains(event.target);
      if (!clickedInsideTrigger && !clickedInsideMenu) {
        setIsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const normalizedOptions = useMemo(
    () =>
      (Array.isArray(options) ? options : []).map((option) => ({
        raw: option,
        value: String(getOptionValue(option, valueKey) ?? ""),
        label: String(getOptionLabel(option, labelKey) ?? ""),
      })),
    [labelKey, options, valueKey]
  );

  const selectedIndex = normalizedOptions.findIndex((option) => option.value === String(value ?? ""));
  const selectedOption = normalizedOptions[selectedIndex];

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    const positionMenu = () => {
      const rect = dropdownRef.current?.getBoundingClientRect();
      if (!rect) return;
      const above = Math.max(0, rect.top - 8);
      const below = Math.max(0, window.innerHeight - rect.bottom - 8);
      const top = menuPlacement === "top" || (below < Math.min(240, normalizedOptions.length * 34 + 8) && above > below);
      const nextStyle = {
        position: "fixed",
        left: rect.left,
        top: top ? rect.top - 4 : rect.bottom + 4,
        width: rect.width,
        maxHeight: Math.min(240, top ? above : below),
        zIndex: 1000,
        transform: top ? "translateY(-100%)" : "none",
      };
      setMenuStyle((current) => current
        && current.left === nextStyle.left
        && current.top === nextStyle.top
        && current.width === nextStyle.width
        && current.maxHeight === nextStyle.maxHeight
        && current.transform === nextStyle.transform
        ? current
        : nextStyle);
    };
    const updateMenuStyle = () => {
      if (positionFrameRef.current !== null) return;
      positionFrameRef.current = requestAnimationFrame(() => {
        positionFrameRef.current = null;
        positionMenu();
      });
    };

    positionMenu();
    window.addEventListener("resize", updateMenuStyle);
    window.addEventListener("scroll", updateMenuStyle, true);

    return () => {
      window.removeEventListener("resize", updateMenuStyle);
      window.removeEventListener("scroll", updateMenuStyle, true);
      if (positionFrameRef.current !== null) {
        cancelAnimationFrame(positionFrameRef.current);
        positionFrameRef.current = null;
      }
    };
  }, [isOpen, menuPlacement, normalizedOptions.length]);

  useEffect(() => {
    if (!isOpen || activeIndex < 0) return;
    menuRef.current?.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [isOpen, activeIndex, menuStyle]);

  const handleSelect = (nextValue) => {
    onChange?.(nextValue);
    setIsOpen(false);
  };

  const handleKeyDown = (event) => {
    if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
    } else if (event.key === "Tab") {
      setIsOpen(false);
    } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const down = event.key === "ArrowDown";
      if (!normalizedOptions.length) return;
      if (!isOpen) {
        setActiveIndex(selectedIndex >= 0 ? selectedIndex : down ? 0 : normalizedOptions.length - 1);
        setIsOpen(true);
      } else {
        setActiveIndex((index) => Math.max(0, Math.min(normalizedOptions.length - 1, index + (down ? 1 : -1))));
      }
    } else if ((event.key === "Enter" || event.key === " ") && isOpen && normalizedOptions[activeIndex]) {
      event.preventDefault();
      handleSelect(normalizedOptions[activeIndex].value);
    }
  };

  return (
    <div className={`relative overflow-visible ${className || "w-full"}`} ref={dropdownRef} data-no-auto-translate="true">
      <button
        id={id}
        type="button"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={isOpen && !disabled}
        aria-controls={isOpen ? menuId : undefined}
        aria-activedescendant={isOpen && normalizedOptions[activeIndex] ? `${menuId}-${activeIndex}` : undefined}
        disabled={disabled}
        onClick={() => { setActiveIndex(selectedIndex); setIsOpen((open) => !open); }}
        onKeyDown={handleKeyDown}
        className={`flex w-full items-center justify-between rounded-lg border bg-white px-2.5 py-2 text-left shadow-sm transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-accent ${
          disabled
            ? "cursor-not-allowed border-slate-200 bg-slate-50 opacity-70"
            : "border-slate-300 hover:border-border-strong"
        } ${buttonClassName}`}
      >
        <span className={`truncate text-xs ${selectedOption ? "font-medium text-slate-700" : "text-slate-600"}`}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          size={14}
          className={`shrink-0 text-slate-600 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`}
        />
      </button>

      {isOpen && !disabled && menuStyle
        ? createPortal(
            <div
              id={menuId}
              role="listbox"
              aria-label={ariaLabel || placeholder}
              ref={menuRef}
              style={menuStyle}
              className={`custom-select-menu max-h-60 overflow-y-auto rounded-lg border border-slate-100 bg-white py-1 shadow-lg ${menuClassName}`}
            >
              {normalizedOptions.length === 0 ? (
                <div className="px-3 py-2 text-center text-xs text-slate-500">{emptyMessage}</div>
              ) : (
                normalizedOptions.map((option, index) => {
                  const isSelected = String(option.value) === String(value ?? "");
                  return (
                    <button
                      key={`${option.value}-${option.label}`}
                      id={`${menuId}-${index}`}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      tabIndex={-1}
                      onClick={() => handleSelect(option.value)}
                      className={`custom-select-option flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors hover:bg-slate-50 ${
                        isSelected ? "bg-accent-soft/50 font-bold text-accent" : "font-medium text-slate-700"
                      } ${index === activeIndex ? "ring-1 ring-inset ring-accent" : ""
                      } ${optionClassName}`}
                    >
                      <span className="truncate">{option.label}</span>
                      {isSelected ? <Check size={14} className="shrink-0 text-accent" /> : null}
                    </button>
                  );
                })
              )}
            </div>,
            document.body
          )
        : null}
    </div>
  );
};

export default CustomSelect;
