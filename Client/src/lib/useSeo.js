import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { applyHead, eventHead, namesItself, organizerHead, routeHead } from "./seoHead.js";

// Goes before the pages in the tree, so an event's own title is set after this.
export function RouteHead() {
  const { pathname } = useLocation();
  const landed = useRef(pathname);

  useEffect(() => {
    // The server already named the event page that was opened directly.
    if (pathname === landed.current && namesItself(pathname)) return;
    landed.current = null;
    // While another event loads, no title of the page just left.
    applyHead(namesItself(pathname) ? { title: "Paysso", canonical: "", noindex: false } : routeHead(pathname));
  }, [pathname]);

  return null;
}

/** The event page calls this once its event has arrived. */
export function useEventHead(event, organizerName) {
  const name = organizerName || event?.adminId?.organizationName;
  useEffect(() => {
    if (event?._id) applyHead(eventHead(event, name));
  }, [event, name]);
}

export function useOrganizerHead(organizer) {
  useEffect(() => {
    if (organizer?._id) applyHead(organizerHead(organizer));
  }, [organizer]);
}
