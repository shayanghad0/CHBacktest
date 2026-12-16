use svg for all icons

You are given a task to integrate an existing React component in the codebase

The codebase should support:
- shadcn project structure  
- Tailwind CSS
- Typescript

If it doesn't, provide instructions on how to setup project via shadcn CLI, install Tailwind or Typescript.

Determine the default path for components and styles. 
If default path for components is not /components/ui, provide instructions on why it's important to create this folder
Copy-paste this component to /components/ui folder:
```tsx
badge-delta.tsx
import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"
import {
  RiArrowDownLine,
  RiArrowDownSFill,
  RiArrowRightLine,
  RiArrowRightSFill,
  RiArrowUpLine,
  RiArrowUpSFill,
} from "@remixicon/react"

const badgeDeltaVariants = cva(
  "inline-flex items-center text-tremor-label font-semibold",
  {
    variants: {
      variant: {
        outline:
          "gap-x-1 rounded-tremor-small px-2 py-1 ring-1 ring-inset ring-border",
        solid: "gap-x-1 rounded-tremor-small px-2 py-1",
        solidOutline:
          "gap-x-1 rounded-tremor-small px-2 py-1 ring-1 ring-inset",
        complex:
          "space-x-2.5 rounded-tremor-default bg-tremor-background py-1 pl-2.5 pr-1 ring-1 ring-inset ring-gray-200 dark:ring-gray-800 dark:bg-dark-tremor-background",
      },
      deltaType: {
        increase: "",
        decrease: "",
        neutral: "",
      },
      iconStyle: {
        filled: "",
        line: "",
      },
    },
    compoundVariants: [
      {
        deltaType: "increase",
        variant: "outline",
        className: "text-emerald-700 dark:text-emerald-500",
      },
      {
        deltaType: "decrease",
        variant: "outline",
        className: "text-red-700 dark:text-red-500",
      },
      {
        deltaType: "neutral",
        variant: "outline",
        className: "text-gray-700 dark:text-gray-400",
      },
      // Solid variants
      {
        deltaType: "increase",
        variant: "solid",
        className:
          "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-500",
      },
      {
        deltaType: "decrease",
        variant: "solid",
        className:
          "bg-red-100 text-red-800 dark:bg-red-400/20 dark:text-red-500",
      },
      {
        deltaType: "neutral",
        variant: "solid",
        className:
          "bg-gray-200/50 text-gray-700 dark:bg-gray-500/30 dark:text-gray-300",
      },
      // Solid outline variants
      {
        deltaType: "increase",
        variant: "solidOutline",
        className:
          "bg-emerald-100 text-emerald-800 ring-emerald-600/10 dark:bg-emerald-400/20 dark:text-emerald-500 dark:ring-emerald-400/20",
      },
      {
        deltaType: "decrease",
        variant: "solidOutline",
        className:
          "bg-red-100 text-red-800 ring-red-600/10 dark:bg-red-400/20 dark:text-red-500 dark:ring-red-400/20",
      },
      {
        deltaType: "neutral",
        variant: "solidOutline",
        className:
          "bg-gray-100 text-gray-700 ring-gray-600/10 dark:bg-gray-500/30 dark:text-gray-300 dark:ring-gray-400/20",
      },
    ],
  },
)

interface BadgeDeltaProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeDeltaVariants> {
  value: string | number
}

const DeltaIcon = ({
  deltaType,
  iconStyle,
}: {
  deltaType: "increase" | "decrease" | "neutral"
  iconStyle: "filled" | "line"
}) => {
  const icons = {
    increase: {
      filled: RiArrowUpSFill,
      line: RiArrowUpLine,
    },
    decrease: {
      filled: RiArrowDownSFill,
      line: RiArrowDownLine,
    },
    neutral: {
      filled: RiArrowRightSFill,
      line: RiArrowRightLine,
    },
  }

  const Icon = icons[deltaType][iconStyle]
  return <Icon className="-ml-0.5 size-4" aria-hidden={true} />
}

export function BadgeDelta({
  className,
  variant = "outline",
  deltaType = "neutral",
  iconStyle = "filled",
  value,
  ...props
}: BadgeDeltaProps) {
  if (variant === "complex") {
    return (
      <span
        className={cn(badgeDeltaVariants({ variant, className }))}
        {...props}
      >
        <span
          className={cn(
            "text-tremor-label font-semibold",
            deltaType === "increase" &&
              "text-emerald-700 dark:text-emerald-500",
            deltaType === "decrease" && "text-red-700 dark:text-red-500",
            deltaType === "neutral" &&
              "text-tremor-content-emphasis dark:text-dark-tremor-content-emphasis",
          )}
        >
          {value}
        </span>
        <span
          className={cn(
            "rounded-tremor-small px-2 py-1 text-tremor-label font-medium",
            deltaType === "increase" && "bg-emerald-100 dark:bg-emerald-400/10",
            deltaType === "decrease" && "bg-red-100 dark:bg-red-400/10",
            deltaType === "neutral" &&
              "bg-tremor-background-subtle dark:bg-dark-tremor-background-subtle",
          )}
        >
          <DeltaIcon deltaType={deltaType} iconStyle="line" />
        </span>
      </span>
    )
  }

  return (
    <span
      className={cn(badgeDeltaVariants({ variant, deltaType, className }))}
      {...props}
    >
      <DeltaIcon deltaType={deltaType} iconStyle={iconStyle} />
      {value}
    </span>
  )
}


demo.tsx
import { BadgeDelta } from "@/components/ui/badge-delta"

export function BadgeDeltaSolid() {
  return (
    <div className="flex flex-wrap justify-center gap-4">
      <BadgeDelta 
        variant="solid"
        deltaType="increase"
        iconStyle="line"
        value="9.3%"
      />
      <BadgeDelta 
        variant="solid"
        deltaType="decrease"
        iconStyle="line"
        value="1.9%"
      />
      <BadgeDelta 
        variant="solid"
        deltaType="neutral"
        iconStyle="line"
        value="0.6%"
      />
    </div>
  )
}
```

