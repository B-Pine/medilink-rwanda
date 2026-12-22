import {
  Bell,
  CalendarCheck,
  CaretDown,
  DotsThreeOutline,
  FileText,
  Files,
  Gear,
  House,
  IdentificationCard,
  Lifebuoy,
  MagnifyingGlass,
  Phone,
  Pill,
  Receipt,
  ShieldCheck,
  SidebarSimple,
  SignOut,
  Ticket,
  UsersThree,
  type Icon,
} from "@phosphor-icons/react";
import {
  AdaptiveSheet,
  CountBadge,
  cx,
  LanguageSwitcher,
  Logo,
  MAIN_CONTENT_ID,
  Menu,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
  NavGroup,
  readPreference,
  SkipLink,
  THEME_PREFERENCES,
  ThemeToggle,
  useTheme,
  writePreference,
  type ThemePreference,
} from "@medilink/ui";
import { SUPPORTED_LANGUAGES } from "@medilink/ui/i18n";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useLocation, useNavigate, useParams } from "react-router";

import { FEATURE_HEADER_ITEMS } from "../app/features";
import { paths } from "../app/paths";
import { useLogout, usePatientMe } from "../auth/queries";
import { GlobalSearch } from "../features/dashboard/GlobalSearch";
import { ownAvatar } from "../features/dashboard/kit";
import { MEDIA, OfflineBanner, PersonAvatar, useMediaQuery } from "../features/dashboard/ui";
import { useUnreadCount } from "../features/notifications/api";
import { AssistantLauncher } from "../features/public/AssistantLauncher";
import {
  rememberProfile,
  useProfiles,
  useRelationshipLabel,
} from "../features/profile/ProfileLayout";
import { InDashboardContext } from "./DashboardContext";
import { ToastProvider } from "./Toasts";
import { useOnline } from "./useOnline";

interface NavItem {
  to: string;
  key: string;
  icon: Icon;
  end?: boolean;
  /** Other addresses that belong to this item (for the active state). */
  also?: string[];
}

/** Every place of the signed-in app (upgrade 12 §2A); upgrade 18 groups them Care / Health / Account. */
const MAIN_NAV: NavItem[] = [
  { to: paths.overview, key: "overview", icon: House, end: true },
  {
    to: paths.findCare,
    key: "findCare",
    icon: MagnifyingGlass,
    also: ["/dashboard/facilities", "/dashboard/book"],
  },
  { to: paths.appointments, key: "appointments", icon: CalendarCheck },
  { to: paths.queue, key: "queue", icon: Ticket },
  { to: paths.family, key: "family", icon: UsersThree, also: [paths.profile, paths.claim] },
  { to: paths.records, key: "records", icon: FileText },
  { to: paths.medications, key: "medications", icon: Pill },
  { to: paths.documents, key: "documents", icon: Files },
  { to: paths.bills, key: "bills", icon: Receipt },
];
const ACCOUNT_NAV: NavItem[] = [
  { to: paths.notifications, key: "notifications", icon: Bell },
  { to: paths.help, key: "help", icon: Lifebuoy },
  { to: paths.settings, key: "settings", icon: Gear, also: [paths.privacy] },
];

/** Sidebar groups (2026-11-08): each can be hidden and shown again; Help stays at the foot. */
const NAV_GROUPS = [
  { key: "care", keys: ["overview", "findCare", "appointments", "queue"] },
  { key: "health", keys: ["records", "medications", "documents", "bills"] },
  { key: "account", keys: ["family", "notifications", "settings"] },
] as const;

/** Phones: four places in the tab bar, the rest under More. */
const TAB_NAV: NavItem[] = [MAIN_NAV[0]!, MAIN_NAV[1]!, MAIN_NAV[2]!, MAIN_NAV[5]!];
const MORE_NAV: NavItem[] = [
  MAIN_NAV[3]!,
  MAIN_NAV[4]!,
  MAIN_NAV[6]!,
  MAIN_NAV[7]!,
  MAIN_NAV[8]!,
  ...ACCOUNT_NAV,
];

