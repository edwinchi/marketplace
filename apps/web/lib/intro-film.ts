// The 10-second intro film in the visitor's site language (homepage story section, About page,
// share buttons). French, Dutch and Arabic have their own; English and Chinese use the English one.
const FILMS: Record<string, string> = { fr: "fr", nl: "nl", ar: "ar" };

export function introFilmFor(locale: string): { src: string; poster: string; downloadName: string } {
  const code = FILMS[locale];
  return code
    ? { src: `/about/intro-${code}.mp4`, poster: `/about/intro-poster-${code}.jpg`, downloadName: `MarketitNow-${code}.mp4` }
    : { src: "/about/intro.mp4", poster: "/about/intro-poster.jpg", downloadName: "MarketitNow.mp4" };
}
