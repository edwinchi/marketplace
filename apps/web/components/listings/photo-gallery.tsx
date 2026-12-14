"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { ImageOff, ZoomIn, X, ChevronLeft, ChevronRight, Heart } from "lucide-react";
import { FavoriteButton } from "@/components/favorite-button";

export function PhotoGallery({
  images,
  title,
  listingId,
  initialFavorited,
  signedIn,
  favoriteCount,
  slideshow = false,
}: {
  images: string[];
  title: string;
  listingId: string;
  initialFavorited: boolean;
  signedIn: boolean;
  favoriteCount: number;
  // Event/ticket ads: pages (poster, programme) advance on their own and are shown whole, not
  // cropped. Pauses while hovered or in the lightbox, and never runs under prefers-reduced-motion.
  slideshow?: boolean;
}) {
  const [active, setActive] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const playing = slideshow && images.length > 1 && !paused && !lightboxOpen;

  useEffect(() => {
    if (!playing || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Restarts on every page change, so a manual click gets the full interval too.
    const timer = window.setTimeout(() => setActive((a) => (a + 1) % images.length), 5000);
    return () => window.clearTimeout(timer);
  }, [playing, active, images.length]);
  const t = useTranslations("Listing");

  if (images.length === 0) {
    return (
      <div className="flex aspect-video items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <ImageOff className="size-10" />
      </div>
    );
  }

  const goTo = (i: number) => setActive((i + images.length) % images.length);

  return (
    <div>
      <div
        className="relative flex aspect-video items-center justify-center overflow-hidden rounded-lg bg-muted"
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        {slideshow && (
          <Image src={images[active]} alt="" fill sizes="10vw" className="scale-110 object-cover opacity-60 blur-xl" aria-hidden />
        )}
        <Image
          key={slideshow ? active : undefined}
          src={images[active]}
          alt={title}
          fill
          sizes="(min-width: 1024px) 66vw, 100vw"
          className={`cursor-zoom-in ${slideshow ? "animate-in fade-in object-contain duration-500" : "object-cover"}`}
          onClick={() => setLightboxOpen(true)}
          priority
        />
        <FavoriteButton listingId={listingId} initialFavorited={initialFavorited} signedIn={signedIn} />

        {images.length > 1 && (
          <>
            <button
              type="button"
              aria-label={t("photoPrevious")}
              onClick={() => goTo(active - 1)}
              className="absolute top-1/2 left-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 shadow-sm backdrop-blur hover:bg-background"
            >
              <ChevronLeft className="size-4" />
            </button>
            <button
              type="button"
              aria-label={t("photoNext")}
              onClick={() => goTo(active + 1)}
              className="absolute top-1/2 right-2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 shadow-sm backdrop-blur hover:bg-background"
            >
              <ChevronRight className="size-4" />
            </button>
            <span className="absolute bottom-2 left-2 rounded-full bg-background/80 px-2 py-0.5 text-xs font-medium backdrop-blur">
              {active + 1}/{images.length}
            </span>
          </>
        )}

        <div className="absolute right-2 bottom-2 flex items-center gap-1.5">
          {favoriteCount > 0 && (
            <span className="flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5 text-xs font-medium backdrop-blur">
              <Heart className="size-3 fill-destructive text-destructive" />
              {favoriteCount}
            </span>
          )}
          <button
            type="button"
            aria-label={t("photoViewFull")}
            onClick={() => setLightboxOpen(true)}
            className="flex size-8 items-center justify-center rounded-full bg-background/80 shadow-sm backdrop-blur hover:bg-background"
          >
            <ZoomIn className="size-4" />
          </button>
        </div>
      </div>

      {images.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {images.map((src, i) => (
            <button
              key={src + i}
              type="button"
              onClick={() => setActive(i)}
              aria-label={t("photoOf", { n: i + 1, total: images.length })}
              aria-current={i === active ? "true" : undefined}
              className={`relative size-16 shrink-0 overflow-hidden rounded-md border-2 ${
                i === active ? "border-primary" : "border-transparent"
              }`}
            >
              <Image src={src} alt="" fill sizes="64px" className="object-cover" />
            </button>
          ))}
        </div>
      )}

      {lightboxOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
          onClick={() => setLightboxOpen(false)}
        >
          <button
            type="button"
            aria-label={t("photoClose")}
            onClick={() => setLightboxOpen(false)}
            className="absolute top-4 right-4 flex size-9 items-center justify-center rounded-full bg-background/20 text-white hover:bg-background/30"
          >
            <X className="size-5" />
          </button>
          {images.length > 1 && (
            <>
              <button
                type="button"
                aria-label={t("photoPrevious")}
                onClick={(e) => {
                  e.stopPropagation();
                  goTo(active - 1);
                }}
                className="absolute top-1/2 left-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/20 text-white hover:bg-background/30"
              >
                <ChevronLeft className="size-5" />
              </button>
              <button
                type="button"
                aria-label={t("photoNext")}
                onClick={(e) => {
                  e.stopPropagation();
                  goTo(active + 1);
                }}
                className="absolute top-1/2 right-4 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/20 text-white hover:bg-background/30"
              >
                <ChevronRight className="size-5" />
              </button>
            </>
          )}
          <div className="relative h-full max-h-[85vh] w-full max-w-4xl">
            <Image src={images[active]} alt={title} fill sizes="90vw" className="object-contain" />
          </div>
        </div>
      )}
    </div>
  );
}
