import React, { useState, useMemo } from "react";
import { Card, OverlayTrigger, Popover, Button } from "react-bootstrap";
import { HiArrowUpRight } from "react-icons/hi2";
import "./News.css";

/** Max visible (translated) units per hover chunk — English popover is derived from this span only. */
const MAX_UNITS_PER_CHUNK = 10;

/** Split on sentence boundaries and light clause breaks so pairs are not one giant block. */
function splitIntoSentences(text) {
  if (text == null || String(text).trim() === "") return [];
  const s = String(text).trim().replace(/\s+/g, " ");
  const pieces = s
    .split(/(?<=[.!?…。])\s+|;\s+|:\s+|：\s+|—\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  return pieces.length ? pieces : [s];
}

/** Pair original and translated text sentence-by-sentence for hover alignment. */
function zipSentencePairs(originalFull, translatedFull) {
  const orig = splitIntoSentences(originalFull);
  const trans = splitIntoSentences(translatedFull);
  const n = Math.max(orig.length, trans.length);
  const pairs = [];
  for (let i = 0; i < n; i++) {
    const o = orig[i] ?? "";
    const t = trans[i] ?? "";
    if (o.trim() || t.trim()) pairs.push({ original: o, translated: t });
  }
  return pairs;
}

function splitWords(s) {
  return String(s)
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

/**
 * Units we hover over: usually words; for one long unbroken string (e.g. CJK), short char runs.
 */
function getTranslatedUnits(translated) {
  const t = String(translated).trim();
  if (!t) return { units: [], joiner: " " };
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length > 1 || t.length <= 28) {
    return { units: words.length ? words : [t], joiner: " " };
  }
  const run = 14;
  const units = [];
  for (let i = 0; i < t.length; i += run) {
    units.push(t.slice(i, i + run));
  }
  return { units, joiner: "" };
}

/**
 * Map [tStart, tEnd) in translated-unit space to a slice of original English words so the
 * popover cannot extend past the meaning covered by the yellow highlight (translated-first).
 */
function originalWordsForTranslatedSpan(oWords, tStart, tEnd, tTotal) {
  if (!oWords.length) return "";
  const oLen = oWords.length;
  if (tTotal <= 0) return oWords.join(" ");
  let i0 = Math.floor((tStart / tTotal) * oLen);
  let i1 = Math.floor((tEnd / tTotal) * oLen);
  if (tStart <= 0) i0 = 0;
  if (tEnd >= tTotal) i1 = oLen;
  if (i1 <= i0) i1 = Math.min(oLen, i0 + 1);
  i0 = Math.max(0, Math.min(i0, oLen - 1));
  i1 = Math.max(i0 + 1, Math.min(i1, oLen));
  return oWords.slice(i0, i1).join(" ").trim();
}

/**
 * Chunk by the visible translation only; English popover is the proportional word slice for
 * that exact span (avoids extra English after the highlighted Spanish).
 */
function subdivideByTranslatedFirst(original, translated, maxUnits = MAX_UNITS_PER_CHUNK) {
  const o = String(original).trim();
  const t = String(translated).trim();
  if (!o && !t) return [];

  const oWords = splitWords(o);
  const TU = getTranslatedUnits(t);
  const tunits = TU.units;
  const tLen = tunits.length;

  if (!tLen) {
    return [{ original: o || "—", translated: t || "—" }];
  }

  if (tLen <= maxUnits) {
    const oChunk = oWords.length
      ? originalWordsForTranslatedSpan(oWords, 0, tLen, tLen)
      : o;
    return [{ original: (oChunk || o || "—").trim() || "—", translated: t || "—" }];
  }

  const out = [];
  for (let tStart = 0; tStart < tLen; tStart += maxUnits) {
    const tEnd = Math.min(tLen, tStart + maxUnits);
    const tChunk = tunits.slice(tStart, tEnd).join(TU.joiner).trim();
    const oChunk = originalWordsForTranslatedSpan(oWords, tStart, tEnd, tLen);
    if (tChunk || oChunk) out.push({ original: oChunk || "—", translated: tChunk || "—" });
  }
  return out.length ? out : [{ original: o || "—", translated: t || "—" }];
}

function refinePopoverPairs(pairs) {
  return pairs.flatMap((p) => subdivideByTranslatedFirst(p.original, p.translated));
}

/**
 * Server translates each English chunk separately (/test/wip with chunkSize), so index i is
 * always the correct pair — no client-side proportion guesswork.
 */
function pairsFromAlignedChunks(originalChunks, translatedChunks) {
  const o = originalChunks || [];
  const t = translatedChunks || [];
  const n = Math.min(o.length, t.length);
  if (n === 0) return null;
  if (o.length !== t.length) {
    console.warn("NewsCard: chunk array length mismatch", o.length, t.length);
  }
  const pairs = [];
  for (let i = 0; i < n; i++) {
    const original = String(o[i] ?? "").trim();
    const translated = String(t[i] ?? "").trim();
    if (original || translated) pairs.push({ original, translated });
  }
  return pairs.length ? pairs : null;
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

const NewsCard = ({ news, selectedLanguage, translationData }) => {
  const [hoveredTitleChunks, setHoveredTitleChunks] = useState({});
  const [hoveredSummaryChunks, setHoveredSummaryChunks] = useState({});

  const titlePairs = useMemo(
    () =>
      pairsWithFallback(
        translationData.originalTitleChunks,
        translationData.translatedTitleChunks
      ),
    [translationData]
  );

  const summaryPairs = useMemo(
    () =>
      pairsWithFallback(
        translationData.originalSummaryChunks,
        translationData.translatedSummaryChunks
      ),
    [translationData]
  );

  const renderSentencePairs = (pairs, hoveredChunks, setHoveredChunks, idPrefix) => {
    return pairs.map((pair, chunkIndex) => {
      const originalChunk = pair.original;
      const translatedChunk = pair.translated;
      const chunkStyle = {
        cursor: "pointer",
        padding: "0 1px",
        backgroundColor: hoveredChunks[chunkIndex] ? "yellow" : "transparent",
        transition: "background-color 0.3s ease",
      };
      return (
        <React.Fragment key={`${idPrefix}-${chunkIndex}`}>
          {chunkIndex > 0 ? " " : null}
          <OverlayTrigger
            placement="top"
            overlay={
              <Popover id={`popover-${idPrefix}-${chunkIndex}`}>
                <Popover.Body
                  style={{ maxWidth: 360, whiteSpace: "normal", wordBreak: "break-word" }}
                >
                  {originalChunk || "—"}
                </Popover.Body>
              </Popover>
            }
          >
            <span
              style={chunkStyle}
              onMouseEnter={() => setHoveredChunks({ [chunkIndex]: true })}
              onMouseLeave={() => setHoveredChunks({})}
            >
              {translatedChunk.replace(/\s+/g, " ")}
            </span>
          </OverlayTrigger>
        </React.Fragment>
      );
    });
  };

  if (!translationData) {
    return null;
  }

  return (
    <Card>
      <Card.Body>
        <div className="news-card-title-row">
          <Card.Title className="news-card-title">
            {renderSentencePairs(
              titlePairs,
              hoveredTitleChunks,
              setHoveredTitleChunks,
              "title"
            )}
          </Card.Title>
          <Button
            as="a"
            href={news.url}
            target="_blank"
            rel="noopener noreferrer"
            variant="outline-secondary"
            size="sm"
            className="news-outline-btn news-card-visit-link"
            aria-label="Visit article"
          >
            visit
            <HiArrowUpRight className="news-card-visit-icon" aria-hidden />
          </Button>
        </div>
        <Card.Text style={{ whiteSpace: "normal" }}>
          {renderSentencePairs(
            summaryPairs,
            hoveredSummaryChunks,
            setHoveredSummaryChunks,
            "summary"
          )}
        </Card.Text>
      </Card.Body>
    </Card>
  );
};

export default NewsCard;
