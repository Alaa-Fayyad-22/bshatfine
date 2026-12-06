import type { CSSProperties } from "react";
import Image from "next/image";

// The site's own photos (public/images) with their real pixel sizes, so
// next/image can serve resized versions and reserve the right space. The
// displayed size and crop always come from the design's CSS (object-fit: cover).
const PHOTOS = {
  aerial: { src: "/images/aerial.jpg", width: 2048, height: 1151 },
  council: { src: "/images/council.jpg", width: 2048, height: 1365 },
  festival: { src: "/images/festival.jpg", width: 1152, height: 2048 },
  gate: { src: "/images/gate.jpg", width: 1365, height: 2048 },
  golden: { src: "/images/golden.jpg", width: 1638, height: 2048 },
  street: { src: "/images/street.jpg", width: 1536, height: 2048 },
  sunset: { src: "/images/sunset.jpg", width: 1985, height: 1489 },
  logoWhite: { src: "/images/logo-white.png", width: 648, height: 275 },
} as const;

export type PhotoName = keyof typeof PHOTOS;

export const photoSrc = (name: PhotoName): string => PHOTOS[name].src;

// JPEG/AVIF quality of the decorative photos in public/images (listed in
// next.config's images.qualities). Lower than the default 75: they are large,
// shown behind text or cropped, and the difference is not visible.
export const PHOTO_QUALITY = 100;

// The quality to ask for a picture: PHOTO_QUALITY for the site's own photos
// (/images/*.jpg), the default for anything else (the logo, API files, which
// are served unoptimized anyway).
export const qualityFor = (src: string): number | undefined =>
  src.startsWith("/images/") && src.endsWith(".jpg") ? PHOTO_QUALITY : undefined;

// `sizes` tells the browser how wide the image is shown, so it downloads a
// version of about that width. `fill` stretches it over its positioned parent.
export function Photo({
  name,
  alt,
  sizes,
  fill = false,
  style,
}: {
  name: PhotoName;
  alt: string;
  sizes: string;
  fill?: boolean;
  style?: CSSProperties;
}) {
  const photo = PHOTOS[name];
  const quality = qualityFor(photo.src);
  return fill ? (
    <Image src={photo.src} alt={alt} fill sizes={sizes} quality={quality} style={style} />
  ) : (
    <Image
      src={photo.src}
      alt={alt}
      width={photo.width}
      height={photo.height}
      sizes={sizes}
      quality={quality}
      style={style}
    />
  );
}

// The `sizes` below follow the CSS exactly (globals.css): the page content is
// the viewport minus a 20 px gutter on each side up to 700 px wide, 40 px above,
// and at most 1240 px (.wrap: 1320 px including the gutters). Measured with
// Playwright at 375, 768 and 1280 px.

// Cards of `.grid.g3` (minmax(290px, 1fr), 32 px gap): one column on phones,
// two up to 1013 px, then three.
export const CARD_SIZES =
  "(max-width: 651px) calc(100vw - 40px), (max-width: 700px) calc(50vw - 36px), " +
  "(max-width: 1013px) calc(50vw - 56px), (max-width: 1319px) calc(33.33vw - 48px), 392px";

// News and event cards (minmax(280px, 1fr), 32 px gap): one to four columns.
export const LIST_CARD_SIZES =
  "(max-width: 631px) calc(100vw - 40px), (max-width: 700px) calc(50vw - 36px), " +
  "(max-width: 983px) calc(50vw - 56px), (max-width: 1295px) calc(33.33vw - 48px), 290px";

// The home page photo wall (.wall: minmax(180px, 1fr), 8 px gap): one to six tiles a row.
export const WALL_SIZES =
  "(max-width: 407px) calc(100vw - 40px), (max-width: 595px) calc(50vw - 24px), " +
  "(max-width: 700px) calc(33.33vw - 19px), (max-width: 823px) calc(33.33vw - 32px), " +
  "(max-width: 1011px) calc(25vw - 26px), (max-width: 1199px) calc(20vw - 23px), " +
  "(max-width: 1319px) calc(16.67vw - 20px), 200px";

// The mayor photo in the home page band (40 px padding): full width until the
// photo (520 px) and the text (420 px) fit side by side, at 1084 px.
export const BAND_SIZES = "(max-width: 1083px) calc(100vw - 80px), (max-width: 1319px) calc(50vw - 22px), 638px";
