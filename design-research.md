# Professor UI: design research

> **DIRECTION OVERRIDE (latest instruction from the owner).** Everything below about a green glow, `#0b0c0c` and tinted surfaces is superseded. The site is **true black and neutral**: `--bg #000000`, `--bg-raised #0A0A0A`, `--surface #111111`, `--surface-2 #181818`, `--surface-3 #202020`, text `#FFFFFF` / `#B4B4BB` / `#8E8E96` (never dimmer), border `rgba(255,255,255,.08)` used sparingly. All neutrals are pure grey (R=G=B). Depth comes from elevation, a 1px inner top highlight and soft dark shadows. The only colour behind the page is ONE local accent glow behind the hero preview and a smaller one behind the final call to action (max about 18% opacity, clipped to its own section), plus optional 2-3% monochrome film grain. `bg-reference.png` is ignored. Accents are saturated (HSL saturation 60%+) at full opacity. The observations about card structure, type scale, previews carrying the colour and one action colour per view still stand. `scripts/check-visual.py` enforces the palette on every page.

Everything below is something I saw in the supplied screenshots (opened and looked at, not only read from `REPORT.md`) or sampled with PIL from the background reference. Where I am guessing, it says so.

## What I could and could not study

- Dark in the captures: Framer marketplace, Uiverse, 21st.dev, Codrops Creative Hub.
- Light in the captures: Aceternity and Magic UI (both came back in light theme), Animorio, Gumroad. Aceternity and Magic UI are used for structure only, like Animorio and Gumroad. No colours taken from them.
- The hero image (glass "X", pastel blue/purple) was NOT in the attachments. Only `146776.png` (the dark green dashboard reference) arrived. So hero accents are provisional (see "Colour"), and are one variable block to replace.
- The 146776.png reference shows a dark dashboard landing page. I use it only for background and surface colour, and the idea of a soft green glow. I do not copy its layout, copy or name.

## Dark sites: what I saw

**Framer marketplace (bg `#111111`)**
- Contrast is calm. Page title about 30px, medium weight, white. Intro text 16-17px mid-grey. Nothing shouts.
- Cards have no border and no panel. The thumbnail is the card (about 16px radius), then one row: title in white left, price ("Free", "$99") right, author in grey underneath.
- Thumbnails are full of colour (orange, cyan, red) against the flat dark page, so the previews carry the page.
- Spacing is generous. About 100px between header and category index and about 60px from filters to the grid. Four columns at 1440, about 20px gap.
- Filters are plain text ("Trending Best Recent") and small dropdowns, no heavy chips.
- Item page: title and grey subtitle left, "Show Preview" text button and one solid blue button right, then a very wide rounded preview frame with the live site in it.
- The hover capture shows no visible change on the cards, so I cannot claim a hover effect from Framer.

**Uiverse (bg `#080808`, text `#E6E6E6`, purple `#4F46E5`)**
- Hero heading about 72px bold, but the interest is below it: a mosaic of near-black tiles (a little lighter than the page) each holding a live mini-component. The previews are the visual.
- A huge, very faint blurred pill shape behind the hero gives depth without a bright glow.
- A light grey pill search bar with an indigo button is the brightest thing on the page, so the eye goes there.
- Listing: left rail with icons, 3-column grid of square tiles with small radius, name, view count and save count under each tile. Tiles are dark or light depending on the component, which looks good on dark.
- The pink-to-purple gradient "Create" button is the one gradient. Everything else is flat.

**21st.dev (near-black `#080B16`, deep blue `#03145B`, vivid blue buttons)**
- The home hero fades a deep blue marbled image into near-black at the top, so the colour glow comes from the top and dies out downward. Headline about 85px, very tight tracking (the size the brief says is too big).
- A large product screenshot sits in a very rounded outer frame (about 40px) with an inner dark UI. This "frame in a frame" gives depth.
- Library page: page title about 60px, grey 17px intro, a segmented control (the active tab is a white pill, others are text with grey counts), a row of dark pill chips with grey counts, then a mosaic of previews with mixed light and dark content and about 12px radius.
- The hover capture shows the first tile lifting and growing slightly, and an author and save-count line appearing under it.
- Item page: breadcrumb, title about 30px, one blue "Copy prompt" button, a big preview on the right with rounded corners, an "About" tab with an underline, and a small right-aligned meta list (Author, Category, Published).

**Codrops Creative Hub (cards `#161616` on a black page)**
- Cards are 8px radius solid `#161616`, with the thumbnail on top and a small grey "date by author" line and dark rounded tag pills below. 4 columns, about 32px gap.
- Hover puts small info and code icons on the thumbnail.
- The hero uses a pixel display font at about 80px. That is exactly the oversized display font the brief rules out, so I take nothing from it except the card structure.

