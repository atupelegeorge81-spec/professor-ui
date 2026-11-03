# Motion research and implementation

## Principles

Motion should explain a state change rather than slow down a task. Short, restrained entry and slightly quicker exit animations keep interactions responsive. Prefer `transform` and `opacity`; use a short height animation only for the FAQ, where surrounding content needs to make room. Do not add parallax, persistent scroll effects, or a compositor layer for every card. Respect the operating system's reduced-motion preference in both CSS and JavaScript.

Research consulted:

- [web.dev: High-performance CSS animations](https://web.dev/articles/animations-guide) — prefer composite-friendly movement and avoid gratuitous layers.
- [Material Design: Speed](https://m2.material.io/design/motion/speed.html) — use durations and easing that suit the size and direction of the transition.
- [Chrome: Same-document View Transitions](https://developer.chrome.com/docs/web-platform/view-transitions/same-document) — feature-detect snapshot transitions, handle interruption, and preserve a non-animated update path.
- [MDN: `@starting-style`](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@starting-style) and [MDN: `<dialog>`](https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/dialog) — entry and exit for elements changing display or leaving the top layer require special care.
- [Chrome: Styling and animating `<details>`](https://developer.chrome.com/blog/styling-details) — retain native disclosure semantics; support differs by browser.
- [MDN: `Animation.cancel()`](https://developer.mozilla.org/en-US/docs/Web/API/Animation/cancel) — canceled Web Animation `finished` promises reject and must be handled.
- [W3C: Animation from interactions](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html) and [SCR40](https://www.w3.org/WAI/WCAG22/Techniques/client-side-script/SCR40) — let people disable non-essential movement and take the system preference into account in JavaScript as well as CSS.

## Project audit and coverage

| Interaction | Implementation |
| --- | --- |
| Cards, category cards, scrolling | Existing one-time IntersectionObserver reveals are shortened and use a modest distance; fine-pointer card hover retains subtle tilt. Normal anchor/pagination scrolling is smooth. Browser Back/Forward restoration remains immediate so the saved position is accurate. |
| Detail tabs, price filters, admin filters | An aria-hidden, non-interactive pill is measured behind the actual selected button. It moves and changes width without replacing the semantic controls. About/Code/Reviews panel changes exit and enter briefly; rapid selections cancel stale work. Tabs support arrow keys, Home and End. |
| Mobile member/admin navigation | The current tab is revealed within its swipeable strip. When both pages have a visible strip, the real selected pill moves from its previous position beneath the real labels; it remains clipped within the strip. The fallback is the original selected tab and immediate navigation. |
| Preview device controls | The segment pill slides and the frame resizes, while the existing sandboxed iframe is retained instead of reloading the preview. |
| Page/card navigation | Supported browsers cross-fade the old and new SPA pages. Between visible mobile dashboard strips, the real pill moves instead of placing a snapshot over the controls. Fetches, authorization, dirty-form confirmation, history restoration and page lifecycle remain authoritative. Older browsers and reduced-motion users receive an immediate swap. |
| Dialogs, confirmation, account and mobile menus | Native `dialog`, `hidden`, Escape and focus semantics remain in place. Where discrete display/top-layer transitions are supported, the visual surface fades/slides in and out. A dialog decision resolves immediately; only visual element removal is deferred. |
| Help disclosures | Native `details`/`summary` stays usable by keyboard and without JavaScript. A measured, cancellable height transition gives open/close movement without depending on newer `::details-content` support. Search commits any in-flight disclosure before changing it. |
| Toasts, chart/table switches, data panels | Toasts exit smoothly; the newly visible chart/table and selected data panels enter gently. |

The selected controls and their accessible state are not replaced by the decorative pill. In supporting browsers, label colors blend against the moving pill so text remains legible while it passes; forced-colors mode instead uses native system highlight colors. Network requests are never delayed to wait for an animation. A navigation or panel transition is cancellable, and cleanup disconnects observers for removed tab strips. The animation layer changes no server-side permissions, payment behavior, storage or persisted data.

## Fallbacks and testing

`prefers-reduced-motion: reduce` disables non-essential CSS transitions, view transitions, panel swaps, accordion motion, tilt, counters and JavaScript-requested smooth scrolling. If the preference changes during an accordion or panel transition, the intended state is committed immediately. Browsers lacking an animation API use normal native controls and immediate state changes. Previews embedded from individual catalogue items have their own authored motion and are isolated in sandboxed iframes; this layer does not rewrite those separate projects.

Run the local test suite without a production database URL:

```sh
env -u DATABASE_URL -u TEST_DATABASE_URL -u ADMIN_EMAIL -u ADMIN_PASSWORD npm test
```

`tests/motion.test.js` covers reduced motion, fallback/failed snapshots, cancellation, panel lifecycle and dialog removal. Browser checks should also exercise actual animations, keyboard input, rapid switching, mobile overflow, Back/Forward, dialogs, a simulated unsupported API and a reduced-motion device setting.