Install NPM dependencies:
```bash
@remixicon/react, class-variance-authority
```

Extend existing tailwind.config.js with this code:
```js
/** @type {import('tailwindcss').Config} */
module.exports = {
  theme: {
    extend: {
      borderRadius: {
        'tremor-small': '0.375rem',
        'tremor-default': '0.5rem',
      },
      fontSize: {
        'tremor-label': ['0.75rem'],
      },
      colors: {
        tremor: {
          background: {
            subtle: '#f3f4f6',
          },
          'content-emphasis': '#374151',
        },
        'dark-tremor': {
          background: {
            subtle: '#1f2937',
          },
          'content-emphasis': '#d1d5db',
        },
      },
    }
  }
}
```

Extend existing globals.css with this code:
```css
@layer base {
  :root {
    --tremor-ring: 229 231 235;
    --dark-tremor-ring: 31 41 55;
  }

  .dark {
    
    --tremor-ring: 31 41 55;
    --dark-tremor-ring: 229 231 235;
  }
}
```

Implementation Guidelines
 1. Analyze the component structure and identify all required dependencies
 2. Review the component's argumens and state
 3. Identify any required context providers or hooks and install them
 4. Questions to Ask
 - What data/props will be passed to this component?
 - Are there any specific state management requirements?
 - Are there any required assets (images, icons, etc.)?
 - What is the expected responsive behavior?
 - What is the best place to use this component in the app?

Steps to integrate
 0. Copy paste all the code above in the correct directories
 1. Install external dependencies
 2. Fill image assets with Unsplash stock images you know exist
 3. Use lucide-react icons for svgs or logos if component requires them


A set of expandable tabs that show both icon and text when selected. Tabs animate smoothly to expand or collapse on click, and clicking outside collapses any open tab.

Features

Animated Expansion: Smooth animations when revealing tab labels
Space Efficient: Collapses to icons-only when not in use
Click Outside: Automatically collapses when clicking outside
Separator Support: Optional separators between tab groups
Customizable: Supports custom colors and styling
Shadcn/UI Theme: Fully integrated with shadcn/ui theming system
Dark Mode: Built-in dark mode support
Accessible: Keyboard navigation and screen reader friendly

Example Use Cases

Navigation Menus: Compact sidebar navigation
Toolbars: Feature-rich toolbars that save space
Mobile Interfaces: Touch-friendly navigation
Settings Panels: Grouped settings controls
Dashboard Controls: Quick access to main features   
and add advanced React component designed to create an engaging and modern card interface. It features a unique spotlight glow effect that intelligently tracks the mouse pointer across the screen, highlighting the card with a configurable hue. Part of the EaseMize UI library, it supports several preset glow colors, predefined responsive sizes ('sm', 'md', 'lg'), and allows for completely custom dimensions via width, height, or className props. The underlying CSS leverages custom properties for a highly dynamic and performant visual effect.

Interactive Hover Button:
A visually engaging button component that responds to hover with dynamic transitions, adapting smoothly between light and dark modes for enhanced user interactivity.



You are given a task to integrate an existing React component in the codebase

The codebase should support:
- shadcn project structure  
- Tailwind CSS
- Typescript

If it doesn't, provide instructions on how to setup project via shadcn CLI, install Tailwind or Typescript.

