import {
  Heart,
  Bell,
  House,
  Instagram,
  Ticket,
  CalendarDays,
  X,
  MapPin,
  ArrowUpRight,
  Menu,
} from "lucide-react";

import {
  NotificationSidebar,
  MenuBar,
  SideMenuPanel,
} from "../src/components/Reusable";

import { motion, AnimatePresence, LayoutGroup } from "framer-motion";
import { useService } from "../src/Context/ServiceContext";
import { Link, useLocation, Outlet } from "react-router-dom";
import { eventService } from "@/Context/ApiEvent";
import api from "../src/Context/api/api.config";
import { useQueryClient } from "@tanstack/react-query";
import { signOut } from "@/lib/logout";
import { useNavigate } from "react-router-dom";
import { useState, useMemo, useEffect, useCallback, lazy, Suspense } from "react";
import { tx } from "@/i18n";
import LogoHat from "@/components/festive/LogoHat";
import LanguageSwitch from "@/components/LanguageSwitch";
import TimeFormatSwitch from "@/components/TimeFormatSwitch";

const CalendarSidebar = lazy(() => import("./CalendarSidebar"));

const Main = () => {
  const {
    isAccountActive,
    menuOpen,
    setMenuOpen,
    setType,
    setDate,
    setArtist,
    setVenues,
    setSearch,
  } = useService();

  const location = useLocation();
  const { user, notifications } = eventService();
  const navigate = useNavigate();

  const [activeOverlay, setActiveOverlay] = useState(null);
  const [isMinimalMenu, setIsMinimalMenu] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const accountMenuItems = useMemo(
    () => [
      {
        label: tx("My tickets"),
        path: "/tickets_home",
        icon: <Ticket size={15} />,
      },
      {
        label: tx("Wishlist"),
        path: "/account/favorites",
        icon: <Heart size={15} />,
      },
      { label: tx("Venues"), path: "/venues", icon: <MapPin size={15} /> },
    ],
    [],
  );

  const queryClient = useQueryClient();
  const handleLogout = useCallback(() => signOut(queryClient), [queryClient]);

  useEffect(() => {
    if (user && user.role === "admin") {
      navigate("/admin/home");
    }
  }, [user, navigate]);

  // Hide bottom nav on account/profile pages
  const isAccountPage = location.pathname.startsWith("/account");
  // The event page has a total/Reserve bar floating above the phone menu, so
  // the end of the page needs more room or it covers the Instagram link.
  const isEventPage = location.pathname.startsWith("/events/");

  const openMenu = useCallback((minimal = false) => {
    setIsMinimalMenu(minimal);
    setActiveOverlay("menu");
  }, []);

  const openNotification = useCallback(() => {
    setActiveOverlay("notification");
  }, []);

  const closeOverlay = useCallback(() => {
    setActiveOverlay(null);
  }, []);

  const scrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  /* ESC KEY SUPPORT */
  useEffect(() => {
    const handleEsc = (e) => {
      if (e.key === "Escape") closeOverlay();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [closeOverlay]);

  /* ---------------- FOOTER DATA ---------------- */
  const currentYear = new Date().getFullYear();

  const footerSections = useMemo(
    () => [
      {
        title: tx("Discover"),
        links: [
          { label: tx("Events"), path: "/event" },
          { label: tx("Venues"), path: "/venues" },
          { label: tx("Artists"), path: "/artists" },
          { label: tx("Festivals"), path: "/event?type=festival" },
        ],
      },
      {
        title: "Company",
        links: [
          { label: "Our Story", path: "/about" },
          { label: "Careers", path: "/careers" },
          { label: "Press", path: "/press" },
        ],
      },
      {
        title: "Support",
        links: [
          { label: "Help Center", path: "/help" },
          { label: tx("Contact Us"), path: "/contact" },
          { label: "Terms", path: "/terms" },
        ],
      },
    ],
    [],
  );

  return (
    <LayoutGroup>
      <div className="relative min-h-screen w-full bg-[#121417] text-white flex flex-col [overflow-x:clip]">
        {/* ================= HEADER ================= */}
        <header className="sticky top-0 z-[80] bg-[#121417]/90 backdrop-blur-xl">
          {/* Fixed 64px height so the sticky filter bar (top-[64px]) sits flush under it. */}
          <div className="mx-auto flex h-16 max-w-[1536px] items-center justify-between px-6 max-[359px]:px-3 lg:px-12">
            {/* Logo */}
            <Link to="/" className="group flex items-center gap-3 w-fit">
              <LogoHat>
                <img
                  src="/P_logo.png"
                  alt="Paysso logo"
                  className="h-8 w-8 shrink-0 object-contain"
                />
              </LogoHat>
              <span className="hidden sm:inline text-2xl lg:text-3xl font-black uppercase tracking-tight group-hover:text-[#FF7A00] transition">
                Paysso
              </span>
            </Link>

            {/* Desktop Nav */}
            <nav className="hidden flex-1 items-center justify-center gap-8 md:flex">
              {[
                { label: tx("Discover"), path: "/" },
                // { label: "Venues", path: "/venues" },
                { label: tx("Clubs"), path: "/club/rsvp" },
              ].map((item) => {
                const active = location.pathname === item.path;
                return (
                  <Link
                    key={item.label}
                    to={item.path}
                    onClick={() => {
                      if (item.path === "/venues") {
                        setType("");
                        setDate("");
                        setArtist("");
                        setVenues("");
                        setSearch("");
                      }
                    }}
                    className={`leading-none text-[12px] font-bold uppercase tracking-[0.18em] no-underline decoration-transparent transition-colors ${
                      active ? "text-white" : "text-white/60 hover:text-white"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>

            {/* Actions */}
            <div className="flex items-center gap-2 sm:gap-4 lg:gap-6">
              {/* Calendar Icon — temporarily hidden
              <button
                type="button"
                aria-label="Open calendar"
                onClick={() => setActiveOverlay("calendar")}
                className="relative text-gray-400 transition hover:text-[#FF7A00] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF7A00]"
              >
                <CalendarDays size={19} />
              </button>
              */}

              {/* Notification */}
              {user && (
                <button
                  type="button"
                  aria-label={tx("Open notifications")}
                  onClick={openNotification}
                  className="relative text-gray-400 transition hover:text-[#FF7A00] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FF7A00]"
                >
                  <Bell size={20} />
                  <span
                    className={`absolute top-1 right-1 w-2 h-2 bg-[#FF7A00] ${
                      notifications?.len > 0 ? "animate-ping" : "hidden"
                    } rounded-full`}
                  />
                </button>
              )}

              {user ? (
                <div
                  className="relative hidden md:block"
                  onMouseEnter={() => setAccountMenuOpen(true)}
                  onMouseLeave={() => setAccountMenuOpen(false)}
                >
                  <Link
                    to="/account"
                    className="inline-flex items-center gap-2 rounded-full px-2.5 py-2.5 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70 no-underline decoration-transparent transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
                  >
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-white/20 bg-white/[0.04]">
                      <span className="h-1.5 w-1.5 rounded-full bg-white/80" />
                    </span>
                    {tx("Account")}
                  </Link>

                  <AnimatePresence>
                    {accountMenuOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        exit={{ opacity: 0, y: 10, scale: 0.98 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className="absolute right-0 top-full z-50 mt-3 w-[260px] overflow-hidden rounded-[1.4rem] border border-white/[0.08] bg-[#0E1012]/95 shadow-[0_20px_50px_rgba(0,0,0,0.55)] backdrop-blur-xl"
                      >
                        <div className="border-b border-white/[0.06] px-4 py-3">
                          <p className="text-[9px] font-black uppercase tracking-[0.28em] text-[#FF7A00]">
                            {tx("Account center")}
                          </p>
                        </div>
                        <div className="space-y-1 p-2">
                          {accountMenuItems.map((item) => (
                            <Link
                              key={item.label}
                              to={item.path}
                              className="flex items-center justify-between rounded-2xl px-3 py-2.5 text-[12px] font-semibold text-gray-200 transition hover:bg-white/[0.04] hover:text-white"
                            >
                              <span className="flex items-center gap-2.5">
                                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-white/[0.04] text-[#FF7A00]">
                                  {item.icon}
                                </span>
                                {item.label}
                              </span>
                              <span className="text-gray-600">›</span>
                            </Link>
                          ))}
                        </div>
                        <div className="border-t border-white/[0.06] p-2">
                          <button
                            type="button"
                            onClick={handleLogout}
                            className="flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-[12px] font-semibold text-red-400 transition hover:bg-red-500/10"
                          >
                            <span className="flex items-center gap-2.5">
                              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
                                <X size={15} />
                              </span>
                              {tx("Sign out")}
                            </span>
                            <span className="text-red-400">›</span>
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              ) : (
                <Link
                  to="/login"
                  className="rounded-full px-2 py-2 text-[10px] font-bold uppercase tracking-[0.16em] text-white/70 no-underline decoration-transparent transition-colors hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00]"
                >
                  {tx("Login")}
                </Link>
              )}

              <TimeFormatSwitch />

              <LanguageSwitch />

              <Link
                to={
                  user?.role === "admin" || user?.role === "club_owner"
                    ? "/admin/events/add"
                    : "/admin/register"
                }
                className="inline-flex min-h-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-white/[0.02] px-3 text-[10px] font-semibold text-white no-underline decoration-transparent transition-colors hover:border-[#FF7A00] hover:bg-[#FF7A00] hover:text-black focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF7A00] sm:px-3.5 md:min-h-9 md:px-4 md:text-xs"
              >
                {tx("Create event")}
              </Link>
            </div>
          </div>
        </header>

        {/* ================= CONTENT ================= */}
        <main className="flex-1 flex flex-col">
          <div className="flex-1 pb-20 md:pb-0">
            <Outlet />
          </div>

          {/* Mobile-only Instagram strip — sits in the free space above the
              footer, on the page background, and clears the floating bottom
              menu so the footer stays fully visible. */}
          <div className="relative z-10 flex justify-center px-6 pb-6 md:hidden">
            <a
              href="https://www.instagram.com/paysso.et"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 rounded-full border border-[#FF7A00]/30 bg-[#FF7A00]/[0.06] px-5 py-3 text-[11px] font-black uppercase tracking-widest text-[#FF7A00] transition-colors hover:bg-[#FF7A00]/15"
            >
              <Instagram size={16} />
              {tx("Follow us @paysso.et")}
            </a>
          </div>

          {/* ================= FOOTER ================= */}
          <footer className="relative z-10 border-t border-white/[0.08] bg-[#0D0F11]">
            <div
              className={`mx-auto flex max-w-[1536px] items-center justify-between gap-6 px-6 pt-5 md:py-5 lg:px-12 ${
                isEventPage ? "pb-48" : "pb-24"
              }`}
            >
              <Link to="/" className="group flex items-center gap-3 w-fit">
              <img
                src="/P_logo.png"
                alt="Paysso logo"
                className="h-8 w-8 object-contain"
              />
              <span className="hidden sm:inline text-2xl lg:text-3xl font-black uppercase tracking-tight group-hover:text-[#FF7A00] transition">
                Paysso
              </span>
            </Link>

              <div className="hidden items-center gap-8 text-[12px] font-medium text-white/80 md:flex">
                <Link
                  to="/terms"
                  onClick={scrollToTop}
                  className="transition-colors hover:text-white"
                >
                  {tx("Terms of Service")}
                </Link>
                <Link
                  to="/privacy"
                  onClick={scrollToTop}
                  className="transition-colors hover:text-white"
                >
                  {tx("Privacy Policy")}
                </Link>
              </div>

              <Link
                to="/contact"
                onClick={scrollToTop}
                className="inline-flex items-center gap-2 rounded-full bg-white/[0.08] px-4 py-3 text-[12px] font-semibold text-white transition-colors hover:bg-white/[0.12] md:px-5 md:text-[14px]"
              >
                <span>{tx("Need help? Contact us")}</span>
                <ArrowUpRight size={16} className="shrink-0" />
              </Link>
            </div>
          </footer>
        </main>

        {/* ================= OVERLAYS ================= */}
        <AnimatePresence>
          {activeOverlay && (
            <div className="fixed inset-0 z-[100]">
              {/* Backdrop */}
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={closeOverlay}
                className="absolute inset-0 bg-black/70 backdrop-blur-xl"
              />

              {/* MENU */}
              {activeOverlay === "menu" && (
                <SideMenuPanel
                  setIsOpen={closeOverlay}
                  minimal={isMinimalMenu}
                />
              )}

              {/* NOTIFICATION */}
              {activeOverlay === "notification" && (
                <motion.div
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ type: "spring", damping: 30, stiffness: 200 }}
                  className="absolute top-0 right-0 w-full sm:w-[420px] lg:w-[480px] h-full bg-[#121417]"
                >
                  <NotificationSidebar setIsOpen={closeOverlay} />
                </motion.div>
              )}
              {/* CALENDAR */}
              {activeOverlay === "calendar" && (
                <motion.div
                  initial={{ x: "100%" }}
                  animate={{ x: 0 }}
                  exit={{ x: "100%" }}
                  transition={{ type: "spring", damping: 30, stiffness: 200 }}
                  className="absolute top-0 right-0 w-full sm:w-[420px] lg:w-[480px] h-full bg-[#121417] overflow-y-auto"
                >
                  <Suspense fallback={null}>
                    <CalendarSidebar setIsOpen={closeOverlay} />
                  </Suspense>
                </motion.div>
              )}
            </div>
          )}
        </AnimatePresence>

        {/* ================= MOBILE NAV ================= */}
        <AnimatePresence>
          {!isAccountPage && (
            <motion.div
              data-bottom-bar
              initial={{ y: 100 }}
              animate={{ y: 0 }}
              className="md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 w-[92%] max-w-[420px] bg-[#1A1C1E]/95 backdrop-blur-xl py-3 px-4 z-[55] border border-white/10 rounded-2xl grid grid-cols-4 gap-2"
            >
              <MenuBar icon={<House size={20} />} header={tx("Home")} path="/" />
              <MenuBar
                icon={<MapPin size={20} />}
                header={tx("Clubs")}
                path="/club/rsvp"
              />
              <MenuBar
                icon={<Ticket size={20} />}
                header={tx("Tickets")}
                path="/tickets_home"
              />
              <MenuBar
                icon={<Menu size={20} />}
                header={tx("Menu")}
                onClick={() => openMenu()}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
};

export default Main;
