// The event's picture. Without one, or without internet, nothing is drawn.
import { useState } from "react";
import { sizedImage } from "../../src/lib/imageUrl.js";
import { imageUrl } from "../api.js";

export default function Picture({ event, width, className }) {
  const [broken, setBroken] = useState(false);
  const stored = event?.pictures?.[0];
  if (!stored || broken) return null;
  return <img className={className} src={sizedImage(imageUrl(stored), width)} alt="" loading="lazy" onError={() => setBroken(true)} />;
}