Determine the default path for components and styles. 
If default path for components is not /components/ui, provide instructions on why it's important to create this folder
Copy-paste this component to /components/ui folder:
```tsx
background-paths.tsx
"use client";

import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";

function FloatingPaths({ position }: { position: number }) {
    const paths = Array.from({ length: 36 }, (_, i) => ({
        id: i,
        d: `M-${380 - i * 5 * position} -${189 + i * 6}C-${
            380 - i * 5 * position
        } -${189 + i * 6} -${312 - i * 5 * position} ${216 - i * 6} ${
            152 - i * 5 * position
        } ${343 - i * 6}C${616 - i * 5 * position} ${470 - i * 6} ${
            684 - i * 5 * position
        } ${875 - i * 6} ${684 - i * 5 * position} ${875 - i * 6}`,
        color: `rgba(15,23,42,${0.1 + i * 0.03})`,
        width: 0.5 + i * 0.03,
    }));

    return (
        <div className="absolute inset-0 pointer-events-none">
            <svg
                className="w-full h-full text-slate-950 dark:text-white"
                viewBox="0 0 696 316"
                fill="none"
            >
                <title>Background Paths</title>
                {paths.map((path) => (
                    <motion.path
                        key={path.id}
                        d={path.d}
                        stroke="currentColor"
                        strokeWidth={path.width}
                        strokeOpacity={0.1 + path.id * 0.03}
                        initial={{ pathLength: 0.3, opacity: 0.6 }}
                        animate={{
                            pathLength: 1,
                            opacity: [0.3, 0.6, 0.3],
                            pathOffset: [0, 1, 0],
                        }}
                        transition={{
                            duration: 20 + Math.random() * 10,
                            repeat: Number.POSITIVE_INFINITY,
                            ease: "linear",
                        }}
                    />
                ))}
            </svg>
        </div>
    );
}

export function BackgroundPaths({
    title = "Background Paths",
}: {
    title?: string;
}) {
    const words = title.split(" ");

    return (
        <div className="relative min-h-screen w-full flex items-center justify-center overflow-hidden bg-white dark:bg-neutral-950">
            <div className="absolute inset-0">
                <FloatingPaths position={1} />
                <FloatingPaths position={-1} />
            </div>

            <div className="relative z-10 container mx-auto px-4 md:px-6 text-center">
                <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 2 }}
                    className="max-w-4xl mx-auto"
                >
                    <h1 className="text-5xl sm:text-7xl md:text-8xl font-bold mb-8 tracking-tighter">
                        {words.map((word, wordIndex) => (
                            <span
                                key={wordIndex}
                                className="inline-block mr-4 last:mr-0"
                            >
                                {word.split("").map((letter, letterIndex) => (
                                    <motion.span
                                        key={`${wordIndex}-${letterIndex}`}
                                        initial={{ y: 100, opacity: 0 }}
                                        animate={{ y: 0, opacity: 1 }}
                                        transition={{
                                            delay:
                                                wordIndex * 0.1 +
                                                letterIndex * 0.03,
                                            type: "spring",
                                            stiffness: 150,
                                            damping: 25,
                                        }}
                                        className="inline-block text-transparent bg-clip-text 
                                        bg-gradient-to-r from-neutral-900 to-neutral-700/80 
                                        dark:from-white dark:to-white/80"
                                    >
                                        {letter}
                                    </motion.span>
                                ))}
                            </span>
                        ))}
                    </h1>

                    <div
                        className="inline-block group relative bg-gradient-to-b from-black/10 to-white/10 
                        dark:from-white/10 dark:to-black/10 p-px rounded-2xl backdrop-blur-lg 
                        overflow-hidden shadow-lg hover:shadow-xl transition-shadow duration-300"
                    >
                        <Button
                            variant="ghost"
                            className="rounded-[1.15rem] px-8 py-6 text-lg font-semibold backdrop-blur-md 
                            bg-white/95 hover:bg-white/100 dark:bg-black/95 dark:hover:bg-black/100 
                            text-black dark:text-white transition-all duration-300 
                            group-hover:-translate-y-0.5 border border-black/10 dark:border-white/10
                            hover:shadow-md dark:hover:shadow-neutral-800/50"
                        >
                            <span className="opacity-90 group-hover:opacity-100 transition-opacity">
                                Discover Excellence
                            </span>
                            <span
                                className="ml-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-1.5 
                                transition-all duration-300"
                            >
                                →
                            </span>
                        </Button>
                    </div>
                </motion.div>
            </div>
        </div>
    );
}


demo.tsx
import { BackgroundPaths } from "@/components/ui/background-paths"


export function DemoBackgroundPaths() {
    return <BackgroundPaths title="Background Paths" />
}
```

Copy-paste these files for dependencies:
```tsx
shadcn/button
import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-md px-3",
        lg: "h-11 rounded-md px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  },
)
Button.displayName = "Button"

export { Button, buttonVariants }

```

Install NPM dependencies:
```bash
framer-motion, @radix-ui/react-slot, class-variance-authority
```

Implementation Guidelines
 1. Analyze the component structure and identify all required dependencies
 2. Review the component's argumens and state
 3. Identify any required context providers or hooks and install them
 4. Questions to Ask
 - What data/props will be passed to this component?
 - Are there any specific state management requirements?
 - Are there any required assets (images, icons, etc.)?
 - What is the expected responsive behavior?
 - What is the best place to use this component in the app?

Steps to integrate
 0. Copy paste all the code above in the correct directories
 1. Install external dependencies
 2. Fill image assets with Unsplash stock images you know exist
 3. Use lucide-react icons for svgs or logos if component requires them

You are given a task to integrate an existing React component in the codebase

The codebase should support:
- shadcn project structure  
- Tailwind CSS
- Typescript

If it doesn't, provide instructions on how to setup project via shadcn CLI, install Tailwind or Typescript.

