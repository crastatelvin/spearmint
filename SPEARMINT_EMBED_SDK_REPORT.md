# Converting Spearmint (React/Vite SPA) into an Embeddable Widget/SDK

**Source analyzed:** github.com/crastatelvin/spearmint — an AI product recommendation engine built with React 19, Vite 8, and the Groq SDK (Llama 3.3). Fetched `package.json`, `vite.config.js`, `index.html`, `src/main.jsx`, `src/App.jsx`, `src/services/groq.js`, `src/components/ProductCard.jsx`, `src/data/products.js`, `README.md`, `.gitignore`.

**Spearmint at a glance:**
- Pure client-side SPA: `index.html` mounts `#root`, `main.jsx` renders `<App />`.
- `App.jsx` owns all state: search query, recommendations, loading, error, dev console, API traffic monitor.
- `services/groq.js` instantiates `new Groq({ apiKey: import.meta.env.VITE_GROQ_API_KEY, dangerouslyAllowBrowser: true })` — **the Groq key lives in the browser bundle**.
- `getRecommendations(query, catalog)` posts the full catalog + user query to Groq `llama-3.3-70b-versatile`, returns structured JSON + metadata (system prompt, user prompt, raw response, latency).
- Styling: vanilla CSS in `index.css` (glassmorphic indigo theme, CSS variables like `var(--accent-gold)`, `var(--text-secondary)`), no CSS-in-JS.
- Build: plain `vite build`, no library mode, no externals, no TypeScript.

---

# 1. Embed Patterns and Tradeoffs

## Overview matrix

| Pattern | CSS isolation | Bundle size | React conflicts | Perf | Integration ease | Best for |
|---|---|---|---|---|---|---|
| (a) npm React component library | None (shared global scope) | Host-controlled (de-duped) | **High** — peer React required | Excellent | Medium (npm + bundler) | Host apps that already use React |
| (b) Vanilla JS / Web Component (shadow DOM) | **Strong** (encapsulated) | Self-contained, larger | None (framework-agnostic) | Good | Very high (script tag) | Generic drop-in, any host stack |
| (c) UMD/IIFE via `<script>` | None (global scope) | Self-contained | Possible (global React) | Good | High (script tag) | Non-bundler hosts, legacy sites |
| (d) iframe widget | **Strongest** (sandboxed origin) | Independent | None | Heavier (separate doc) | High (single `<iframe>`) | Maximum isolation, untrusted hosts |
| (e) Headless/renderless SDK | None (host renders) | Smallest (logic only) | Low (host brings React) | Excellent | Medium (host builds UI) | Design-custom hosts, white-label |

---

### (a) npm-published React component library

You publish `@spearmint/widget` (or similar) to npm. The host installs it and renders `<SpearmintRecommendations />` inside their own React tree.

**How it works (Vite library mode):**
```js
// vite.config.js (widget package)
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [react(), dts()],
  build: {
    lib: {
      entry: src/lib/main.ts,   // exports init, <Widget />, types
      name: 'SpearmintWidget',
      formats: ['es', 'cjs'],
      fileName: (format) => `spearmint.${format}.js`,
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime'],
      output: { globals: { react: 'React', 'react-dom': 'ReactDOM' } },
    },
  },
})
```

**Pros:**
- Smallest incremental bundle for React hosts (React/react-dom shared, de-duplicated).
- Full access to React ecosystem (hooks, context, concurrent features).
- TypeScript types travel with the package; IDE autocomplete works.
- Natural fit if the host is already a React app.

**Cons / risks:**
- **React version mismatch is the #1 failure mode.** If the host pins React 18 and the widget bundles React 19 (or vice versa), you get duplicate React internals, broken hooks, invalid hook calls, and "Invalid hook call" errors. Mitigate with `peerDependencies` + `external`, but peer resolution still fails if the host has no React or a conflicting one.
- CSS leaks: widget styles live in the same global stylesheet as the host. Class-name collisions are common (Spearmint uses `.card`, `.header`, `.search-input` — generic names that will collide).
- Requires a bundler on the host side; pure HTML/script-tag hosts can't consume it directly.
- Host's React renderer must be compatible with the widget's React renderer (React 18 vs 19 roots differ).

