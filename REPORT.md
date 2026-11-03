# Real-website screenshot report

Captured 31 October 2026 with Playwright Chromium, from public pages without signing in.

## Capture index

D = 1440px desktop; M = 390px mobile. H = home; L = listing/explore; I = item/detail or article; A = public login/signup; menu = mobile navigation open; hover = desktop hovered target. “PARTLY” means the site opened but one or more requested views or complete-page portions were unavailable or limited; see notes below.

| Site | Requested URL | Opened | Pages captured | PNGs |
|---|---|---|---|---:|
| Animorio | https://animorio.com/ · https://animorio.com/en/animations/ | YES | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 79 |
| Gumroad | https://gumroad.com/discover | YES | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 44 |
| UI8 | https://ui8.net/ | BLOCKED | None | 0 |
| Envato Elements | https://elements.envato.com/ | PARTLY | H D/M; L D/M; I D/M; A D/M; menu M | 39 |
| ThemeForest | https://themeforest.net/ | BLOCKED | None | 0 |
| Framer | https://www.framer.com/marketplace/templates/ | PARTLY | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 42 |
| 21st.dev | https://21st.dev/ | PARTLY | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 38 |
| Uiverse | https://uiverse.io/ | PARTLY | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 35 |
| Aceternity UI | https://ui.aceternity.com/ | PARTLY | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 67 |
| Codrops | https://tympanus.net/codrops/ | PARTLY | H D/M; L D/M; I D/M; hover D | 96 |
| Creative Tim | https://www.creative-tim.com/ | YES | H D/M; L D/M; I D/M; A D/M; menu M; hover D | 61 |
| Awwwards | https://www.awwwards.com/ | PARTLY | H D/M; L D/M; I D/M; A D; menu M; hover D | 30 |
| Magic UI (additional) | https://magicui.design/ | PARTLY | H D/M; L D/M; I D/M; menu M; hover D | 21 |
| HyperUI (additional) | https://www.hyperui.dev/ | PARTLY | H D/M; L D/M; I D/M; menu M; hover D | 24 |

**Total: 576 PNG slices.** Two additional sites are Magic UI and HyperUI, listed above.

## Method and limitations

- The desktop browser viewport was 1440×900 and the mobile viewport 390×844 (mobile menu captures use 390×1100 where needed). PNG slices are no taller than 1000px on desktop or 1400px on mobile; names identify the site, page, device, and sequence.
- The homepage capture routine scrolls approximately 400px at a time, waits 500ms per step, then returns to the top and waits at least one second. Some dynamic pages require a finite capture rather than a literal “bottom”; see below. The Uiverse and 21st initial batch was interrupted after files were saved, so its endpoint metadata could not be recovered.
- Full-page screenshots were sliced wherever usable. Some heavy or dynamic pages below use viewport-only or stitched visible-scroll captures, not a complete full-page image. Each stitched image is made from real overlapping Playwright screenshots at successive scroll positions; it can contain seams or small changes in animations.
- Output PNGs are indexed to 256 colors to keep the archive manageable, so fine gradients and photographs can show posterization and may not exactly reproduce source pixels. The colors in the notes below come from computed CSS or samples of the original, unquantized captures, not from the indexed exports.
- Completely featureless black/white strips were excluded rather than presented as content. This makes a few sequences non-contiguous in vertical position: 21st item tails, one Aceternity home strip, Codrops hub strips, two Uiverse mobile-listing tails, and tiny Creative Tim and HyperUI tails. No content was invented to fill those areas.
- Framer marketplace listing: virtualized cards caused blank areas in a conventional full-page shot. The delivered listing is a visible-viewport stitch of the initial roughly 5,252px desktop and 6,461px mobile, not the entire continuing feed. The cookie notice was accepted before the replacement captures.
- 21st homepage and listing were re-captured by stitching visible scrolling frames. Its mobile listing is limited to the first 8,000px; the continuing feed is not claimed as complete.
- Aceternity’s listing contained offscreen lazy placeholders. It is limited to the first 7,000px on each device; the desktop item is a single viewport because a full-page attempt timed out. Some animated demonstrations may still show static or partially loaded states.
- Uiverse item and signup views are viewport captures. A site-served ad remains visible in some desktop views. Its mobile listing loses featureless trailing strips. A browser memory failure interrupted the original batch after the home and listing files were saved.
- Envato desktop listing is the upper 780px of a real viewport screenshot, cropped above its cookie notice; subsequent attempts to retake it after accepting the notice encountered Cloudflare 403 twice. Desktop hover was not captured. Other Envato captures succeeded, including the mobile listing.
- Awwwards listing and detail captures are single viewports after a full-page listing attempt exhausted browser memory. Desktop login is a public modal; mobile login was not captured. Its cookie notice was accepted for the successful homepage retake.
- Codrops is an editorial site: the Creative Hub is the listing and an article is the detail equivalent. No mobile menu or public account page was captured. Magic UI and HyperUI were added as component-library references; no public login view was captured for them.
- UI8 and ThemeForest each returned a Cloudflare verification/HTTP 403 on the original attempt and the normal browser user-agent retry. They are marked BLOCKED rather than represented by a fake site screenshot. No paywall or account was bypassed.
- Twelve randomly selected final slices were visually inspected, including `hyperui/item-desktop-03.png`, `animorio/item-desktop-11.png`, `gumroad/home-mobile-06.png`, `codrops/home-desktop-02.png`, `aceternity/home-mobile-16.png`, `awwwards/home-desktop-13.png`, `awwwards/listing-mobile-01.png`, `hyperui/home-mobile-03.png`, `gumroad/home-desktop-01.png`, `creative-tim/listing-mobile-05.png`, `codrops/listing-desktop-08.png`, and `codrops/item-desktop-04.png`. The Framer replacement and the 21st login/menu were also visually checked.

