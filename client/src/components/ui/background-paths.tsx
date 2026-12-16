"use client";

import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";

/**
 * Two static layers of diagonal paths. The animation is a single CSS opacity
 * fade on the container (GPU-composited) instead of 72 framer-motion paths
 * animating pathLength/opacity/pathOffset per frame — that JS-driven version
 * caused visible flicker and input lag on the landing page.
 */
function FloatingPaths({ position }: { position: number }) {
    const paths = Array.from({ length: 24 }, (_, i) => ({
        id: i,
        d: `M-${380 - i * 5 * position} -${189 + i * 6}C-${
            380 - i * 5 * position
        } -${189 + i * 6} -${312 - i * 5 * position} ${216 - i * 6} ${
            152 - i * 5 * position
        } ${343 - i * 6}C${616 - i * 5 * position} ${470 - i * 6} ${
            684 - i * 5 * position
        } ${875 - i * 6} ${684 - i * 5 * position} ${875 - i * 6}`,
        width: 0.5 + i * 0.045,
        opacity: 0.1 + i * 0.03,
    }));

    return (
        <div className="absolute inset-0 pointer-events-none ff-paths">
            <svg
                className="w-full h-full text-slate-950 dark:text-white"
                viewBox="0 0 696 316"
                fill="none"
                preserveAspectRatio="xMidYMid slice"
            >
                <title>Background Paths</title>
                {paths.map((path) => (
                    <path
                        key={path.id}
                        d={path.d}
                        stroke="currentColor"
                        strokeWidth={path.width}
                        strokeOpacity={path.opacity}
                    />
                ))}
            </svg>
        </div>
    );
}

export function BackgroundPaths({
    title = "Background Paths",
    ctaLabel = "Discover Excellence",
    onCta,
    secondaryCtaLabel,
    onSecondaryCta,
    footer,
}: {
    title?: string;
    ctaLabel?: string;
    onCta?: () => void;
    /** Optional second button rendered beside the main CTA (e.g. "Sessions"). */
    secondaryCtaLabel?: string;
    onSecondaryCta?: () => void;
    footer?: React.ReactNode;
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
                    <p className="mb-4 text-xs sm:text-sm font-medium uppercase tracking-[0.3em] text-amber-600 dark:text-amber-400">
                        XAUUSD.d · 1s OHLCV · Replay &amp; Backtest
                    </p>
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

                    <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
                        <div
                            className="inline-block group relative bg-gradient-to-b from-black/10 to-white/10
                            dark:from-white/10 dark:to-black/10 p-px rounded-2xl backdrop-blur-lg
                            overflow-hidden shadow-lg hover:shadow-xl transition-shadow duration-300"
                        >
                            <Button
                                variant="ghost"
                                onClick={onCta}
                                className="rounded-[1.15rem] px-8 py-6 text-lg font-semibold backdrop-blur-md
                                bg-white/95 hover:bg-white/100 dark:bg-black/95 dark:hover:bg-black/100
                                text-black dark:text-white transition-all duration-300
                                group-hover:-translate-y-0.5 border border-black/10 dark:border-white/10
                                hover:shadow-md dark:hover:shadow-neutral-800/50"
                            >
                                <span className="opacity-90 group-hover:opacity-100 transition-opacity">
                                    {ctaLabel}
                                </span>
                                <span
                                    className="ml-3 opacity-70 group-hover:opacity-100 group-hover:translate-x-1.5
                                    transition-all duration-300"
                                >
                                    →
                                </span>
                            </Button>
                        </div>

                        {secondaryCtaLabel && onSecondaryCta ? (
                            <div
                                className="inline-block group relative bg-gradient-to-b from-black/10 to-white/10
                                dark:from-white/10 dark:to-black/10 p-px rounded-2xl backdrop-blur-lg
                                overflow-hidden shadow-lg hover:shadow-xl transition-shadow duration-300"
                            >
                                <Button
                                    variant="ghost"
                                    onClick={onSecondaryCta}
                                    className="rounded-[1.15rem] px-7 py-6 text-lg font-semibold backdrop-blur-md
                                    bg-white/70 hover:bg-white/95 dark:bg-black/70 dark:hover:bg-black/95
                                    text-zinc-700 hover:text-black dark:text-zinc-300 dark:hover:text-white
                                    transition-all duration-300 group-hover:-translate-y-0.5
                                    border border-black/10 dark:border-white/10
                                    hover:shadow-md dark:hover:shadow-neutral-800/50"
                                >
                                    <svg
                                        viewBox="0 0 24 24"
                                        className="h-5 w-5 opacity-70 transition-opacity group-hover:opacity-100"
                                        fill="none"
                                        stroke="currentColor"
                                        strokeWidth="2"
                                        strokeLinecap="round"
                                        strokeLinejoin="round"
                                        aria-hidden="true"
                                    >
                                        <path d="M8 6h13" />
                                        <path d="M8 12h13" />
                                        <path d="M8 18h13" />
                                        <path d="M3 6h.01" />
                                        <path d="M3 12h.01" />
                                        <path d="M3 18h.01" />
                                    </svg>
                                    {secondaryCtaLabel}
                                </Button>
                            </div>
                        ) : null}
                    </div>

                    {footer ? (
                        <motion.div
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ delay: 1.2, duration: 1 }}
                            className="mt-8"
                        >
                            {footer}
                        </motion.div>
                    ) : null}
                </motion.div>
            </div>
        </div>
    );
}
