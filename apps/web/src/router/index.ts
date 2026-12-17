import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { designSession, loadSession, safeNext } from '@/lib/session'

// Routes follow the design handoff (pages/pages.json, routeSuggestion). One page file per route;
// a page that covers several design screens (login steps, payment results) switches on its query.

declare module 'vue-router' {
  interface RouteMeta {
    /** Admin permission the page needs (business rules §9). UI gating only: the server enforces it. */
    permission?: AdminPermission
    /** Customer-data pages: gated by the shared canOnCustomer (F-11) instead of `permission`. */
    customer?: import('@bixyshop/shared').CustomerAction
  }
}

export type AdminPermission = 'view' | 'edit' | 'fulfil' | 'assign' | 'finance' | 'rates' | 'verification' | 'content' | 'settings'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: () => import('@/layouts/StoreLayout.vue'),
    children: [
      { path: '', name: 'home', component: () => import('@/pages/store/HomePage.vue') },
      { path: 'games', name: 'games', component: () => import('@/pages/store/GamesPage.vue') },
      { path: 'games/:gameSlug', name: 'game', component: () => import('@/pages/store/GamePage.vue') },
      { path: 'cart', name: 'cart', component: () => import('@/pages/store/CartPage.vue') },
      { path: 'login', name: 'login', component: () => import('@/pages/store/LoginPage.vue') },
      { path: 'checkout/verify', name: 'checkout-verify', component: () => import('@/pages/store/CheckoutVerifyPage.vue') },
      { path: 'payment/result', name: 'payment-result', component: () => import('@/pages/store/PaymentResultPage.vue') },
      // BIXY-05: the mock PSP's bank page (no approved PSP exists; the API refuses it in production).
      { path: 'payment/gateway', name: 'payment-gateway', component: () => import('@/pages/store/MockGatewayPage.vue') },
      { path: 'blog', name: 'blog', component: () => import('@/pages/store/BlogPage.vue') },
      { path: 'blog/:articleSlug', name: 'article', component: () => import('@/pages/store/ArticlePage.vue') },
      { path: 'search', name: 'search', component: () => import('@/pages/store/SearchPage.vue') },
      { path: 'contact', name: 'contact', component: () => import('@/pages/store/ContactPage.vue') },
      // Staff second step after the OTP login (not designed yet, see the page).
      { path: 'auth/mfa', name: 'staff-mfa', component: () => import('@/pages/auth/StaffMfaPage.vue') },
      // Legal and help placeholders: draft pages until the texts are approved (DECISIONS item 7).
      { path: 'legal/:doc(terms|privacy|refund|delivery)', name: 'legal', component: () => import('@/pages/legal/DraftPage.vue') },
      { path: 'help', name: 'help', component: () => import('@/pages/legal/DraftPage.vue') },
      // Order detail keeps the plain store shell (breadcrumb instead of the panel chrome).
      { path: 'account/orders/:orderId', name: 'account-order', component: () => import('@/pages/account/OrderDetailPage.vue') },
      // F-UI-09: wallet top-up result, same template as the payment result.
      { path: 'account/wallet/result', name: 'wallet-result', component: () => import('@/pages/store/PaymentResultPage.vue') },
      {
        path: 'account',
        component: () => import('@/layouts/AccountLayout.vue'),
        redirect: { name: 'account-orders' },
        children: [
          { path: 'orders', name: 'account-orders', component: () => import('@/pages/account/OrdersPage.vue') },
          { path: 'verification', name: 'account-verification', component: () => import('@/pages/account/VerificationPage.vue') },
          { path: 'wallet', name: 'account-wallet', component: () => import('@/pages/account/WalletPage.vue') },
          { path: 'support', name: 'account-support', component: () => import('@/pages/account/SupportPage.vue') },
          // C2: support request with the order (and row) as context; the new-ticket form arrives in F-UI-06.
          { path: 'support/new', name: 'account-support-new', component: () => import('@/pages/account/SupportPage.vue') },
          { path: 'support/:ticketId', name: 'account-support-chat', component: () => import('@/pages/account/SupportChatPage.vue') },
          { path: 'profile', name: 'account-profile', component: () => import('@/pages/account/ProfilePage.vue') },
        ],
      },
      { path: '404', name: 'not-found', component: () => import('@/pages/store/NotFoundPage.vue') },
      { path: ':pathMatch(.*)*', component: () => import('@/pages/store/NotFoundPage.vue') },
    ],
  },
  {
    path: '/admin',
    component: () => import('@/layouts/AdminLayout.vue'),
    children: [
      { path: '', name: 'admin-dashboard', meta: { permission: 'view' }, component: () => import('@/pages/admin/DashboardPage.vue') },
      { path: 'queue', name: 'admin-queue', meta: { permission: 'fulfil' }, component: () => import('@/pages/admin/QueuePage.vue') },
      { path: 'orders', name: 'admin-orders', meta: { permission: 'view' }, component: () => import('@/pages/admin/OrdersPage.vue') },
      { path: 'orders/:orderId', name: 'admin-order', meta: { permission: 'view' }, component: () => import('@/pages/admin/OrderDetailPage.vue') },
      { path: 'products', name: 'admin-products', meta: { permission: 'edit' }, component: () => import('@/pages/admin/ProductsPage.vue') },
      { path: 'products/:gameId/packages/new', name: 'admin-package-new', meta: { permission: 'edit' }, component: () => import('@/pages/admin/PackageFormPage.vue') },
      { path: 'packages/:packageId', name: 'admin-package', meta: { permission: 'edit' }, component: () => import('@/pages/admin/PackageOpsPage.vue') },
      { path: 'suppliers', name: 'admin-suppliers', meta: { permission: 'edit' }, component: () => import('@/pages/admin/SuppliersPage.vue') },
      { path: 'rates', name: 'admin-rates', meta: { permission: 'rates' }, component: () => import('@/pages/admin/RatesPage.vue') },
      { path: 'pricing/packages/:packageId', name: 'admin-package-pricing', meta: { permission: 'rates' }, component: () => import('@/pages/admin/PackagePricingPage.vue') },
      { path: 'discounts', name: 'admin-discounts', meta: { permission: 'rates' }, component: () => import('@/pages/admin/DiscountsPage.vue') },
      { path: 'customers', name: 'admin-customers', meta: { customer: 'view' }, component: () => import('@/pages/admin/CustomersPage.vue') },
      { path: 'customers/import', name: 'admin-legacy-import', meta: { permission: 'settings' }, component: () => import('@/pages/admin/LegacyImportPage.vue') },
      { path: 'verification', name: 'admin-verification', meta: { permission: 'verification' }, component: () => import('@/pages/admin/VerificationPage.vue') },
      { path: 'wallet', name: 'admin-wallet', meta: { permission: 'finance' }, component: () => import('@/pages/admin/WalletPage.vue') },
      { path: 'tickets', name: 'admin-tickets', meta: { permission: 'view' }, component: () => import('@/pages/admin/TicketsPage.vue') },
      { path: 'content/banners', name: 'admin-banners', meta: { permission: 'content' }, component: () => import('@/pages/admin/BannersPage.vue') },
      { path: 'content/home', name: 'admin-home-picks', meta: { permission: 'content' }, component: () => import('@/pages/admin/HomePicksPage.vue') },
      { path: 'content/games/:gameSlug', name: 'admin-game-content', meta: { permission: 'content' }, component: () => import('@/pages/admin/GameContentPage.vue') },
      { path: 'content/texts', name: 'admin-texts', meta: { permission: 'content' }, component: () => import('@/pages/admin/TextsSmsPage.vue') },
      { path: 'content/blog', name: 'admin-blog', meta: { permission: 'content' }, component: () => import('@/pages/admin/BlogListPage.vue') },
      { path: 'content/blog/:articleSlug', name: 'admin-blog-editor', meta: { permission: 'content' }, component: () => import('@/pages/admin/BlogEditorPage.vue') },
      { path: 'settings/limits', name: 'admin-limits', meta: { permission: 'settings' }, component: () => import('@/pages/admin/LimitsLevelsPage.vue') },
      // BIXY-04: rule builder + simulator (reviewers simulate; only \settings\ publishes).
      { path: 'settings/kyc-rules', name: 'admin-kyc-rules', meta: { permission: 'verification' }, component: () => import('@/pages/admin/KycRulesPage.vue') },
      { path: 'settings/staff', name: 'admin-staff', meta: { permission: 'settings' }, component: () => import('@/pages/admin/StaffPage.vue') },
      { path: 'settings/modules', name: 'admin-modules', meta: { permission: 'settings' }, component: () => import('@/pages/admin/ModulesPage.vue') },
    ],
  },
]