## Captured page URLs

The item pages are examples, not a claim that a full catalogue was captured.

- **Animorio:** home https://animorio.com/en/; library https://animorio.com/en/animations/; example https://animorio.com/en/animations/glass-word/; public sign-in modal.
- **Gumroad:** home https://gumroad.com/; discover https://gumroad.com/discover; example https://nocodeflow.gumroad.com/l/dynamic-map-for-webflow?layout=discover&recommended_by=discover; login https://gumroad.com/login.
- **Envato Elements:** home https://elements.envato.com/; listing https://elements.envato.com/graphic-templates/ux-and-ui-kits; example https://elements.envato.com/freelance-platform-landing-page-ui-design-C87DWBZ; sign in https://elements.envato.com/sign-in.
- **Framer:** home https://www.framer.com/; listing https://www.framer.com/marketplace/templates/; example https://www.framer.com/marketplace/templates/rushes/; login https://www.framer.com/login/.
- **21st.dev:** home https://21st.dev/; library https://21st.dev/community/components; example https://21st.dev/@designali-in/components/shader-animation; public login modal.
- **Uiverse:** home https://uiverse.io/; elements https://uiverse.io/elements; example https://uiverse.io/seyed-mohsen-mousavi/chatty-frog-63; public signup modal.
- **Aceternity UI:** home https://ui.aceternity.com/; components https://ui.aceternity.com/components; example https://ui.aceternity.com/components/3d-card-effect; login https://ui.aceternity.com/login.
- **Codrops:** home https://tympanus.net/codrops/; hub https://tympanus.net/codrops/hub/; article https://tympanus.net/codrops/2026/10/26/animating-agents-gsap-animaxxing/.
- **Creative Tim:** home https://www.creative-tim.com/; marketplace https://www.creative-tim.com/marketplace; example https://www.creative-tim.com/product/black-dashboard; login https://www.creative-tim.com/ui/login.
- **Awwwards:** home https://www.awwwards.com/; nominees https://www.awwwards.com/websites/nominees/; example https://www.awwwards.com/sites/mecha; public login modal.
- **Magic UI:** home https://magicui.design/; components https://magicui.design/docs/components; example https://magicui.design/docs/components/floating-3d-particles.
- **HyperUI:** home https://www.hyperui.dev/; application components https://www.hyperui.dev/components/application/; example https://www.hyperui.dev/components/marketing/buttons/.

## Observed design notes

Sizes are desktop approximations from computed CSS where available; radii marked “about” are visual estimates. Site styles and content can change.

### Animorio
- **Colors:** Warm background `#F2EBDD`, ink `#170D1F`, orange accent `#FF7518`; a sampled card is `#E2D6EA`.
- **Heading:** Mona Sans Variable, about 88px on the desktop home.
- **Cards:** The observed hero card has a 24px CSS radius; a library card uses 14px.
- **Buttons:** Dark filled and light outlined pills, with orange highlights.
- **Layout:** A split hero leads to a two-column preview grid; the mobile library stacks cards.

### Gumroad
- **Colors:** Off-white `#F4F4F0`, black `#000000`, and pink `#FF90E8`.
- **Heading:** ABC Favorit, about 96px on the desktop home; the discover heading is about 20px.
- **Cards:** A sampled discover card uses a 4px CSS radius and a strong black edge.
- **Buttons:** Flat black rectangular primary buttons contrast with outlined controls and pill filters.
- **Layout:** A centered illustrated home hero; discover uses a featured horizontal carousel and a product grid with filters.

