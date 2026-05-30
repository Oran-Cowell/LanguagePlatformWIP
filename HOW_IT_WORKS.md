# The Daily Lingo — How It Works

A daily news + puzzles language-learning web app. The user picks a study language,
and the app shows the day's top English headlines side-by-side with translations,
plus five word-games (Wordle, Hangman, Word Search, Crossword, Guess) built from
vocabulary pulled out of those same headlines.

---

## 1. High-level architecture

```
┌────────────────────────────┐         ┌────────────────────────────┐
│  Frontend (React, CRA)     │         │  Backend (Node + Express)  │
│  frontend/src              │ ───►    │  backend/server.js         │
│   • News tab               │  HTTP   │   • /languages             │
│   • Games tab              │ ◄───    │   • /batch-translate       │
│   • Language picker        │         │   • /test/wip              │
│                            │         │   • /wordle  /crossword    │
│                            │         │   • /gamewords             │
└────────────┬───────────────┘         └────────────┬───────────────┘
             │                                      │
             │ Firestore (read/write today's        │ spawn python3
             │ cached articles + game words)        │ argostranslate
             ▼                                      ▼
       Firebase Firestore                Local Argos Translate models
                                         (offline EN → XX)
       NewsAPI (top-headlines)
       (only when nothing is cached for today)
```

- **Frontend**: Create-React-App at `frontend/`. The whole UI is one route
  (`/` → `News` component) defined in
  ```5:15:frontend/src/App.js
  function App() {
    return (
      <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/" element={<News />} />
          </Routes>
      </Router>
    );
  }
  ```
- **Backend**: `backend/server.js`, an Express server on port `3002`. It:
  - Lists supported languages by fetching `LIBRETRANSLATE_URL/languages`
    (falls back to a hard-coded list).
  - Translates text by spawning `python3` running an inline Argos Translate
    script. Each call goes through a bounded concurrency queue
    (`TRANSLATION_CONCURRENCY`, default 4) plus an in-process LRU-ish cache
    (`translateResultCache`, capped at 4000).
- **Firestore** (Firebase JS SDK, configured in
  `frontend/src/components/Firebase/Firebase.js`): the single source of
  truth for "today's content", so reloads and language-switching are free.
- **NewsAPI**: only used as a cold-start source. Once a day's articles are
  written to Firestore, the app reads from Firestore.

---

## 2. Daily content model in Firestore

Two collections are created per day, named by date:

- `news_YYYY-MM-DD` — one document per article (id is the index `"0"…"9"`).
- `gameWords_YYYY-MM-DD` — exactly 22 documents (id is the index `"0"…"21"`)
  holding the English game-words plus their translations.

The collection names are derived at runtime:

```59:67:frontend/src/components/The daily lingo/News.js
function getTodayGameWordsCollectionName() {
  const today = new Date();
  return `gameWords_${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}