// Component gallery of the design QA kit (dev and staging only).
if (__DESIGN_TOOLS__) {
  routes.unshift({ path: '/__design/components/:name', component: () => import('@/pages/design/ComponentGallery.vue') })
}

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (to) => (to.hash ? { el: to.hash } : { top: 0 }),
})

// Guards shape navigation only; every /api/account and /api/admin call is enforced by the server.
// /account needs a session; /admin needs a staff session with MFA passed. `?fixture=design` (QA) skips them.
router.beforeEach(async (to) => {
  if (designSession) return
  const isAccount = to.path === '/account' || to.path.startsWith('/account/')
  const isAdmin = to.path === '/admin' || to.path.startsWith('/admin/')
  if (!isAccount && !isAdmin && to.name !== 'staff-mfa' && to.name !== 'login') return

  const user = await loadSession()
  const pendingMfa = !!user?.isStaff && !user.mfaVerified
  if (to.name === 'login') return user && !pendingMfa ? safeNext(to.query.next) : undefined
  if (!user) return { name: 'login', query: { next: to.fullPath } }
  if (to.name === 'staff-mfa') return pendingMfa ? undefined : safeNext(to.query.next, user.isStaff ? '/admin' : '/account')
  // A signed-in customer has no panel to log into: back to the store, not to a login loop.
  if (isAdmin && !user.isStaff) return { name: 'home' }
  if (isAdmin && pendingMfa) return { name: 'staff-mfa', query: { next: to.fullPath } }
})
