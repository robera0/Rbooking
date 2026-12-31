// Which screen a route shows.
import { useCallback } from "react";
import EventList from "./buyer/EventList.jsx";
import EventPage from "./buyer/EventPage.jsx";
import Pay from "./buyer/Pay.jsx";
import Tickets from "./buyer/Tickets.jsx";
import TicketView from "./buyer/TicketView.jsx";
import Account from "./Account.jsx";
import Connect from "./organizer/Connect.jsx";
import Organize from "./organizer/Organize.jsx";
import Details from "./organizer/Details.jsx";
import Events from "./organizer/Events.jsx";
import EventEditor from "./organizer/EventEditor.jsx";
import Postpone from "./organizer/Postpone.jsx";
import Sales from "./organizer/Sales.jsx";
import Scan from "./organizer/Scan.jsx";

export default function Screen({ session, navigation, language, onLanguage, onSession, onNotify }) {
  const { route, go, replace, reset, setGuard } = navigation;
  const showTicket = useCallback((orderId) => replace({ name: "ticket", orderId }), [replace]);
  const openEvent = (eventId) => go({ name: "event", eventId });
  // After a save: the event's own page, with the list behind it.
  const showSaved = (event) => reset([{ name: "orgEvents" }, { name: "sales", event }]);
  switch (route.name) {
    case "event":
      return (
        <EventPage
          key={route.eventId}
          eventId={route.eventId}
          session={session}
          onReserved={(order) => replace({ name: order.status === "paid" ? "ticket" : "pay", orderId: order._id })}
        />
      );
    case "pay":
      return <Pay orderId={route.orderId} session={session} onPaid={showTicket} onAgain={openEvent} />;
    case "tickets":
      return (
        <Tickets
          onBrowse={() => go({ name: "events" })}
          onOpen={(order) => go({ name: order.status === "paid" ? "ticket" : "pay", orderId: order._id })}
        />
      );
    case "ticket":
      return <TicketView orderId={route.orderId} />;
    case "account":
      return (
        <Account
          session={session}
          language={language}
          onLanguage={onLanguage}
          onOpen={(name) => go({ name })}
          onConnect={(slot) => go({ name: "connect", slot })}
          onSession={onSession}
        />
      );
    case "connect":
      return (
        <Connect
          slot={route.slot}
          siteUrl={session.siteUrl}
          onDone={(result) => onSession(result, route.slot === "organizer" ? "orgEvents" : "tickets")}
        />
      );
    case "organize":
      return <Organize session={session} onDone={(result) => onSession(result, "orgEvents")} />;
    case "organizer":
      return <Details />;
    case "orgEvents":
      return <Events onOpen={(event) => go({ name: "sales", event })} onCreate={() => go({ name: "eventForm" })} />;
    case "eventForm":
      return <EventEditor key={route.eventId ?? "new"} eventId={route.eventId} setGuard={setGuard} onSaved={showSaved} />;
    case "postpone":
      return <Postpone event={route.event} onSaved={showSaved} />;
    case "sales":
      return (
        <Sales
          key={`${route.event._id}:${route.event.updatedAt}`}
          event={route.event}
          linkStart={session.eventLinkStart}
          notifySales={session.me.notifySales}
          onNotify={onNotify}
          onEdit={() => go({ name: "eventForm", eventId: route.event._id })}
          onPostpone={() => go({ name: "postpone", event: route.event })}
          onChanged={(event) => replace({ name: "sales", event })}
        />
      );
    case "scan":
      return <Scan />;
    default:
      return <EventList onOpen={openEvent} />;
  }
}
