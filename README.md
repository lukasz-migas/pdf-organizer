# PDF Organizer

An app for splitting, previewing, reordering, and merging PDF labels.

## Why does this app exist?

This app was built to solve a very specific shipping-label problem.

My wife runs an online [shop](https://folkandfortune.co.uk/) and sends a lot of parcels through Royal Mail. The generated label PDFs often come in awkward layouts, especially as 2x2 sheets that are not arranged in a practical order for printing. That quickly leads to wasted label paper and half-used sheets.

The app takes those source PDFs, splits the labels automatically, and rebuilds them into a cleaner 2x2 output that is easier to print and use. It also works well for labels from services such as Royal Mail, Vinted, and eBay.

If you already have partially used label sheets, you can describe that in the `Output sheet plan` so the app fills the remaining spaces instead of wasting more paper.


[Available online](https://lukasz-migas.github.io/pdf-organizer/)

![Screenshot of the app](./screenshot.jpg)

## Supported file types

The app accepts PDF files and works out the layout of every page from what is printed on it:

- `2x2`: up to four labels, one in each quarter of the page. Blank quarters are skipped.
- `1x1`: one label anywhere on the page, such as a 10x15 cm page or a label in the corner of an A4 page.
- `1x2`: two labels, one above the other.
- `Label with dispatch note`: a label at the bottom of an A4 page, under a dispatch note. The note prints on its own A4 page after the labels.
- `2x1 (cropped)`: a sideways label in the bottom `40%` of the page, turned upright.
- `eBay return`: a sideways label in the middle of the top half of the page, turned upright.
- `Full page (not a label)`: a document such as a CN23 customs form. It prints on its own A4 page after the labels.

A `2x1 (cropped)` label shares the page with other content. It is found by its sideways barcode and the clear space around it, and the file name is only a hint. An `eBay return` is still found by its file name. You can change the layout of a whole PDF or of a single page before extraction.

Labels are cropped to their printed area and stay vector graphics, so barcodes keep their original sharpness. PDFs that are damaged or need a password are reported and skipped.

## Output

- **A4 sheets**: true A4 pages with four labels each. Labels print at their original size, or slightly smaller when needed to keep a 5 mm margin.
- **4x6 inch labels**: one label per page, for thermal printers.

Print at 100% or "actual size", so labels stay where they belong on the sheet.

## Deploy

This project is a static site. It can be deployed directly to:

- GitHub Pages
- Netlify
- Cloudflare Pages
- Vercel

The app is self-contained and ships its browser dependencies from the local `vendor/` folder, so it does not need runtime CDN access.

### GitHub Pages

1. Push this project to a GitHub repository.
2. In the repository settings, open `Pages`.
3. Set the source to deploy from the default branch root.
4. Save and wait for GitHub Pages to publish the site.

Because this repo includes a [`.nojekyll`](./.nojekyll) file, GitHub Pages will serve the site as plain static files without Jekyll processing.

### Netlify / Cloudflare Pages / Vercel

1. Import the repository.
2. Configure it as a static site.
3. Set the publish directory to the repository root.
4. No build command is required.

## Local run

Serve the folder over HTTP:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.

## Development

The website is plain JavaScript in `src/`. Finding labels and building the output PDF happens in the TypeScript engine in `engine/`, which knows nothing about the page so that other apps can use it. It also puts JPEG and PNG pictures in a PDF, which the website does not use. The website loads the built copy in `vendor/label-engine.js`.

You need [Bun](https://bun.sh). After changing the engine:

```bash
bun install
bun run check
bun test
bun run build
```

Commit the new `vendor/label-engine.js` together with the change.

Never add real labels to this repository, because they contain names and addresses. The tests draw their own.
