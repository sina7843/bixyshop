// Sample enrollment of the staff MFA screen (S-07), for design review only: /auth/mfa?fixture=design&step=setup.
// RFC 4648 test key; it unlocks nothing.
export default {
  setup: {
    secretBase32: 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP',
    otpauthUrl: 'otpauth://totp/BixyShop:0912***0000?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=BixyShop',
  },
}
