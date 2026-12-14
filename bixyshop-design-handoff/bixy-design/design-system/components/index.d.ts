// بیکسی‌شاپ — window.Bixy. Types are documentation; every component is RTL-first and reads tokens.css.
import type { ReactNode } from 'react';

export type Tone = 'ok' | 'warn' | 'err' | 'info' | 'brand' | 'neutral';
export type Size = 'sm' | 'md' | 'lg';

/** Persian digits with ٬ separators. Never rounds. */
export function formatToman(n: number | string): string;
export function faDigits(v: string | number): string;
export const iconNames: string[];

export interface IconProps { name: string; size?: number; stroke?: number; label?: string; className?: string }
export interface ButtonProps { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'brand'; size?: Size; icon?: string; iconEnd?: string; block?: boolean; loading?: boolean; disabled?: boolean; disabledReason?: string; children?: ReactNode; onClick?: () => void }
export interface IconButtonProps { icon: string; label: string; variant?: 'soft' | 'ghost' | 'brand'; size?: 'sm' | 'md'; badge?: number | string; disabled?: boolean; onClick?: () => void }
export interface SpinnerProps { size?: number }

export interface TextFieldProps { label?: string; id?: string; value?: string; placeholder?: string; help?: string; error?: string; success?: boolean | string; dir?: 'ltr' | 'rtl' | 'auto'; prefix?: ReactNode; suffix?: ReactNode; required?: boolean; readOnly?: boolean; lockedReason?: string; multiline?: boolean; rows?: number }
export interface OtpInputProps { length?: number; value?: string; error?: boolean; disabled?: boolean; label?: string }
export interface SelectOption { value: string; label: string; description?: string; disabled?: boolean }
export interface SelectProps { label?: string; options: (string | SelectOption)[]; value?: string; defaultValue?: string; onChange?: (value: string) => void; placeholder?: string; help?: string; error?: string; disabled?: boolean; name?: string; size?: 'sm' | 'md'; /** preview only: render the list open */ open?: boolean }
export interface CheckboxProps { label: ReactNode; /** accessible name when label is empty (e.g. table cells) */ ariaLabel?: string; 'aria-label'?: string; description?: ReactNode; checked?: boolean; indeterminate?: boolean; disabled?: boolean }
export interface RadioGroupProps { name?: string; label?: string; value?: string; variant?: 'plain' | 'card'; options: { value: string; label: ReactNode; description?: ReactNode; aside?: ReactNode; disabled?: boolean }[] }
export interface SwitchProps { label: ReactNode; /** accessible name when label is empty */ ariaLabel?: string; 'aria-label'?: string; description?: ReactNode; checked?: boolean; disabled?: boolean }
export interface SegmentedControlProps { options: (string | { value: string; label: ReactNode })[]; value?: string; label?: string; size?: 'sm' | 'md' }
export interface CouponFieldProps { value?: string; state?: 'idle' | 'applied' | 'error'; message?: string }

export interface StatusChipProps { tone?: Tone; /** always shown (DS-03); each status has a default icon */ icon?: string; size?: 'sm' | 'md'; children: ReactNode }
export interface PaymentChipProps { status?: 'confirmed' | 'pending' | 'unknown' | 'failed' | 'refunded'; size?: 'sm' | 'md' }
export interface FulfillmentChipProps { status?: 'queue' | 'progress' | 'followup' | 'done' | 'partial' | 'canceled'; size?: 'sm' | 'md' }
export interface VerificationChipProps { status?: 'none' | 'unverified' | 'l1' | 'l2' | 'pending' | 'fix'; size?: 'sm' | 'md' }
export interface NoticeProps { tone?: Tone; title?: ReactNode; children?: ReactNode; action?: ReactNode; onClose?: () => void }
export interface ToastProps { tone?: 'ok' | 'warn' | 'err' | 'info'; children: ReactNode; action?: ReactNode }
export interface EmptyStateProps { image?: string; title: ReactNode; description?: ReactNode; action?: ReactNode; secondary?: ReactNode; size?: Size }
export interface ResultStateProps { status?: 'success' | 'failed' | 'pending' | 'unknown' | 'canceled'; image?: string; title?: ReactNode; description?: ReactNode; details?: KeyValueItem[]; actions?: ReactNode }
export interface SkeletonProps { width?: number | string; height?: number; radius?: number; circle?: boolean }
export interface ProgressStepsProps { compact?: boolean; steps: { title: ReactNode; note?: ReactNode; state?: 'done' | 'current' | 'waiting' | 'error' | 'todo' }[] }

export interface SiteHeaderProps { /** default true: sticky with a gap from the top and sides */ floating?: boolean; logoSrc?: string; logoSrcDark?: string; cartCount?: number; layout?: 'mobile' | 'desktop'; links?: string[]; active?: string; user?: string }
export interface TabBarProps { items?: { icon: string; label: string; badge?: number }[]; active?: number }
export interface BreadcrumbProps { items: ReactNode[] }
export interface TabsProps { items: (string | { label: ReactNode; count?: number })[]; active?: number; variant?: 'line' | 'pill' }
export interface PaginationProps { page?: number; pages?: number }
export interface PanelSidebarProps { logoSrc?: string; logoSrcDark?: string; title?: string; user?: string; role?: string; sections: { title?: string; items: { icon: string; label: string; active?: boolean; badge?: number; locked?: boolean }[] }[] }
export interface SiteFooterProps { logoSrc?: string; logoSrcDark?: string; columns?: { title: string; links: string[] }[]; contact?: { phone: string; hours: string } }