**CSS isolation:** Weak. None by default. Requires CSS Modules, scoped class names (`spearmint-*`), or a Shadow DOM boundary layered on top.

**Bundle size:** Host-controlled; React is externalized so the widget ships only its own code (~10–30 KB gzipped for the recommendation logic + UI).

**Ease of integration:** Medium. `npm install @spearmint/widget`, then import and render. Host must manage React.

---

### (b) Vanilla JavaScript / Web Component (custom elements + shadow DOM)

You build a framework-agnostic widget (lit-element, Stencil, or raw custom elements) that attaches a shadow root and mounts a React app inside it (or rewrites the UI in vanilla JS). Published as a UMD/ESM bundle loaded by `<script src="https://cdn.spearmint.dev/widget.js">`, then `<spearmint-widget api-key="..."></spearmint-widget>`.

**How it works:**
```js
// widget entry (bundled with Vite, react externalized or inlined)
class SpearmintWidget extends HTMLElement {
  static observedAttributes = ['api-key', 'catalog', 'theme'];
  constructor() {
    super();
    this.attachShadow({ mode: 'open' }); // encapsulated styles
  }
  connectedCallback() {
    this.shadowRoot.innerHTML = `<div id="mount"></div>`;
    createRoot(this.shadowRoot.getElementById('mount')).render(<App />);
  }
}
customElements.define('spearmint-widget', SpearmintWidget);
```

**Pros:**
- **CSS isolation is strong:** shadow DOM encapsulates styles; host CSS can't leak in, widget CSS can't leak out.
- Framework-agnostic: works in React, Vue, Angular, Svelte, plain HTML.
- No React peer-dependency conflicts (widget brings its own React or uses none).
- Single script tag, zero npm required.

**Cons:**
- Shadow DOM polyfill needed for very old browsers (IE11; usually acceptable today).
- React inside shadow DOM requires careful event delegation and portal handling.
- Bundle duplicates React/react-dom unless you rely on a global React (which reintroduces conflict risk).
- Styling customization limited to CSS custom properties you expose.

**CSS isolation:** Strong (shadow boundary).

**Bundle size:** Larger — must include React + React DOM unless externalized (130–160 KB gzipped for React alone).

**Ease of integration:** Very high. One script tag, one custom element.

---

### (c) UMD / IIFE bundle via `<script>`

A single self-executing bundle exposed on a global (e.g., `window.SpearmintWidget`). Loaded with a plain `<script src="...spearmint.umd.js">`, no npm, no bundler.

**Pros:**
- Works on any site, including static HTML, WordPress, Shopify, legacy apps.
- No package manager, no build step for the host.
- Simple mental model: load script, call `SpearmintWidget.init({...})`.

**Cons:**
- Global namespace pollution (`window.SpearmintWidget`).
- React version conflicts if both bundle and host load React (two copies → broken hooks).
- No tree-shaking; the whole bundle ships.
- CSS isolation: none (global stylesheet) unless you inline styles or use a shadow root.

**CSS isolation:** Weak/none by default.

**Bundle size:** Self-contained, largest (includes everything, often React inlined).

**Ease of integration:** High for non-bundler hosts; low control over versioning.

---

### (d) iframe-based widget

Host embeds `<iframe src="https://widget.spearmint.dev?apiKey=...&catalog=...">`. The widget is a fully independent SPA on its own origin.

**Pros:**
- **Strongest isolation:** separate DOM, CSS, JS context, origin. Cannot be affected by host styles or scripts; cannot affect host.
- No dependency conflicts whatsoever (widget has its own React, its own globals).
- Security boundary: sandbox attributes (`sandbox="allow-scripts allow-same-origin"`), CSP per-origin.

