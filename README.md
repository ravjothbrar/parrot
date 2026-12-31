# Parrot

Think out loud and get flashcards. Then practise them, or have a tutor quiz you by voice.

Three models do the work, and all three run in your browser. No server, no account, and nothing you say leaves your device.

| Job | Model | Download | Runs on |
|---|---|---|---|
| Hears you | [TinyASR](https://github.com/dkaraush/tinyasr) | 35 MB | CPU, WebAssembly |
| Writes cards, talks things through | [Gemma 4 E2B](https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm) | 2.4 GB, once | GPU, WebGPU |
| Speaks | [Kanti Tiny](https://github.com/kantiai/kanti-tts) | 0.3 MB | CPU, WebAssembly |

Dictation, practice, and a simpler tutor all work before Gemma is downloaded, or without it. Where it would make a difference, a notice says so and offers the download.

## Using it

**Cards.** Folders hold documents, and documents hold cards. Press space and talk: finished passages go to Gemma while you carry on, and suggestions appear in the document to keep, edit or drop. Asides such as "I must email my teacher" are set apart under *Left out*. You can also type cards or paste notes. Drag a card by the handle in its margin to move it, or focus the handle and use the arrow keys. Press `/` on the front page to search every card.

The bar at the bottom of a document turns what you are typing into a flashcard, a list or a cloze. For a cloze it blanks the words you have selected, or the word at the cursor. Typing the marks yourself does the same, and Tab goes from a question to its answer.

Cards are plain text, wherever you type, edit or copy them:

```
What is the powerhouse of the cell? >> The mitochondrion

What are the stages of mitosis? >>>
- Prophase
- Metaphase
- Anaphase
- Telophase

{{Osmosis}} is the movement of water across a {{semipermeable membrane}}.
```

In a sentence with blanks, click any word to blank it or show it. Neighbouring blanks join into one term.

**Importing.** *Import a folder* takes a directory from your computer: directories inside it become folders, and files become documents. *Import files*, next to a folder's name, adds documents to that folder. It reads Markdown, plain text, CSV and TSV:

- Lines in the notation above become cards, whether one per line, in paragraphs or in an outline. Answers in an outline are indented under their question, and can have points of their own under them.
- `Question→Answer` and `Question >>1.`, as some outliners export them, are read too, and bold and italics are dropped.
- In a table the first column is the question and the others are its answers. A heading row such as `Front,Back` is ignored.
- Anything else is kept as notes for Gemma to make into cards.

**Practise.** Spaced repetition with [FSRS](https://github.com/open-spaced-repetition/ts-fsrs). Space reveals, one line at a time for lists, then 1 to 4 grades. Or answer first: press S and say it, or type it. Gemma compares your words with the card, says what was missing and suggests a grade, and nothing counts until you confirm it with space or choose another. Without Gemma the suggestion goes by key words. Each blank has its own schedule. Practise everything, or choose one folder or document; the tutor follows the same choice.

**Tutor.** It asks aloud, you answer aloud in your own words. Gemma judges what you meant, so an answer that was misheard ("he don ism") still counts. Ask for a hint or a reason and it stays on the card. Your answers update the same schedule. Space interrupts, Esc ends.

Everything is kept in this browser's local storage. Clearing site data deletes the deck, so use *Back up* on the front page to save it as a file. Restoring a backup adds what is missing and replaces nothing.

## Running it

Needs Node 22 or later.

```sh
npm install
npm run dev
```

| Command | What it does |
|---|---|
| `npm run build` | Type-checks and builds the static site into `dist` |
| `npm test` | Unit tests |
| `npm run e2e` | Browser tests, on the built site (run `npm run build` first) |

The browser tests play recordings into a fake microphone and check what the real speech model hears. Gemma needs a real GPU, so there its worker is replaced by one that gives prepared answers.

To try prompt changes on Gemma without a GPU, `scripts/try_prompts.py` runs the app's own prompts on the CPU.

To serve Gemma's weights from your own host, set `VITE_MODEL_URL` when building. The host must allow cross-origin requests.

## Publishing

`.github/workflows/pages.yml` tests every push and publishes `main` to GitHub Pages. Turn it on once, under **Settings → Pages → Source → GitHub Actions**.

## How it stays quick

- **Streaming everywhere.** Words appear as you say them, cards as they are written, and the tutor starts speaking its first sentence while Gemma is still writing the second.
- **The two small models load ahead of time**, in the background, once the page has settled.
- **The tutor knows when you have finished.** A short pause is enough once you have said the whole answer or sound finished, and a longer one if not.
- **Gemma thinks while you pause.** In the tutor and in Practise, it starts on its reply at the first short pause, and starts over if you had more to say.
- **Obvious answers skip the model.** If every key word is there, the tutor confirms at once. Only answers that need judgement go to Gemma.
- **Instructions are read once.** Each task's prompt is processed when the model loads, and every request continues a copy of that conversation.
- **The next question is synthesised early**, while you are answering this one.
- **The recogniser knows your vocabulary.** Terms from your own cards bias what it hears.
- **Nothing blocks the page.** Each model has its own worker.

## Finding your way around

```
src/lib    Plain logic with no browser or model in it: cards, scheduling, grading, the tutor's conversation
src/ai     The three models, one worker each, and the prompts
src/app    State: the deck, dictation, the card writer, the tutoring session
src/ui     React components and one stylesheet
```

Three choices worth knowing before changing things:

- Gemma labels each card with a word (`SINGLE`, `LIST`, `CLOZE`, `SKIP`), not with the `>>` notation. A small model mixes up `>>` and `>>>`. `src/lib/suggest.ts` converts the labels and repairs the usual slips.
- Gemma reads letters and can't hear that "he don ism" is hedonism. It also loses count of long lists. `src/lib/sounds.ts` compares sounds, and Gemma gets a note: that the words sound like the answer, or which parts of a list were not heard. The notes are only hints, because "afferent" sounds like "efferent" too.
- The weights are pinned to one commit and checksum, because the prompts are tuned to them.

## Limits

- Gemma needs WebGPU and a few gigabytes of free memory. Chrome or Edge on a recent computer is the safest choice.
- English only, because the voice is.
- Suggested cards can be wrong. That is why they wait for you to keep them.

## Credits

TinyASR (Apache-2.0) with Silero VAD (MIT), Kanti Tiny (Apache-2.0, with the CMU Pronouncing Dictionary), Gemma 4 and LiteRT-LM (Apache-2.0), ts-fsrs (MIT), Figtree (OFL-1.1). The microphone resampler is adapted from the TinyASR demo. Their licences are published with the site, in `licenses/` and `speech/v1/`.