Determine the default path for components and styles. 
If default path for components is not /components/ui, provide instructions on why it's important to create this folder
Copy-paste this component to /components/ui folder:
```tsx
theme-toggle.tsx
"use client"

import { useState } from "react"
import { Moon, Sun } from "lucide-react"
import { cn } from "@/lib/utils"

interface ThemeToggleProps {
  className?: string
}

export function ThemeToggle({ className }: ThemeToggleProps) {
  const [isDark, setIsDark] = useState(true)

  // next-themes
  // const { resolvedTheme, setTheme } = useTheme()
  // const isDark = resolvedTheme === "dark"
  // onClick={() => setTheme(isDark ? "light" : "dark")}

  return (
    <div
      className={cn(
        "flex w-16 h-8 p-1 rounded-full cursor-pointer transition-all duration-300",
        isDark 
          ? "bg-zinc-950 border border-zinc-800" 
          : "bg-white border border-zinc-200",
        className
      )}
      onClick={() => setIsDark(!isDark)}
      role="button"
      tabIndex={0}
    >
      <div className="flex justify-between items-center w-full">
        <div
          className={cn(
            "flex justify-center items-center w-6 h-6 rounded-full transition-transform duration-300",
            isDark 
              ? "transform translate-x-0 bg-zinc-800" 
              : "transform translate-x-8 bg-gray-200"
          )}
        >
          {isDark ? (
            <Moon 
              className="w-4 h-4 text-white" 
              strokeWidth={1.5}
            />
          ) : (
            <Sun 
              className="w-4 h-4 text-gray-700" 
              strokeWidth={1.5}
            />
          )}
        </div>
        <div
          className={cn(
            "flex justify-center items-center w-6 h-6 rounded-full transition-transform duration-300",
            isDark 
              ? "bg-transparent" 
              : "transform -translate-x-8"
          )}
        >
          {isDark ? (
            <Sun 
              className="w-4 h-4 text-gray-500" 
              strokeWidth={1.5}
            />
          ) : (
            <Moon 
              className="w-4 h-4 text-black" 
              strokeWidth={1.5}
            />
          )}
        </div>
      </div>
    </div>
  )
}

demo.tsx
import { ThemeToggle } from "@/components/ui/theme-toggle"

function DefaultToggle() {
  return (
    <div className="space-y-2 text-center">
      <div className="flex justify-center">
        <ThemeToggle />
      </div>
    </div>
  )
}

export { DefaultToggle }
```

Install NPM dependencies:
```bash
lucide-react
```

Implementation Guidelines
 1. Analyze the component structure and identify all required dependencies
 2. Review the component's argumens and state
 3. Identify any required context providers or hooks and install them
 4. Questions to Ask
 - What data/props will be passed to this component?
 - Are there any specific state management requirements?
 - Are there any required assets (images, icons, etc.)?
 - What is the expected responsive behavior?
 - What is the best place to use this component in the app?

Steps to integrate
 0. Copy paste all the code above in the correct directories
 1. Install external dependencies
 2. Fill image assets with Unsplash stock images you know exist
 3. Use lucide-react icons for svgs or logos if component requires them

You are given a task to integrate an existing React component in the codebase

The codebase should support:
- shadcn project structure  
- Tailwind CSS
- Typescript

If it doesn't, provide instructions on how to setup project via shadcn CLI, install Tailwind or Typescript.