**Cons:**
- Heaviest: a full document + React mount per iframe.
- Sizing/communication complexity: host and widget must coordinate height, theme, and events via `window.postMessage` (clunky, async).
- SEO/content not part of host DOM (not relevant for a widget, but a general iframe downside).
- Cannot access host cookies/DOM directly; all communication is message-passing.

**CSS isolation:** Strongest (sandboxed origin).

**Bundle size:** Independent; duplicated per iframe instance.

**Ease of integration:** High (one tag) but runtime coordination is more complex.

---

### (e) Headless / renderless SDK

The SDK exposes only logic: `init({apiKey, catalog, onRecommend})`, `recommend(query)`, `setCatalog(...)`, event callbacks. The host app renders its own UI and calls the SDK for recommendations. React is provided by the host (or not at all — pure JS).

**Pros:**
- Smallest bundle (logic only, no UI components).
- Host owns 100% of styling/UX — no CSS conflicts, full brand control.
- No React version conflict if SDK is pure JS; host brings its own framework.
- Best for white-label and design-custom integrations.

**Cons:**
- Host must build the UI (search bar, cards, loading states, error UI).
- More integration work for the host developer.
- Host is responsible for accessibility, responsive design, telemetry UI.

**CSS isolation:** N/A — host renders.

**Bundle size:** Smallest.

**Ease of integration:** Medium (host builds UI).

---

### Recommendation summary

| Use case | Recommended pattern |
|---|---|
| Host is a React app, wants native `<Spearmint />` | (a) npm React library + peer React |
| Host is any stack, wants drop-in script tag | (b) Web Component / vanilla JS |
| Legacy/static site, no bundler | (c) UMD/IIFE script tag |
| Maximum isolation, untrusted host pages | (d) iframe |
| Host wants full UI/brand control | (e) Headless SDK |

**My concrete recommendation:** Ship **two artifacts**: (1) a headless logic SDK (pure JS, smallest, framework-agnostic) and (2) a React component library built on top of it for React hosts. Offer a script-tag/UMD build of the React component for non-bundler hosts. Avoid shipping a single monolithic bundle that forces React on everyone.

---

# 2. Recommended API Surface

## Initialization

```ts
import { init, Spearmint } from '@spearmint/widget'

const sdk = init({
  apiKey: 'gsk_...',           // only for dev; production uses backend proxy
  apiBase: 'https://api.spearmint.dev/v1', // your proxy base URL
  catalog: [                    // initial product catalog (optional; can set later)
    { id: 1, name: 'iPhone 13', category: 'Phone', price: 499, ... },
  ],
  theme: {                      // branding overrides (CSS custom properties)
    primary: '#6366f1',
    accent: '#f59e0b',
    background: '#0f172a',
    fontFamily: 'Inter, sans-serif',
  },
  container: '#recommendations', // CSS selector or HTMLElement (for mounted mode)
  onRecommend: (recs) => console.log('recommended', recs),
  onError: (err) => console.error(err),
  onLoad: () => console.log('sdk ready'),
  onChange: (state) => console.log('state', state), // loading/error/recommendations
  language: 'en',
  debug: false,                 // enables dev console / telemetry
})
```

### API key handling (critical — see Section 4)

- **Never** embed a Groq (or any provider) secret key client-side in production.
- Client-side `apiKey` option is a **dev-only** convenience using `dangerouslyAllowBrowser`.
- Production: `apiKey` omitted; SDK calls your backend proxy (`apiBase`), which adds the server-side Groq key and forwards to Groq. The client authenticates to your proxy via your own auth (session cookie, bearer token, API key scoped to your service).

## Methods

