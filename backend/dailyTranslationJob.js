const crypto = require("crypto");
const { tryInitFirestoreAdmin, admin } = require("./lib/firestoreAdmin");
const { getSupportedLanguages, orderTargetLanguages } = require("./lib/languages");
const { sanitizeTranslationOutput, translateWithRetries } = require("./lib/localTranslate");

const JOB_COLLECTION = "translationJobs";
const JOB_DOC_ID = "current";
const STALE_RUNNING_MS = 2 * 60 * 60 * 1000;
const BATCH_SIZE = 400;

function getLondonISODate(now = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/London",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = {};
  for (const p of fmt.formatToParts(now)) {
    if (p.type !== "literal") parts[p.type] = p.value;
  }
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function sha256(s) {
  return crypto.createHash("sha256").update(String(s), "utf8").digest("hex");
}

function articleSourceHash(title, summary) {
  return sha256(`${String(title)}\0${String(summary)}`);
}

function getArticleSource(data) {
  const title = String(data.title ?? data.translations?.en?.title ?? "").trim();
  const summary = String(data.summary ?? data.translations?.en?.summary ?? "").trim();
  return { title, summary };
}

function articleLangComplete(data, lang) {
  const t = data.translations?.[lang];
  return !!(t && String(t.title || "").trim() && String(t.summary || "").trim());
}

function articleNeedsRetranslate(data, lang) {
  const { title, summary } = getArticleSource(data);
  const h = articleSourceHash(title, summary);
  const meta = data.translations_meta?.[lang];
  if (!title && !summary) return { need: false, h, title, summary };
  if (!articleLangComplete(data, lang)) return { need: true, h, title, summary };
  if (meta && meta.sourceHash && meta.sourceHash !== h) return { need: true, h, title, summary };
  return { need: false, h, title, summary };
}

function wordLangComplete(data, lang) {
  const w = data.translations?.[lang];
  return w != null && String(w).trim() !== "";
}

function wordNeedsRetranslate(data, lang) {
  const word = String(data.word || "").trim();
  if (!word) return { need: false, h: sha256(""), word };
  const h = sha256(word);
  const meta = data.translations_meta?.[lang];
  if (!wordLangComplete(data, lang)) return { need: true, h, word };
  if (meta && meta.sourceHash && meta.sourceHash !== h) return { need: true, h, word };
  return { need: false, h, word };
}

async function commitBatches(db, operations) {
  for (let i = 0; i < operations.length; i += BATCH_SIZE) {
    const slice = operations.slice(i, i + BATCH_SIZE);
    const batch = db.batch();
    for (const op of slice) {
      op(batch);
    }
    await batch.commit();
  }
}

async function patchJobDoc(db, patch) {
  const ref = db.collection(JOB_COLLECTION).doc(JOB_DOC_ID);
  await ref.set(
    {
      ...patch,
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    },
    { merge: true }
  );
}

async function appendJobLog(db, line) {
  const ref = db.collection(JOB_COLLECTION).doc(JOB_DOC_ID);
  const snap = await ref.get();
  const prev = snap.exists ? snap.data().progressLog || [] : [];
  const next = [...prev, { t: new Date().toISOString(), m: String(line).slice(0, 500) }].slice(-80);
  await ref.set({ progressLog: next, updatedAt: admin.firestore.FieldValue.serverTimestamp() }, { merge: true });
}

async function tryAcquireJob(db, dateKey, runId, { takeover = false } = {}) {
  const ref = db.collection(JOB_COLLECTION).doc(JOB_DOC_ID);
  return db.runTransaction(async (t) => {
    const snap = await t.get(ref);
    const now = admin.firestore.Timestamp.now();
    const data = snap.exists ? snap.data() : {};
    const status = data.status;
    const updatedAt = data.updatedAt;
    const staleMs = takeover ? 0 : STALE_RUNNING_MS;
    if (status === "running" && updatedAt && !takeover) {
      const age = now.toMillis() - updatedAt.toMillis();
      if (age >= 0 && age < staleMs && data.runId && data.runId !== runId) {
        return { acquired: false, reason: "another_run_active", prior: data };
      }
    }
    const sameDate = data.dateKey === dateKey;
    let completedLanguages = Array.isArray(data.completedLanguages) ? [...data.completedLanguages] : ["en"];
    if (!sameDate) {
      completedLanguages = ["en"];
    } else if (data.status === "completed") {
      completedLanguages = ["en"];
    }
    if (!completedLanguages.includes("en")) {
      completedLanguages.unshift("en");
    }
    t.set(
      ref,
      {
        status: "running",
        runId,
        dateKey,
        completedLanguages,
        currentLanguage: null,
        phase: "starting",
        startedAt: sameDate && data.startedAt ? data.startedAt : now,
        updatedAt: now,
        lastError: admin.firestore.FieldValue.delete(),
      },
      { merge: true }
    );
    return { acquired: true, prior: data };
  });
}

async function clearStagingForLang(db, _collectionName, docRefs, lang) {
  const field = `translations_staging.${lang}`;
  const ops = docRefs.map((ref) => (batch) =>
    batch.update(ref, { [field]: admin.firestore.FieldValue.delete() })
  );
  await commitBatches(db, ops);
}

async function translateArticleFields(title, summary, lang) {
  const [translatedTitle, translatedSummary] = await Promise.all([
    title
      ? translateWithRetries(title, lang).then((x) => String(x || "").trim())
      : Promise.resolve(""),
    summary
      ? translateWithRetries(summary, lang).then((x) => String(x || "").trim())
      : Promise.resolve(""),
  ]);
  if (title && !translatedTitle) throw new Error("article title translation empty");
  if (summary && !translatedSummary) throw new Error("article summary translation empty");
  return { title: translatedTitle || title, summary: translatedSummary || summary };
}

async function translateWord(word, lang) {
  const raw = await translateWithRetries(word, lang);
  const cleaned = sanitizeTranslationOutput(raw, word);
  if (!cleaned) throw new Error(`word translation empty for "${word}"`);
  return cleaned;
}

async function processOneLanguage(db, lang, dateKey, newsCol, wordsCol, runId) {
  await appendJobLog(db, `Language ${lang}: loading documents`);
  await patchJobDoc(db, { currentLanguage: lang, phase: "loading" });

  const newsSnap = await db.collection(newsCol).get();
  const wordsSnap = await db.collection(wordsCol).get();

  const articles = newsSnap.docs
    .map((d) => ({ ref: d.ref, id: d.id, ...d.data() }))
    .sort((a, b) => Number(String(a.id)) - Number(String(b.id)));

  const words = wordsSnap.docs
    .map((d) => ({ ref: d.ref, id: d.id, ...d.data() }))
    .sort((a, b) => Number(String(a.id)) - Number(String(b.id)));

  const allRefs = [...articles.map((a) => a.ref), ...words.map((w) => w.ref)];

  const metaOnlyOps = [];
  let anyFullWork = false;

  for (const a of articles) {
    const st = articleNeedsRetranslate(a, lang);
    if (st.need) anyFullWork = true;
    else if (articleLangComplete(a, lang) && !a.translations_meta?.[lang]?.sourceHash) {
      metaOnlyOps.push((batch) =>
        batch.update(a.ref, {
          [`translations_meta.${lang}`]: {
            sourceHash: st.h,
            version: (a.translations_meta?.[lang]?.version || 0) + 1,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
        })
      );
    }
  }
  for (const w of words) {
    const st = wordNeedsRetranslate(w, lang);
    if (st.need) anyFullWork = true;
    else if (wordLangComplete(w, lang) && !w.translations_meta?.[lang]?.sourceHash) {
      metaOnlyOps.push((batch) =>
        batch.update(w.ref, {
          [`translations_meta.${lang}`]: {
            sourceHash: st.h,
            version: (w.translations_meta?.[lang]?.version || 0) + 1,
            updatedAt: admin.firestore.FieldValue.serverTimestamp(),
          },
        })
      );
    }
  }

  if (!anyFullWork) {
    await commitBatches(db, metaOnlyOps);
    await appendJobLog(db, `Language ${lang}: already current (meta-only repairs: ${metaOnlyOps.length})`);
    return { ok: true, skipped: true };
  }

  await patchJobDoc(db, { phase: "clear_staging" });
  if (allRefs.length) await clearStagingForLang(db, newsCol, allRefs, lang);

  const stagingPayloads = new Map();

  await patchJobDoc(db, { phase: "translating_articles" });
  for (const a of articles) {
    const st = articleNeedsRetranslate(a, lang);
    if (!st.need) continue;
    const { title, summary } = getArticleSource(a);
    const pair = await translateArticleFields(title, summary, lang);
    stagingPayloads.set(a.ref.path, {
      ref: a.ref,
      kind: "article",
      staging: pair,
      sourceHash: st.h,
      en: { title, summary },
    });
  }

  await patchJobDoc(db, { phase: "translating_words" });
  for (const w of words) {
    const st = wordNeedsRetranslate(w, lang);
    if (!st.need) continue;
    const word = st.word;
    if (!word) continue;
    const tw = await translateWord(word, lang);
    stagingPayloads.set(w.ref.path, {
      ref: w.ref,
      kind: "word",
      staging: tw,
      sourceHash: st.h,
    });
  }

  const expectedArticleCount = articles.filter((a) => articleNeedsRetranslate(a, lang).need).length;
  const expectedWordCount = words.filter((w) => wordNeedsRetranslate(w, lang).need).length;
  if (stagingPayloads.size !== expectedArticleCount + expectedWordCount) {
    throw new Error(
      `staging count mismatch: ${stagingPayloads.size} vs expected ${expectedArticleCount + expectedWordCount}`
    );
  }

  await patchJobDoc(db, { phase: "staging_write" });
  const stagingOps = [...stagingPayloads.values()].map((entry) => (batch) => {
    batch.update(entry.ref, {
      [`translations_staging.${lang}`]: entry.staging,
    });
  });
  await commitBatches(db, stagingOps);
  await commitBatches(db, metaOnlyOps);

  await patchJobDoc(db, { phase: "promoting" });
  const promoteOps = [...stagingPayloads.values()].map((entry) => (batch) => {
    if (entry.kind === "article") {
      batch.update(entry.ref, {
        [`translations.${lang}`]: entry.staging,
        [`translations.en`]: entry.en,
        [`translations_staging.${lang}`]: admin.firestore.FieldValue.delete(),
        [`translations_meta.${lang}.sourceHash`]: entry.sourceHash,
        [`translations_meta.${lang}.version`]: admin.firestore.FieldValue.increment(1),
        [`translations_meta.${lang}.updatedAt`]: admin.firestore.FieldValue.serverTimestamp(),
      });
    } else {
      batch.update(entry.ref, {
        [`translations.${lang}`]: entry.staging,
        [`translations_staging.${lang}`]: admin.firestore.FieldValue.delete(),
        [`translations_meta.${lang}.sourceHash`]: entry.sourceHash,
        [`translations_meta.${lang}.version`]: admin.firestore.FieldValue.increment(1),
        [`translations_meta.${lang}.updatedAt`]: admin.firestore.FieldValue.serverTimestamp(),
      });
    }
  });

  await commitBatches(db, promoteOps);

  await appendJobLog(db, `Language ${lang}: promoted (${stagingPayloads.size} docs)`);
  return { ok: true, promoted: stagingPayloads.size };
}

/**
 * Daily pre-translation: one language at a time, staging then atomic promote per document.
 * @param {{ dateKey?: string, takeover?: boolean }} options
 */
async function runDailyTranslationJob(options = {}) {
  const db = tryInitFirestoreAdmin();
  if (!db) {
    console.warn("[dailyTranslationJob] Firestore Admin not configured; skip.");
    return { ok: false, reason: "no_firestore" };
  }

  const dateKey = options.dateKey || getLondonISODate();
  const newsCol = `news_${dateKey}`;
  const wordsCol = `gameWords_${dateKey}`;
  const runId = crypto.randomUUID();

  try {
    const acquired = await tryAcquireJob(db, dateKey, runId, {
      takeover: Boolean(options.takeover),
    });
    if (!acquired.acquired) {
      return { ok: false, reason: acquired.reason };
    }

    const supported = await getSupportedLanguages();
    const targets = orderTargetLanguages(supported);

    await patchJobDoc(db, {
      currentLanguage: null,
      phase: "languages",
    });
    await appendJobLog(db, `Run ${runId} for ${dateKey}: ${targets.length} target languages`);

    const jobSnap = await db.collection(JOB_COLLECTION).doc(JOB_DOC_ID).get();
    const completedSet = new Set(jobSnap.data()?.completedLanguages || ["en"]);

    for (const lang of targets) {
      if (completedSet.has(lang)) {
        await appendJobLog(db, `Skip ${lang} (already completed for ${dateKey})`);
        continue;
      }
      try {
        await processOneLanguage(db, lang, dateKey, newsCol, wordsCol, runId);
        await db.runTransaction(async (t) => {
          const ref = db.collection(JOB_COLLECTION).doc(JOB_DOC_ID);
          const snap = await t.get(ref);
          const completed = new Set(snap.data()?.completedLanguages || []);
          completed.add(lang);
          completedSet.add(lang);
          t.set(
            ref,
            {
              completedLanguages: [...completed],
              currentLanguage: lang,
              phase: "language_done",
              updatedAt: admin.firestore.FieldValue.serverTimestamp(),
            },
            { merge: true }
          );
        });
      } catch (e) {
        console.error(`[dailyTranslationJob] Language ${lang} failed:`, e);
        await appendJobLog(db, `ERROR lang=${lang}: ${e.message}`);
        await patchJobDoc(db, {
          status: "failed",
          phase: "failed",
          lastError: `${lang}: ${e.message}`,
          currentLanguage: lang,
        });
        return { ok: false, reason: "language_failed", lang, error: e.message };
      }
    }

    await patchJobDoc(db, {
      status: "completed",
      phase: "done",
      currentLanguage: null,
      finishedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
    await appendJobLog(db, "Job completed successfully");
    return { ok: true, dateKey, runId };
  } catch (e) {
    console.error("[dailyTranslationJob] Fatal:", e);
    await patchJobDoc(db, {
      status: "failed",
      phase: "fatal",
      lastError: e.message,
    }).catch(() => {});
    return { ok: false, reason: "fatal", error: e.message };
  }
}

module.exports = {
  runDailyTranslationJob,
  getLondonISODate,
};
