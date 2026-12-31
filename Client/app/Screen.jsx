// Which screen a route shows.
import Account from "./screens/Account.jsx";
import AuthScreen from "./screens/AuthScreen.jsx";
import DeleteAccount from "./screens/DeleteAccount.jsx";
import Events from "./screens/Events.jsx";
import Pay from "./screens/Pay.jsx";
import Search from "./screens/Search.jsx";
import EventScreen from "./screens/event/EventScreen.jsx";
import { EventForm, OrgEvents, OrganizerDetails, PostponeEvent, ScanTickets } from "./screens/organizer/OrganizerScreens.jsx";
import Sales from "./screens/organizer/Sales.jsx";
import TicketScreen from "./screens/tickets/TicketScreen.jsx";
import Tickets from "./screens/tickets/Tickets.jsx";

const SCREENS = {
  events: () => <Events />,
  search: () => <Search />,
  event: (route) => <EventScreen eventId={route.eventId} />,
  pay: (route) => <Pay orderId={route.orderId} />,
  tickets: () => <Tickets />,
  ticket: (route) => <TicketScreen orderId={route.orderId} />,
  account: () => <Account />,
  signin: (route) => <AuthScreen name="signin" slot={route.slot} />,
  signup: (route) => <AuthScreen name="signup" slot={route.slot} />,
  delete: (route) => <DeleteAccount slot={route.slot} />,
  orgEvents: () => <OrgEvents />,
  scan: () => <ScanTickets />,
  eventForm: (route) => <EventForm eventId={route.eventId} />,
  postpone: (route) => <PostponeEvent event={route.event} />,
  sales: (route) => <Sales event={route.event} />,
  details: () => <OrganizerDetails />,
};

export default function Screen({ route }) {
  return SCREENS[route.name](route);
}
