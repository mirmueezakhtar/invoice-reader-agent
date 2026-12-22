# invoice-reader-agent

![tests](https://github.com/mirmueezakhtar/invoice-reader-agent/actions/workflows/tests.yml/badge.svg)

**Live:** https://mirmueezakhtar.github.io/invoice-reader-agent/

Reads invoices from PDFs and photos, checks the maths and makes a table for Excel. Everything happens in your browser.

![The agent reads an invoice](docs/demo.gif)

**Why?** Typing invoices into a table is slow, and wrong totals are easily paid. This agent shows where on the paper it found each number and recalculates all of them.

## What it does

- Finds the sender, number, dates, customer, tax number, all lines, tax, discount and total
- Marks every number on the paper
- Checks each line, the sum, the tax and the total, the dates, and if the invoice is in your list already
- Saves the list as CSV, with one row for each invoice or for each line

## The part with the agent

A photo is never read perfectly. When something does not add up, the agent does what a person would do:

1. It looks at the number in question again, three times as large.
2. If that does not help, it searches for a mix-up like 8 and 3. It only takes a number if there is exactly one that makes everything right.
3. If it calculated a number and did not read it, it says so and asks you.

![A photo](docs/photo.png)

In this photo, the reader missed the small "6". The agent found it from the other two numbers and asks for a look.

**In a PDF, it never changes a number.** The text there is exact, so a mistake is a mistake of the invoice. In the second example the total is 90 dollars too high, and the agent tells you to ask the sender first.

![The list](docs/list.png)

## Rules or an AI model

The built-in rules know the usual forms of invoices and need no key. For unusual ones, connect OpenAI, Groq, OpenRouter, Ollama or another server with the same API. The model gets the text of the invoice. Numbers that do not stand on the paper are thrown away, and the maths is checked in the same way.

## Run it on your computer

```bash
git clone https://github.com/mirmueezakhtar/invoice-reader-agent
cd invoice-reader-agent
python3 -m http.server 8000      # then open http://localhost:8000
```

The first photo takes some seconds longer, because the reader for pictures is about 7 MB. It is part of this repo, so nothing is loaded from other servers.

## Limitations

- English labels and printed text. Handwriting and Urdu do not work.
- The rules were tested on three invented invoices and on texts in the tests, and not on a large collection of real ones.
- Only the first five pages of a PDF are read.
- A date like 03/04/2026 can be read in two ways. The agent takes 3 April and asks you.
- The list is kept in this browser. Save it as CSV before you delete the data of the browser.
- The model mode was tested with a pretend server.

## Tests

```bash
node --test
```

No packages to install. Node 22.

## License

MIT. Uses [PDF.js](https://github.com/mozilla/pdf.js) and [Tesseract.js](https://github.com/naptha/tesseract.js) (both Apache 2.0). The font is [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), under the SIL Open Font License. The example invoices are invented.