| Method | Signature | Purpose |
|---|---|---|
| `init(options)` | `(options: SpearmintOptions) => SpearmintSDK` | Create/configure SDK instance |
| `recommend(query)` | `(query: string) => Promise<RecommendationResult>` | Trigger a recommendation round |
| `setCatalog(catalog)` | `(catalog: Product[]) => void` | Replace/update product catalog |
| `setTheme(theme)` | `(theme: Partial<Theme>) => void` | Dynamic rebranding |
| `open()` | `() => void` | Open/drawer mode (mounted UI) |
| `close()` | `() => void` | Close/dismiss widget UI |
| `destroy()` | `() => void` | Teardown: unmount, remove listeners, clear timers |
| `on(event, handler)` | `(event, fn) => void` | Subscribe to events |
| `off(event, handler)` | `(event, fn) => void` | Unsubscribe |
| `getState()` | `() => SDKState` | Read current state (loading, error, recommendations, last latency) |

## Event types

```ts
type SpearmintEvents =
  | 'load'        // SDK initialized and ready
  | 'ready'       // alias for load
  | 'recommend'   // recommendations received (payload: RecommendationResult)
  | 'error'       // API or validation error (payload: Error)
  | 'loading'     // loading state toggled (payload: { loading: boolean })
  | 'open'        // widget UI opened
  | 'close'       // widget UI closed
  | 'destroy'     // SDK torn down
```

## TypeScript result shape

```ts
export interface Product {
  id: number | string
  name: string
  category: string
  price: number
  image?: string
  description?: string
  specs?: Record<string, string>
}

export interface Recommendation {
  id: number | string
  reason: string
  product?: Product   // hydrated by SDK when setCatalog known
}

export interface RecommendationResult {
  recommendations: Recommendation[]
  metadata: {
    model: string
    latencyMs: number
    systemPrompt?: string   // debug only
    userPrompt?: string     // debug only
    rawResponse?: string    // debug only
  }
}

export interface SpearmintOptions {
  apiKey?: string            // dev only
  apiBase?: string           // production proxy base URL
  catalog?: Product[]
  theme?: Partial<Theme>
  container?: string | HTMLElement
  onRecommend?: (res: RecommendationResult) => void
  onError?: (err: Error) => void
  onLoad?: () => void
  onChange?: (state: SDKState) => void
  language?: string
  debug?: boolean
}

export interface Theme {
  primary: string
  accent: string
  background: string
  fontFamily: string
  borderRadius?: string
}
```

---

# 3. Technical Implementation Details

## Vite library mode setup (widget package)

Create a separate package `spearmint-widget/` (or a `widget/` sub-dir with its own package.json) so the main SPA stays an app and the widget is a publishable library.

```js
// widget/vite.config.js
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import dts from 'vite-plugin-dts'

export default defineConfig({
  plugins: [react(), dts({ insertTypesEntry: true })],
  build: {
    lib: {
      entry: {
        index: src/index.ts,          // headless SDK entry
        react: src/react.tsx,         // React component entry
      },
      name: 'SpearmintWidget',
      formats: ['es', 'cjs', 'umd'],  // UMD for script-tag hosts
      fileName: (format, entryName) => `${entryName}.${format}.js`,
    },
    rollupOptions: {
      external: ['react', 'react-dom', 'react/jsx-runtime', 'groq-sdk'],
      output: {
        globals: {
          react: 'React',
          'react-dom': 'ReactDOM',
          'react/jsx-runtime': 'reactJsxRuntime',
          'groq-sdk': 'Groq',
        },
      },
    },
    sourcemap: true,
    minify: 'esbuild',
  },
})
```

### Peer dependencies

```json
// widget/package.json
{
  "name": "@spearmint/widget",
  "version": "1.0.0",
  "main": "dist/react.cjs.js",
  "module": "dist/react.es.js",
  "types": "dist/index.d.ts",
  "exports": {
    ".": { "types": "./dist/index.d.ts", "import": "./dist/index.es.js", "require": "./dist/index.cjs.js" },
    "./react": { "types": "./dist/react.d.ts", "import": "./dist/react.es.js", "require": "./dist/react.cjs.js" }
  },
  "peerDependencies": {
    "react": "^18 || ^19",
    "react-dom": "^18 || ^19"
  },
  "peerDependenciesMeta": {
    "react": { "optional": true },
    "react-dom": { "optional": true }
  },
  "devDependencies": {
    "react": "^19.2.7",
    "react-dom": "^19.2.7"
  }
}
```

