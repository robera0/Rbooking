import {
  createBrowserRouter,
  Navigate,
  useLocation,
  Outlet,
} from "react-router-dom";
import Home from "../admin/Home";
import AdminErrorPage from "../admin/AdminErrorPage";
import Main from "../user/Main";
import UserHome from "../user/UserHome";

import Sport from "../user/Sport";
import AccountPage from "../user/AccountPage";
import SuperAdminLayout from "./superadmin/SuperAdminLayout";
import Ticket from "../user/Ticket";
import Account from "../user/Account";
import ViewTicket from "../user/ViewTicket";
import VerifyTicket from "../user/VerifyTicket";
import Wishlist from "../user/Wishlist";
import Profile from "../user/Profile";
import Setting from "../user/Setting";
import EventInfo from "../user/EventInfo";
import Events from "../user/Events";
import Venue from "../user/Venue";
import EventMang from "../admin/EventMang";
import AddEvent from "../admin/AddEvent";
import EditEvent from "../admin/EditEvent";
import EventSales from "../admin/EventSales";
import TicketOrders from "../admin/TicketOrders";
import Dashboard from "../admin/Dashboard";
import User from "../admin/User";
import InvitationQR from "../admin/InvitationQr";
import LoginPage from "../admin/LoginPage";
import Marketing from "../admin/Marketing";
import Referrals from "../admin/Referrals";
import FormResponses from "../admin/FormResponses";
import Report from "../admin/Report";
import Payment from "../admin/Payment";
import AdminAccount from "../admin/AdminAccount";
import CreateNotification from "../admin/CreateNotification";
import AdminViewTicket from "../admin/AdminViewTicket";
import { ProtectedRoute, SuperAdminRoute } from "./components/Reusable";
import GoogleAuthCallback from "../user/GoogleAuthCallback";
import RegistrationPage from "../admin/RegistrationPage";
import CompleteProfile from "../user/CompleteProfile";
import { EventProvider } from "./Context/EventAdminContest";
import { DashboardProvider } from "./Context/DashboardContext";
import AdminSetting from "../admin/Setting";
import PaymentSettings from "../admin/PaymentSettings";
import TermsAndConditions from "../admin/TermsAndConditions";
import EventQR from "../admin/EventQR";
import ExtrasPage from "../admin/extras/ExtrasPage";
import ContactUs from "../user/ContactUs";
import api from "./Context/api/api.config";
import GetScanner from "../admin/GateScanner";
import DoorSale from "../admin/DoorSale";
import ClubRegistrationPage from "../club/Clubregistrationpage ·";
import ClubRsvpPage from "../club/ClubRsvpPage";
import ClubFloor from "../admin/ClubFloor";
import ClubReservations from "../admin/ClubReservations";
import ViewClubTicket from "../club/ViewClubTicket";
const PageWrapper = ({ children }) => (
  <div className="min-h-screen w-full origin-top page-fade-in">{children}</div>
);
const Root = () => {
  const location = useLocation();
  return <Outlet key={location.pathname} />;
};

const API_URL = import.meta.env.VITE_API_URL;

