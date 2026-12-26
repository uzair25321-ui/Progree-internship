# Store Upgrade — Stage D: Order Tracking and Profile

Stage D separates payment status from delivery status with a safe SQLite migration, an admin delivery-status workflow, an animated (reduced-motion aware) delivery tracker, and dashboard/profile order metrics. Stage B/C category, offer, banner and upload features remain intact.

## Stage B folder structure

```text
task 4/
├── public/
│   ├── 404.html
│   ├── assets/
│   │   └── placeholder.svg
│   ├── auth.js
│   ├── cart.html
│   ├── cart.js
│   ├── cancel.html
│   ├── dashboard.html
│   ├── dashboard.js
│   ├── checkout.html
│   ├── checkout.js
│   ├── home.js
│   ├── index.html
│   ├── login.html
│   ├── product.html
│   ├── product.js
│   ├── orders.html
│   ├── orders.js
│   ├── profile.html
│   ├── profile.js
│   ├── admin.html
│   ├── admin.js
│   ├── shared.js
│   ├── shop.html
│   ├── shop.js
│   ├── signup.html
│   ├── success.html
│   ├── success.js
│   └── style.css
├── .env.example
├── .gitignore
├── package.json
├── server.js
└── README.md
```

## Run

```powershell
cd "e:\portfolio\Intership\task 4"
npm.cmd install
Copy-Item .env.example .env
```

Replace `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `STRIPE_SECRET_KEY` (plus `STRIPE_WEBHOOK_SECRET` for webhook fulfillment) in `.env`, then start:

```powershell
npm start
```

Open http://localhost:3001.

Development:

```powershell
npm run dev
```

## Stage A APIs

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/auth/me`
- `GET /api/admin/check` (admin only)
- `GET /api/categories`
- `GET /api/products`
- `GET /api/products/:id`
- `GET /api/cart`
- `POST /api/cart/items`
- `PUT /api/cart/items/:productId`
- `DELETE /api/cart/items/:productId`
- `POST /api/checkout/create` (creates a Stripe Checkout Session)
- `POST /api/payments/stripe-webhook` (Stripe webhook fulfillment)
- `GET /api/payments/verify-stripe?session_id=...`
- `GET /api/dashboard`
- `GET /api/orders`
- `GET /api/orders/:id`
- `PUT /api/profile`
- `PUT /api/profile/password`
- `POST /api/admin/products`
- `PUT /api/admin/products/:id`
- `DELETE /api/admin/products/:id`
- `PATCH /api/admin/products/:id/stock`
- `GET /api/categories`
- `GET /api/categories/all`
- `GET /api/categories/:slug`
- `POST /api/admin/categories`
- `PUT /api/admin/categories/:id`
- `PATCH /api/admin/categories/:id/active`
- `DELETE /api/admin/categories/:id`

JWT is stored in the httpOnly `auth_token` cookie. Set `COOKIE_SECURE=true` only over HTTPS.

## Stage A test checklist

1. Open `/signup.html`, register with a valid name, email and matching password.
2. Confirm success and `/api/auth/me` returns the user while signed in.
3. Logout via `POST /api/auth/logout` and confirm `/api/auth/me` returns 401.
4. Login at `/login.html`; test `?redirect=/` redirect behavior.
5. Submit mismatched passwords and invalid/duplicate credentials; confirm clear errors.
6. Login with `.env` admin credentials and call `/api/admin/check`; confirm 200 for admin.
7. Confirm a normal user calling `/api/admin/check` receives 403.
8. Open an unknown page and confirm the 404 page appears.
9. Check 375px, 768px and 1440px layouts.
10. Open `/`, confirm categories and featured products load.
11. Open `/shop.html`, test search, each of 4 categories, price sorting and pagination.
12. Open a product via `/product.html?id=1`, confirm image, description, price and stock.
13. Confirm `/api/products` returns 12 seeded products across 4 categories.
14. Login, add a product from `/product.html`, and confirm cart count updates.
15. Open `/cart.html`, update quantity and confirm live server-calculated total.
16. Remove an item and confirm empty state.
17. Refresh and re-login; confirm cart data persists in SQLite.
18. Try quantity above stock and confirm an error with no negative/oversized cart quantity.
19. Add items and open `/checkout.html`; submit valid shipping information.
20. With Stripe key empty, confirm checkout shows a clear configuration error (no mock sandbox).
21. Configure Stripe test keys and confirm checkout redirects to Stripe's hosted card-entry page.
22. Complete a test payment and confirm stock decreases exactly once and cart is cleared.
23. Cancel the Stripe payment and confirm stock remains unchanged and cart remains.
24. Confirm insufficient stock is rejected and stock never becomes negative.
25. Login and open `/dashboard.html`; confirm order count, spent total and recent orders.
26. Open `/orders.html`; confirm paid/pending order details and status.
27. Open `/profile.html`; edit name and change password.
28. Login as admin and open `/admin.html`; add, edit, delete and stock-update products.
29. Login as normal user and confirm `/admin.html` redirects/denies and admin APIs return 403.
30. Confirm all protected pages redirect unauthenticated users to login with redirect.
31. Confirm four active categories load and Home & Living is present.
32. Open `/category.html?slug=home-living` and confirm its products load.
33. As admin, create/edit/deactivate/reactivate a category.
34. Delete a category with a destination and confirm products move correctly.
35. Delete or deactivate a category and confirm products remain and can be uncategorized.

## Stage D changes