**Why externalize react/react-dom:** Prevents bundling a second copy of React, which causes duplicate renderers, broken hooks, and "Invalid hook call" errors. The host must provide React. If the host has no React (plain HTML), fall back to the UMD build that inlines React (accepting the conflict risk) or use the pure-JS headless SDK.

### TypeScript definitions

`vite-plugin-dts` generates `.d.ts` from source. Keep source in TypeScript (`.ts`/`.tsx`) so types are accurate. Ship `dist/*.d.ts` and point `exports.types` at them.

### Tree-shaking

- Use ES module format (`formats: ['es']`) so bundlers can tree-shake.
- Split headless SDK (`index.*`) from React UI (`react.*`) so hosts that only need logic don't pull in components.
- Mark sideEffects: `false` in package.json if all modules are pure.
- Avoid default exports; use named exports for better tree-shaking.

### CSS isolation strategies

| Strategy | Mechanism | Effort | Isolation |
|---|---|---|---|
| CSS Modules | `*.module.css`, hashed class names | Low | Moderate (class names hashed but still global DOM) |
| Scoped class prefix | All classes prefixed `sp-`/`spearmint-` | Low | Weak (naming convention only) |
| Shadow DOM | `attachShadow({mode:'open'})` + styles inside | Medium | **Strong** |
| CSS custom properties (theme hooks) | Expose `--sp-primary`, etc. | Low | Host can override; combines with any above |

Recommended: CSS Modules for component internals + a shadow root (or at minimum a `spearmint-widget` scoped wrapper) + CSS custom properties for theming. Spearmint's existing `index.css` uses generic classes (`.card`, `.header`) — these **must** be renamed/prefixed before embedding or they will collide with host styles.

## Adapting Spearmint specifically

1. **Extract logic into headless SDK** (`src/sdk.ts`): move `getRecommendations(query, catalog)` and Groq client creation into a framework-agnostic class. Accept `apiBase` (proxy) instead of reading `import.meta.env.VITE_GROQ_API_KEY` directly.
2. **Extract React UI** (`src/react/`): `App.jsx`, `ProductCard.jsx`, `index.css` become a `<SpearmintRecommendations />` component consuming the SDK.
3. **Prefix CSS:** Rename `.card` → `.spearmint-card`, `.header` → `.spearmint-header`, etc., or wrap in CSS Modules.
4. **Add entry points:** `src/index.ts` (headless), `src/react.tsx` (React component), `src/umd.tsx` (script-tag build).
5. **Remove client Groq key:** Delete `dangerouslyAllowBrowser` and `VITE_GROQ_API_KEY` from the widget build; require `apiBase` proxy.

## Example: minimal integration code

### npm (React host)
```bash
npm install @spearmint/widget
```
```tsx
import { SpearmintRecommendations } from '@spearmint/widget/react'

export default function StorePage() {
  return (
    <SpearmintRecommendations
      apiBase="https://api.myshop.com/v1/spearmint"
      catalog={products}
      theme={{ primary: '#0ea5e9' }}
      onRecommend={recs => console.log(recs)}
      onError={err => console.error(err)}
    />
  )
}
```

### npm (headless, any framework)
```ts
import { init } from '@spearmint/widget'

const sdk = init({
  apiBase: 'https://api.myshop.com/v1/spearmint',
  catalog: products,
  onRecommend: (res) => renderCards(res.recommendations),
  onError: (err) => showError(err),
})

// later
await sdk.recommend('laptop under $1000')
```

### script tag (UMD, plain HTML)
```html
<div id="spearmint-root"></div>
<script src="https://cdn.spearmint.dev/widget.umd.js"></script>
<script>
  const sdk = window.SpearmintWidget.init({
    apiBase: 'https://api.myshop.com/v1/spearmint',
    container: '#spearmint-root',
    catalog: [...],
    onRecommend: (res) => console.log(res.recommendations),
    onError: (err) => console.error(err),
  })
</script>
```

