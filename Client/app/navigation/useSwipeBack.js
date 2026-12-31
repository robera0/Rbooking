// A drag from the left edge takes the top screen with it, and goes back when
// dragged far enough.
import { useRef, useState } from "react";

const EDGE = 28;

export function useSwipeBack(enabled, onBack) {
  const [dragged, setDragged] = useState(0);
  const start = useRef(null);
  const distance = useRef(0);

  const move = (value) => {
    distance.current = value;
    setDragged(value);
  };
  const onTouchStart = (event) => {
    const { clientX, clientY } = event.touches[0];
    start.current = enabled && clientX < EDGE ? { x: clientX, y: clientY } : null;
  };
  const onTouchMove = (event) => {
    if (!start.current) return;
    const { clientX, clientY } = event.touches[0];
    const x = clientX - start.current.x;
    // Scrolling up or down from the edge is not a swipe back.
    if (!distance.current && Math.abs(clientY - start.current.y) > Math.abs(x)) start.current = null;
    else move(Math.max(0, x));
  };
  const onTouchEnd = () => {
    const far = distance.current > window.innerWidth / 3;
    start.current = null;
    move(0);
    if (far) onBack();
  };

  return { dragged, handlers: { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel: onTouchEnd } };
}
