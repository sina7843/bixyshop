import { describe, expect, it } from 'vitest'
import {
  ERROR_CODES,
  ERROR_MESSAGES_FA,
  ROLES,
  hasStaffRole,
  isValidNationalCode,
  maskNationalCode,
  maskPhone,
  normalizeIranMobile,
  otpCodeSchema,
  otpRequestBody,
  profileUpdateBody,
  canOnCustomer,
  permissionsFor,
  PERMISSIONS,
} from './index'

describe('normalizeIranMobile', () => {
  it.each([
    '09121236789',
    '+989121236789',
    '00989121236789',
    '989121236789',
    '9121236789',
    '۰۹۱۲۱۲۳۶۷۸۹',
    '٠٩١٢١٢٣٦٧٨٩',
    '۰۹۱۲ ۱۲۳ ۶۷۸۹',
    '0912-123-6789',
    '+98 (912) 123 6789',
    ' 09121236789 ',
  ])('normalises %s', (input) => {
    expect(normalizeIranMobile(input)).toBe('+989121236789')
  })

  it.each(['', '0912123678', '091212367890', '08121236789', '+19121236789', '02112345678', 'abc', '+98912123678a', '98'])(
    'rejects %s',
    (input) => {
      expect(normalizeIranMobile(input)).toBeNull()
    },
  )

  it('zod phone schema outputs E.164 and reports INVALID_PHONE', () => {
    expect(otpRequestBody.parse({ phone: '۰۹۱۲۱۲۳۶۷۸۹' })).toEqual({ phone: '+989121236789' })
    const r = otpRequestBody.safeParse({ phone: '123' })
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('INVALID_PHONE')
  })

  it('otp code schema accepts Persian digits', () => {
    expect(otpCodeSchema.parse('۱۲۳۴۵')).toBe('12345')
    expect(otpCodeSchema.safeParse('12a45').success).toBe(false)
  })
})

describe('maskPhone', () => {
  it('masks to 0912***6789 from any form', () => {
    expect(maskPhone('+989121236789')).toBe('0912***6789')
    expect(maskPhone('۰۹۱۲۱۲۳۶۷۸۹')).toBe('0912***6789')
  })
  it('never echoes invalid input', () => {
    expect(maskPhone('secret-value')).toBe('***')
  })
})

describe('national code', () => {
  it.each(['0499370899', '0790419904', '0084575948', '۰۴۹۹۳۷۰۸۹۹'])('accepts valid %s', (c) => {
    expect(isValidNationalCode(c)).toBe(true)
  })
  it.each(['0499370898', '1111111111', '123', '04993708999', 'abcdefghij'])('rejects %s', (c) => {
    expect(isValidNationalCode(c)).toBe(false)
  })
  it('masks', () => expect(maskNationalCode('0499370899')).toBe('******0899'))
})

describe('rbac', () => {
  it('customer has no permissions and is not staff', () => {
    expect(permissionsFor(['customer'])).toEqual([])
    expect(hasStaffRole(['customer'])).toBe(false)
  })
  it('support agent never gets verification, rates or finance', () => {
    const p = permissionsFor(['support_agent'])
    expect(p).toEqual(['view'])
    for (const forbidden of ['verification', 'rates', 'finance'] as const) expect(p).not.toContain(forbidden)
  })
  it('unions roles without duplicates', () => {
    expect(permissionsFor(['pricing_manager', 'catalog_manager', 'support_agent'])).toEqual(['view', 'edit', 'rates', 'content'])
  })
  it('super admin has everything, unknown roles nothing', () => {
    expect(permissionsFor(['super_admin'])).toEqual([...PERMISSIONS])
    expect(PERMISSIONS).toEqual(['view', 'edit', 'fulfil', 'assign', 'finance', 'rates', 'verification', 'content', 'settings']) // exactly §9
    expect(permissionsFor(['root'])).toEqual([])
  })
  it('every non-customer role is staff', () => {
    for (const r of ROLES) expect(hasStaffRole([r])).toBe(r !== 'customer')
  })
})

describe('error messages', () => {
  it('every code has a Persian message without «لطفاً» or «!»', () => {
    for (const code of ERROR_CODES) {
      const m = ERROR_MESSAGES_FA[code]
      expect(m).toBeTruthy()
      expect(m).not.toMatch(/لطفاً|لطفا|!/)
    }
  })
})

describe('F-12 phone example', () => {
  it('INVALID_PHONE shows the example in Latin digits', () => {
    expect(ERROR_MESSAGES_FA.INVALID_PHONE).toContain('مثل 09121234567')
    expect(ERROR_MESSAGES_FA.INVALID_PHONE).not.toMatch(/[۰-۹]/)
  })
})

describe('F-13 display names', () => {
  const parse = (displayName: string) => profileUpdateBody.safeParse({ displayName })
  it('accepts a name with ZWNJ and normalises to NFC', () => {
    expect(parse('سارا محمدی').data).toEqual({ displayName: 'سارا محمدی' })
    expect(parse('  نیم‌فاصله  ').data?.displayName).toBe('نیم‌فاصله')
    expect(parse('Café').data?.displayName).toBe('Café')
  })
  it.each([
    ['RLO', 'سارا‮یدمحم'],
    ['ZWSP', 'سارا​محمدی'],
    ['LRI', 'سارا⁦x'],
    ['NUL / control', 'سارا\u0000'],
    ['newline', 'سارا\nمحمدی'],
  ])('rejects %s with INVALID_DISPLAY_NAME', (_label, name) => {
    const r = parse(name)
    expect(r.success).toBe(false)
    expect(r.error?.issues[0]?.message).toBe('INVALID_DISPLAY_NAME')
  })
  it('has the Persian copy', () => {
    expect(ERROR_MESSAGES_FA.INVALID_DISPLAY_NAME).toBe('نام فقط می‌تواند حروف، فاصله و نیم‌فاصله داشته باشد.')
  })
})

describe('F-11 customer data permissions', () => {
  const can = (role: (typeof ROLES)[number], action: Parameters<typeof canOnCustomer>[1]) => canOnCustomer(permissionsFor([role]), action)
  it('view needs view, wallet needs finance, level needs verification', () => {
    expect(can('support_agent', 'view')).toBe(true)
    expect(can('customer', 'view')).toBe(false)
    expect(can('support_agent', 'wallet')).toBe(false)
    expect(can('finance_admin', 'wallet')).toBe(true)
    expect(can('finance_admin', 'level')).toBe(false)
    expect(can('risk_reviewer', 'level')).toBe(true)
    expect(can('risk_reviewer', 'wallet')).toBe(false)
    for (const a of ['view', 'wallet', 'level', 'fullPhone'] as const) expect(can('super_admin', a)).toBe(true)
  })
  it('the unmasked phone goes to exactly the roles that held the former customers permission', () => {
    expect(ROLES.filter((r) => can(r, 'fullPhone'))).toEqual(['risk_reviewer', 'finance_admin', 'super_admin'])
  })
})
