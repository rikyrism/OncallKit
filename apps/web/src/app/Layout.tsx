import { useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeftRight, Bell, BookOpen, CalendarClock, Ellipsis, LayoutGrid, LogOut, Moon, Plug, ScrollText, Settings, Sun, SunMoon, Users, UsersRound } from "lucide-react";
import { api, ApiError, errorMessage } from "@/lib/api";
import { useCan, useMe } from "@/lib/queries";
import type { Permission } from "@/lib/types";
import { cx, Dialog, IconButton, Segmented, Select, useToast } from "@/components/ui";
import { Avatar } from "@/components/person";
import { Wordmark } from "./Logo";
import { useTheme } from "./theme";

interface NavItem {
  to: string;
  label: string;
  short?: string;
  icon: typeof LayoutGrid;
  permission?: Permission;
}

const DAILY: NavItem[] = [
  { to: "/", label: "Overview", icon: LayoutGrid },
  { to: "/schedules", label: "Schedules", icon: CalendarClock },
  { to: "/swaps", label: "Shift swaps", short: "Swaps", icon: ArrowLeftRight },
  { to: "/teams", label: "Teams", icon: UsersRound },
];
const MANAGE: NavItem[] = [
  { to: "/users", label: "Users", icon: Users },
  { to: "/integrations", label: "Integrations", icon: Plug, permission: "view_integrations" },
  { to: "/notifications", label: "Notification history", icon: Bell, permission: "view_integrations" },
  { to: "/audit", label: "Audit logs", icon: ScrollText, permission: "view_audit_logs" },
  { to: "/settings", label: "Settings", icon: Settings },
  { to: "/guide", label: "Setup guide", icon: BookOpen },
];

function NavList({ items, onNavigate, roomy }: { items: NavItem[]; onNavigate?: () => void; roomy?: boolean }) {
  const can = useCan();
  return items
    .filter((n) => !n.permission || can(n.permission))
    .map((n) => (
      <NavLink
        key={n.to}
        to={n.to}
        end={n.to === "/"}
        onClick={onNavigate}
        className={({ isActive }) =>
          cx(
            "flex items-center gap-3 rounded-field px-3 font-medium transition-colors duration-150",
            roomy ? "h-12" : "h-9 pointer-coarse:h-11",
            isActive ? "bg-surface-3/70 text-ink [&_svg]:text-accent-text" : "text-ink-soft hover:bg-surface-3/40 hover:text-ink active:bg-surface-3/70",
          )
        }
      >
        <n.icon className="size-4.5 shrink-0" aria-hidden />
        {n.label}
      </NavLink>
    ));
}

/** Who is signed in, which organization, how it looks, and the way out. */
function Account({ onNavigate }: { onNavigate?: () => void }) {
  const { data: me } = useMe();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const [theme, setTheme] = useTheme();
  const toast = useToast();

  async function switchOrg(id: string) {
    try {
      await api.post(`/organizations/${id}/activate`);
    } catch (e) {
      toast(errorMessage(e), "danger");
      return;
    }
    await qc.invalidateQueries();
    navigate("/");
    onNavigate?.();
  }

  async function signOut() {
    try {
      await api.post("/auth/logout");
    } catch (e) {
      // An expired session is as good as signed out; anything else means still signed in.
      if (!(e instanceof ApiError && e.status === 401)) {
        toast(errorMessage(e), "danger");
        return;
      }
    }
    qc.clear();
    navigate("/login");
  }

  return (
    <div className="flex flex-col gap-3">
      {me && me.memberships.length > 1 && (
        <label className="flex flex-col gap-1.5 text-sm text-ink-soft">
          Organization
          <Select value={me.active_organization_id ?? ""} onChange={(e) => switchOrg(e.target.value)}>
            {me.memberships.map((m) => (
              <option key={m.organization_id} value={m.organization_id}>
                {m.name}
              </option>
            ))}
          </Select>
        </label>
      )}
      <Segmented
        label="Theme"
        value={theme}
        onChange={setTheme}
        options={[
          { value: "system", label: "System theme", icon: <SunMoon aria-hidden /> },
          { value: "light", label: "Light theme", icon: <Sun aria-hidden /> },
          { value: "dark", label: "Dark theme", icon: <Moon aria-hidden /> },
        ]}
      />
      <div className="flex items-center gap-1">
        <Link to="/profile" onClick={onNavigate} className="flex min-w-0 flex-1 items-center gap-2.5 rounded-field p-1.5 transition-colors duration-150 hover:bg-surface-3/40 active:bg-surface-3/70">
          <Avatar id={me?.user.user_id} name={me?.user.display_name ?? "?"} />
          <span className="min-w-0">
            <span className="block truncate font-medium">{me?.user.display_name ?? "Profile"}</span>
            <span className="block truncate text-sm text-ink-soft">{me?.user.email}</span>
          </span>
        </Link>
        <IconButton label="Sign out" title="Sign out" onClick={signOut}>
          <LogOut className="size-4" />
        </IconButton>
      </div>
    </div>
  );
}