### Web Component (custom elements)
```html
<script src="https://cdn.spearmint.dev/widget.js"></script>
<spearmint-widget
  api-base="https://api.myshop.com/v1/spearmint"
  theme-primary="#0ea5e9"
  on-recommend="handleRecommend"
></spearmint-widget>
```

---

# 4. Security Considerations for Client-Side Embeds

## 4.1 API key exposure — the critical issue in Spearmint

Spearmint currently does:
```js
const client = new Groq({
  apiKey: import.meta.env.VITE_GROQ_API_KEY,
  dangerouslyAllowBrowser: true,
})
```
`VITE_` variables are inlined at build time into the client bundle. **Any user can view the page source / Network tab and extract the Groq key.** An attacker can then:
- Make unlimited Groq API calls on your account (cost theft).
- Impersonate your app to the model.
- Exhaust rate quotas and deny service to real users.

**Verdict:** The Groq key **must NOT** be embedded client-side in production. `dangerouslyAllowBrowser: true` is explicitly a development-only escape hatch (Groq's own docs mark it as insecure for production).

## 4.2 Recommended pattern: backend proxy

```
Browser                      Your Backend                     Groq API
─────                        ──────────                       ────────
[SDK] ──POST /v1/recommend──► [Proxy] ──POST /chat/completions──► [Groq]
   (no Groq key)                (adds server-side GROQ_KEY)        (returns JSON)
      ◄────── recommendations ──────────────────────────────────────
```

- SDK calls `apiBase` (your proxy) with the user query + catalog.
- Your backend validates the caller (session/auth), adds the Groq key server-side, forwards to Groq, returns only the recommendations to the browser.
- The client **never sees** the Groq key.
- You can add rate limiting, per-customer quotas, audit logging, and prompt sanitization at the proxy.

### Proxy request/response contract

Request (`POST /v1/recommend` from SDK to your backend):
```json
{ "query": "laptop under $1000", "catalog": [...] }
```
Response:
```json
{ "recommendations": [{ "id": 4, "reason": "..." }], "metadata": { "latencyMs": 320 } }
```

## 4.3 CORS

Configure your proxy to allow only your widget's authorized origins:
```
Access-Control-Allow-Origin: https://trusted-host.com   (not *, in production)
Access-Control-Allow-Methods: POST, OPTIONS
Access-Control-Allow-Headers: Content-Type, Authorization
```
Handle `OPTIONS` preflight. Reject requests from unauthorized origins with 403.

## 4.4 CSP (Content Security Policy)

If you host the widget bundle on a CDN, add it to `script-src` and `connect-src`:
```
Content-Security-Policy:
  default-src 'self';
  script-src 'self' https://cdn.spearmint.dev;
  connect-src 'self' https://api.myshop.com https://api.groq.com;  // only if direct Groq
  style-src 'self' 'unsafe-inline';   // or use nonces/hashes
  img-src 'self' https://images.unsplash.com;  // product images
```
Avoid `unsafe-inline` and `*` in production. Use nonces for inline styles/scripts if needed.

## 4.5 XSS

- Widget renders user-provided content (recommendation reasons, catalog descriptions). Escape all dynamic text; in React this is automatic (JSX escapes by default) but avoid `dangerouslySetInnerHTML`.
- If the widget renders product images from arbitrary URLs, validate/allowlist image domains or set `img-src` CSP restrictions.
- The `query` string is echoed into the Groq system prompt — sanitize on the backend proxy to prevent prompt injection from compromising recommendation logic (lower severity, but relevant).

## 4.6 Additional client-side hardening

| Measure | Purpose |
|---|---|
| `apiBase` proxy instead of direct Groq | Keeps key server-side |
| Short-lived scoped tokens | SDK authenticates to your proxy with a token, not the Groq key |
| Rate limiting per host origin | Prevents one abusive host from exhausting quota |
| Referer/Origin validation | Reject calls from unexpected domains |
| `dangerouslyAllowBrowser` removed in widget build | Guarantees no client Groq key at build time |
| `iframe sandbox` (if iframe pattern) | Restricts widget capabilities further |

---

# 5. Real-World Comparable Examples

## Stripe (Stripe.js / Elements)
- **Pattern:** script-tag (`https://js.stripe.com/v3/`) + npm package.
- **API key:** Publishable key is client-safe (limited scope); secret key never client-side.
- **Isolation:** `Stripe.elements()` creates iframes for sensitive inputs (card numbers) so the host page never touches raw PCI data.
- **Externalization:** Host includes Stripe.js globally; `window.Stripe`.
- **Lesson for Spearmint:** Use a publishable/client-safe key for read-only recommendation queries; route any mutation/secret through backend. Isolate sensitive UI in iframe if you ever collect user data.

## Intercom (intercom.js)
- **Pattern:** script-tag snippet that bootstraps a widget; loads the real bundle async from CDN.
- **Isolation:** Rendered inside an iframe (`https://widget.intercom.io/...`) so host CSS/JS can't break it and vice versa.
- **Communication:** `window.intercomSettings` global for config; `intercom(...)` command queue for API (`intercom('boot', {...})`).
- **Lesson for Spearmint:** A small bootstrap snippet + async CDN load + command queue API is a proven, developer-friendly embed model.

## Calendly
- **Pattern:** inline script tag (`calendly.com/widget.js`) + inline widget (`<div class="calendly-inline-widget">`) or popup link.
- **Initialization:** `Calendly.initPopupWidget({url: ...})` after script loads.
- **Isolation:** The booking UI lives in an iframe on Calendly's domain; host page only sees a placeholder div.
- **Lesson for Spearmint:** Inline-widget + popup/iframe hybrid is flexible; configuration via HTML data-attributes or a global config object works well for non-technical hosts.

## Common threads across all three
1. **CDN-delivered bundle** loaded by a small bootstrap snippet (script tag).
2. **Client-safe keys only** (publishable, scoped); secrets always server-side.
3. **Isolation boundary** (iframe for Stripe Elements / Intercom / Calendly booking UI; shadow DOM or scoped CSS as lighter alternative).
4. **Command-queue or init-object API** (`Stripe(...)`, `intercom(...)`, `Calendly.init...`) rather than direct DOM manipulation by the host.
5. **Async loading** so the widget never blocks host page render.

---

# Architecture Diagrams (ASCII)

### Recommended production architecture (headless SDK + backend proxy)

```
┌─────────────┐         ┌──────────────────┐         ┌──────────────┐
│  Host App   │         │   Your Backend   │         │   Groq API   │
│  (React,    │         │   (Node, etc.)   │         │              │
│   Vue, etc) │         │                  │         │ Llama 3.3    │
└──────┬──────┘         └────────┬─────────┘         └──────┬───────┘
       │                         │                          │
       │  recommend(query)       │                          │
       │ ───────────────────────►│                          │
       │  (no Groq key here)     │                          │
       │                         │  POST /chat/completions  │
       │                         │  + server-side GROQ_KEY  │─────────────────►
       │                         │                          │
       │                         │◄────── JSON response ────│
       │                         │                          │
       │◄──── recommendations ────│                          │
       │  render UI (host owns)  │                          │
       └─────────────────────────┴──────────────────────────┘
```

### React component library (npm pattern, React hosts)

```
┌─────────────────────────────────────────────────────────────┐
│                    Host App (React 19)                      │
│  ┌──────────────┐      ┌──────────────────────────────┐    │
│  │ <Spearmint   │─────►│ @spearmint/widget/react      │    │
│  │  Recommendations />  │  (React component, external   │    │
│  └──────────────┘      │   react/react-dom)           │    │
│                        └──────────────┬────────────────┘    │
│                                       │                     │
│                        ┌──────────────▼────────────────┐    │
│                        │ @spearmint/widget (headless   │    │
│                        │  SDK: recommend(), setCatalog)│    │
│                        └──────────────┬────────────────┘    │
│                                       │                     │
│                        ┌──────────────▼────────────────┐    │
│                        │   Your Backend Proxy          │    │
│                        │   (server-side Groq key)      │    │
│                        └───────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
```

### Script-tag / Web Component drop-in

```
┌─────────────────────────────────────────────────────────────┐
│                    Any Host Web Page                        │
│  ┌──────────────┐                                          │
│  │ <script      │                                          │
│  │   src=".../ │                                          │
│  │   widget.umd.js">│                                  │
│  └──────┬───────┘                                          │
│         │                                                  │
│         ▼                                                  │
│  window.SpearmantWidget.init({apiBase, container, catalog}) │
│         │                                                  │
│         ▼                                                  │
│  ┌──────────────┐         ┌──────────────────┐             │
│  │ Shadow DOM / │────────►│ Your Backend Proxy │             │
│  │ mounted UI   │         │ (server key → Groq)│             │
│  └──────────────┘         └──────────────────┘             │
└─────────────────────────────────────────────────────────────┘
```

---

# 6. Concrete Recommendations & Implementation Roadmap

## Phase 1 — Extract headless SDK (1–2 weeks)
1. Create `spearmint-widget/` package with its own `package.json`, `vite.config.js` (library mode).
2. Move `getRecommendations(query, catalog)` into a framework-agnostic `SpearmintSDK` class.
3. Replace `import.meta.env.VITE_GROQ_API_KEY` with an injected `apiBase` (backend proxy URL). Remove `dangerouslyAllowBrowser`.
4. Add TypeScript, `vite-plugin-dts`, externalize `react`/`react-dom`/`groq-sdk`.
5. Publish `dist/index.es.js`, `dist/index.cjs.js`, `dist/index.d.ts`.

## Phase 2 — React component + theming (1 week)
6. Port `App.jsx`, `ProductCard.jsx`, `index.css` into `<SpearmintRecommendations />` consuming the SDK.
7. Prefix all CSS classes (`spearmint-*`) or use CSS Modules; expose CSS custom properties for theming (`--sp-primary`, `--sp-accent`, etc.).
8. Build React entry (`dist/react.*.js`) with `react`/`react-dom` as peer dependencies.
9. Add `init()` factory, `recommend()`, `setCatalog()`, `open/close()`, `on/off` event API.

## Phase 3 — Script-tag & Web Component builds (1 week)
10. Add UMD/IIFE build (`formats: ['umd']`) for non-bundler hosts; optionally inline React for that build only (document the conflict risk).
11. Add a custom-element wrapper (`<spearmint-widget>`) with shadow DOM for CSS isolation.
12. Publish to npm as `@spearmint/widget`; host UMD on a CDN.

## Phase 4 — Security & proxy (ongoing)
13. Implement backend proxy endpoint `POST /v1/recommend` that adds the server-side Groq key.
14. Add CORS (allowlist origins), CSP headers, rate limiting, and origin validation.
15. Remove `VITE_GROQ_API_KEY` from all widget builds; keep it only in the standalone Spearmint demo app (dev-only, `.gitignored`).

## Decision summary

| Decision | Rationale |
|---|---|
| Ship headless SDK + React component separately | Smallest bundle for logic-only hosts; native DX for React hosts |
| Externalize `react`/`react-dom` | Prevents duplicate-React hook failures; host controls version |
| Backend proxy for Groq key | Client-side keys are extractable; `dangerouslyAllowBrowser` is dev-only |
| Prefix CSS / shadow DOM | Spearmint's `.card`, `.header` classes will collide with host styles |
| Offer UMD script-tag build | Reaches static/legacy hosts that can't npm-install |
| TypeScript definitions via `vite-plugin-dts` | Host IDE autocomplete; required for professional SDK |

This report is the complete design basis for converting Spearmint from a standalone React/Vite SPA into a production-ready, embeddable widget/SDK.