## Light sites: structure only

- Animorio: big rounded cards, a friendly small mascot sitting in the corner, round category icons with counts, "Top" badges on cards, a heart (save) button in the card corner, a segmented "All / Animations / Components" control with counts, "Type / Technique / Difficulty" meta under the featured item.
- Gumroad: a playful illustrated object in the hero, a simple centred search, a card with a large friendly heading.
- Aceternity (light capture): cards with about 20px radius, preview first, a title near 22px and a 2-line grey description. A right-hand promo card. Left nav.
- Magic UI (light capture): the component list is plain text columns. Not useful as a design source.

## What makes the dark ones attractive (observed)

1. The previews are brighter and more colourful than everything around them. The page itself is quiet. (Framer, Uiverse, 21st.)
2. Surfaces step up in tiny increments (page `#080808`/`#111111`, card `#161616`, controls `#1F1F1F`) with no hairline borders. Depth comes from the step in lightness, not from outlines.
3. Glow is used once and near the top, then fades (21st blue, Uiverse faint pill). It is not scattered around the page.
4. One strong coloured action per view (blue on Framer/21st, indigo on Uiverse). Everything else is neutral.
5. Text is mostly white and mid-grey at 16-17px. Headings on the marketplace pages (Framer 30px, 21st item page 30px) are much smaller than the home heroes, and they look more refined.
6. Meta is placed with the content in one row (title left, price right), which keeps cards tidy and lets the thumbnail stay large.
7. Hover: lift plus slight scale with extra info appearing (21st), small action icons appearing over the thumbnail (Codrops).

## Sampled from `146776.png` (PIL, 2400x1800 original)

- Page tone: edges are `#000000`, the mid-tone panel and page average is `#0b0c0c`, with `#070707`, `#0e0f0d`, `#111111`, `#161616` as the common neutrals. Cards read `#121212`-`#262626`.
- Green glow: `#040d07` (deep), `#111914` (edge), `#18231b` (centre). The brightest soft glow sits behind the mid-left of the mock-up and fades out within about 600px. The coarse vertical profile runs `#0d0f0f` at the top to `#272a27` around a quarter down, then back to about `#0d0d0c`.
- Accents in that picture (rough, from small crops): mint-green gradient buttons about `#609657`-`#67d67f`, a lime `#ddff01`, violet `#50248a` to `#9573de`, indigo-blue `#746fda`, teal `#269163`, burnt orange `#944011`.

## Design direction

**Feel:** a dark library for developers. The previews are the colour, the page is a calm near-black with one soft green glow behind the top of every page, and the type is small and quiet.

**Type:** Inter (400/500/600 only). Hero 48-52px desktop and 34px mobile, two lines at most, with one highlighted word. Section headings 28-32px. Card titles 18px. Body 16-17px. Nothing under 14px. Normal tracking, line-height 1.2 for headings.

**Colour (all CSS variables, light theme later):**
- Page `#0b0c0c`. Card `#121413`. Raised `#181b19`. Input/control `#1f2220`.
- Green glow from `#18231b` through `#111914` to `#040d07`, built from large radial gradients fixed behind the page.
- Text `#f2f4f3`, muted `#a4aaa7` (checked for contrast against the card colours).
- Primary action: the mint-to-green gradient family from the reference (provisional hero accent, see below).
- Block colours for category cards and highlights, deep and saturated, not pastel: violet `#5b3fd6`, blue `#2f6bff`, teal `#12a37f`, plus lime `#d7f50a` as a rare highlight. These sit behind live previews, never as flat fills with text.
- Hero accents: PROVISIONAL (periwinkle `#8f9bff`, lilac `#b79cff`, from the user's description "pastel blue/purple"). Replace with sampled pixels once the hero image arrives. One variable block makes that a 30-second change.

**Cards:** 24px radius on large cards, 16px on small. Solid surface, no outline. On hover, a slight lift, a 2% scale, a soft glow of the card's own colour, and a small 3D tilt following the pointer. Title left, price right (Framer). Author and counts below (Uiverse/21st). Every card shows a live preview as the thumbnail.

**Layout:** Left-aligned hero text with a large live preview next to it (not centred wall-of-text). 96-128px between sections. 4 columns at 1440, 2 at 768, 1 at 390. Item page: big preview frame, then a small right-hand meta list (21st).

**Mascot:** an original "professor" robot with round glasses and a tiny mortarboard, used in hero corner, empty states and 404 (the Animorio/Gumroad idea of a friendly character, done in our own shapes).

**What I will not do:** tiny uppercase tracked labels, hairline borders, faint decorative grids or circles, gradient text, repeated identical cards, an arrow on every button, any "student/course/school" wording.