function Sidebar() {
  return (
    <aside className="hidden border-r border-line lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-6 lg:overflow-y-auto lg:px-4 lg:py-6">
      <Link to="/" className="px-2">
        <Wordmark />
      </Link>
      <nav aria-label="Main" className="flex flex-col gap-0.5">
        <NavList items={DAILY} />
        <span className="h-4" aria-hidden />
        <NavList items={MANAGE} />
      </nav>
      <div className="mt-auto">
        <Account />
      </div>
    </aside>
  );
}

const tab = "press flex h-13 min-w-0 flex-col items-center justify-center gap-0.5 rounded-full text-[0.6875rem] font-medium leading-none";

/** Phones and tablets: the daily places within reach of a thumb, the rest one level deeper. */
function TabBar() {
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  const elsewhere = [...MANAGE.map((n) => n.to), "/profile"].some((p) => pathname.startsWith(p));
  const close = () => setMore(false);
  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] lg:hidden">
        <nav aria-label="Main" className="glass pointer-events-auto grid w-full max-w-md grid-cols-5 gap-0.5 rounded-full p-1 shadow-float">
          {DAILY.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === "/"} className={({ isActive }) => cx(tab, isActive ? "bg-accent-soft text-accent-text" : "text-ink-soft")}>
              <n.icon className="size-5" aria-hidden />
              {n.short ?? n.label}
            </NavLink>
          ))}
          <button type="button" onClick={() => setMore(true)} aria-haspopup="dialog" aria-expanded={more} className={cx(tab, elsewhere ? "bg-accent-soft text-accent-text" : "text-ink-soft")}>
            <Ellipsis className="size-5" aria-hidden />
            More
          </button>
        </nav>
      </div>
      <Dialog open={more} onClose={close} title="More">
        <nav aria-label="More" className="-mx-2 mb-5 grid gap-0.5 sm:grid-cols-2">
          <NavList items={MANAGE} onNavigate={close} roomy />
        </nav>
        <Account onNavigate={close} />
      </Dialog>
    </>
  );
}

export function AppLayout({ children }: { children?: ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="sr-only z-60 rounded-field bg-ink px-4 py-2 text-ground focus:not-sr-only focus:fixed focus:left-4 focus:top-4">
        Skip to content
      </a>
      <Sidebar />
      <div className="px-5 pt-[calc(1rem+env(safe-area-inset-top,0px))] md:px-8 lg:hidden">
        <Link to="/" className="inline-block">
          <Wordmark />
        </Link>
      </div>
      <main
        id="main"
        className="mx-auto w-full min-w-0 max-w-6xl pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] pl-[max(1rem,env(safe-area-inset-left,0px))] pr-[max(1rem,env(safe-area-inset-right,0px))] pt-6 md:px-8 lg:px-10 lg:py-10"
      >
        {children ?? <Outlet />}
      </main>
      <TabBar />
    </div>
  );
}
