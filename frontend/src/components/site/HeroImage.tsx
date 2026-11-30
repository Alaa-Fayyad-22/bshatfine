"use client";

import { SiteImage } from "@/components/SiteImage";
import { motion } from "motion/react";
import { qualityFor } from "./Photo";

// The hero photo: the Largest Contentful Paint of every public page, so it is
// the page's ONE high-priority image. Next 16 way: loading="eager" plus
// fetchPriority="high" (not the `preload` prop, which cannot be combined with
// them); React then also puts a high-priority <link rel="preload"> for it at the
// top of <head>. It settles very slowly from 1.04 to its real size once on
// load. With reduced motion, globals.css pins it at its real size.
export function HeroImage({ src, alt }: { src: string; alt: string }) {
  return (
    <motion.div
      className="hero-zoom"
      initial={{ scale: 1.04 }}
      animate={{ scale: 1 }}
      transition={{ duration: 7, ease: "easeOut" }}
    >
      <SiteImage
        className="bg"
        src={src}
        alt={alt}
        fill
        loading="eager"
        fetchPriority="high"
        quality={qualityFor(src)}
        sizes="100vw"
      />
    </motion.div>
  );
}
