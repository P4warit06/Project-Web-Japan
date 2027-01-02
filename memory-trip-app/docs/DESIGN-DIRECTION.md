# Design direction

Two earlier versions were rejected as generic. This one follows a reference the owner chose: [ellipsus.com](https://ellipsus.com/), a collaborative writing app. **Only its look and structure are borrowed** (layout, type character, colour feel, kinds of drawings); the drawings, words and wordmark are original to this app.

## What the reference does (read from two screenshots; sections below the fold were not seen)

| Part | Observed |
|---|---|
| Top bar | Full-width off-white bar, 3 px near-black line above it. Wordmark left, five links centre (some with chevrons), outlined "Log in" and solid black "Sign up" right (about 12 px corners). |
| Hero | Charcoal background. Huge, tightly set, high-contrast serif headline in white with a blinking text caret. A short sans subtitle, one white button. Faint letters scattered and drifting; a white outline cursor on the left and a purple cursor on the right (people writing together). |
| Transition | A light grey band with a hand-painted, uneven edge into the off-white page. |
| Statement | A large left-aligned serif sentence; one phrase in italic with a red wavy "spell-check" underline; an accent word in purple in the headline above it. |
| Illustration | Hand-drawn black line art: a stack of books, hanging paper cranes, small x-shaped sparkles. |
| Type | A display serif for statements, a clean grotesque for the interface. |
| Palette | Charcoal `#27282B`, off-white `#F4F4F1`, grey band `#E6E6E2`, near-black buttons, purple accent, red squiggle. |

## What changed here

| Reference | Memory Trip |
|---|---|
| Top bar | Same structure on screens 1024 px and wider (name, links, one primary button, 3 px ink line). Phones keep a bottom tab bar, because the app runs inside the LINE phone browser. |
| Hero with caret | Home opens with the dark hero: "Remember it together." types itself once (not for people who ask for reduced motion; the full text is always in the page for screen readers and no-JavaScript). |
| Floating letters, two cursors | Same idea, drawn from this page's own letters; the two cursors stand for the two of you. |
| Brush edge, grey band | Hand-painted SVG edge between hero, band and page. |
| Statement + squiggle | "Your camera roll keeps where you were. Not what you talked about." (Thai version included). Set in one plain style: the reference's italic phrase with a wavy underline was dropped because accenting one phrase is a common sign of generated pages. |
| Illustrations | Original line art: hanging **paper cranes** (origami, fitting for Japan), a **stack of prints**, sparkles. Drawn by code with a pencil-wobble helper, so there are no image files. |
| Type | **Shippori Mincho** (Latin headlines: the mincho serif of Japanese print, like a book title; Thai headlines fall back to Taviraj), **Zen Kaku Gothic New** (Latin interface, a Japanese-designed gothic) with **Noto Sans Thai Looped** (Thai interface), Taviraj for the couple's own words. Instrument Serif and Manrope were replaced: both are very common picks on generated pages. |

Kept from the previous round because it is specific to this subject: photos are **prints** with a white border and the orange film-date imprint (DSEG7), trips are routes with Japanese-named line colours.

## Tokens (`app/globals.css`)

Paper `#F4F4F1`, band `#E6E6E2`, ink `#17171A`, night `#27282B`, deep purple `#8A2AAE` for links and focus (6.3:1 on paper), bright purple `#C85BE8` only for large display text and the cursors (3.1:1, allowed for large text). Dark mode has its own set. Corners are 12 px.

## Accessibility and performance notes

- The hero headline has an `sr-only` copy with the full text; the typed text and the floating letters are `aria-hidden`.
- Content no longer rises into view on scroll (a generic effect on every section). Motion that stays: the one-time typing hero, the sliding top-bar pill, photo prints settling and lifting, swaying cranes.
- Motion (typing, drifting letters, floating cursors, caret blink) only runs when the system does not ask for reduced motion.
- Fonts are self-hosted (Next.js font loading in the app, Fontsource in the demo); doodles are inline SVG (no requests).
- Letters twice as large on a screen 320 px wide: no page, question or form is wider than the screen, and nothing hides what you look at. So whatever stands side by side must be able to go below each other, and no width is fixed without a way out.

## Chat

A written page, not a messenger. Your words are set in Taviraj, the serif used for the couple's own words everywhere else; the program answers in the plain interface type. So the letters themselves show who is a person and who is not, and the line "This is an AI, not your partner" always stays under the writing box. The safety message is the only framed block: it starts with one black call button, before any text, so the number is on screen even on a 360 x 640 phone.

## Planner, memory days, search

The line of the trip is the one motif. In the plan each day is a station on it, each thing to do a stop, and "Add something" the next stop, still dashed. On Home the days until the next trip are dots before the first station, one for each day. The packing list is a list on paper with pencil boxes; the tick has the colour of the trip. The budget is set like a bill: thin rules, a double line under the total, figures of equal width. Who owes whom is one sentence below it, as you would say it: "Sam owes Alex ¥12,500". No minus signs, no colours for who is behind, and nothing at all until one of you has named somebody. Search marks the found letters like a felt pen. No cards, no progress rings, no charts.

Rules for every form (`components/ui/use-save.ts`, `use-open-form.ts`):

- It says what it did in words, puts the focus where you go on, and keeps everything typed when there is no connection.
- A tap somewhere else never closes a form that holds something unsaved. "Done" saves it first.
- Two people may have the same thing open. Only the fields you changed are written, so what your partner saved meanwhile stays. If both change the same field, the last one counts.
- Saved twice because the first answer got lost, it is there once.
- A form may be filled in with a suggestion. Once somebody has typed something else, the app leaves it alone.
- Deleting something that belongs to both takes a second tap in another place.

When both dates of a trip move, its plan moves by the same number of days.

## Places and the wish list

Two lists under one title: the places of your trips, and those you want to see. A wish looks like a place, with one thing more. Where other lists have a mark, it has your own heart, to tap on. What the other one wants is said in words: "Added by Sam. You both want to go." One heart, and no doubt whose it is.

- What both want stands on top when the page opens. After that no line moves, or it would jump away under the finger.
- A wish that went into a trip leaves a sentence in its place, with the way to that trip.

## Tidying photos

A table full of small prints. Each has a pencil box in its corner; when it is ticked, the white border of the print takes the colour of what is active. A small station of the trip's line on a print means: this one is in a memory. What you can do with the ticked ones stands at the lower edge, near the thumb, and only while something is ticked.

- Each question comes up from the lower edge. Closing it keeps what you typed.
- With a keyboard, Enter goes from a photo straight to the buttons, and Escape back to the same photo. Nobody has to walk past 500 photos.
- What has the focus never hides behind the name of the day or the bar.

## Hearts on photos

A heart on a photo is a small sticker on the print, in the colour of the trip's line and with an edge of paper, so that it shows on a dark photo as well as on a light one. If you both love it, there are two, one half on top of the other. Whose heart it is, words say: on the page of the photo, and for a screen reader in the gallery too.

- Three words above the gallery choose what lies there: all, with your heart, you both love. The trip book asks the same.
- It is one button everywhere. On a memory and on a photo it has its name beside it. On a wish and at the lower edge while tidying, the heart stands alone.
- No hearts in the trip book: what you chose is in it, and that says enough.
- What lies on a photo (a heart, a box to tick, the date) grows with the letters. So with large letters there are fewer photos in a row. Otherwise it would hide them.

## Our year

The line once more, this time as long as a year: from January to December, with the colour of a trip on its days, and dots for what is still to come. One sentence below it says what there was. No charts, no tiles with large numbers, and nothing that compares the two of you.

- A month shows its trips as they lie on the line. Where a trip comes from the month before or goes on into the next one, its line is cut open.
- Of a trip, a month shows three memories and three photos at most: those with a heart first, then from as many days as it can. The rest is a number, and the name of the trip leads to everything.
- What nobody can count stands at the end, with the way to change that: photos without a date, trips without dates.
- On Home it is one quiet line, and only around New Year.

## Bookings and tickets

The bookings of a trip hang together like tickets on a strip: between two of them it is perforated. Each one shows the two ends of the way as stations on the line of the trip, with the day and the time. Beside them stands the booking number, the largest thing there: you read it out at a counter, with a suitcase in the other hand.

- Which kind of booking it is, a word says, and no icon.
- In the plan a booking stands among your own lines, by the clock. A tap leads to the booking itself.
- What lies outside the days of the trip stands above all days. After moving a trip that is the one thing you must not miss.
- One tap on the picture of a ticket fills the screen with it, on white, also in dark mode: a scanner needs a light edge around the code. Nothing lies on top of it, and the button to close stands below.

## The bin

No picture of a bin anywhere. What you deleted lies there as you would find it in a box: a few prints on top of each other, a little askew, and next to them the name and the days that are left. The prints help to recognise a thing, the words say what it is.

- The way back is the first thing on the page that opens after a deletion, as plain as "Deleted" would be: "In the bin: 12 photos." and a button.
- Who brings something back stays where they are. A sentence takes the place of the line, so that nothing jumps away under the finger, and "Show" leads to the thing itself.
- Red is only for what nobody can undo.

## Letters

A letter has no picture of an envelope, no seal and no paper. It has a postmark with the day it is for. Dashed while it waits, in the active colour on the day you can open it, a plain line once it is open. Below it your words on the bare page, in Taviraj, with room between the lines.

- What you may not read yet is not a link and not blurred text. There is nothing behind it, and the page does not pretend that there is.
- On Home a letter that waits is one quiet line. On its day it stands above everything else.
- Who opens it knows what the tap does: the button says "Open the letter", and nothing opens it by itself.
- Taking a letter back asks first, and says what the other one may have noticed.

On a phone the buttons at the top of Home stand two by two.

## Trip book

The line of the trip is its binding. It starts on the cover at the first day, runs down the left of every page with a station for each day, and ends on the last page at the last day. Everything else is quiet: your words in Taviraj, photos as large as the page allows, black on white. No frames, no film dates, no logo.

- Photos stand side by side at the same height and are never cut to fit. One upright photo alone keeps room beside it.
- The end of a page never tears a photo, a title from its text, or a single line from its paragraph. So some pages end early.
- Paper is always light, also in dark mode. The preview on screen is a sheet of that paper.
- The book of a year has the year itself on its cover, as wide as the page, and below it a station for each trip. Then every trip begins on a page of its own, with its own line. Whose line comes from the year before, or goes on into the next one, starts or ends without a station.
- What you leave out is struck through on the cover while you choose, and is not on the paper at all.

## Sample pictures in the demo

Nine real photos of Japan attractions (Fushimi Inari, Kamo river sakura, Gion, Dotonbori, Osaka Castle, Otaru canal and more), all CC0 from Wikimedia Commons, cropped to 4:3 or 3:4 and shrunk (960 px and 400 px wide). They replaced the generated soft-focus scenes. Credits: `demo/public/photos/CREDITS.md`. Photos with clear faces of strangers or a camera date stamp were cropped or swapped out. Upload your own photos to judge the real look.

## Not done yet

Station-stamp motif for places, the reference's dropdown navigation (we have seven flat links), and any sections of the reference below the hero (not seen).
