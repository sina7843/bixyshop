// BIXY-04 KYC client: response shapes and IRR ↔ toman helpers for the verification, checkout-verify, admin
// verification and limits screens. The server decides everything; the browser formats and labels «تومان».
import { toLatinDigits, type KycDecision, type KycLevelConfig, type KycPolicyDto, type KycRequestDto, type KycStatusDto, type QuoteDto } from '@bixyshop/shared'
import { api } from './api'

export interface QueueItem extends KycRequestDto {
  userId: string
  name: string | null
  phone: string
  decidedByName: string | null
  note: string | null
  trigger: { evaluationId: string; messageFa: string | null; cartTotalIrr: string | null; requiredLevel: number } | null
}
export interface QueueDetail extends QueueItem {
  nationalCode: string | null
  currentLevel: number
  accountTotalIrr: string
  decisions: { decision: string; reasonId: string | null; message: string | null; reviewerName: string | null; createdAt: string }[]
  openFlags: { id: string; kind: string; note: string; createdAt: string }[]
}
export type GateEvaluation = KycDecision & { id: string; quoteId: string; createdAt: string }

export const kycStatus = () => api<KycStatusDto>('/api/kyc/status')
export const kycStart = (body: { level: 2; nationalCode: string } | { level: 3; note?: string }, consentVersion: string, evaluationId?: string) =>
  api<{ request: KycRequestDto }>('/api/kyc/start', { method: 'POST', body: { ...body, consent: true, consentVersion, ...(evaluationId ? { evaluationId } : {}) } })
export const kycAppeal = (id: string, message: string, nationalCode?: string) => api<{ request: KycRequestDto }>(`/api/kyc/requests/${id}/appeal`, { method: 'POST', body: { message, ...(nationalCode ? { nationalCode } : {}) } })
export const kycGate = (quoteId: string) => api<{ evaluation: GateEvaluation; quote: QuoteDto }>('/api/kyc/gate', { method: 'POST', body: { quoteId } })

export const adminQueue = (tab: 'open' | 'changes' | 'done') => api<{ items: QueueItem[]; counts: { open: number; changes: number } }>(`/api/admin/verifications?tab=${tab}`)
export const adminRequest = (id: string) => api<{ request: QueueDetail }>(`/api/admin/verifications/${id}`)
export const adminReasons = () => api<{ reasons: { value: string; label: string }[] }>('/api/admin/verifications/reasons')
export const adminDecide = (id: string, action: 'approve' | 'request-changes' | 'reject', body: { reasonId?: string; message?: string }) =>
  api<{ request: KycRequestDto }>(`/api/admin/verifications/${id}/${action}`, { method: 'POST', body })
export const adminPolicy = () => api<{ policy: KycPolicyDto }>('/api/admin/kyc/policy')
export const publishPolicy = (body: unknown) => api<{ policy: KycPolicyDto }>('/api/admin/kyc/policies', { method: 'POST', body })
export const simulatePolicy = (body: unknown) => api<{ decision: KycDecision }>('/api/admin/kyc/policies/test', { method: 'POST', body })

/**
 * IRR integer string → toman integer string for formatToman. Prices and caps are whole toman, so their sums are
 * too; anything else is never rounded: it returns null and the caller shows irrToTomanText (with decimals).
 */
export function irrToToman(irr: string | null | undefined): string | null {
  if (irr == null || !/^\d+$/.test(irr)) return null
  const v = BigInt(irr)
  return v % 10n === 0n ? (v / 10n).toString() : null
}
/** Toman input (Persian/Latin digits, separators) → IRR integer string; '' → null; invalid → undefined. */
export function tomanToIrr(input: string): string | null | undefined {
  const s = toLatinDigits(input.trim()).replace(/[٬,\s]/g, '')
  if (!s) return null
  return /^\d{1,14}$/.test(s) ? (BigInt(s) * 10n).toString() : undefined
}

export const levelLabel = (levels: readonly KycLevelConfig[], level: number) => levels.find((l) => l.level === level)?.name ?? '—'

/** D11 «نتیجه بررسی». */
export function resultSourceFa(r: { source: string; status: string; decidedByName?: string | null }) {
  if (r.source === 'provider_error') return 'خطای سرویس احراز'
  if (r.source === 'manual' && r.decidedByName) return `دستی، ${r.decidedByName}`
  if (r.source === 'manual') return 'دستی'
  return 'سیستمی'
}

/** «۴۰ دقیقه» from an ISO time. */
export function waitText(iso: string, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000))
  const fa = (n: number) => n.toLocaleString('fa-IR')
  if (m < 60) return `${fa(m)} دقیقه`
  if (m < 60 * 24) return `${fa(Math.round(m / 60))} ساعت`
  return `${fa(Math.round(m / 1440))} روز`
}