Determine the default path for components and styles. 
If default path for components is not /components/ui, provide instructions on why it's important to create this folder
Copy-paste this component to /components/ui folder:
```tsx
stat-card.tsx
"use client"

// From chatcn, chat, voice and agent UI for shadcn: https://chatcn.dev

import * as React from "react"
import { forwardRef, createElement, type SVGAttributes, type ForwardRefExoticComponent, type RefAttributes } from "react"
import { cn } from "@/lib/utils"

/** chatcn theme variables and utilities this file uses, light and dark. */
const CHATCN_CSS = ":root{--chatcn-border:var(--chatcn-gray-400);--chatcn-card:oklch(1 0 0);--chatcn-chart-1:oklch(0.560 0.170 255);--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-gray-100:oklch(0.970 0 0);--chatcn-gray-1000:oklch(0.145 0 0);--chatcn-gray-400:oklch(0.910 0 0);--chatcn-gray-700:oklch(0.700 0 0);--chatcn-gray-800:oklch(0.525 0 0);--chatcn-gray-900:oklch(0.440 0 0);--chatcn-green:oklch(0.530 0.130 150);--chatcn-radius-lg:12px;--chatcn-radius-xs:4px;--chatcn-red:oklch(0.560 0.200 27);--chatcn-shadow-sm:0 0 0 1px oklch(0 0 0 / 0.06), 0 1px 2px -1px oklch(0 0 0 / 0.06), 0 2px 4px oklch(0 0 0 / 0.04)}.dark{--chatcn-border:var(--chatcn-gray-400);--chatcn-card:oklch(0.175 0 0);--chatcn-chart-1:oklch(0.700 0.150 252);--chatcn-fg:var(--chatcn-gray-1000);--chatcn-fg-faint:var(--chatcn-gray-700);--chatcn-fg-muted:var(--chatcn-gray-900);--chatcn-fg-subtle:var(--chatcn-gray-800);--chatcn-fill:var(--chatcn-gray-100);--chatcn-gray-100:oklch(0.195 0 0);--chatcn-gray-1000:oklch(0.970 0 0);--chatcn-gray-400:oklch(0.285 0 0);--chatcn-gray-700:oklch(0.500 0 0);--chatcn-gray-800:oklch(0.620 0 0);--chatcn-gray-900:oklch(0.720 0 0);--chatcn-green:oklch(0.760 0.150 152);--chatcn-red:oklch(0.700 0.175 22);--chatcn-shadow-sm:0 0 0 1px oklch(1 0 0 / 0.08), inset 0 1px 0 oklch(1 0 0 / 0.03), 0 2px 4px oklch(0 0 0 / 0.4)}"
if (typeof document !== "undefined" && !document.getElementById("chatcn-stat-card")) {
  const style = document.createElement("style")
  style.id = "chatcn-stat-card"
  style.textContent = CHATCN_CSS
  document.head.appendChild(style)
}

/* -------------------------------------------------------------------------------------------------
 * Group: a row of stats split by hairlines instead of nested cards.
 * -----------------------------------------------------------------------------------------------*/

export function StatCardGroup({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of figures, not form controls
    <div
      data-slot="stat-card-group"
      role="group"
      className={cn(
        "rounded-(--chatcn-radius-lg) bg-(color:--chatcn-card) shadow-(--chatcn-shadow-sm) flex min-w-0 flex-wrap overflow-hidden",
        // Hairlines between cells, however they wrap: every cell draws its start and top edge and
        // pulls back 1 px, so the outer edges fall outside the clip.
        "[&>[data-slot=stat-card]]:-ms-px [&>[data-slot=stat-card]]:-mt-px [&>[data-slot=stat-card]]:flex-[1_1_11rem]",
        "[&>[data-slot=stat-card]]:border-(color:--chatcn-border) [&>[data-slot=stat-card]]:border-s [&>[data-slot=stat-card]]:border-t",
        "[&>[data-slot=stat-card]]:rounded-none [&>[data-slot=stat-card]]:shadow-none",
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
}

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

export type StatValueFormat = "number" | "compact" | "percent" | "currency"

export interface StatDelta {
  /** Signed change. `0.124` with `format="percent"` reads +12.4%. */
  value: number
  format?: StatValueFormat
  /** The period it compares against: "vs last week". */
  label?: string
}

export interface StatCardProps extends Omit<React.ComponentProps<"div">, "children"> {
  label: React.ReactNode
  /** The figure. Numbers are formatted with `format`; strings render as is. */
  value?: number | string | null
  format?: StatValueFormat
  /** Unit after the value, joined with a non-breaking space. */
  unit?: string
  currency?: string
  locale?: string
  delta?: StatDelta
  /** Which direction is good news. Picks the delta tone. Defaults to `up`. */
  goodDirection?: "up" | "down" | "neutral"
  /** Recent values, oldest first. Drawn as a sparkline; the last point is the current value. */
  trend?: number[]
  /** One quiet line under the value. */
  hint?: React.ReactNode
  loading?: boolean
  streaming?: boolean
  size?: "default" | "lg"
  variant?: "card" | "plain"
}

function formatValue(
  value: number,
  format: StatValueFormat = "number",
  { currency = "USD", locale = "en-US", signed = false } = {},
) {
  const options: Intl.NumberFormatOptions =
    format === "currency"
      ? { style: "currency", currency, minimumFractionDigits: 0, maximumFractionDigits: 2 }
      : format === "percent"
        ? { style: "percent", maximumFractionDigits: 1 }
        : format === "compact"
          ? { notation: "compact", maximumFractionDigits: 1 }
          : { maximumFractionDigits: 2 }
  return new Intl.NumberFormat(locale, {
    ...options,
    ...(signed ? { signDisplay: "exceptZero" } : {}),
  }).format(value)
}

interface IconProps extends SVGAttributes<SVGSVGElement> {
  /** Width and height. Number means px. Default 24. */
  size?: number | string
  /** Stroke width in viewBox units (24 grid). Default 1.5. */
  strokeWidth?: number | string
  /** Keep the rendered stroke at `strokeWidth` px at any size. */
  absoluteStrokeWidth?: boolean
  /** Stroke color. Default currentColor. */
  color?: string
  /** Accessible name. Renders <title> and sets role="img"; without it the icon is aria-hidden. */
  title?: string
}

type Icon = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>

/** Shape elements an icon may contain. */
type IconElement = "path" | "circle" | "rect" | "ellipse" | "line" | "polyline" | "polygon"

/** An icon's drawing: a flat list of [element, attributes] pairs, lucide compatible. */
type IconNode = ReadonlyArray<readonly [IconElement, Readonly<Record<string, string>>]>

const toPascal = (name: string): string =>
  name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("")

/**
 * Builds a React icon component from an icon node.
 * `name` is the kebab-case icon name, used for the class `chatcn-icon-<name>` and displayName.
 */
function createIcon(name: string, iconNode: IconNode): Icon {
  // biome-ignore lint/correctness/noComponentHookFactories: runs once per icon at module load
  const Component = forwardRef<SVGSVGElement, IconProps>(function ChatcnIcon(
    {
      size = 24,
      strokeWidth = 1.5,
      absoluteStrokeWidth = false,
      color = "currentColor",
      title,
      className,
      children,
      ...rest
    },
    ref,
  ) {
    const stroke = absoluteStrokeWidth
      ? (Number(strokeWidth) * 24) / Number.parseFloat(String(size))
      : strokeWidth
    const labelled = Boolean(title || rest["aria-label"] || rest["aria-labelledby"])
    return createElement(
      "svg",
      {
        ref,
        xmlns: "http://www.w3.org/2000/svg",
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: stroke,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "data-slot": "icon",
        className: className
          ? `chatcn-icon chatcn-icon-${name} ${className}`
          : `chatcn-icon chatcn-icon-${name}`,
        ...(labelled ? { role: "img" } : { "aria-hidden": true }),
        ...rest,
      },
      title ? createElement("title", null, title) : null,
      ...iconNode.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs })),
      children,
    )
  })
  Component.displayName = `${toPascal(name)}Icon`
  return Component
}

const iconNode: IconNode = [
  ["path", {"d":"M5 12h14"}],
]

const MinusIcon: Icon = /* @__PURE__ */ createIcon("minus", iconNode)

const iconNode2: IconNode = [
  ["path", {"d":"M7 7h7.5A2.5 2.5 0 0 1 17 9.5V17"}],
  ["path", {"d":"m7 17 6.46-6.46"}],
]

const ArrowUpRightIcon: Icon = /* @__PURE__ */ createIcon("arrow-up-right", iconNode2)

const iconNode3: IconNode = [
  ["path", {"d":"M17 7v7.5a2.5 2.5 0 0 1-2.5 2.5H7"}],
  ["path", {"d":"m7 7 6.46 6.46"}],
]

const ArrowDownRightIcon: Icon = /* @__PURE__ */ createIcon("arrow-down-right", iconNode3)

/* -------------------------------------------------------------------------------------------------
 * Helpers
 * -----------------------------------------------------------------------------------------------*/

const NBSP = " "

/* -------------------------------------------------------------------------------------------------
 * Sparkline
 * -----------------------------------------------------------------------------------------------*/

export interface SparklineProps extends Omit<React.ComponentProps<"svg">, "values"> {
  values: number[]
  /** Draw a 10% wash under the line. */
  area?: boolean
}

/** 2 px line in a quiet gray, the latest point in ink. Scales to its box without stretching strokes. */
export function Sparkline({ values, area = true, className, ...props }: SparklineProps) {
  const points = values.filter((v) => Number.isFinite(v))
  if (points.length < 2) {
    return <svg aria-hidden="true" className={cn("h-8 w-24", className)} {...props} />
  }
  const min = Math.min(...points)
  const max = Math.max(...points)
  const span = max - min || 1
  // 100 x 32 box with 3 units of air so the end dot is never clipped.
  const xy = points.map((v, i) => [
    (i / (points.length - 1)) * 94 + 3,
    29 - ((v - min) / span) * 26,
  ])
  const d = xy.map(([x, y], i) => `${i === 0 ? "M" : "L"}${x},${y}`).join("")
  const [lx, ly] = xy[xy.length - 1] as [number, number]
  const [fx] = xy[0] as [number, number]
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 100 32"
      preserveAspectRatio="none"
      data-slot="sparkline"
      className={cn("h-8 w-24 overflow-visible", className)}
      {...props}
    >
      {area ? (
        <path d={`${d}L${lx},32L${fx},32Z`} fill="var(--chatcn-chart-1)" opacity="0.12" />
      ) : null}
      <path
        d={d}
        fill="none"
        stroke="var(--chatcn-chart-1)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      {/* A non-scaling dot: a zero-length round-capped line keeps its shape in a stretched box. */}
      <path
        d={`M${lx},${ly}h0`}
        stroke="var(--chatcn-card)"
        strokeWidth="9"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <path
        d={`M${lx},${ly}h0`}
        stroke="var(--chatcn-chart-1)"
        strokeWidth="6"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/* -------------------------------------------------------------------------------------------------
 * StatCard
 * -----------------------------------------------------------------------------------------------*/

export function StatCard({
  label,
  value,
  format = "number",
  unit,
  currency,
  locale,
  delta,
  goodDirection = "up",
  trend,
  hint,
  loading = false,
  streaming = false,
  size = "default",
  variant = "card",
  className,
  ...props
}: StatCardProps) {
  const hasValue = value !== undefined && value !== null && value !== ""
  const shown =
    typeof value === "number"
      ? formatValue(value, format, { currency, locale })
      : String(value ?? "")
  const pending = loading || (!hasValue && streaming)

  let tone = "text-(color:--chatcn-fg-muted)"
  let DeltaIcon = MinusIcon
  let deltaWord = "No change"
  if (delta && delta.value !== 0) {
    const up = delta.value > 0
    DeltaIcon = up ? ArrowUpRightIcon : ArrowDownRightIcon
    deltaWord = up ? "Up" : "Down"
    if (goodDirection !== "neutral") {
      const good = (goodDirection === "up") === up
      // Green for good news, red for bad; the arrow and the screen reader word carry it without color.
      tone = good ? "text-(color:--chatcn-green) font-medium" : "text-(color:--chatcn-red)"
    }
  }
  const deltaText = delta
    ? formatValue(delta.value, delta.format ?? "percent", { currency, locale, signed: true })
    : ""

  const trendLabel =
    trend && trend.length > 1
      ? `Trend over ${trend.length} periods, from ${formatValue(trend[0] as number, format, { currency, locale })} to ${formatValue(trend[trend.length - 1] as number, format, { currency, locale })}.`
      : undefined

  return (
    <div
      data-slot="stat-card"
      aria-busy={pending || undefined}
      className={cn(
        "text-[0.875rem]/[1.25rem] tracking-[-0.003em] text-(color:--chatcn-fg) flex min-w-0 flex-col gap-1",
        variant === "card" && "rounded-(--chatcn-radius-lg) bg-(color:--chatcn-card) shadow-(--chatcn-shadow-sm) p-4",
        className,
      )}
      {...props}
    >
      <div className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-subtle) flex min-w-0 items-center gap-2">
        <span className="truncate">{label}</span>
      </div>
      {/* Value and sparkline share a row; the delta gets the full width under them. */}
      <div className="flex min-w-0 items-end justify-between gap-3">
        {pending ? (
          <span
            aria-hidden="true"
            className={cn(
              "bg-(color:--chatcn-fill) rounded-(--chatcn-radius-xs) block",
              // Bars sit in the figure's own line box (44 / 32 px), so the card keeps its height when data lands.
              size === "lg" ? "my-1.5 h-8 w-28" : "my-1 h-6 w-20",
            )}
          />
        ) : (
          <span
            data-slot="stat-card-value"
            className={cn(
              // The figure wins the row and never truncates: the sparkline gives up its width first.
              "text-(color:--chatcn-fg) shrink-0 font-semibold tracking-tight whitespace-nowrap tabular-nums",
              size === "lg" ? "text-[2.5rem]/[2.75rem] tracking-[-0.035em]" : "text-[1.5rem]/[2rem] tracking-[-0.022em]",
            )}
          >
            {hasValue ? shown : "-"}
            {unit && hasValue ? (
              <span className="text-[0.875rem]/[1.25rem] tracking-[-0.003em] text-(color:--chatcn-fg-subtle) ms-0.5 font-normal tracking-normal">
                {NBSP}
                {unit}
              </span>
            ) : null}
          </span>
        )}
        {trend && trend.length > 1 ? (
          <>
            <Sparkline
              values={trend}
              className={cn(
                "mb-1 min-w-6 flex-1",
                size === "lg" ? "h-10 max-w-32" : "h-7 max-w-20",
              )}
            />
            <span className="sr-only">{trendLabel}</span>
          </>
        ) : null}
      </div>
      {delta ? (
        <span className={cn("text-[0.8125rem]/[1.25rem] flex min-w-0 items-center gap-1 tabular-nums", tone)}>
          <DeltaIcon aria-hidden="true" className="size-3.5 shrink-0" />
          <span className="sr-only">{deltaWord}</span>
          <span className="shrink-0 font-medium">{deltaText}</span>
          {delta.label ? (
            <span className="text-(color:--chatcn-fg-subtle) truncate">{delta.label}</span>
          ) : null}
        </span>
      ) : pending ? (
        <span aria-hidden="true" className="bg-(color:--chatcn-fill) rounded-(--chatcn-radius-xs) my-1 block h-3 w-24" />
      ) : null}
      {hint ? <p className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) text-pretty">{hint}</p> : null}
    </div>
  )
}

export default StatCard


demo.tsx
"use client"

import * as React from "react"
import { StatCard, StatCardGroup } from "@/components/ui/stat-card"

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches

const TICK_MS = 1100

const POINTS = 12

/** An incident around tick 14: latency and errors spike, requests dip, then everything recovers. */
const spike = (i: number) => Math.exp(-((i - 14) ** 2) / 10)

/** A deterministic wobble, so every load plays the same morning. */
const wobble = (n: number, seed: number) => {
  const x = Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453
  return x - Math.floor(x) - 0.5
}

/** Each card's last twelve points at tick `t`. */
function seriesAt(t: number) {
  const make = (f: (i: number) => number) => Array.from({ length: POINTS }, (_, k) => f(t + k - POINTS))
  return {
    requests: make((i) => 1_240_000 + i * 9_000 - spike(i) * 420_000 + wobble(i, 1) * 30_000),
    latency: make((i) => 128 + spike(i) * 340 + wobble(i, 2) * 14),
    errors: make((i) => 0.0031 + spike(i) * 0.021 + wobble(i, 3) * 0.0008),
  }
}

const FIT_CSS = "html,body{overflow:hidden}[data-fit-small] [data-fit-hide]{display:none!important}"

/**
 * 21st shows a demo in a small frame: about 674 by 421 on a component page, 358 by 224 on a
 * phone and 245 by 139 on a profile card. A demo taller than its frame gets scrollbars, which
 * render white on dark pages. FitFrame fills the frame exactly instead.
 *
 * - "scale": the content shrinks until it fits, centered. For visuals such as orbs.
 * - "crop": the content stays at full size from the top and fades out at the bottom. For text
 *   that streams in, where a changing scale would make the page breathe.
 *
 * `minWidth` lays out a wide demo (a table, a two column panel) at that width and scales it down
 * to the frame, instead of letting it collapse to a narrow layout. The frame centers it, so it
 * shrinks evenly on both sides.
 *
 * Anything marked `data-fit-hide` (state buttons, the chatcn.dev line) drops out in frames
 * shorter than `hideBelow`, so a profile card shows the visual alone.
 */
function FitFrame({
  children,
  mode = "scale",
  hideBelow = 360,
  minWidth,
}: {
  children: React.ReactNode
  mode?: "scale" | "crop"
  hideBelow?: number
  minWidth?: string
}) {
  const content = React.useRef<HTMLDivElement>(null)
  const [cropped, setCropped] = React.useState(false)

  React.useLayoutEffect(() => {
    const el = content.current
    if (!el) return
    const measure = () => {
      const vw = window.innerWidth
      const vh = window.innerHeight
      el.toggleAttribute("data-fit-small", vh < hideBelow)
      // Layout sizes ignore the transform, so measuring never feeds back.
      const w = Math.max(el.offsetWidth, el.scrollWidth)
      const h = Math.max(el.offsetHeight, el.scrollHeight)
      const scale = mode === "scale" ? Math.min(1, vw / w, vh / h) : 1
      el.style.transform = scale < 1 ? `scale(${scale})` : ""
      setCropped(mode === "crop" && h > vh + 1)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    // Content that changes inside a fixed width box (a headline that cycles words) never resizes
    // the box itself, so changes below it measure again on the next frame.
    let frame = 0
    const mutations = new MutationObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(measure)
    })
    mutations.observe(el, { subtree: true, childList: true, characterData: true })
    window.addEventListener("resize", measure)
    return () => {
      observer.disconnect()
      mutations.disconnect()
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", measure)
    }
  }, [mode, hideBelow])

  const fade = "linear-gradient(to bottom, #000 calc(100% - 40px), transparent)"
  return (
    <div
      className="flex w-full justify-center overflow-hidden"
      style={{
        height: "100dvh",
        alignItems: mode === "crop" ? "flex-start" : "center",
        maskImage: cropped ? fade : undefined,
        WebkitMaskImage: cropped ? fade : undefined,
      }}
    >
      <style>{FIT_CSS}</style>
      <div
        ref={content}
        className="w-full shrink-0"
        style={{ transformOrigin: mode === "crop" ? "top center" : "center", minWidth }}
      >
        {children}
      </div>
    </div>
  )
}

/** The line under each 21st demo that points back to the kit. */
function MoreOn({ slug, children }: { slug: string; children: React.ReactNode }) {
  return (
    <p data-fit-hide className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-faint) text-center text-balance">
      {children}{" "}
      <a
        href={`https://chatcn.dev/docs/components/${slug}`}
        target="_blank"
        rel="noopener"
        className="text-(color:--chatcn-fg-subtle) hover:text-(color:--chatcn-fg) underline underline-offset-2"
      >
        chatcn.dev
      </a>
    </p>
  )
}

