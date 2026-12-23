// A letter in the layout of DIN 5008 (form B): the sender at the top, the recipient's address where the
// window of a DL envelope is, fold marks. The sender is set in the Style sidebar; the recipient, date and
// subject come from the front matter of the letter (see `example`).
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "letter",
    name: "Letter (DIN 5008)",
    description: "A letter for a window envelope. Its options hold the sender; the front matter holds the recipient, the date and the subject.",
    css: String.raw`/* @settings
name: Sender
id: sender
settings:
  - title: "The front matter of the letter holds the recipient (to), the place and date (date) and the subject (subject)."
    type: info-text
  - id: sender-name
    title: Name
    type: variable-text
    quotes: true
    default: Max Mustermann
  - id: sender-street
    title: Street
    type: variable-text
    quotes: true
    default: Beispielweg 3
  - id: sender-city
    title: Postcode and city
    type: variable-text
    quotes: true
    default: 10115 Berlin
  - id: sender-contact
    title: Phone, e-mail
    type: variable-text
    quotes: true
    default: max@example.org
  - id: return-address
    title: Return address above the recipient
    type: class-toggle
    default: true
*/

/* @settings
name: Text
id: text
settings:
  - id: font
    title: Font
    type: variable-select
    fonts: true
    default: '"TeX Gyre Heros", sans-serif'
    options:
      - label: TeX Gyre Heros (sans)
        value: '"TeX Gyre Heros", sans-serif'
      - label: TeX Gyre Termes (serif)
        value: '"TeX Gyre Termes", serif'
  - id: size
    title: Font size
    type: variable-number
    default: 11
    min: 9
    max: 13
    step: 0.5
    format: pt
  - id: accent
    title: Name color
    type: variable-color
    default: '#262626'
  - id: letter-line-height
    title: Line height
    type: variable-number
    default: 1.4
    min: 1
    max: 2
    step: 0.05
  - id: letter-paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 1
    min: 0
    max: 2
    step: 0.1
    format: em
  - id: signature-space
    title: Signature space (last paragraph)
    type: variable-number
    default: 12
    min: 0
    max: 30
    format: mm
  - id: letter-page-number
    title: Page numbers after first page
    type: variable-select
    default: counter(page) " / " counter(pages)
    options:
      - { label: Page / total, value: 'counter(page) " / " counter(pages)' }
      - { label: None, value: none }
  - id: align
    title: Alignment
    type: variable-select
    default: left
    options:
      - label: Left
        value: left
      - label: Justified
        value: justify
  - id: fold-marks
    title: Fold and punch marks
    type: class-toggle
    default: true
*/

/* DIN 5008: text from 25 mm on the left; the address field of form B starts 45 mm from the top and
   20 mm from the left and is 85 mm × 45 mm, its first 5 mm for the return address. */
@page {
  margin: 20mm 20mm 20mm 25mm;
  @bottom-right { content: var(--letter-page-number); font-family: var(--font); font-size: 8pt; color: #777777; }
}
@page :first { @bottom-right { content: none; } }

body {
  margin: 0;
  font-family: var(--font);
  font-size: var(--size);
  line-height: var(--letter-line-height);
  color: #111111;
}

/* the letterhead takes 25 mm, so that the address field begins 45 mm from the top of the page: the
   name on the left, the address of the sender on the right */
body::before {
  display: block;
  height: 25mm;
  font-size: 16pt;
  font-weight: bold;
  line-height: 1.2;
  color: var(--accent);
  content: var(--sender-name);
}
/* the front matter: the recipient (to), the place and date (date), the subject (subject) */
header {
  position: relative;
  display: flex;
  flex-direction: column;
}
/* the address of the sender, at the right of the letterhead: the text area is 165 mm wide and the
   address field starts 5 mm left of it and 25 mm below its top */
header .to::after {
  position: absolute;
  top: -25mm;
  left: 90mm;
  width: 80mm;
  text-align: right;
  white-space: pre-line;
  font-size: 9pt;
  line-height: 1.35;
  color: #444444;
  content: var(--sender-street) "\a" var(--sender-city) "\a" var(--sender-contact);
}

/* the recipient, in the address field */
header .to {
  order: 1;
  position: relative;
  margin: 0 0 0 -5mm;
  width: 85mm;
  height: 45mm;
  padding-top: 17.7mm;
  box-sizing: border-box;
}
body.return-address header .to::before {
  position: absolute;
  top: 0;
  left: 0;
  width: 85mm;
  padding-bottom: 0.5mm;
  border-bottom: 0.4pt solid #888888;
  font-size: 7pt;
  color: #555555;
  content: var(--sender-name) " · " var(--sender-street) " · " var(--sender-city);
}
header .date { order: 2; margin: 8.46mm 0 0 0; text-align: right; }
header .subject { order: 3; margin: 8.46mm 0 0 0; font-weight: bold; }
header > * { order: 4; }
main { margin-top: 8.46mm; }

p { margin: 0 0 var(--letter-paragraph-spacing) 0; text-align: var(--align); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: inherit; text-decoration: none; }
ul, ol { margin: 0 0 1em 0; }

/* the name under the closing: room for the signature */
main > p:last-child { margin-top: var(--signature-space); }

/* fold marks at 105 mm and 210 mm, the punch mark at 148.5 mm from the top (on the first page) */
body.fold-marks::after {
  position: fixed;
  left: -20mm;
  top: 85mm;
  width: 5mm;
  height: 105mm;
  border-top: 0.4pt solid #999999;
  border-bottom: 0.4pt solid #999999;
  content: "";
}
/* the header begins 45 mm from the top and 25 mm from the left of the page */
body.fold-marks header::after {
  position: absolute;
  left: -20mm;
  top: 103.5mm;
  width: 8mm;
  border-top: 0.4pt solid #999999;
  content: "";
}

h1, h2, h3 { font-size: var(--size); font-weight: bold; margin: 1em 0 0.3em 0; }
` + root.HELIUM_BLOCKS_CSS,
    example: String.raw`---
to: |
  Erika Mustermann
  Musterstraße 12
  12345 Musterstadt
date: Berlin, 28 November 2026
subject: Your enquiry of 14 November 2026
---

Dear Ms Mustermann,

thank you for your letter. This template follows DIN 5008: your name and address are set in the
**Style** panel, and the recipient, the date and the subject in the front matter at the top of the
text (the lines between the dashes).

The address sits where the window of a DL envelope is, and the marks on the left edge show where
to fold the page.

Kind regards

Max Mustermann
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