function getTodayCollectionName() {
  const today = new Date();
  return `news_${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
}
```

### Article document shape

```js
{
  id: "0",
  subject: "BBC News",            // article.source.name
  title:   "...",                 // original English
  summary: "...",                 // description || content
  url:     "...",
  translations: {
    en: { summary, title },
    es: { summary, title },       // filled lazily, only for languages used
    fr: { summary, title },
    ...
  }
}
```

### Game-word document shape

```js
{
  word: "headline",                       // English
  translations: { en: "headline",
                  es: "titular",
                  fr: "titre",
                  ... }                  // filled lazily per language
}
```

---

## 3. Boot sequence (what happens when the user opens the app)

All orchestrated by `News.js`:

1. **Language selection**.
   - `selectedLanguage` is initialised from `localStorage.selectedLanguage`.
   - If nothing is stored, a modal opens that the user *cannot* dismiss
     until they pick a language (`backdrop="static"`, `keyboard={false}`).
   - `availableLanguages` is fetched from `GET /languages` (which proxies
     LibreTranslate's `en.targets` list). On failure it falls back to a
     hard-coded `LANGUAGES_CLIENT_FALLBACK`.
   - A small `migrateLanguageCode` helper maps old codes onto current ones
     (e.g. `zh` → `zh-Hans`, `no` → `nb`).

2. **Fetch today's content in parallel** in
   `News.js` `useEffect([selectedLanguage])`:
   ```198:209:frontend/src/components/The daily lingo/News.js
        const [newsCollection, gameWordsCollection] = await Promise.all([
          getDocs(collection(db, collectionName)),
          getDocs(collection(db, gameWordsCollectionName))
        ]);

        let news = newsCollection.docs.map(docSnap => ({ id: docSnap.id, ...docSnap.data() }));
        news = news.slice(0, 10);
        let gameWordsArr = gameWordsCollection.docs
          .map(docSnap => ({ id: docSnap.id, ...docSnap.data() }))
          .sort((a, b) => Number(String(a.id)) - Number(String(b.id)));
   ```

3. **Cold start** (no Firestore docs for today):
   - Hits `https://newsapi.org/v2/top-headlines?country=us&apiKey=…`.
   - Slices to the first 10 articles.
   - Collects unique `title` + `summary` strings, sends them all in one
     POST to `/batch-translate`, then writes each article doc to Firestore
     with `translations.en` and (if non-English) the user's language.

4. **Warm start** (Firestore already has today's articles):
   - Finds which articles are missing `translations[selectedLanguage]` and
     batch-translates only those, then `updateDoc`s them in place. This is
     how the second-and-onwards languages get filled in incrementally over
     the day.

5. **Game-words**: see §5.

6. While all of the above runs, a `LoadingScreen` is shown. The screen is
   kept up until both:
   - `News.js` finishes (`isLoading=false`), **and**
   - `TabsContainer` reports `onTranslationsReady` after it has aligned
     translation chunks for every article (§4).

---

## 4. News tab — chunk-aligned hover translations

The News tab shows each article as a `NewsCard`. When a user hovers a
fragment of the translated title or summary, the original English for
exactly that span is shown in a popover. The pairing is done with help
from the backend so the alignment is reliable.

### 4a. Backend `/test/wip`

```431:478:backend/server.js
app.post("/test/wip", async (req, res) => {
  const { summary, titles, language, chunkSize = 0 } = req.body;
  ...
  const chunkedSummaries = summary.map((text) => chunkSentence(text, chunkSize));
  const chunkedTitles    = titles .map((text) => chunkSentence(text, chunkSize));
  ...
  // Translate every English chunk independently so index i ↔ index i
  res.json({
    originalSummaryChunks,
    translatedSummaryChunks,
    originalTitleChunks,
    translatedTitleChunks,
    fullTranslatedSummary,
    fullTranslatedTitle,
  });
});
```

- `chunkSentence(text, size)` splits the English text into runs of `size`
  words (default `WIP_CHUNK_WORDS = 7`, set in `TabContainer.js`).
- Each chunk is translated separately, so the i-th English chunk and the
  i-th translated chunk are guaranteed to be aligned semantically.
- All chunk translations run through the same translation queue / cache.

### 4b. `TabContainer.js`

For every article in `newsSummaries` it calls `/test/wip` once with that
article's title + summary and `chunkSize: 7`, then stores
`translationData = { originalSummaryChunks, translatedSummaryChunks,
originalTitleChunks, translatedTitleChunks }` on the article. Only when
all articles have finished does it call `onTranslationsReady`, which
lets the parent dismiss the global loading screen.

If the language is English, it skips the network call entirely and
returns a single trivial chunk pair.

### 4c. `NewsCard.js` — rendering and hover

`NewsCard.pairsWithFallback` is the heart of the alignment:

```118:144:frontend/src/components/The daily lingo/NewsCard.js
function pairsFromAlignedChunks(originalChunks, translatedChunks) {
  ...
  for (let i = 0; i < n; i++) {
    const original   = String(o[i] ?? "").trim();
    const translated = String(t[i] ?? "").trim();
    if (original || translated) pairs.push({ original, translated });
  }
  ...
}

function pairsWithFallback(originalChunks, translatedChunks) {
  const aligned = pairsFromAlignedChunks(originalChunks, translatedChunks);
  if (aligned) return aligned;
  return refinePopoverPairs(
    zipSentencePairs(
      (originalChunks || []).join(" ").trim(),
      (translatedChunks || []).join(" ").trim()
    )
  );
}
```

- **Happy path**: use the chunks the server already aligned for us.
- **Fallback** (if the arrays are missing / unequal):
  1. `splitIntoSentences` splits both joined strings on sentence and
     clause boundaries (`. ! ? … 。 ; : ：`, `—`).
  2. `zipSentencePairs` pairs them index-for-index.
  3. `subdivideByTranslatedFirst` then breaks any pair whose translation
     is longer than `MAX_UNITS_PER_CHUNK = 10` units (words, or 14-char
     runs for unspaced scripts like CJK) into smaller pairs. The English
     side is sliced proportionally to the translated span so the popover
     never shows English beyond what's visually highlighted.

Each pair becomes an `OverlayTrigger`/`Popover`:
- The visible text is the translated chunk.
- Hovering highlights the chunk yellow and shows the original English in
  the popover.

---

## 5. Game-word selection logic

The Games tab runs five mini-games, all built from the same 22-word
list per day:

| Slot indices | Game        | Word constraints (English)                |
| ------------:| ----------- | ----------------------------------------- |
| `[0]`        | Wordle      | exactly 5 letters, ASCII lowercase        |
| `[1]`        | Hangman     | 6–10 letters, otherwise ≥ 5 letters       |
| `[2..11]`    | Word Search | 10 words, length 4–8                      |
| `[12..21]`   | Crossword   | 10 words, length 4–10                     |

The "Guess" (Conversation) game reuses the same 22 words with their
translations.

### 5a. Validating English candidates

`gameTextSanitize.js` defines what is a usable English word:

```41:52:frontend/src/components/The daily lingo/gameTextSanitize.js
export function isValidEnglishGameWord(word) {
  if (!word || typeof word !== "string") return false;
  if (word.length < 4 || word.length > 20) return false;
  if (!/^[a-zA-Z]+$/.test(word)) return false;
  if (
    word[0] === word[0].toUpperCase() &&
    word.slice(1) === word.slice(1).toLowerCase()
  )
    return false;          // skip proper nouns / Sentence-case openers
  if (word === word.toUpperCase()) return false;    // skip ALL-CAPS acronyms
  return true;
}
```

`normalizeEnglishArticleToken` then trims leading/trailing non-letters
(e.g. punctuation, `♪`) before that check, and `extractVocabularyFromNewsSummaries`
glues it all together for the 10 article summaries:

```156:165:frontend/src/components/The daily lingo/gameTextSanitize.js
export function extractVocabularyFromNewsSummaries(newsSummaries) {
  if (!newsSummaries || newsSummaries.length === 0) return [];
  const allWords = newsSummaries
    .map((item) => (item && item.summary) || "")
    .join(" ")
    .split(/\s+/)
    .map((w) => normalizeEnglishArticleToken(w))
    .filter((word) => word.length > 3 && isValidEnglishGameWord(word));
  return [...new Set(allWords)];
}
```

### 5b. Fallback pools

If the day's articles don't have enough valid words, the code falls back
to bundled pools (so the games are always playable):

- `WORDLE_FALLBACK` — 5-letter words for Wordle.
- `GENERIC_FALLBACK` — short, common nouns for Word Search / Crossword
  filling.
- `EXTRA_EN_GAME_WORDS` — ~400 6+ letter words for any slot.
- `ALL_FALLBACK_WORDS` is the de-duped union, filtered by
  `isValidEnglishGameWord`.

### 5c. Picking the 22 slots

`selectGameWordsFromVocabulary(uniqueWords, excludeLowercase)`
(in `gameTextSanitize.js`) walks the slots in order, each time:

1. Filtering the article-derived ASCII pool by the slot's length rule.
2. Falling back to `WORDLE_FALLBACK` / `GENERIC_FALLBACK` / `ALL_FALLBACK_WORDS`
   if the article pool is empty.
3. Excluding words already used today (`excludeLowercase`) and words
   already chosen in this same run (`used` set), so the 22 slots are
   distinct.

Each pick uses `pickGameWord` which simply shuffles the candidate pool
and returns the first allowed word.

### 5d. Writing the day's 22 words to Firestore

In `News.js` (`useEffect([selectedLanguage])`):

```340:361:frontend/src/components/The daily lingo/News.js
let needToSelectWords = gameWordsArr.length < 22;
let selectedWords = [];

if (needToSelectWords) {
  const uniqueWords = extractVocabularyFromNewsSummaries(news);
  if (uniqueWords.length > 0) {
    selectedWords = selectGameWordsFromVocabulary(uniqueWords);
  } else {
    selectedWords = selectGameWordsFromVocabulary(GENERIC_FALLBACK);
  }

  await Promise.all(selectedWords.map(async (word, idx) => {
    await setDoc(doc(db, gameWordsCollectionName, String(idx)), {
      word,
      translations: { en: word }
    });
  }));
  gameWordsArr = selectedWords.map((word, idx) => ({ id: String(idx), word, translations: { en: word } }));
}
```

So the 22 game-words for today are computed *once* (the first time any
user loads the app that day) and then read straight from Firestore for
everyone else.

### 5e. Lazy translation of game-words

After the 22 English words exist, `News.js` translates the ones that
don't yet have an entry for the current user's language, in a single
batch:

```363:403:frontend/src/components/The daily lingo/News.js
if (selectedLanguage && selectedLanguage !== 'en') {
  const wordsToTranslate = gameWordsArr.filter(gw => !gw.translations[selectedLanguage]).map(gw => gw.word);

  if (wordsToTranslate.length > 0) {
    const response = await axios.post(`${BACKEND_BASE}/gamewords`, {
      words: wordsToTranslate,
      language: selectedLanguage
    });
    const translations = response.data.translations || {};
    ...
    await Promise.all(gameWordsArr.map(async (gw) => {
      if (gw.translations[selectedLanguage]) return;
      const t = pickTranslation(gw.word);
      if (t != null && t !== "") {
        const updatedTranslations = { ...gw.translations, [selectedLanguage]: t };
        await updateDoc(doc(db, gameWordsCollectionName, gw.id), { translations: updatedTranslations });
        gw.translations = updatedTranslations;
      }
    }));
  }
}
```

Each English word is therefore translated at most once per (language ×
day) globally, because the result is persisted back into the same
Firestore document.

`/gamewords` (backend) is just a parallelised loop over the queued
`translateWithLocalLibreTranslate` plus `sanitizeTranslationOutput`
(strip emoji / dingbats, fall back to the original word if nothing
usable is left).

---

## 6. Games — runtime behaviour

`Games.js` receives the 22-word list and is responsible for:

- Sanitising what Firestore actually stored (in case e.g. a `♪` slipped
  in earlier in the day) by re-running it through
  `sanitizeStoredGameWordsForGames` → `selectGameWordsFromVocabulary`.
- Distributing the 22 words into the per-game slices:
  ```299:303:frontend/src/components/The daily lingo/Games/Games.js
    const wordleWord     = currentPuzzleWords[0];
    const hangmanWord    = currentPuzzleWords[1];
    const wordSearchWords = currentPuzzleWords.slice(2, 12);
    const crosswordWords  = currentPuzzleWords.slice(12, 22);
  ```
- Tracking a `usedWordsHistoryRef` of every word that has ever been on
  screen today, so the per-game "Play again" buttons can serve fresh
  words.
- Implementing `refreshWordle` / `refreshHangman` / `refreshWordSearch`
  / `refreshCrossword` / `refreshGuess`. Each builds a fresh vocabulary
  (article tokens + all fallback pools), calls one of the
  `pickReplacement…` helpers in `gameTextSanitize.js`, writes the result
  into `puzzleSlots` (or `guessRowsOverride` for Guess) and bumps a
  per-game `nonce` so the child remounts with a brand new game.
- Bumping the nonce also re-keys the React component, so the game
  resets cleanly even if the new word happens to equal the old word.

### 6a. Wordle (`Wordle.js`)

- Target word is the English string from slot 0, uppercased.
- On mount, `POST /wordle { word, language }`. The server returns
  - `translatedWord` (the English target translated by Argos), and
  - `translatedHints` — a curated list of 10 short strings per language
    (`buildWordleHints` has hand-written templates for `es`, `fr`, `de`,
    plus an English default).
- Each incorrect guess unlocks one more hint from that list; the
  English answer is never revealed automatically until the game ends.

### 6b. Hangman (`Hangman.js`)

- Reuses the `/wordle` endpoint to get the single translated word; the
  list of multi-step hints is ignored here.
- The clue shown beside the gallows is that translation — the user
  guesses the *English* letters that match it. Standard 6-attempts
  hangman drawing.

### 6c. Word Search (`WordSearch.js`)

- Calls `/wordle` per word to get the translated label for each entry.
- Builds the search grid client-side in `buildWordSearchGrid`:
  - Grid size = `max(10, longest_word + 5)`.
  - Each word tries up to 100 random `(row, col, direction)` placements
    (horizontal or vertical only — no diagonals, no overlaps with a
    different letter).
  - Empty cells are filled with random uppercase letters.
- The sidebar lists clues in the study language, each with a lightbulb
  button that "reveals" that word on the grid without counting it as a
  found word (it's tinted red, the score line shows
  `n found on your own · n revealed with a hint`).

### 6d. Crossword (`Crossword.js`)

- Same per-word translation requests as Word Search.
- Builds a 15×15 grid in `buildCrossword`:
  1. The first word is placed horizontally in the middle.
  2. Every subsequent word is attempted on every shared letter of every
     already-placed word, perpendicular to it (vertical onto horizontal
     and vice versa).
  3. `canPlace` rejects placements that touch other words except at
     intentional crossings, and rejects placements where the cell
     immediately before or after the word is already filled.
  4. If no crossing fits, 100 random placement attempts are tried as a
     fallback.
- `userGrid` mirrors the solution grid with `null` for black squares
  and `""` for blank fillable squares.
- Per-cell coloring: green if the typed letter matches, red if it
  doesn't; a one-shot CSS flash plays on the input when a clue is fully
  completed. Lightbulb reveal works like Word Search — it fills the
  cells with the answer and tints them red.

### 6e. Guess (`ConversationGame.js`)

- Uses the same 22 words but in their translated form.
- Filters out words where `translations.en === translations[lang]` and
  invalid English tokens, then builds up to 10 multiple-choice
  questions of the form:

  > "What is the correct translation for `<English word>`?"

  with three random distractors from the other valid game-words.
- After 10 questions it shows a "Play again" button which calls
  `refreshGuess`, which uses
  `selectGameWordsFromVocabulary(buildGameVocabulary(news), used)` to
  pick a *new* 22-word batch, runs them all through `/gamewords`, and
  swaps them in via `setGuessRowsOverride`. Other games are unaffected.

---

## 7. Translation pipeline (summary)

There are three classes of translation requests, all routed through the
same backend queue + cache:

| Endpoint            | What it translates                                      | Caller                                            |
| ------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| `/batch-translate`  | Article `title` and `summary`, in one round-trip        | `News.js` cold-start and warm-start backfill      |
| `/test/wip`         | Article title + summary chunked into 7-word pieces      | `TabContainer.js` for hover alignment             |
| `/gamewords`        | Game-word list, one Argos call per word                 | `News.js` daily fill + `Games.js` "Play again"    |
| `/wordle`           | Single word + curated hint set                          | Wordle, Hangman, Word Search, Crossword           |
| `/crossword`        | Single word (alternate endpoint)                        | Unused by the current frontend, kept for parity   |

Server-side:
- All endpoints call `queueRequest(translateWithLocalLibreTranslate)`.
- `translateWithLocalLibreTranslate` is `translateResultCache`-wrapped
  (`<lang>::<text>` key, 4000-entry cap, full-clear when cap hit).
- `normalizeLangCodeForArgos` maps public codes onto Argos package
  codes (`zh-Hans → zh`, `pt-BR → pt`, …).
- The Python subprocess loads installed Argos languages and translates
  English → target. If the target language isn't installed it returns
  `{"error": "Language X not supported"}` to Node, which the endpoint
  surfaces as a 500.

Client-side:
- `News.js` keeps its own `translationCache: Map<"text_lang", string>`
  so re-translating the same article summary within a session is free
  even if it isn't yet persisted in Firestore.
- `429` from `/batch-translate` flips the global `rateLimited` flag,
  which hides the news content and shows a warning instead of retrying
  in a tight loop.

---

## 8. Why content "is the same all day"

Because both `news_YYYY-MM-DD` and `gameWords_YYYY-MM-DD` are keyed by
date, every visitor on a given day sees the same 10 articles and the
same 22 base words — only translations are filled in lazily per
language. The first visitor of the day pays the NewsAPI + Argos cost;
everyone else (and every reload) just reads Firestore. At midnight UTC
in the user's local clock, both collection names change, and the cycle
begins again.
