import {
  createBrowserRouter,
  Navigate,
  useLocation,
  Outlet,
} from "react-router-dom";
import { lazy, Suspense } from "react";
import PageLoading from "./components/PageLoading";
import { RouteHead } from "./lib/useSeo";
import Main from "../user/Main";
import UserHome from "../user/UserHome";

import { ProtectedRoute, SuperAdminRoute } from "./components/Reusable";
import api from "./Context/api/api.config";
// Only the home page ships in the first download. Every other page is fetched
// the first time someone opens it.
const Home = lazy(() => import("../admin/Home"));
const AdminErrorPage = lazy(() => import("../admin/AdminErrorPage"));
const Sport = lazy(() => import("../user/Sport"));
const AccountPage = lazy(() => import("../user/AccountPage"));
const SuperAdminLayout = lazy(() => import("./superadmin/SuperAdminLayout"));
const Ticket = lazy(() => import("../user/Ticket"));
const Account = lazy(() => import("../user/Account"));
const ViewTicket = lazy(() => import("../user/ViewTicket"));
const VerifyTicket = lazy(() => import("../user/VerifyTicket"));
const Wishlist = lazy(() => import("../user/Wishlist"));
const Profile = lazy(() => import("../user/Profile"));
const Setting = lazy(() => import("../user/Setting"));
const EventInfo = lazy(() => import("../user/EventInfo"));
const OrganizerPage = lazy(() => import("../user/OrganizerPage"));
const Events = lazy(() => import("../user/Events"));
const Venue = lazy(() => import("../user/Venue"));
const EventMang = lazy(() => import("../admin/EventMang"));
const AddEvent = lazy(() => import("../admin/AddEvent"));
const EditEvent = lazy(() => import("../admin/EditEvent"));
const EventSales = lazy(() => import("../admin/EventSales"));
const TicketOrders = lazy(() => import("../admin/TicketOrders"));
const Dashboard = lazy(() => import("../admin/Dashboard"));
const InvitationQR = lazy(() => import("../admin/InvitationQr"));
const LoginPage = lazy(() => import("../admin/LoginPage"));
const Referrals = lazy(() => import("../admin/Referrals"));
const FormResponses = lazy(() => import("../admin/FormResponses"));
const Report = lazy(() => import("../admin/Report"));
const Payment = lazy(() => import("../admin/Payment"));
const AdminAccount = lazy(() => import("../admin/AdminAccount"));
const CreateNotification = lazy(() => import("../admin/CreateNotification"));
const AdminViewTicket = lazy(() => import("../admin/AdminViewTicket"));
const GoogleAuthCallback = lazy(() => import("../user/GoogleAuthCallback"));
const RegistrationPage = lazy(() => import("../admin/RegistrationPage"));
const CompleteProfile = lazy(() => import("../user/CompleteProfile"));
const AdminSetting = lazy(() => import("../admin/Setting"));
const PaymentSettings = lazy(() => import("../admin/PaymentSettings"));
const TermsAndConditions = lazy(() => import("../admin/TermsAndConditions"));
const EventQR = lazy(() => import("../admin/EventQR"));
const ExtrasPage = lazy(() => import("../admin/extras/ExtrasPage"));
const ContactUs = lazy(() => import("../user/ContactUs"));
const GetScanner = lazy(() => import("../admin/GateScanner"));
const DoorSale = lazy(() => import("../admin/DoorSale"));
const ClubRegistrationPage = lazy(() => import("../club/Clubregistrationpage ·"));
const ClubsPage = lazy(() => import("../club/ClubsPage"));
const ClubPage = lazy(() => import("../club/ClubPage"));
const ClubFloor = lazy(() => import("../admin/ClubFloor"));
const ClubReservations = lazy(() => import("../admin/ClubReservations"));
const MyReservations = lazy(() => import("../club/MyReservations"));
const EventProvider = lazy(() =>
  import("./Context/EventAdminContest").then((m) => ({ default: m.EventProvider })),
);
const DashboardProvider = lazy(() =>
  import("./Context/DashboardContext").then((m) => ({ default: m.DashboardProvider })),
);

const PageWrapper = ({ children }) => (
  <div className="min-h-screen w-full origin-top page-fade-in">
    <Suspense fallback={<PageLoading />}>{children}</Suspense>
  </div>
);
const Root = () => {
  const location = useLocation();
  return (
    <>
      {/* First, so that a page's own title wins over the general one. */}
      <RouteHead />
      <Suspense fallback={<PageLoading />}>
        <Outlet key={location.pathname} />
      </Suspense>
    </>
  );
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
              pa="Log in to buy tickets and save events"
              mode="login"
            />
          </PageWrapper>
        ),
      },
      {
        path: "forgot-password",
        element: (
          <PageWrapper>
            <AccountPage mode="forgot" pa="Reset your password" />
          </PageWrapper>
        ),
      },
      {
        path: "reset-password",
        element: (
          <PageWrapper>
            <AccountPage mode="forgot" pa="Choose a new password" />
          </PageWrapper>
        ),
      },
      {
        path: "sign_up",
        element: (
          <PageWrapper>
            <AccountPage
              pa="Create your Paysso account"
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
                <ClubsPage />
              </PageWrapper>
            ),
          },
          {
            path: "club/rsvp/:clubId",
            element: (
              <PageWrapper>
                <ClubPage />
              </PageWrapper>
            ),
          },
          {
            path: "club/rsvp/ticket",
            element: (
              <PageWrapper>
                <MyReservations />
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
            path: "organizers/:organizerId",
            element: (
              <PageWrapper>
                <OrganizerPage />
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
