import React, { useState, useEffect, useRef, Suspense } from "react";
import { Tabs, Tab, Spinner } from "react-bootstrap";
import NewsCard from "./NewsCard";
import "./News.css";
import axios from "axios";

/** Must match server: translate each English chunk separately so original/translated indices stay aligned. */
const WIP_CHUNK_WORDS = 7;

async function fetchTranslationDataForNewsCard(news, selectedLanguage) {
  if (!selectedLanguage || selectedLanguage === "en") {
    const en = (news.translations && news.translations.en) || {};
    const summary = en.summary ?? news.summary ?? "";
    const title = en.title ?? news.title ?? "";
    return {
      originalSummaryChunks: [summary],
      translatedSummaryChunks: [summary],
      originalTitleChunks: [title],
      translatedTitleChunks: [title],
    };
  }

  const en = (news.translations && news.translations.en) || {};
  const summary = String(en.summary ?? news.summary ?? "").trim();
  const title = String(en.title ?? news.title ?? "").trim();

  try {
    const { data } = await axios.post("http://localhost:3002/test/wip", {
      titles: [title],
      summary: [summary],
      language: selectedLanguage,
      chunkSize: WIP_CHUNK_WORDS,
    });
    return data;
  } catch (error) {
    console.error("Translation / chunk alignment failed for news:", news.id, error);
    return {
      originalSummaryChunks: [summary],
      translatedSummaryChunks: [summary],
      originalTitleChunks: [title],
      translatedTitleChunks: [title],
    };
  }
}

// Lazy load components for better performance
const Games = React.lazy(() => import("./Games/Games"));
const StoryPlayer = React.lazy(() => import("./Convo/StoryPlayer"));

/** Set true to show the StoryPlayer tab again. */
const SHOW_CONVERSATION_TAB = false;

// Loading fallback for lazy components
const LazyLoadingFallback = () => (
  <div style={{ display: 'flex', justifyContent: 'center', padding: '20px' }}>
    <Spinner animation="border" role="status" />
  </div>
);

const TabsContainer = ({ newsSummaries, selectedLanguage, gameWords, onTranslationsReady }) => {
  const [loading, setLoading] = useState(true); // Track overall loading state
  const [translatedNews, setTranslatedNews] = useState([]);
  const [subjects, setSubjects] = useState([]);
  /** Avoid effect re-runs when parent passes a new callback each render (would hide spinner then refetch with loading=true → blank gap). */
  const onTranslationsReadyRef = useRef(onTranslationsReady);
  onTranslationsReadyRef.current = onTranslationsReady;
  const newsRef = useRef(null);
  const gamesRef = useRef(null);
  const gamesTabsScrollRef = useRef(null);
  const [activeTab, setActiveTab] = useState('news');

  useEffect(() => {
    setSubjects(newsSummaries ? [...new Set(newsSummaries.map((news) => news.subject))] : []);
  }, [newsSummaries]);

  useEffect(() => {
    let cancelled = false;
    async function fetchAllTranslations() {
      setLoading(true);
      try {
        const results = await Promise.all(
          newsSummaries.map(async (news) => {
            const translationData = await fetchTranslationDataForNewsCard(news, selectedLanguage);
            return { ...news, translationData };
          })
        );

        if (!cancelled) {
          setTranslatedNews(results);
          setLoading(false);
          onTranslationsReadyRef.current?.();
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Translation error:', err);
          setTranslatedNews([]);
          setLoading(false);
          onTranslationsReadyRef.current?.();
        }
      }
    }
    
    if (newsSummaries && newsSummaries.length > 0 && selectedLanguage) {
      fetchAllTranslations();
    } else {
      setTranslatedNews([]);
      setLoading(false);
      onTranslationsReadyRef.current?.();
    }
    
    return () => {
      cancelled = true;
    };
  }, [newsSummaries, selectedLanguage]);

  const handleTabSelect = (key) => {
    setActiveTab(key);
    setTimeout(() => {
      if (key === 'news' && newsRef.current) newsRef.current.scrollIntoView({ behavior: 'smooth' });
      if (key === 'games' && gamesTabsScrollRef.current) gamesTabsScrollRef.current.scrollIntoView({ behavior: 'smooth' });
    }, 100); // slight delay to ensure content is rendered
  };

  if (loading) {
    return null; // Let the parent LoadingScreen handle all loading
  }

  return (
    <>
      <style>
        {`
          /* General Tab Styling */
          #news-tabs {
            display: flex;
            flex-direction: row;
            justify-content: space-between;
          }
          .nav-tabs {
            width: 100%;
            border-bottom: 2px solid transparent;
          }
          .nav-item {
            margin-right: 20px;
          }
          .nav-link {
            font-weight: bold;
            color: black;
            padding: 10px 20px;
            text-align: center;
            border: none;
            outline: none;
            background: none;
            transition: background 0.3s ease, color 0.3s ease;
            width: 100%;
            display: flex;
            justify-content: center;
            border-radius: 0;
          }
          .nav-link:hover {
            background-color: #f0f0f0;
            color: black !important;
            border-radius: 0
          }
          .nav-tabs .nav-link.active {
            color: red !important;
            border-bottom: 4px solid red !important;
            border-left: 1px solid white !important;
            border-right: 1px solid white !important;
            border-top: 1px solid white !important;
            border-radius: 0
          }
          .nav-link:focus {
            box-shadow: none;
          }
        `}
      </style>
      <Tabs defaultActiveKey="news" id="news-tabs" className="mb-3" activeKey={activeTab} onSelect={handleTabSelect}>
        <Tab eventKey="news" title="News">
          <div ref={newsRef} style={{ borderTop: '1px solid lightGrey'}}><br/></div>
          <div className="news-articles-list">
            {translatedNews.map((news, index) => (
              <NewsCard
                key={index}
                news={news}
                selectedLanguage={selectedLanguage}
                translationData={news.translationData}
              />
            ))}
          </div>
          </Tab>
        <Tab eventKey="games" title="Games">
          <div ref={gamesRef} style={{ borderTop: '1px solid lightGrey'}}><br/></div>
          <Suspense fallback={<LazyLoadingFallback />}>
            <Games newsSummaries={newsSummaries} selectedLanguage={selectedLanguage} gameWords={gameWords} scrollTargetRef={gamesTabsScrollRef} />
          </Suspense>
        </Tab>
        {SHOW_CONVERSATION_TAB && (
          <Tab eventKey="conversation" title="Conversation">
            <div style={{ borderTop: '1px solid lightGrey'}}><br/></div>
            <Suspense fallback={<LazyLoadingFallback />}>
              <StoryPlayer />
            </Suspense>
          </Tab>
        )}
      </Tabs>
    </>
  );
};

export default TabsContainer;