export interface HeroBannerProps { image?: string; eyebrow?: ReactNode; title: ReactNode; description?: ReactNode; cta?: ReactNode; size?: 'mobile' | 'desktop'; dots?: number; active?: number }
export interface CategoryTileProps { image?: string; title: ReactNode; meta?: ReactNode; active?: boolean }
export interface GameCardProps { name: string; cover?: string; meta?: ReactNode; badge?: ReactNode; layout?: 'tile' | 'row' }
export interface PriceTagProps { amount: number; old?: number; size?: Size; unit?: string; tone?: 'brand' }
export interface Package { id: string; amount: string; unit?: string; price: number; old?: number; discount?: ReactNode; note?: ReactNode; disabled?: boolean; disabledLabel?: string }
export interface PackagePickerProps { packages: Package[]; selected?: string; /** game page: always 'list' (client voice 2026-10-17) */ layout?: 'tiles' | 'list'; unit?: string; label?: string }
export interface BuyBarProps { label?: ReactNode; amount: number; action?: ReactNode; icon?: string; note?: ReactNode; disabled?: boolean; /** visible text under the action (DS-04) */ disabledReason?: string; loading?: boolean; sticky?: boolean }
export interface CartRowProps { game: string; pkg: ReactNode; cover?: string; fields?: { label: string; value: ReactNode; ltr?: boolean }[]; price: number; oldPrice?: number; priceChanged?: boolean; error?: ReactNode; editable?: boolean }
export interface OrderSummaryProps { title?: ReactNode; lines: { label: ReactNode; value?: number | ReactNode; sign?: string; tone?: 'ok' | 'warn' }[]; total: number; totalLabel?: ReactNode; split?: { wallet: number; gateway: number }; footer?: ReactNode }
export interface PaymentMethodProps { value?: 'gateway' | 'wallet' | 'mixed'; walletBalance?: number; total?: number }

export interface OrderCardProps { id: string; date: ReactNode; total: number; payment?: PaymentChipProps['status']; done?: number; rows?: number; items?: ReactNode[]; /** wins over done/rows (DS-06) */ status?: 'unpaid' | 'failed' | 'refunded' | 'canceled' }
export interface DeliveryRowProps { index: number; of?: number; pkg: ReactNode; game: string; account: { label: string; value: ReactNode; ltr?: boolean }[]; payment?: PaymentChipProps['status']; fulfillment?: FulfillmentChipProps['status']; updated?: ReactNode; note?: ReactNode }
export interface QueueCardProps { orderId: string; row: number; of?: number; game: string; service?: string; pkg: ReactNode; account: string; payment?: PaymentChipProps['status']; verification?: VerificationChipProps['status']; fulfillment?: FulfillmentChipProps['status']; owner?: string; ago?: ReactNode; state?: 'free' | 'claiming' | 'mine' | 'taken' | 'done' }
export interface DataTableProps { columns: { key: string; label: ReactNode; width?: number | string; align?: 'right' | 'left' | 'center'; ltr?: boolean }[]; rows: Record<string, ReactNode>[]; dense?: boolean; selectable?: boolean }
export interface FilterBarProps { search?: string; chips?: { label: ReactNode; count?: number; on?: boolean }[]; actions?: ReactNode }
export interface KeyValueItem { label: ReactNode; value: ReactNode; ltr?: boolean; copy?: boolean }
export interface KeyValueListProps { items: KeyValueItem[]; columns?: 1 | 2 }
export interface StatCardProps { label: ReactNode; value: ReactNode; hint?: ReactNode; icon?: string; tone?: 'brand' | 'ok' | 'warn' | 'err' }

export interface LevelCardProps { current?: ReactNode; required?: ReactNode; reason?: ReactNode; steps?: ProgressStepsProps['steps']; action?: ReactNode }

export interface ChatBubbleProps { /** same as from; use sender on a Design canvas, where the from attribute is not passed through */ sender?: 'me' | 'agent' | 'system'; from?: 'me' | 'agent' | 'system'; children: ReactNode; time?: ReactNode; name?: ReactNode }
export interface ChatComposerProps { placeholder?: string; note?: ReactNode }
export interface TicketItemProps { subject: ReactNode; orderRef?: string; /** «ردیف 2», Latin digits (D20) */ rowRef?: string; status?: 'open' | 'answered' | 'waiting' | 'closed'; updated?: ReactNode; unread?: boolean }

export interface ModalProps { title: string; children?: ReactNode; actions?: ReactNode; icon?: string; tone?: 'warn' | 'err'; onClose?: () => void; width?: number }
export interface BottomSheetProps { title: string; children?: ReactNode; actions?: ReactNode }
export interface ConfirmDialogProps { title: string; /** body text */ children?: ReactNode; confirmLabel: string; danger?: boolean; /** shows a reason field (Select when reasonOptions is set, else TextField); confirm stays disabled until it is filled */ requireReason?: boolean; reasonOptions?: string[]; onConfirm?: (reason?: string) => void; onCancel?: () => void }

export interface ArticleCardProps { title: ReactNode; /** use an Articles asset: *-square for row, *-wide for card */ image?: string; imagePosition?: string; excerpt?: ReactNode; date?: ReactNode; readTime?: ReactNode; layout?: 'card' | 'row' }
export interface AccordionProps { items: { q: ReactNode; a: ReactNode }[]; open?: number }
