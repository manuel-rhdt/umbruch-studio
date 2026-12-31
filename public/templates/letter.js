// A letter in the layout of DIN 5008 (form B): the sender at the top, the recipient's address where the
// window of a DL envelope is, fold marks. The sender, the recipient, the date
// and the subject come from the front matter of the letter (see `example`).
(function (root) {
  if (root.HELIUM_BLOCKS_CSS === undefined && typeof require === "function") require("./blocks.js");
  (root.HELIUM_TEMPLATES ??= []).push({
    id: "letter",
    name: "Letter (DIN 5008)",
    description: "A letter for a window envelope, with the sender, the recipient, the date and the subject in the front matter.",
    html: String.raw`$-- $name$ is a field of the front matter, $if(name)$ asks whether the document has it.
<header>
<div class="letterhead">
<div class="name">$from.name$</div>
<div class="contact">
$for(from.address)$$from.address$<br>$endfor$
$if(from.phone)$$from.phone$<br>$endif$
$if(from.email)$$from.email$$endif$
</div>
</div>
<div class="address">
$if(from)$
<div class="return">$from.name$$for(from.address)$ · $from.address$$endfor$</div>
$endif$
<div class="to">$for(to)$$to$$sep$<br>$endfor$</div>
</div>
$if(date)$
<p class="date">$date$</p>
$endif$
$if(subject)$
<p class="subject">$subject$</p>
$endif$
</header>
<main>
$body$
</main>
`,
    css: String.raw`/* @settings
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
      - { label: TeX Gyre Cursor (mono), value: '"TeX Gyre Cursor", monospace' }
  - id: size
    title: Font size
    type: variable-number
    default: 11
    min: 8
    max: 14
    step: 0.5
    format: pt
  - id: accent
    title: Name color
    type: variable-color
    default: '#262626'
  - id: line-height
    title: Line height
    type: variable-number
    default: 1.4
    min: 1
    max: 2
    step: 0.05
${root.HELIUM_COLOR_OPTIONS({ text: "#111111" })}  - id: paragraph-spacing
    title: Paragraph spacing
    type: variable-number
    default: 1
    min: 0
    max: 2
    step: 0.05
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
  - id: return-address
    title: Return address above the recipient
    type: class-toggle
    default: true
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
  line-height: var(--line-height);
  color: var(--text-color);
}

header { position: relative; }
/* the letterhead takes 25 mm, so that the address field begins 45 mm from the top of the page: the
   name on the left, the address of the sender on the right */
.letterhead { position: relative; height: 25mm; }
.letterhead .name { font-size: 16pt; font-weight: bold; line-height: 1.2; color: var(--accent); }
.letterhead .contact {
  position: absolute;
  top: 0;
  right: 0;
  width: 80mm;
  text-align: right;
  font-size: 9pt;
  line-height: 1.35;
  color: #444444;
}

/* the address field, 5 mm left of the text: the return address, and the recipient below it */
.address {
  position: relative;
  margin: 0 0 0 -5mm;
  width: 85mm;
  height: 45mm;
  padding-top: 17.7mm;
  box-sizing: border-box;
}
.return {
  position: absolute;
  top: 0;
  left: 0;
  width: 85mm;
  padding-bottom: 0.5mm;
  border-bottom: 0.4pt solid #888888;
  font-size: 7pt;
  color: #555555;
}
body:not(.return-address) .return { display: none; }
header .date { margin: 8.46mm 0 0 0; text-align: right; }
header .subject { margin: 8.46mm 0 0 0; font-weight: bold; text-align: left; }
main { margin-top: 8.46mm; }

p { margin: 0 0 var(--paragraph-spacing) 0; text-align: var(--align); }
strong, b { font-weight: bold; }
em, i { font-style: italic; }
a { color: var(--link-color, inherit); text-decoration: none; }
/* an address that is written with | instead of as a list keeps its lines */
header div > p { margin: 0; white-space: pre-line; text-align: inherit; }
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
/* the header begins 20 mm from the top and 25 mm from the left of the page */
body.fold-marks header::after {
  position: absolute;
  left: -20mm;
  top: 128.5mm;
  width: 8mm;
  border-top: 0.4pt solid #999999;
  content: "";
}

h1, h2, h3 { font-size: var(--size); font-weight: bold; margin: 1em 0 0.3em 0; }
` + root.HELIUM_BLOCKS_CSS,
    example: String.raw`---
from:
  name: Max Mustermann
  address:
    - Beispielweg 3
    - 10115 Berlin
  email: max@example.org
to:
  - Erika Mustermann
  - Musterstraße 12
  - 12345 Musterstadt
date: Berlin, 28 November 2026
subject: Your enquiry of 14 November 2026
---

Dear Ms Mustermann,

thank you for your letter. This template follows DIN 5008. The sender, the recipient, the date and
the subject are the *front matter*, the lines between the dashes at the top of the text.

The address sits where the window of a DL envelope is, and the marks on the left edge show where
to fold the page.

Kind regards

Max Mustermann
`,
  });
})(typeof self !== "undefined" ? self : globalThis);
