"use client";

import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "@/lib/utils";

interface RangeSliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  onValueChange: (value: number) => void;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
}

/**
 * Sleek single-thumb slider (Base UI) styled with semantic theme tokens.
 */
function Slider({
  value,
  min,
  max,
  step = 1,
  onValueChange,
  ariaLabel,
  className,
  disabled,
}: RangeSliderProps) {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(next) => {
        const numeric = Array.isArray(next) ? next[0] : next;
        if (typeof numeric === "number" && Number.isFinite(numeric)) {
          onValueChange(numeric);
        }
      }}
      className={cn(
        "relative flex w-full touch-none select-none items-center py-1.5 data-disabled:opacity-45",
        className
      )}
    >
      <SliderPrimitive.Control className="relative flex w-full cursor-pointer items-center data-disabled:cursor-not-allowed">
        <SliderPrimitive.Track className="relative h-1.5 w-full overflow-hidden rounded-full bg-border/80">
          <SliderPrimitive.Indicator className="h-full rounded-full bg-primary" />
        </SliderPrimitive.Track>
        <SliderPrimitive.Thumb
          aria-label={ariaLabel}
          className="block size-3.5 rounded-full border-2 border-primary bg-card shadow-xs outline-none transition-transform hover:scale-110 focus-visible:ring-3 focus-visible:ring-ring/40 active:scale-105"
        />
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
