import {
  BellSimple,
  CalendarCheck,
  Files,
  FileText,
  Pill,
  ShieldCheck,
  Ticket,
  type Icon,
} from "@phosphor-icons/react";

type EventKind = "booking" | "queue" | "medicine" | "document" | "record" | "security" | "other";

function eventKind(eventType: string): EventKind {
  const type = eventType.toLowerCase();
  if (/(booking|appointment)/.test(type)) return "booking";
  if (/(queue|ticket|visit)/.test(type)) return "queue";
  if (/(prescription|pharmacy|medic)/.test(type)) return "medicine";
  if (/document/.test(type)) return "document";
  if (/(record|clinical|lab|result|summary)/.test(type)) return "record";
  if (/(security|sign.?in|login|password|mfa)/.test(type)) return "security";
  return "other";
}

const ICONS: Record<EventKind, Icon> = {
  booking: CalendarCheck,
  queue: Ticket,
  medicine: Pill,
  document: Files,
  record: FileText,
  security: ShieldCheck,
  other: BellSimple,
};

/** An icon per kind of event, so the bell and the inbox can be scanned by shape. */
export function eventIcon(eventType: string): Icon {
  return ICONS[eventKind(eventType)];
}

/** The same icon as an element (decorative: the title says what it is). */
export function EventIcon({ eventType, className }: { eventType: string; className?: string }) {
  const props = { "aria-hidden": true, className } as const;
  switch (eventKind(eventType)) {
    case "booking":
      return <CalendarCheck {...props} />;
    case "queue":
      return <Ticket {...props} />;
    case "medicine":
      return <Pill {...props} />;
    case "document":
      return <Files {...props} />;
    case "record":
      return <FileText {...props} />;
    case "security":
      return <ShieldCheck {...props} />;
    default:
      return <BellSimple {...props} />;
  }
}