export const editEventLoader = async ({ params }) => {
  try {
    const res = await api.get(`/api/events/${params.eventId}`);
    return res.data;
  } catch (error) {
    // A missing or deleted event is a 404 the error page can recognise.
    if (error?.response?.status === 404) {
      throw new Response("Not found", { status: 404 });
    }
    throw error;
  }
};

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Root />,
    children: [
      {
        path: "google-auth",
        element: <GoogleAuthCallback />,
      },
      {
        path: "complete-profile",
        element: (
          <PageWrapper>
            <CompleteProfile />
          </PageWrapper>
        ),
      },

      // Super Admin — UI-only module with mock data (see src/superadmin/README.md).
      // Guarded by SuperAdminRoute here and requireRole("super_admin") on the server.
      {
        path: "superadmin/*",
        element: (
          <PageWrapper>
            <SuperAdminRoute>
              <SuperAdminLayout />
            </SuperAdminRoute>
          </PageWrapper>
        ),
      },
      {
        path: "admin/register",
        element: (
          <PageWrapper>
            <RegistrationPage />
          </PageWrapper>
        ),
      },

      {
        path: "club/register",
        element: (
          <PageWrapper>
            <ClubRegistrationPage />
          </PageWrapper>
        ),
      },
      {
        path: "login",
        element: (
          <PageWrapper>
            <AccountPage
              pa="Log in to see the best events and exhibitions"
              mode="login"
            />
          </PageWrapper>
        ),
      },
      {
        path: "forgot-password",
        element: (
          <PageWrapper>
            <AccountPage mode="forgot" pa="Get back to the moments that matter." />
          </PageWrapper>
        ),
      },
      {
        path: "reset-password",
        element: (
          <PageWrapper>
            <AccountPage mode="forgot" pa="Choose a new password for your account." />
          </PageWrapper>
        ),
      },
      {
        path: "sign_up",
        element: (
          <PageWrapper>
            <AccountPage
              pa="Create your account and see the best events "
              mode="signup"
            />
          </PageWrapper>
        ),
      },
      {
        path: "termsAndConditions",
        element: (
          <PageWrapper>
            <TermsAndConditions />
          </PageWrapper>
        ),
      },
      {
        path: "admin",
        element: <Home />,
        children: [
          {
            // Pathless layout route: its error page renders inside the admin
            // layout (sidebar stays) for any child route that throws.
            errorElement: <AdminErrorPage />,
            children: [
          { index: true, element: <Navigate to="home" replace /> },
          {
            path: "home",
            element: (
              <PageWrapper>
                <DashboardProvider>
                  <Dashboard />
                </DashboardProvider>
              </PageWrapper>
            ),
          },
          {
            path: "events",
            element: (
              <PageWrapper>
                <EventProvider>
                  <EventMang />
                </EventProvider>
              </PageWrapper>
            ),
          },

          {
            path: "events/add",
            element: (
              <PageWrapper>
                <AddEvent />
              </PageWrapper>
            ),
          },

          {
            path: "events/:eventId",
            element: (
              <PageWrapper>
                <EditEvent />
              </PageWrapper>
            ),
            loader: editEventLoader,
            errorElement: <AdminErrorPage />,
          },
          {
            path: "events/:eventId/extras",
            element: (
              <PageWrapper>
                <ExtrasPage />
              </PageWrapper>
            ),
          },
          {
            path: "events/:eventId/sales",
            element: (
              <PageWrapper>
                <EventSales />
              </PageWrapper>
            ),
          },
          {
            path: "events/:eventId/responses",
            element: (
              <PageWrapper>
                <FormResponses />
              </PageWrapper>
            ),
          },
          {
            path: "events/:eventId/qr",
            element: (
              <PageWrapper>
                <EventQR />
              </PageWrapper>
            ),
          },

          {
            path: "events/:eventId/invitation_qr",
            element: (
              <PageWrapper>
                <InvitationQR />
              </PageWrapper>
            ),
          },

          {
            path: "door-sale",
            element: (
              <PageWrapper>
                <DoorSale />
              </PageWrapper>
            ),
          },
          {
            path: "ticket/qr",
            element: (
              <PageWrapper>
                <GetScanner />
              </PageWrapper>
            ),
          },
          {
            path: "club/floor",
            element: (
              <PageWrapper>
                <ClubFloor />
              </PageWrapper>
            ),
          },
          {
            path: "club/reservations",
            element: (
              <PageWrapper>
                <ClubReservations />
              </PageWrapper>
            ),
          },
          {
            path: "club",
            element: <Navigate to="floor" replace />,
          },
          {
            path: "orders",
            element: (
              <PageWrapper>
                <TicketOrders />
              </PageWrapper>
            ),
          },
          {
            path: "orders/:orderId",
            element: (
              <PageWrapper>
                <AdminViewTicket />
              </PageWrapper>
            ),
          },
          {
            path: "users",
            element: (
              <PageWrapper>
                <User />
              </PageWrapper>
            ),
          },
          {
            path: "login",
            element: (
              <PageWrapper>
                <LoginPage />
              </PageWrapper>
            ),
          },
          {
            path: "referrals",
            element: (
              <PageWrapper>
                <Referrals />
              </PageWrapper>
            ),
          },
          {
            path: "marketing",
            element: (
              <PageWrapper>
                <Marketing />
              </PageWrapper>
            ),
          },
          {
            path: "reports",
            element: (
              <PageWrapper>
                <Report />
              </PageWrapper>
            ),
          },
          {
            path: "payment",
            element: (
              <PageWrapper>
                <Payment />
              </PageWrapper>
            ),
          },
          {
            path: "profile",
            element: (
              <PageWrapper>
                <AdminAccount />
              </PageWrapper>
            ),
          },
          {
            path: "payment-settings",
            element: (
              <PageWrapper>
                <PaymentSettings />
              </PageWrapper>
            ),
          },
          {
            path: "setting",
            element: (
              <PageWrapper>
                <AdminSetting />
              </PageWrapper>
            ),
          },
            ],
          },
        ],
      },
      {
        path: "",
        element: <Main />,
        children: [
          {
            index: true,
            element: (
              <PageWrapper>
                <UserHome />
              </PageWrapper>
            ),
          },
          {
            path: "events/:eventId",
            element: (
              <PageWrapper>
                <EventInfo />
              </PageWrapper>
            ),
          },
          {
            path: "events/:eventId/tickets/:ticketId",
            element: (
              <PageWrapper>
                <EventInfo />
              </PageWrapper>
            ),
          },
          {
            path: "event",
            element: (
              <PageWrapper>
                <Events />
              </PageWrapper>
            ),
          },
          {
            path: "venues",
            element: (
              <PageWrapper>
                <Venue />
              </PageWrapper>
            ),
          },
          {
            path: "club/rsvp",
            element: (
              <PageWrapper>
                <ClubRsvpPage />
              </PageWrapper>
            ),
          },
          {
            path: "club/rsvp/ticket",
            element: (
              <PageWrapper>
                <ViewClubTicket />
              </PageWrapper>
            ),
          },
          {
            path: "contact",
            element: (
              <PageWrapper>
                <ContactUs />
              </PageWrapper>
            ),
          },
          {
            path: "event_sports",
            element: (
              <PageWrapper>
                <Sport />
              </PageWrapper>
            ),
          },
          {
            path: "tickets_home",
            element: (
              <ProtectedRoute>
                <Outlet />
              </ProtectedRoute>
            ),
            children: [
              {
                index: true,
                element: (
                  <PageWrapper>
                    <Ticket />
                  </PageWrapper>
                ),
              },
              {
                path: ":eventId/:ticketId",
                element: (
                  <PageWrapper>
                    <ViewTicket />
                  </PageWrapper>
                ),
              },
              {
                path: ":ticketId",
                element: (
                  <PageWrapper>
                    <ViewTicket />
                  </PageWrapper>
                ),
              },
              {
                path: "verify/:userTicketId",
                element: (
                  <PageWrapper>
                    <VerifyTicket />
                  </PageWrapper>
                ),
              },
            ],
          },
          {
            path: "account",
            element: (
              <ProtectedRoute>
                <Account>
                  <Outlet />
                </Account>
              </ProtectedRoute>
            ),
            children: [
              {
                index: true,
                element: (
                  <PageWrapper>
                    <Profile />
                  </PageWrapper>
                ),
              },
              {
                path: "favorites",
                element: (
                  <PageWrapper>
                    <Wishlist />
                  </PageWrapper>
                ),
              },
              {
                path: "setting",
                element: (
                  <PageWrapper>
                    <Setting />
                  </PageWrapper>
                ),
              },
            ],
          },
        ],
      },
      // Redirects
      { path: "dashboard", element: <Navigate to="/admin/home" replace /> },
      { path: "*", element: <Navigate to="/" replace /> },
    ],
  },
]);
