import {
  createContext,
  forwardRef,
  useContext,
  useId,
  useRef,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { Dialog as BaseDialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { Menu } from "@base-ui/react/menu";
import { ChevronRight, Ellipsis, X } from "lucide-react";
import { Link, useNavigate } from "react-router";
import { Toaster, toast } from "sonner";
import "sonner/dist/styles.css";
import { cx } from "@/lib/cx";
import { useMediaQuery } from "@/lib/useMediaQuery";

export { cx };

// ---------- buttons ----------

type Variant = "primary" | "secondary" | "ghost" | "danger";

const variants: Record<Variant, string> = {
  primary: "bg-ink text-ground hover:bg-ink/85",
  secondary: "bg-surface-3/70 text-ink hover:bg-surface-3",
  ghost: "bg-transparent text-ink-soft hover:bg-surface-2 hover:text-ink",
  danger: "bg-danger text-danger-ink hover:bg-danger/85",
};

export function buttonClass(variant: Variant = "secondary", size: "sm" | "md" = "md", className?: string) {
  return cx(
    "press inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-field font-medium disabled:cursor-not-allowed disabled:opacity-45",
    size === "md" ? "h-10 px-4 text-base pointer-coarse:h-11" : "h-8 px-3 text-sm pointer-coarse:h-10",
    variants[variant],
    className,
  );
}

/** A router link that looks like a button (never a button inside a link). */
export function LinkButton({ to, variant, size, className, children }: { to: string; variant?: Variant; size?: "sm" | "md"; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={buttonClass(variant, size, className)}>
      {children}
    </Link>
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" }>(
  function Button({ variant = "secondary", size = "md", className, type = "button", ...rest }, ref) {
    return <button ref={ref} type={type} className={buttonClass(variant, size, className)} {...rest} />;
  },
);

const iconButton = "press inline-flex size-8 shrink-0 items-center justify-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink disabled:opacity-30 pointer-coarse:size-11";

export function IconButton({ label, className, children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} className={cx(iconButton, className)} {...rest}>
      {children}
    </button>
  );
}

// ---------- menu ----------

export interface MenuAction {
  label: string;
  icon?: ReactNode;
  to?: string;
  onSelect?: () => void;
  danger?: boolean;
}

/** Secondary actions, one level deeper than the buttons beside it. */
export function MoreMenu({ label, items }: { label: string; items: (MenuAction | false | undefined)[] }) {
  const navigate = useNavigate();
  const actions = items.filter((i): i is MenuAction => !!i);
  if (!actions.length) return null;
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger aria-label={label} className={cx(buttonClass("secondary", "md"), "w-10 px-0! pointer-coarse:w-11")}>
        <Ellipsis className="size-4.5" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" collisionPadding={12} className="z-60 outline-none">
          <Menu.Popup className="menu min-w-52 p-1.5 outline-none">
            {actions.map((a) => (
              <Menu.Item
                key={a.label}
                onClick={() => (a.to ? navigate(a.to) : a.onSelect?.())}
                className={cx(
                  "flex cursor-pointer select-none items-center gap-3 rounded-lg px-3 py-2 text-base outline-none data-highlighted:bg-surface-2 pointer-coarse:py-3 [&_svg]:size-4",
                  a.danger ? "text-danger" : "[&_svg]:text-ink-soft",
                )}
              >
                {a.icon}
                {a.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

// ---------- fields ----------

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx("field", className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & { quiet?: boolean }>(function Select({ className, quiet, ...rest }, ref) {
  return <select ref={ref} className={cx("field", quiet && "field-quiet", className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx("field", className)} {...rest} />;
});

export function Field({ label, hint, error, children, htmlFor }: { label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="font-medium">
        {label}
      </label>
      {children}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p className="text-sm text-ink-soft">{hint}</p>
      ) : null}
    </div>
  );
}

export const Checkbox = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }>(function Checkbox({ label, hint, ...rest }, ref) {
  const id = useId();
  return (
    <div className="flex items-start gap-3 pointer-coarse:py-1.5">
      <input ref={ref} id={id} type="checkbox" className="mt-0.5 size-4.5 shrink-0 accent-accent" {...rest} />
      <label htmlFor={id}>
        {label}
        {hint && <span className="block text-sm text-ink-soft">{hint}</span>}
      </label>
    </div>
  );
});

/** A choice between a few equal options, with a pill that slides to the one chosen. */
export function Segmented<T extends string>({
  label,
  value,
  onChange,
  options,
  className,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: { value: T; label: string; icon?: ReactNode }[];
  className?: string;
}) {
  const index = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div role="group" aria-label={label} className={cx("relative grid auto-cols-fr grid-flow-col rounded-field bg-surface-3/70 p-0.5", className)}>
      <span
        aria-hidden
        className="segment-pill absolute inset-y-0.5 left-0.5 rounded-lg bg-pill shadow-card"
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)`, transition: "transform 200ms var(--ease-out)" }}
      />
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          aria-label={o.icon ? o.label : undefined}
          title={o.icon ? o.label : undefined}
          onClick={() => onChange(o.value)}
          className={cx("relative inline-flex h-8 items-center justify-center rounded-lg px-3 text-sm font-medium transition-colors duration-150 pointer-coarse:h-10 [&_svg]:size-4", o.value === value ? "text-ink" : "text-ink-soft hover:text-ink")}
        >
          {o.icon ?? o.label}
        </button>
      ))}
    </div>
  );
}

// ---------- layout ----------

export function PageHeader({ title, lead, actions, eyebrow, children }: { title: string; lead?: ReactNode; actions?: ReactNode; eyebrow?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between">
      <div className="min-w-0 max-w-2xl">
        {eyebrow && <div className="mb-1 text-sm text-ink-soft">{eyebrow}</div>}
        <h1 className="text-title font-semibold wrap-anywhere">{title}</h1>
        {lead && <p className="mt-1.5 text-ink-soft">{lead}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

export function Page({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-6 md:gap-8">{children}</div>;
}

export function Panel({ children, className, title, actions }: { children: ReactNode; className?: string; title?: string; actions?: ReactNode }) {
  return (
    <section className={cx("card min-w-0 p-5 md:p-6", className)}>
      {(title || actions) && (
        <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-x-4 gap-y-3">
          {title && <h2 className="text-lg font-semibold tracking-[-0.01em]">{title}</h2>}
          {actions}
        </div>
      )}
      {children}
    </section>
  );
}

/** Rows in one card. Each row is a grid that stacks on a phone and lines up on a desktop. */
export function Rows({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <ul aria-label={label} className="card divide-y divide-line overflow-hidden">
      {children}
    </ul>
  );
}

/** A whole row that opens something. */
export function RowLink({ to, className, children }: { to: string; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className="flex items-center gap-3 px-5 py-4 -outline-offset-2 transition-colors duration-150 hover:bg-surface-2/60 active:bg-surface-2 md:px-6">
      <span className={cx("min-w-0 flex-1", className)}>{children}</span>
      <ChevronRight className="size-4 shrink-0 text-ink-soft" aria-hidden />
    </Link>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center md:py-20">
      <h2 className="text-lg font-semibold">{title}</h2>
      {children && <div className="mt-1.5 max-w-md text-ink-soft">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="late py-6 text-ink-soft">
      {label}…
    </div>
  );
}

/** Holds the place of a list of rows, at the size the rows will have. */
export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div role="status" className="card divide-y divide-line overflow-hidden">
      <span className="sr-only">Loading…</span>
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex h-19 items-center gap-3 px-5 md:px-6">
          <span className="skeleton size-9 rounded-full" />
          <span className="flex flex-1 flex-col gap-2">
            <span className={cx("skeleton h-3.5", i % 2 ? "w-28" : "w-40")} />
            <span className="skeleton h-3 w-24" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function ErrorNote({ error, retry }: { error: unknown; retry?: () => void }) {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-danger-soft px-5 py-4">
      <span className="min-w-0 wrap-anywhere">{message}</span>
      {retry && (
        <Button size="sm" onClick={retry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function FormError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-field bg-danger-soft px-3 py-2 text-sm">
      {children}
    </p>
  );
}

export type Tone = "neutral" | "accent" | "ok" | "warn" | "danger";

const tags: Record<Tone, string> = {
  neutral: "bg-surface-2 text-ink-soft",
  accent: "bg-accent-soft text-accent-text",
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  danger: "bg-danger-soft text-danger",
};

export function Tag({ tone = "neutral", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium leading-5", tags[tone])}>{children}</span>;
}

export function Pager({ offset, step = 50, hasMore, onChange }: { offset: number; step?: number; hasMore: boolean; onChange: (offset: number) => void }) {
  if (offset === 0 && !hasMore) return null;
  return (
    <div className="flex justify-center gap-2">
      <Button size="sm" disabled={offset === 0} onClick={() => onChange(Math.max(0, offset - step))}>
        Newer
      </Button>
      <Button size="sm" disabled={!hasMore} onClick={() => onChange(offset + step)}>
        Older
      </Button>
    </div>
  );
}

// ---------- dialogs ----------

/**
 * A centred dialog on larger screens and a bottom sheet you can swipe away on a phone.
 * Content is mounted only while open, so forms inside start fresh each time.
 */
export function Dialog({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; wide?: boolean }) {
  const phone = useMediaQuery("(max-width: 639px)");
  // Callers clear their state as they close; keep the last open content for the way out.
  const last = useRef({ title, children });
  if (open) last.current = { title, children };
  const shown = last.current;
  const onOpenChange = (next: boolean) => {
    if (!next) onClose();
  };

  if (phone) {
    return (
      <Drawer.Root open={open} onOpenChange={onOpenChange}>
        <Drawer.VirtualKeyboardProvider>
          <Drawer.Portal>
            <Drawer.Backdrop className="sheet-scrim" />
            <Drawer.Viewport className="fixed inset-0 z-50 flex items-end">
              <Drawer.Popup className="sheet">
                <div aria-hidden className="mx-auto mt-2.5 h-1 w-9 shrink-0 rounded-full bg-surface-3" />
                <Drawer.Title className="shrink-0 px-5 pb-3 pt-4 text-xl font-semibold tracking-[-0.015em] wrap-anywhere">{shown.title}</Drawer.Title>
                <Drawer.Content className="min-h-0 overflow-y-auto overscroll-contain px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom,0px))] pt-1">{shown.children}</Drawer.Content>
              </Drawer.Popup>
            </Drawer.Viewport>
          </Drawer.Portal>
        </Drawer.VirtualKeyboardProvider>
      </Drawer.Root>
    );
  }

  return (
    <BaseDialog.Root open={open} onOpenChange={onOpenChange}>
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="scrim" />
        <BaseDialog.Viewport className="fixed inset-0 z-50 grid place-items-center overflow-y-auto overscroll-contain p-6">
          <BaseDialog.Popup className={cx("modal w-full p-6 outline-none", wide ? "max-w-3xl" : "max-w-lg")}>
            <div className="mb-4 flex items-start justify-between gap-4">
              <BaseDialog.Title className="text-xl font-semibold tracking-[-0.015em] wrap-anywhere">{shown.title}</BaseDialog.Title>
              <BaseDialog.Close aria-label="Close" className={cx(iconButton, "-mr-2 -mt-1")}>
                <X className="size-4.5" />
              </BaseDialog.Close>
            </div>
            {shown.children}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/** Cancel first, then the action. On a phone they stack with the action on top. */
export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="mt-2 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{children}</div>;
}

export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  onConfirm,
  onClose,
  busy,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onClose: () => void;
  busy?: boolean;
}) {
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <div className="mb-6 text-ink-soft">{children}</div>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="danger" onClick={onConfirm} disabled={busy}>
          {confirmLabel}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

// ---------- toasts ----------

type ToastTone = "ok" | "danger" | "neutral";

function notify(text: string, tone: ToastTone = "ok") {
  if (tone === "danger") toast.error(text, { duration: 8000 });
  else if (tone === "ok") toast.success(text);
  else toast(text);
}

const ToastContext = createContext(notify);

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <ToastContext.Provider value={notify}>
      {children}
      {/* On phones and tablets toasts sit above the tab bar. */}
      <Toaster position="bottom-right" mobileOffset={{ bottom: "calc(5.75rem + env(safe-area-inset-bottom, 0px))", left: 16, right: 16 }} />
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