const matches = (item: NavItem, pathname: string) =>
  item.end
    ? pathname === item.to
    : [item.to, ...(item.also ?? [])].some(
        (base) => pathname === base || pathname.startsWith(`${base}/`),
      );

export { useOnline };

/** SAMU, free, 24 hours: always one tap away, in red, with a phone icon (upgrade 18 §2 rule 12). */
const EMERGENCY_TEL = "tel:912";

function useSignOut() {
  const navigate = useNavigate();
  const logout = useLogout();
  return () =>
    logout.mutate(undefined, { onSettled: () => void navigate("/login", { replace: true }) });
}

function NavCount({ collapsed }: { collapsed: boolean }) {
  const count = useUnreadCount();
  const unread = count.data?.unread ?? 0;
  if (!unread) return null;
  return (
    <CountBadge count={unread} className={collapsed ? "absolute top-0.5 right-1" : "ml-auto"} />
  );
}

function SidebarLink({ item, collapsed }: { item: NavItem; collapsed: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = matches(item, pathname);
  const label = t(`dashboard.nav.${item.key}`);
  const ItemIcon = item.icon;
  return (
    <li>
      <NavLink
        to={item.to}
        end={item.end}
        viewTransition
        aria-current={active ? "page" : undefined}
        title={collapsed ? label : undefined}
        className={cx(
          "dash-target flex min-h-10 items-center gap-3 rounded-xl text-body-sm font-medium no-underline",
          "transition-colors duration-150",
          collapsed ? "justify-center px-0" : "px-3",
          active
            ? "bg-brand-subtle text-on-brand-subtle"
            : "text-fg-secondary hover:bg-subtle hover:text-fg",
        )}
      >
        <ItemIcon
          aria-hidden="true"
          weight={active ? "fill" : "regular"}
          className="size-5 shrink-0"
        />
        <span className={cx("truncate", collapsed && "sr-only")}>{label}</span>
        {item.key === "notifications" && <NavCount collapsed={collapsed} />}
      </NavLink>
    </li>
  );
}

/** A quiet red line: Emergency · 912 (a phone link). */
function EmergencyLink({ collapsed = false }: { collapsed?: boolean }) {
  const { t } = useTranslation();
  return (
    <a
      href={EMERGENCY_TEL}
      title={collapsed ? t("dashboard.nav.emergency") : undefined}
      className={cx(
        "dash-target flex min-h-10 items-center gap-3 rounded-xl text-body-sm font-medium text-danger no-underline transition-colors duration-150 hover:bg-danger-bg",
        collapsed ? "justify-center px-0" : "px-3",
      )}
    >
      <Phone aria-hidden="true" weight="fill" className="size-5 shrink-0" />
      <span className={cx("tabular-nums", collapsed && "sr-only")}>
        {t("dashboard.nav.emergency")}
      </span>
    </a>
  );
}

/** Account menu in the top bar: who is signed in, the account places, theme, language, log out. */
function AccountMenu() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const signOut = useSignOut();
  const { theme, setTheme } = useTheme();
  const { data: me } = usePatientMe();
  if (!me) return null;
  const items: { to: string; label: string; icon: Icon }[] = [
    { to: paths.profile, label: t("dashboard.account.profile"), icon: IdentificationCard },
    { to: paths.family, label: t("dashboard.account.family"), icon: UsersThree },
    { to: paths.privacy, label: t("dashboard.account.privacy"), icon: ShieldCheck },
    { to: paths.settings, label: t("dashboard.account.settings"), icon: Gear },
  ];
  return (
    <Menu>
      {/* named by its content (WCAG 2.5.3): the visible name first, then "Account menu" */}
      <MenuTrigger className="dash-press inline-flex min-h-target min-w-target cursor-pointer items-center justify-center gap-1 rounded-full px-1 text-fg transition-colors duration-150 hover:bg-subtle data-[state=open]:bg-subtle">
        <span aria-hidden="true" className="contents">
          <PersonAvatar name={me.full_name} src={ownAvatar(me)} size={32} />
        </span>
        <span className="sr-only">{me.full_name}</span>
        <span className="sr-only">, {t("dashboard.nav.account")}</span>
        <CaretDown aria-hidden="true" className="hidden size-4 text-fg-muted lg:block" />
      </MenuTrigger>
      <MenuContent className="w-72">
        <div className="flex items-center gap-3 px-3 py-2.5">
          <PersonAvatar name={me.full_name} src={ownAvatar(me)} size={40} />
          <div className="flex min-w-0 flex-col">
            <p className="m-0 truncate font-medium">{me.full_name}</p>
            <p className="m-0 truncate text-body-sm text-fg-muted">{me.email}</p>
          </div>
        </div>
        <MenuSeparator />
        {items.map(({ to, label, icon: ItemIcon }) => (
          <MenuItem key={to} onSelect={() => void navigate(to)}>
            <ItemIcon aria-hidden="true" className="size-5 text-fg-muted" />
            {label}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuLabel>{t("theme.label", { ns: "ui" })}</MenuLabel>
        <MenuRadioGroup value={theme} onValueChange={(value) => setTheme(value as ThemePreference)}>
          {THEME_PREFERENCES.map((option) => (
            <MenuRadioItem key={option} value={option}>
              {t(`theme.${option}`, { ns: "ui" })}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuLabel>{t("dashboard.nav.language")}</MenuLabel>
        <MenuRadioGroup
          value={i18n.resolvedLanguage ?? i18n.language}
          onValueChange={(language) => void i18n.changeLanguage(language)}
        >
          {SUPPORTED_LANGUAGES.map((language) => (
            <MenuRadioItem key={language} value={language} lang={language}>
              {t(`language.names.${language}`, { ns: "ui" })}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <MenuItem onSelect={signOut}>
          <SignOut aria-hidden="true" className="size-5 text-fg-muted" />
          {t("common.logout")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );
}

/**
 * "Whose care" (upgrade 12 §9): shown once the account cares for someone else too. The trigger
 * names the person and the relationship, then "Switch profile" for screen readers.
 */
function ProfileSwitch({
  block = false,
  onSwitched,
}: {
  block?: boolean;
  /** The More sheet closes itself once a profile is chosen. */
  onSwitched?: () => void;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { patientId } = useParams();
  const profiles = useProfiles();
  const relationship = useRelationshipLabel();
  const list = profiles.data?.results ?? [];
  if (list.length < 2) return null;
  const current =
    list.find((p) => p.patient_id === patientId) ??
    list.find((p) => p.relationship === "self") ??
    list[0]!;
  const switchTo = (id: string) => {
    rememberProfile(id);
    onSwitched?.();
    if (patientId) void navigate(location.pathname.replace(patientId, id));
    else void navigate(paths.profileOf(id));
  };
  return (
    <Menu>
      <MenuTrigger
        className={cx(
          "dash-press inline-flex min-h-target max-w-full min-w-0 cursor-pointer items-center gap-2 rounded-full border border-border bg-surface py-1 pr-3 pl-1 text-left text-body-sm text-fg transition-colors duration-150 hover:border-fg-muted data-[state=open]:border-fg-muted",
          block && "w-full",
        )}
      >
        <PersonAvatar name={current.display_name} src={current.avatar_url} size={32} />
        <span className="flex min-w-0 flex-1 flex-col leading-tight">
          <span className="truncate font-medium">{current.display_name}</span>
          <span className="truncate text-caption text-fg-muted">
            {relationship(current.relationship)}
          </span>
        </span>
        <span className="sr-only">, {t("profile.switch")}</span>
        <CaretDown aria-hidden="true" className="size-4 shrink-0 text-fg-muted" />
      </MenuTrigger>
      <MenuContent align="end" className="w-72">
        <MenuLabel>{t("profile.switch")}</MenuLabel>
        {list.map((profile) => {
          const selected = profile.patient_id === current.patient_id;
          return (
            <MenuItem
              key={profile.patient_id}
              className="min-h-12"
              onSelect={() => switchTo(profile.patient_id)}
              aria-current={selected || undefined}
            >
              <PersonAvatar name={profile.display_name} src={profile.avatar_url} size={32} />
              <span className="flex min-w-0 flex-1 flex-col leading-tight">
                <span className={cx("truncate", selected && "font-medium")}>
                  {profile.display_name}
                </span>
                <span className="truncate text-caption text-fg-muted">
                  {relationship(profile.relationship)}
                </span>
              </span>
            </MenuItem>
          );
        })}
      </MenuContent>
    </Menu>
  );
}

function Sidebar({
  collapsed,
  overlay,
  onToggle,
}: {
  collapsed: boolean;
  overlay: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { data: me } = usePatientMe();
  const help = ACCOUNT_NAV.filter((item) => item.key === "help");
  const byKey = (keys: readonly string[]) =>
    keys.map((key) => [...MAIN_NAV, ...ACCOUNT_NAV].find((item) => item.key === key)!);
  const groups = NAV_GROUPS.map((group) => ({ ...group, items: byKey(group.keys) }));
  return (
    <aside
      aria-label={t("dashboard.nav.label")}
      className={cx(
        "fixed inset-y-0 left-0 z-40 flex h-dvh flex-col border-r border-border bg-surface pb-3",
        "transition-[width] duration-200 ease-[var(--ml-ease-enter)]",
        collapsed ? "w-[4.5rem] px-3" : "w-64 px-4",
        overlay && "shadow-[var(--ml-shadow-float)]",
      )}
    >
      <div className={cx("flex h-16 shrink-0 items-center", collapsed ? "justify-center" : "px-2")}>
        <Link
          to={paths.overview}
          viewTransition
          className="inline-flex min-h-target items-center rounded-sm no-underline"
        >
          {collapsed ? <Logo variant="symbol" className="h-8" /> : <Logo className="h-8" />}
        </Link>
      </div>

      {/* only the places scroll on short windows; the foot stays pinned */}
      <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-1 pb-2">
        <nav aria-label={t("dashboard.nav.main")}>
          {groups.map((group) => (
            <NavGroup
              key={group.key}
              id={`patient.${group.key}`}
              title={t(`dashboard.nav.groups.${group.key}`)}
              railed={collapsed}
              containsActive={group.items.some((item) => matches(item, pathname))}
            >
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
                {group.items.map((item) => (
                  <SidebarLink key={item.key} item={item} collapsed={collapsed} />
                ))}
              </ul>
            </NavGroup>
          ))}
        </nav>
      </div>

      <div className="flex shrink-0 flex-col gap-0.5 border-t border-border pt-3">
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {help.map((item) => (
            <SidebarLink key={item.key} item={item} collapsed={collapsed} />
          ))}
        </ul>
        <EmergencyLink collapsed={collapsed} />
        <div
          className={cx(
            "mt-2 flex items-center gap-2",
            collapsed ? "flex-col" : "rounded-xl border border-border p-1.5 pl-2",
          )}
        >
          {me && (
            <Link
              to={paths.profile}
              viewTransition
              title={collapsed ? me.full_name : undefined}
              className={cx(
                "dash-target flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-lg text-fg no-underline",
                collapsed && "justify-center",
              )}
            >
              <PersonAvatar name={me.full_name} src={ownAvatar(me)} size={32} />
              <span className={cx("flex min-w-0 flex-col leading-tight", collapsed && "sr-only")}>
                <span className="truncate text-body-sm font-medium">{me.full_name}</span>
                <span className="truncate text-caption text-fg-muted">
                  {t("dashboard.account.subtitle")}
                </span>
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={!collapsed}
            aria-label={collapsed ? t("dashboard.nav.expand") : t("dashboard.nav.collapse")}
            title={collapsed ? t("dashboard.nav.expand") : t("dashboard.nav.collapse")}
            className="dash-target inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg text-fg-muted transition-colors duration-150 hover:bg-subtle hover:text-fg"
          >
            <SidebarSimple aria-hidden="true" className="size-5" />
          </button>
        </div>
      </div>
    </aside>
  );
}

/** Looks like a field, opens the command palette (Ctrl K / ⌘K). */
function SearchTrigger({ onOpen, wide }: { onOpen: () => void; wide: boolean }) {
  const { t } = useTranslation();
  const mac = typeof navigator !== "undefined" && /Mac|iP(hone|ad|od)/.test(navigator.userAgent);
  if (!wide)
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={t("dashboard.search.open")}
        className="dash-press inline-flex min-h-target min-w-target cursor-pointer items-center justify-center rounded-full text-fg-secondary transition-colors duration-150 hover:bg-subtle hover:text-fg"
      >
        <MagnifyingGlass aria-hidden="true" className="size-5" />
      </button>
    );
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-keyshortcuts="Control+K Meta+K"
      className={cx(
        "dash-target inline-flex h-10 w-[17.5rem] cursor-pointer items-center gap-2.5 rounded-xl border border-border bg-surface px-3 text-left text-body-sm text-fg-muted",
        "transition-[border-color,color] duration-150 hover:border-fg-muted hover:text-fg-secondary",
      )}
    >
      <MagnifyingGlass aria-hidden="true" className="size-4 shrink-0" />
      {/* the visible text names the button (WCAG 2.5.3) */}
      <span className="flex-1 truncate">{t("dashboard.search.placeholder")}</span>
      <kbd
        aria-hidden="true"
        className="rounded-md border border-border bg-subtle px-1.5 py-px font-sans text-caption font-medium text-fg-muted"
      >
        {mac ? t("dashboard.search.shortcutMac") : t("dashboard.search.shortcut")}
      </kbd>
    </button>
  );
}

/** Phones: the places that are not in the tab bar, the profile, language, theme and sign out. */
function MoreSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const { data: me } = usePatientMe();
  const signOut = useSignOut();
  const close = () => onOpenChange(false);
  return (
    <AdaptiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("dashboard.nav.more")}
      closeLabel={t("dashboard.close")}
    >
      <div className="flex flex-col gap-5">
        {me && (
          <div className="flex flex-col gap-3 rounded-2xl border border-border p-3">
            <Link
              to={paths.profile}
              onClick={close}
              className="flex min-h-12 items-center gap-3 rounded-xl text-fg no-underline"
            >
              <PersonAvatar name={me.full_name} src={ownAvatar(me)} size={40} />
              <span className="flex min-w-0 flex-col">
                <span className="truncate font-medium">{me.full_name}</span>
                <span className="truncate text-body-sm text-fg-secondary">
                  {t("dashboard.account.viewProfile")}
                </span>
              </span>
            </Link>
            <ProfileSwitch block onSwitched={close} />
          </div>
        )}
        <nav aria-label={t("dashboard.nav.more")}>
          <ul className="m-0 flex list-none flex-col p-0">
            {MORE_NAV.map((item) => {
              const active = matches(item, pathname);
              const ItemIcon = item.icon;
              return (
                <li key={item.key}>
                  <Link
                    to={item.to}
                    onClick={close}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "flex min-h-12 items-center gap-3 rounded-xl px-3 no-underline",
                      active
                        ? "bg-brand-subtle font-medium text-on-brand-subtle"
                        : "text-fg hover:bg-subtle",
                    )}
                  >
                    <ItemIcon
                      aria-hidden="true"
                      weight={active ? "fill" : "regular"}
                      className={cx(
                        "size-5",
                        active ? "text-on-brand-subtle" : "text-fg-secondary",
                      )}
                    />
                    <span className="flex-1">{t(`dashboard.nav.${item.key}`)}</span>
                    {item.key === "notifications" && <NavCount collapsed={false} />}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="flex flex-col gap-4 border-t border-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="font-medium">{t("dashboard.nav.language")}</span>
            <LanguageSwitcher pill />
          </div>
          <ThemeToggle />
        </div>
        <div className="flex flex-col gap-1 border-t border-border pt-3">
          <EmergencyLink />
          <button
            type="button"
            onClick={signOut}
            className="flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 text-fg hover:bg-subtle"
          >
            <SignOut aria-hidden="true" className="size-5 text-fg-secondary" />
            {t("common.logout")}
          </button>
        </div>
      </div>
    </AdaptiveSheet>
  );
}

/**
 * Phone tab bar, outside the top bar. Four places and More; the current one sits in a 56 × 32
 * pill with a filled icon. The page keeps bottom padding so nothing hides under it.
 */
function TabBar({ onMore, moreOpen }: { onMore: () => void; moreOpen: boolean }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const inMore = MORE_NAV.some((item) => matches(item, pathname));
  const tab = (active: boolean, ItemIcon: Icon, label: string) => (
    <>
      <span
        aria-hidden="true"
        className={cx(
          "flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200",
          active ? "bg-brand-subtle text-on-brand-subtle" : "text-fg-secondary",
        )}
      >
        <ItemIcon weight={active ? "fill" : "regular"} className="size-6" />
      </span>
      <span
        className={cx(
          "max-w-full truncate px-1 text-caption font-medium",
          active ? "text-fg" : "text-fg-secondary",
        )}
      >
        {label}
      </span>
    </>
  );
  return (
    <nav
      aria-label={t("dashboard.nav.main")}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="m-0 grid list-none grid-cols-5 p-0">
        {TAB_NAV.map((item) => {
          const active = matches(item, pathname);
          return (
            <li key={item.key} className="min-w-0">
              <Link
                to={item.to}
                viewTransition
                aria-current={active ? "page" : undefined}
                className="dash-press flex h-16 flex-col items-center justify-center gap-1 no-underline"
              >
                {tab(active, item.icon, t(`dashboard.nav.short.${item.key}`))}
              </Link>
            </li>
          );
        })}
        <li className="min-w-0">
          <button
            type="button"
            onClick={onMore}
            aria-expanded={moreOpen}
            aria-haspopup="dialog"
            className="dash-press flex h-16 w-full cursor-pointer flex-col items-center justify-center gap-1"
          >
            {tab(inMore || moreOpen, DotsThreeOutline, t("dashboard.nav.more"))}
          </button>
        </li>
      </ul>
    </nav>
  );
}

/**
 * Public discovery pages reused inside the shell link to their public addresses. Inside the
 * dashboard those links open the in-shell copies, so the patient never drops out of the app.
 */
function inShellHref(href: string | null): string | null {
  if (!href) return null;
  if (href === "/facilities" || href.startsWith("/facilities/") || href.startsWith("/facilities?"))
    return `/dashboard${href}`;
  if (href === "/find-care" || href.startsWith("/find-care?"))
    return paths.findCare + href.slice("/find-care".length);
  return null;
}

/**
 * Shell of every signed-in patient page (upgrade 12 §2, upgrade 18 §6.1): a 256 px sidebar from
 * laptop width that folds to a 72 px rail (remembered; on tablets the rail opens over the page), a
 * 64 px top bar that stays transparent until the page scrolls, and on phones a 56 px top bar, a
 * five-tab bar and a More sheet. Emergency · 912 is one tap away on every size. Offline banner.
 */
export function PatientShell() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const online = useOnline();
  const md = useMediaQuery(MEDIA.md);
  const lg = useMediaQuery(MEDIA.lg);
  const [userCollapsed, setUserCollapsed] = useState(
    () => readPreference("sidebarCollapsed") === "1",
  );
  const [tabletOpen, setTabletOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [assistantSlot, setAssistantSlot] = useState<HTMLElement | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const sentinel = useRef<HTMLDivElement>(null);
  const collapsed = lg ? userCollapsed : !tabletOpen;
  const overlay = md && !lg && tabletOpen;

  // the signed-in app's tokens (tokens.css, data-surface="app"); data saver calms the motion
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.surface = "app";
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } })
      .connection;
    if (connection?.saveData) root.dataset.dataSaver = "on";
    return () => {
      delete root.dataset.surface;
      delete root.dataset.dataSaver;
    };
  }, []);

  // the top bar is transparent over the page until the page scrolls under it
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setScrolled(!entry?.isIntersecting));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A new page closes the tablet overlay. The More sheet closes from its own links and switcher
  // instead: closing it on any path change raced late route transitions and shut it just opened.
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setTabletOpen(false);
  }

  // Ctrl/Cmd+K anywhere, or "/" outside a field, opens search
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.isContentEditable ||
        ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "");
      if (
        (event.key === "k" && (event.metaKey || event.ctrlKey)) ||
        (event.key === "/" && !typing)
      ) {
        event.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggle = () => {
    if (!lg) {
      setTabletOpen((open) => !open);
      return;
    }
    writePreference("sidebarCollapsed", userCollapsed ? "0" : "1");
    setUserCollapsed(!userCollapsed);
  };

  return (
    <InDashboardContext.Provider value={true}>
      <ToastProvider>
        <div className="flex min-h-dvh flex-col bg-page text-body text-fg">
          <SkipLink />
          {md && <Sidebar collapsed={collapsed} overlay={overlay} onToggle={toggle} />}
          {overlay && (
            <button
              type="button"
              tabIndex={-1}
              aria-label={t("dashboard.nav.collapse")}
              onClick={() => setTabletOpen(false)}
              className="dash-scrim fixed inset-0 z-30 cursor-default bg-[var(--ml-scrim)]"
              data-state="open"
            />
          )}

          <div
            className={cx(
              "flex min-h-dvh flex-1 flex-col transition-[padding] duration-200 ease-[var(--ml-ease-enter)]",
              md && (lg && !collapsed ? "pl-64" : "pl-[4.5rem]"),
            )}
          >
            <div ref={sentinel} aria-hidden="true" className="h-px" />
            <header
              data-scrolled={scrolled}
              className="dash-topbar sticky top-0 z-20 -mt-px border-b border-border bg-page"
            >
              <div className="flex h-14 items-center gap-2 px-4 sm:px-6 md:h-16 lg:px-8">
                {!md && (
                  <Link
                    to={paths.overview}
                    viewTransition
                    className="inline-flex min-h-target items-center rounded-sm no-underline"
                  >
                    <Logo className="h-7" />
                  </Link>
                )}
                {lg && <SearchTrigger onOpen={() => setSearchOpen(true)} wide />}
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  {md && <ProfileSwitch />}
                  {!md && (
                    <a
                      href={EMERGENCY_TEL}
                      aria-label={t("dashboard.nav.emergencyCall")}
                      className="inline-flex min-h-target items-center gap-1 rounded-full px-2.5 text-body-sm font-medium tabular-nums text-danger no-underline hover:bg-danger-bg"
                    >
                      <Phone aria-hidden="true" weight="fill" className="size-5" />
                      <span aria-hidden="true">912</span>
                    </a>
                  )}
                  {!lg && <SearchTrigger onOpen={() => setSearchOpen(true)} wide={false} />}
                  {/* tablets and up: the assistant sits here instead of floating over the page */}
                  {md && <span ref={setAssistantSlot} className="contents" />}
                  {FEATURE_HEADER_ITEMS().map((Item, index) => (
                    <Item key={index} />
                  ))}
                  <AccountMenu />
                </div>
              </div>
              {!online && <OfflineBanner />}
            </header>

            <main
              id={MAIN_CONTENT_ID}
              tabIndex={-1}
              onClickCapture={(event) => {
                if (
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                )
                  return;
                const anchor = (event.target as HTMLElement).closest("a");
                if (!anchor || anchor.target || anchor.hasAttribute("download")) return;
                const to = inShellHref(anchor.getAttribute("href"));
                if (!to) return;
                event.preventDefault();
                event.stopPropagation();
                void navigate(to);
              }}
              className="flex w-full flex-1 flex-col px-4 pt-4 pb-28 outline-none sm:px-6 md:pt-6 md:pb-16 lg:px-8"
            >
              {/* one page at a time (local state resets on a new address); the crossfade between
                  pages comes from the links' view transitions */}
              <div key={pathname} className="mx-auto flex w-full max-w-[75rem] flex-1 flex-col">
                <Outlet />
              </div>
              {/* inside <main> so links from the answer open the in-shell pages */}
              <AssistantLauncher raised={!md} compact slot={md ? assistantSlot : null} />
            </main>
          </div>

          {!md && <TabBar onMore={() => setMoreOpen(true)} moreOpen={moreOpen} />}
          {!md && <MoreSheet open={moreOpen} onOpenChange={setMoreOpen} />}
          {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
        </div>
      </ToastProvider>
    </InDashboardContext.Provider>
  );
}