- Safe migration adds `orders.delivery_status` (default `Pending`) and backfills `orders.payment_status` from `status` for pre-existing orders.
- `createOrder` sets `payment_status='Pending'` and `delivery_status='Pending'`; `finalizePaidOrder` sets `payment_status='Paid'` without changing delivery status.
- `GET /api/orders`, `GET /api/orders/:id`, `GET /api/admin/orders` and `GET /api/dashboard` expose `paymentStatus` and `deliveryStatus` separately. Admin orders include customer, items and shipping details.
- `PATCH /api/admin/orders/:id/delivery-status` (admin only) accepts `Pending`, `Processing`, `Shipped`, `Delivered` or `Cancelled`.
- `GET /api/dashboard` returns `orderCount`, `totalSpentCents`, `pendingOrders` (paid, not delivered/cancelled), `deliveredOrders`, `memberSince` and `recentOrders` for paid orders.
- Storefront `/orders.html` has filter chips, separate payment/delivery pills, item and shipping details, and an animated 4-stage tracker with `prefers-reduced-motion` support.
- Storefront `/dashboard.html` and `/profile.html` show metric cards and recent orders with delivery/payment pills.
- Admin `/admin/orders.html` has summary stats, search/status filters, delivery progress segments and delivery-status updates with toast feedback.

## Stage D test checklist

1. Start the server on an existing database; confirm `delivery_status` and `payment_status` columns are added and old paid orders show `Paid` payment status and `Pending` delivery status.
2. Create a new checkout; confirm both `paymentStatus` and `deliveryStatus` are `Pending` in `/api/orders`.
3. Complete mock/Stripe payment; confirm `paymentStatus` becomes `Paid` while `deliveryStatus` stays `Pending`.
4. Open `/orders.html`; confirm payment and delivery pills are separate and the tracker highlights `Pending`.
5. Login as admin, open `/admin/orders.html`; confirm stats, search, delivery/payment filters, items and shipping address render.
6. Change a delivery status to `Processing`, `Shipped`, then `Delivered`; confirm the toast and updated tracker/progress on `/orders.html` and `/dashboard.html`.
7. Confirm an invalid delivery status returns 400 and a normal user receives 403 on `PATCH /api/admin/orders/:id/delivery-status`.
8. Confirm `/dashboard.html` and `/profile.html` metrics (`Paid orders`, `Total spent`, `In progress`, `Delivered`) match paid orders only.
9. Use the `/orders.html` filter chips (`All`, `In progress`, `Delivered`, `Cancelled`, `Unpaid`) and confirm matching lists/empty states.
10. Enable OS "reduce motion" and confirm tracker animations/transitions stop while all states remain readable.
11. Edit name and change password in `/profile.html`; confirm success feedback, updated avatar and persisted values.
12. Re-run Stage A/B/C flows (offers, banners, cart, checkout, paid order item price snapshots) and confirm no regressions.

## UI upgrade & account security

- **Aurora design system** in `public/style.css` and `public/admin/admin.css`: glass navbar with brand mark, avatar account menu and cart badge; gradient hero with trust strip; elevated category and product cards with discount badges, hover lift and quick-add; redesigned product detail (quantity stepper, stock badge, feature list), cart (offer savings, quantity stepper), checkout (progress steps, trust badges), auth cards (password strength meter), orders/dashboard/profile, and responsive layouts with reduced-motion support.
- **Admin access fixed**: visiting `/admin/index.html` (or `/admin.html`) while signed in as a customer now shows a clear "Administrator access required" screen with a one-click "Sign in as admin" / "Sign out of this account first" flow instead of silently redirecting to the home page. Admin links are also available in the footer and in the navbar only for admin accounts.
- **Profile security**: `users.token_version` column (safe migration) is embedded in JWT sessions and verified on every request; `PUT /api/profile/password` increments it and reissues the current device's session so all other sessions are revoked. `POST /api/profile/revoke-sessions` signs out other devices on demand. Profile UI adds password strength meter, show/hide toggles, confirm-password validation and a session-security panel.
- Admin overview now shows paid revenue, delivery queue, live offers/banners counts, quick-action tiles and latest orders.

### Quick verification
- Admin: `admin@example.com` / `change-this-admin-password` (from `.env`).
- Customer demo: `stagedemo@example.com` / `StageDemo123!`.
- Open `/admin/index.html` while logged in as a customer to see the access screen; sign in as admin to open the full panel.

## Retail redesign & reviews

- Single shared stylesheet `public/retail.css` across all 21 pages: light theme (`#FFFFFF`, `#F6F5F2`, `#161616`, `#666666`, `#E5E3DE`, accent `#C2410C`), Inter, 8px cards / 6px controls, 44px tap targets, mobile-first, no gradients/glows/orbs.
- Slim 38px offer bar above navbar (`GET /api/offer-bar`, live countdown, Shop now, dismiss); desktop navbar with Home/Shop/Categories dropdown/search/account/cart, hamburger below 900px with slide-in drawer.
- Compact hero slider (max 420px desktop / 220px mobile, auto slide, arrows, dots, swipe, pause on hover), skeleton loaders, lazy fade-in images, fade-up, button spinners, cart badge bounce, success checkmark, reduced-motion support.
- Reviews (`reviews` table): `GET /api/products/:id/reviews`, `POST`, `PUT`, `DELETE /api/products/:id/reviews` — only users with a delivered order for that product can review (1–5 stars + comment, once per product, edit/delete). Shows average, count, star breakdown, positive %, Verified buyer label. `soldCount` on products comes from paid orders only.
- Admin: plain white tables (cards on mobile), side-drawer forms, product price entered in dollars (converted to cents internally), category banner image upload, fixed stat cards and dropdowns.