### Envato Elements
- **Colors:** The sampled hero background is `#FFF5ED`; dark text includes `#191919`; the body CSS is `#FAFAFA`.
- **Heading:** PolySans with Inter fallback, about 36px in the observed desktop probe.
- **Cards:** Category panels have rounded corners, visually about 16px; product imagery is nearly rectangular.
- **Buttons:** Bright green solid subscription buttons and outlined category chips.
- **Layout:** The home combines a wide promotional panel with a pricing panel, then a multi-column asset-category grid.

### Framer
- **Colors:** Marketplace background `#111111`, white `#FFFFFF`, and filter controls `#1F1F1F` from CSS.
- **Heading:** GT Walsheim Medium around 54px on the home; marketplace Walsheim around 30px.
- **Cards:** Rounded template-image thumbnails, approximately 16px by eye; one sampled home card uses 18px CSS radius.
- **Buttons:** Compact dark rounded filter controls and blue solid template actions.
- **Layout:** A dark marketplace with category links above a four-column desktop image grid and a tighter mobile grid.

### 21st.dev
- **Colors:** Hero pixels include deep blue `#03145B` and near-black `#080B16`, with white text and vivid blue actions.
- **Heading:** Inter, approximately 85px and bold on desktop.
- **Cards:** Preview tiles have moderately rounded corners, approximately 12px by eye.
- **Buttons:** Bright blue filled rounded primary actions, paired with dark secondary actions and pill filters.
- **Layout:** Centered hero with a product-interface preview; the library uses category chips and a multi-column preview grid.

### Uiverse
- **Colors:** CSS background `#080808`, text `#E6E6E6`, and search-button purple `#4F46E5`.
- **Heading:** Montserrat, about 72px and bold on desktop.
- **Cards:** Dark component-preview tiles with small rounded corners, roughly 8–12px by eye.
- **Buttons:** Purple rounded search and create actions, with dark secondary controls.
- **Layout:** A centered hero sits above a dense component mosaic; the listing has a left category rail on desktop.

### Aceternity UI
- **Colors:** White `#FFFFFF` and near-black `#09090B` from CSS, with saturated blue action buttons.
- **Heading:** A local sans-serif (`__Local_x2wexs` in computed CSS), approximately 48px on the desktop home.
- **Cards:** Observed component cards have a 20px CSS radius.
- **Buttons:** Blue filled rounded primary buttons and light outlined secondary buttons.
- **Layout:** A text-and-preview hero leads into component galleries; the component page has navigation beside the content.

### Codrops
- **Colors:** Home CSS background `#F7F7F7`, text `#26272E`; the hub includes dark card backgrounds `#161616`.
- **Heading:** The Creative Hub heading is AlphaLyrae at about 80px; home editorial headings use InterVariable.
- **Cards:** The sampled home and hub cards use 8px CSS radii.
- **Buttons:** Predominantly text links and compact outlined rounded “More” controls.
- **Layout:** An editorial home mixes feature and article columns; the hub uses a dark multi-column thumbnail grid.

### Creative Tim
- **Colors:** Marketplace CSS background `#F5F5F7`, with dark text `#050818`.
- **Heading:** The home heading uses a Georgia/serif stack at about 48px; marketplace heading uses Inter around 40px.
- **Cards:** A sampled marketplace card uses an 8px CSS radius.
- **Buttons:** Solid dark calls to action with lighter outlined secondary controls.
- **Layout:** Marketing sections on the home; the marketplace combines featured promotions with priced product grids.

### Awwwards
- **Colors:** The sampled home background is `#E9E9E9`; body CSS text is `#222222`.
- **Heading:** Inter Tight is the computed site font; the large desktop project title is roughly 120px by eye.
- **Cards:** Project thumbnails have modestly rounded corners, roughly 8px by eye.
- **Buttons:** Black solid actions and light outlined rectangular controls, with compact rounded filter boxes.
- **Layout:** A centered site-of-the-day feature is followed by nominees and inspiration grids; the mobile menu is a stacked list.

### Magic UI — additional
- **Colors:** White `#FFFFFF`, black `#000000`, and a sampled purple announcement band `#4F39F6`.
- **Heading:** Geist at about 72px on the desktop home.
- **Cards:** A sampled testimonial card uses a 14px CSS radius.
- **Buttons:** Compact rounded black primary actions and light secondary/search controls.
- **Layout:** A centered hero with interactive component demos, followed by sections of examples and testimonials.

### HyperUI — additional
- **Colors:** White `#FFFFFF` and black `#000000`, with a dark navy GitHub button.
- **Heading:** Google Sans Flex, about 96px on the desktop home.
- **Cards:** The sampled category cards use an 8px CSS radius.
- **Buttons:** Small dark filled rounded buttons; example pages show filled and bordered button variants.
- **Layout:** A centered introduction precedes grouped component-category cards; mobile turns the grid into a single column.