/**
 * A live dashboard through an incident: p95 latency and errors spike while requests dip, then
 * everything recovers. Values and sparklines tick every second, and each delta turns red or green
 * by which direction is good news for that figure. Loops.
 */
export default function StatCardPreview() {
  const [tick, setTick] = React.useState(10)

  React.useEffect(() => {
    if (reducedMotion()) return
    const id = window.setInterval(() => setTick((n) => (n >= 30 ? 4 : n + 1)), TICK_MS)
    return () => window.clearInterval(id)
  }, [])

  const s = seriesAt(tick)
  const last = (a: number[]) => a[a.length - 1]!
  const change = (a: number[]) => (last(a) - a[0]!) / a[0]!

  return (
    <FitFrame minWidth="34rem">
      <div className="flex w-full flex-col items-center justify-center gap-5 p-6">
        <div className="w-full max-w-xl">
          <StatCardGroup>
            <StatCard
              size="lg"
              label="Requests"
              value={Math.round(last(s.requests))}
              format="compact"
              delta={{ value: change(s.requests), label: "in 12 min" }}
              trend={s.requests}
            />
            <StatCard
              size="lg"
              label="p95 latency"
              value={Math.round(last(s.latency))}
              unit="ms"
              delta={{ value: change(s.latency), label: "in 12 min" }}
              goodDirection="down"
              trend={s.latency}
            />
            <StatCard
              size="lg"
              label="Error rate"
              value={last(s.errors)}
              format="percent"
              delta={{ value: last(s.errors) - s.errors[0]!, format: "percent", label: "pts" }}
              goodDirection="down"
              trend={s.errors}
            />
          </StatCardGroup>
        </div>
        <MoreOn slug="stat-card">Figures with deltas, sparklines and good or bad tone. On</MoreOn>
      </div>
    </FitFrame>
  )
}

```

Implementation Guidelines
 1. Analyze the component structure and identify all required dependencies
 2. Review the component's argumens and state
 3. Identify any required context providers or hooks and install them
 4. Questions to Ask
 - What data/props will be passed to this component?
 - Are there any specific state management requirements?
 - Are there any required assets (images, icons, etc.)?
 - What is the expected responsive behavior?
 - What is the best place to use this component in the app?

Steps to integrate
 0. Copy paste all the code above in the correct directories
 1. Install external dependencies
 2. Fill image assets with Unsplash stock images you know exist
 3. Use lucide-react icons for svgs or logos if component requires them
