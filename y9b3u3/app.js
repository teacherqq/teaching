// Epic!-Style Interactive Chinese Comic Reader Controller
// Features:
// 1. Instant Traditional (繁體) / Simplified (簡體) switching (images, UI, script, vocab, TTS voice)
// 2. Synchronized Read-to-Me with bubble spotlight on comic + word-by-word karaoke highlight
// 3. Automatic live Vocabulary (生詞) highlighting in caption bar, vocab deck, AND floating comic toast
// 4. Hybrid TTS + character-timing sync engine (works reliably even when browser lacks Chinese onboundary events)

(function () {
  const state = {
    view: 'library', // 'library' | 'reader'
    bookIndex: 0,
    lang: 'tc', // 'tc' | 'sc'
    pageIndex: 0,
    segmentIndex: 0,
    isPlaying: false,
    isPaused: false,
    showPinyin: true,
    autoTurn: true,
    rate: 0.95,
    zoomPct: 100, // 100% = full viewport width (largest readable size with ZERO horizontal clipping!)
    fitPage: false,
    classroomMode: false,
    // ElevenLabs TTS configuration (persisted in localStorage)
    ttsEngine: localStorage.getItem('epic_tts_engine') || 'browser', // 'browser' | 'elevenlabs'
    elApiKey: localStorage.getItem('epic_el_api_key') || '',
    elVoiceId: localStorage.getItem('epic_el_voice_id') || 'nPczCjzI2devNBz1zQrb', // Brian (warm male narrator)
    elModelId: localStorage.getItem('epic_el_model_id') || 'eleven_v4',
    elVoices: JSON.parse(localStorage.getItem('epic_el_voices') || '[]'),
    elAudioCache: new Map(), // key: `${voiceId}|${modelId}|${text}` -> { audioUrl, alignment }
    currentAudio: null,
    audioRafId: null,
    // Student read-aloud practice & feedback state
    totalStars: Number(localStorage.getItem('epic_student_stars') || '0'),
    isRecording: false,
    recognition: null,
    mediaRecorder: null,
    recordedChunks: [],
    studentAudioUrl: null,
    finalTranscript: '',
    interimTranscript: '',
    savedVocabIds: new Set(JSON.parse(localStorage.getItem('epic_comic_saved_vocab') || '[]')),
    activeVocabId: null,
    dictVocab: null,
    voices: [],
    // Sync engine internals
    syncTimer: null,
    spotlightHideTimer: null,
    currentCharIndex: -1,
    boundarySupported: false,
    playSessionId: 0,
  };

  // DOM References
  const el = {
    btnBackLibrary: document.getElementById('btn-back-library'),
    labelBackLibrary: document.getElementById('label-back-library'),
    brandLogoHome: document.getElementById('brand-logo-home'),
    readerOnlyControls: document.getElementById('reader-only-controls'),
    libraryView: document.getElementById('library-view'),
    readerStage: document.getElementById('reader-stage'),
    playerDock: document.getElementById('player-dock'),
    bookshelfGrid: document.getElementById('bookshelf-grid'),
    libKicker: document.getElementById('lib-kicker'),
    libHeading: document.getElementById('lib-heading'),
    libSubtitle: document.getElementById('lib-subtitle'),
    statBooks: document.getElementById('stat-books'),
    labelStatBooks: document.getElementById('label-stat-books'),
    statPages: document.getElementById('stat-pages'),
    labelStatPages: document.getElementById('label-stat-pages'),
    libStarCount: document.getElementById('lib-star-count'),
    labelStatStars: document.getElementById('label-stat-stars'),
    btnFinishLibrary: document.getElementById('btn-finish-library'),
    labelFinishLibrary: document.getElementById('label-finish-library'),

    bookTitle: document.getElementById('book-title'),
    chapterBadge: document.getElementById('chapter-badge'),
    btnTc: document.getElementById('btn-tc'),
    btnSc: document.getElementById('btn-sc'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomReset: document.getElementById('btn-zoom-reset'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    btnFitPage: document.getElementById('btn-fit-page'),
    btnClassroomMode: document.getElementById('btn-classroom-mode'),
    labelClassroom: document.getElementById('label-classroom'),
    btnPinyin: document.getElementById('btn-pinyin'),
    labelPinyin: document.getElementById('label-pinyin'),
    btnAutoTurn: document.getElementById('btn-autoturn'),
    labelAutoTurn: document.getElementById('label-autoturn'),
    labelSpeed: document.getElementById('label-speed'),
    speedSelect: document.getElementById('speed-select'),
    btnVocabBook: document.getElementById('btn-vocab-book'),
    btnVoiceSettings: document.getElementById('btn-voice-settings'),
    labelVoiceSettings: document.getElementById('label-voice-settings'),
    voiceModal: document.getElementById('voice-modal'),
    btnCloseVoice: document.getElementById('btn-close-voice'),
    voiceModalTitle: document.getElementById('voice-modal-title'),
    btnEngineBrowser: document.getElementById('btn-engine-browser'),
    btnEngineElevenlabs: document.getElementById('btn-engine-elevenlabs'),
    elevenlabsConfig: document.getElementById('elevenlabs-config'),
    elApiKeyInput: document.getElementById('el-api-key'),
    btnLoadVoices: document.getElementById('btn-load-voices'),
    elVoiceSelect: document.getElementById('el-voice-select'),
    elModelSelect: document.getElementById('el-model-select'),
    elStatusBox: document.getElementById('el-status-box'),
    btnTestEl: document.getElementById('btn-test-el'),
    btnSaveEl: document.getElementById('btn-save-el'),
    labelSavedVocab: document.getElementById('label-saved-vocab'),
    savedCount: document.getElementById('saved-count'),

    btnPrevPage: document.getElementById('btn-prev-page'),
    btnNextPage: document.getElementById('btn-next-page'),
    comicScrollViewport: document.getElementById('comic-scroll-viewport'),
    comicFrame: document.getElementById('comic-frame'),
    comicImg: document.getElementById('comic-img'),
    hotspotLayer: document.getElementById('hotspot-layer'),

    vocabSpotlight: document.getElementById('vocab-spotlight'),
    spotlightTag: document.getElementById('spotlight-tag'),
    spotlightWord: document.getElementById('spotlight-word'),
    spotlightPinyin: document.getElementById('spotlight-pinyin'),
    spotlightMeaning: document.getElementById('spotlight-meaning'),

    readingIndicator: document.getElementById('reading-indicator'),
    labelReadingNow: document.getElementById('label-reading-now'),
    speakerBadge: document.getElementById('speaker-badge'),
    karaokeText: document.getElementById('karaoke-text'),
    btnPrevSeg: document.getElementById('btn-prev-seg'),
    btnNextSeg: document.getElementById('btn-next-seg'),
    segProgressFill: document.getElementById('seg-progress-fill'),
    segCounter: document.getElementById('seg-counter'),

    vocabPanelTitle: document.getElementById('vocab-panel-title'),
    vocabPanelHint: document.getElementById('vocab-panel-hint'),
    vocabCountBadge: document.getElementById('vocab-count-badge'),
    vocabList: document.getElementById('vocab-list'),

    btnPlayToggle: document.getElementById('btn-play-toggle'),
    playIcon: document.getElementById('play-icon'),
    playLabel: document.getElementById('play-label'),
    btnStop: document.getElementById('btn-stop'),
    btnCardPlay: document.getElementById('btn-card-play'),
    cardPlayIcon: document.getElementById('card-play-icon'),
    cardPlayLabel: document.getElementById('card-play-label'),
    btnCardStop: document.getElementById('btn-card-stop'),
    pageDots: document.getElementById('page-dots'),
    pageCounter: document.getElementById('page-counter'),
    ttsNotice: document.getElementById('tts-notice'),

    dictModal: document.getElementById('dict-modal'),
    btnCloseDict: document.getElementById('btn-close-dict'),
    dictWord: document.getElementById('dict-word'),
    dictPinyin: document.getElementById('dict-pinyin'),
    btnDictSpeak: document.getElementById('btn-dict-speak'),
    labelPronounce: document.getElementById('label-pronounce'),
    btnDictSave: document.getElementById('btn-dict-save'),
    labelSaveWord: document.getElementById('label-save-word'),
    labelMeaning: document.getElementById('label-meaning'),
    dictMeaning: document.getElementById('dict-meaning'),
    labelExample: document.getElementById('label-example'),
    dictExample: document.getElementById('dict-example'),

    savedModal: document.getElementById('saved-modal'),
    btnCloseSaved: document.getElementById('btn-close-saved'),
    savedModalTitle: document.getElementById('saved-modal-title'),
    savedModalList: document.getElementById('saved-modal-list'),

    finishModal: document.getElementById('finish-modal'),
    finishTitle: document.getElementById('finish-title'),
    finishDesc: document.getElementById('finish-desc'),
    btnReadAgain: document.getElementById('btn-read-again'),
    labelReadAgain: document.getElementById('label-read-again'),
    btnFinishVocab: document.getElementById('btn-finish-vocab'),
    labelReviewVocab: document.getElementById('label-review-vocab'),

    // Student Practice & Feedback DOM (Inline side-by-side panel, non-blocking!)
    tabAutoRead: document.getElementById('tab-auto-read'),
    labelTabAuto: document.getElementById('label-tab-auto'),
    tabStudentScore: document.getElementById('tab-student-score'),
    labelTabStudent: document.getElementById('label-tab-student'),
    readAlongCard: document.getElementById('read-along-card'),
    studentPracticePanel: document.getElementById('student-practice-panel'),
    vocabDeckCard: document.querySelector('.vocab-deck-card'),
    starTally: document.getElementById('star-tally'),
    btnDockPractice: document.getElementById('btn-dock-practice'),
    labelDockPractice: document.getElementById('label-dock-practice'),
    practiceSegBadge: document.getElementById('practice-seg-badge'),
    labelPracticeTarget: document.getElementById('label-practice-target'),
    practiceTargetText: document.getElementById('practice-target-text'),
    btnPracticeDemo: document.getElementById('btn-practice-demo'),
    labelPracticeDemo: document.getElementById('label-practice-demo'),
    btnPracticeMic: document.getElementById('btn-practice-mic'),
    micBtnIcon: document.getElementById('mic-btn-icon'),
    micBtnLabel: document.getElementById('mic-btn-label'),
    btnPracticeReplay: document.getElementById('btn-practice-replay'),
    labelPracticeReplay: document.getElementById('label-practice-replay'),
    practiceLiveBox: document.getElementById('practice-live-box'),
    labelPracticeHeard: document.getElementById('label-practice-heard'),
    practiceTranscript: document.getElementById('practice-transcript'),
    practiceResult: document.getElementById('practice-result'),
    resultScoreNum: document.getElementById('result-score-num'),
    resultStars: document.getElementById('result-stars'),
    resultComment: document.getElementById('result-comment'),
    labelResultDiff: document.getElementById('label-result-diff'),
    resultDiffChars: document.getElementById('result-diff-chars'),
    resultVocabSection: document.getElementById('result-vocab-section'),
    labelResultVocab: document.getElementById('label-result-vocab'),
    resultVocabChips: document.getElementById('result-vocab-chips'),
    btnPracticeRetry: document.getElementById('btn-practice-retry'),
    labelPracticeRetry: document.getElementById('label-practice-retry'),
    btnPracticeNext: document.getElementById('btn-practice-next'),
    labelPracticeNext: document.getElementById('label-practice-next'),
    practiceErrorBox: document.getElementById('practice-error-box'),
  };

  // ==================== Helpers ====================
  function getBooks() {
    return typeof LIBRARY_BOOKS !== 'undefined' ? LIBRARY_BOOKS : [{
      id: 'default',
      tag: { tc: '勵志成長', sc: '励志成长' },
      accent: '#0085ff',
      title: BOOK_DATA.title,
      subtitle: BOOK_DATA.subtitle,
      description: BOOK_DATA.subtitle,
      cover: { tc: 'assets/tc/page1.jpg', sc: 'assets/sc/page1.jpg' },
      pages: BOOK_DATA.pages,
    }];
  }

  function getBook() {
    const books = getBooks();
    return books[state.bookIndex] || books[0];
  }

  function getUI() {
    return BOOK_DATA.ui[state.lang];
  }

  function getPage() {
    const book = getBook();
    return book.pages[state.pageIndex] || book.pages[0];
  }

  function getSegment() {
    const page = getPage();
    return page.segments[state.segmentIndex] || page.segments[0];
  }

  function getAllVocabMap() {
    const map = new Map();
    getBooks().forEach((book) => {
      book.pages.forEach((p) => {
        p.vocab.forEach((v) => map.set(v.id, { ...v, pageId: p.id, bookTitle: book.title }));
      });
    });
    return map;
  }

  function loadVoices() {
    if (!('speechSynthesis' in window)) return;
    state.voices = window.speechSynthesis.getVoices() || [];
  }

  function pickVoiceForLang(lang) {
    if (!state.voices.length) loadVoices();
    const voices = state.voices;
    if (!voices.length) return null;

    const preferredPrefixes = lang === 'tc'
      ? ['zh-TW', 'zh_TW', 'zh-HK', 'zh_HK', 'zh-CN', 'zh']
      : ['zh-CN', 'zh_CN', 'zh-SG', 'zh-TW', 'zh'];

    for (const prefix of preferredPrefixes) {
      const exact = voices.find((v) => v.lang && v.lang.toLowerCase().startsWith(prefix.toLowerCase()));
      if (exact) return exact;
    }
    return voices.find((v) => /chinese|mandarin|中文|普通话|國語/i.test(v.name)) || null;
  }

  // Tokenize a segment text into plain chars and matched vocab spans
  function tokenizeSegmentText(text, pageVocab) {
    // Sort vocab longest-first so multi-char idioms match before sub-words
    const sorted = [...pageVocab].sort((a, b) => b[state.lang].length - a[state.lang].length);
    const tokens = [];
    let i = 0;

    while (i < text.length) {
      let matched = null;
      for (const vocab of sorted) {
        const word = vocab[state.lang];
        if (word && text.startsWith(word, i)) {
          matched = {
            type: 'vocab',
            vocab,
            text: word,
            start: i,
            end: i + word.length,
          };
          break;
        }
      }
      if (matched) {
        tokens.push(matched);
        i = matched.end;
      } else {
        tokens.push({
          type: 'char',
          text: text[i],
          start: i,
          end: i + 1,
        });
        i += 1;
      }
    }
    return tokens;
  }

  // ==================== Rendering ====================
  function renderLibrary() {
    const isTc = state.lang === 'tc';
    const books = getBooks();
    const totalPages = books.reduce((sum, b) => sum + b.pages.length, 0);

    el.libKicker.textContent = isTc ? '✨ Epic! 風格課堂互動閱讀' : '✨ Epic! 风格课堂互动阅读';
    el.libHeading.textContent = isTc ? '互動中文漫畫圖書館' : '互动中文漫画图书馆';
    el.libSubtitle.textContent = isTc
      ? '選擇一本漫畫書，支援繁簡即時切換、標準普通話真人朗讀、生詞自動凸顯與學生開口朗讀評分！'
      : '选择一本漫画书，支持繁简即时切换、标准普通话真人朗读、生词自动凸显与学生开口朗读评分！';
    el.statBooks.textContent = books.length;
    el.labelStatBooks.textContent = isTc ? '本漫畫書' : '本漫画书';
    el.statPages.textContent = totalPages;
    el.labelStatPages.textContent = isTc ? '頁故事' : '页故事';
    el.libStarCount.textContent = state.totalStars;
    el.labelStatStars.textContent = isTc ? '朗讀星星' : '朗读星星';

    el.bookshelfGrid.innerHTML = '';
    books.forEach((book, idx) => {
      const vocabCount = book.pages.reduce((sum, p) => sum + p.vocab.length, 0);
      const card = document.createElement('article');
      card.className = 'book-shelf-card';
      card.innerHTML = `
        <div class="book-cover-wrap">
          <img src="${book.cover[state.lang]}" alt="${book.title[state.lang]}" loading="lazy" />
          <span class="book-tag-pill" style="background:${book.accent}">${book.tag[state.lang]}</span>
          <span class="book-pages-pill">${book.pages.length} ${isTc ? '頁' : '页'}</span>
        </div>
        <div class="book-card-body">
          <h3 class="book-card-title">《${book.title[state.lang]}》</h3>
          <div class="book-card-subtitle">${book.subtitle[state.lang]}</div>
          <p class="book-card-desc">${book.description[state.lang]}</p>
          <div class="book-card-footer">
            <span class="book-vocab-pill">📚 ${vocabCount} ${isTc ? '個精選生詞' : '个精选生词'}</span>
            <button type="button" class="book-open-cta">▶ ${isTc ? '開始閱讀' : '开始阅读'}</button>
          </div>
        </div>
      `;
      card.addEventListener('click', () => openBook(idx));
      el.bookshelfGrid.appendChild(card);
    });
  }

  function showLibraryView() {
    stopReading();
    state.view = 'library';
    document.body.classList.remove('classroom-mode');
    state.classroomMode = false;
    el.btnClassroomMode.classList.remove('active');

    el.libraryView.classList.remove('hidden');
    el.readerStage.classList.add('hidden');
    el.playerDock.classList.add('hidden');
    el.readerOnlyControls.classList.add('hidden');
    el.btnBackLibrary.classList.add('hidden');
    el.chapterBadge.classList.add('hidden');

    renderUIStaticText();
    renderLibrary();
  }

  function openBook(index) {
    const books = getBooks();
    state.bookIndex = Math.max(0, Math.min(books.length - 1, index));
    state.pageIndex = 0;
    state.segmentIndex = 0;
    state.view = 'reader';

    el.libraryView.classList.add('hidden');
    el.readerStage.classList.remove('hidden');
    el.playerDock.classList.remove('hidden');
    el.readerOnlyControls.classList.remove('hidden');
    el.btnBackLibrary.classList.remove('hidden');
    el.chapterBadge.classList.remove('hidden');

    renderUIStaticText();
    applyZoom();
    renderPage(true);
  }

  function renderUIStaticText() {
    const ui = getUI();
    const book = getBook();
    const isTc = state.lang === 'tc';
    document.documentElement.lang = isTc ? 'zh-Hant' : 'zh-Hans';
    document.title = state.view === 'library'
      ? (isTc ? '互動中文漫畫圖書館 · Epic 風格' : '互动中文漫画图书馆 · Epic 风格')
      : (isTc ? `${book.title.tc} · Epic 風格互動漫畫閱讀器` : `${book.title.sc} · Epic 风格互动漫画阅读器`);

    el.labelBackLibrary.textContent = isTc ? '書架' : '书架';
    el.bookTitle.textContent = state.view === 'library'
      ? (isTc ? '互動中文漫畫圖書館' : '互动中文漫画图书馆')
      : book.title[state.lang];
    el.labelPinyin.textContent = ui.pinyin;
    el.labelAutoTurn.textContent = ui.autoTurn;
    el.labelSpeed.textContent = ui.speed;
    el.labelSavedVocab.textContent = ui.savedVocab;
    el.labelClassroom.textContent = isTc ? '大屏展示' : '大屏展示';
    el.btnFitPage.textContent = isTc ? '整頁' : '整页';
    updateVoiceButtonBadge();
    el.labelReadingNow.textContent = ui.readingNow;
    el.vocabPanelTitle.textContent = ui.vocabPanelTitle;
    el.vocabPanelHint.textContent = ui.vocabHint;
    el.spotlightTag.textContent = `✨ ${ui.spotlightLabel}`;
    el.labelPronounce.textContent = ui.pronounce;
    el.labelMeaning.textContent = ui.meaningLabel;
    el.labelExample.textContent = ui.exampleLabel;
    el.savedModalTitle.textContent = `⭐ ${ui.savedVocab}`;
    el.finishTitle.textContent = isTc
      ? `🎉 恭喜讀完《${book.title.tc}》！`
      : `🎉 恭喜读完《${book.title.sc}》！`;
    el.finishDesc.textContent = isTc
      ? `你已經完成了全部 ${book.pages.length} 頁的朗讀與生詞學習！`
      : `你已经完成了全部 ${book.pages.length} 页的朗读与生词学习！`;
    el.labelReadAgain.textContent = ui.readAgain;
    el.labelFinishLibrary.textContent = isTc ? '回書架看下一本' : '回书架看下一本';
    el.labelReviewVocab.textContent = ui.reviewVocab;

    // Student Practice UI i18n
    el.labelTabAuto.textContent = isTc ? '自動朗讀' : '自动朗读';
    el.labelTabStudent.textContent = isTc ? '學生朗讀評分' : '学生朗读评分';
    el.labelDockPractice.textContent = isTc ? '學生朗讀' : '学生朗读';
    el.starTally.textContent = `⭐ ${state.totalStars}`;
    el.libStarCount.textContent = state.totalStars;
    el.labelPracticeTarget.textContent = isTc ? '看著左側漫畫，大聲朗讀這句：' : '看着左侧漫画，大声朗读这句：';
    el.labelPracticeDemo.textContent = isTc ? '聽示範' : '听示范';
    el.labelPracticeReplay.textContent = isTc ? '回放錄音' : '回放录音';
    el.labelPracticeHeard.textContent = isTc ? '🎙️ 辨識到的語音：' : '🎙️ 识别到的语音：';
    el.labelResultDiff.textContent = isTc
      ? '逐字反饋（綠＝正確，橘＝再練）：'
      : '逐字反馈（绿＝正确，橘＝再练）：';
    el.labelResultVocab.textContent = isTc
      ? '本句生詞（點擊聽示範）：'
      : '本句生词（点击听示范）：';
    el.labelPracticeRetry.textContent = isTc ? '再讀一次' : '再读一次';
    el.labelPracticeNext.textContent = isTc ? '下一句' : '下一句';
    updateMicButtonUI();

    el.btnTc.classList.toggle('active', state.lang === 'tc');
    el.btnSc.classList.toggle('active', state.lang === 'sc');

    updatePlayButtonUI();
    updateSavedCountUI();
  }

  function updatePlayButtonUI() {
    const ui = getUI();
    let icon = '▶';
    let label = ui.readToMe;
    let isPlayingActive = false;

    if (state.isPlaying && !state.isPaused) {
      isPlayingActive = true;
      icon = '⏸';
      label = ui.pause;
    } else if (state.isPaused) {
      icon = '▶';
      label = ui.resume;
    }

    el.btnPlayToggle.classList.toggle('playing', isPlayingActive);
    el.playIcon.textContent = icon;
    el.playLabel.textContent = label;
    if (el.btnCardPlay) {
      el.btnCardPlay.classList.toggle('playing', isPlayingActive);
      el.cardPlayIcon.textContent = icon;
      el.cardPlayLabel.textContent = label;
    }
    el.readingIndicator.classList.toggle('speaking', isPlayingActive);
  }

  function updateSavedCountUI() {
    el.savedCount.textContent = state.savedVocabIds.size;
  }

  function renderPage(animate = true) {
    const page = getPage();
    const ui = getUI();

    el.chapterBadge.textContent = page.chapter[state.lang];
    el.comicImg.src = page.image[state.lang];
    el.comicImg.alt = page.chapter[state.lang];

    if (animate) {
      el.comicFrame.classList.remove('page-flip');
      void el.comicFrame.offsetWidth;
      el.comicFrame.classList.add('page-flip');
    }

    const book = getBook();
    el.btnPrevPage.disabled = state.pageIndex === 0;
    el.btnNextPage.disabled = state.pageIndex === book.pages.length - 1;
    el.pageCounter.textContent = ui.pageLabel(state.pageIndex + 1, book.pages.length);

    renderHotspots();
    renderPageDots();
    renderVocabDeck();
    renderSegment();
    hideVocabSpotlight();
  }

  function renderHotspots() {
    const page = getPage();
    el.hotspotLayer.innerHTML = '';

    page.segments.forEach((seg, idx) => {
      const box = document.createElement('button');
      box.type = 'button';
      box.className = 'bubble-hotspot';
      if (idx === state.segmentIndex) box.classList.add('active');
      box.style.left = `${seg.box.x}%`;
      box.style.top = `${seg.box.y}%`;
      box.style.width = `${seg.box.w}%`;
      box.style.height = `${seg.box.h}%`;
      box.title = seg[state.lang];
      box.setAttribute('aria-label', seg[state.lang]);

      box.addEventListener('click', () => {
        const inPractice = !el.studentPracticePanel.classList.contains('hidden');
        jumpToSegment(idx, !inPractice);
      });

      el.hotspotLayer.appendChild(box);
    });
  }

  function applyZoom() {
    el.btnZoomReset.textContent = `${state.zoomPct}%`;
    if (state.fitPage) {
      el.comicScrollViewport.classList.add('fit-page');
      el.btnFitPage.classList.add('active');
    } else {
      el.comicScrollViewport.classList.remove('fit-page');
      el.btnFitPage.classList.remove('active');
      // Percentage of available viewport width: 100% = exact full width (zero horizontal clipping!)
      el.comicFrame.style.setProperty('--comic-width', `${state.zoomPct}%`);
    }
  }

  function scrollActiveBubbleIntoView() {
    if (state.fitPage) return;
    const activeNode = el.hotspotLayer.querySelector('.bubble-hotspot.active');
    if (activeNode) {
      activeNode.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
    }
  }

  function updateHotspotHighlight() {
    const nodes = el.hotspotLayer.querySelectorAll('.bubble-hotspot');
    nodes.forEach((node, idx) => {
      node.classList.toggle('active', idx === state.segmentIndex);
    });
    scrollActiveBubbleIntoView();
  }

  function renderPageDots() {
    el.pageDots.innerHTML = '';
    getBook().pages.forEach((p, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'page-dot-btn';
      if (idx === state.pageIndex) btn.classList.add('active');
      btn.textContent = p.id;
      btn.title = p.chapter[state.lang];
      btn.addEventListener('click', () => {
        goToPage(idx, false);
      });
      el.pageDots.appendChild(btn);
    });
  }

  function renderVocabDeck() {
    const page = getPage();
    el.vocabCountBadge.textContent = `${page.vocab.length} ${state.lang === 'tc' ? '詞' : '词'}`;
    el.vocabList.innerHTML = '';

    page.vocab.forEach((vocab) => {
      const card = document.createElement('div');
      card.className = 'vocab-card';
      card.dataset.vocabId = vocab.id;
      if (state.activeVocabId === vocab.id) card.classList.add('active-vocab');

      card.innerHTML = `
        <div class="vocab-card-top">
          <div class="vocab-card-left">
            <span class="vocab-card-word">${vocab[state.lang]}</span>
            <span class="vocab-card-pinyin">${vocab.pinyin}</span>
          </div>
          <button type="button" class="vocab-card-speak" title="${getUI().pronounce}" aria-label="${getUI().pronounce}">🔊</button>
        </div>
        <div class="vocab-card-meaning">${vocab.meaning[state.lang]}</div>
      `;

      card.querySelector('.vocab-card-speak').addEventListener('click', (e) => {
        e.stopPropagation();
        speakSingleWord(vocab[state.lang]);
      });

      card.addEventListener('click', () => {
        openDictModal(vocab);
      });

      el.vocabList.appendChild(card);
    });
  }

  function renderSegment() {
    const page = getPage();
    const seg = getSegment();
    const ui = getUI();
    const text = seg[state.lang];
    const tokens = tokenizeSegmentText(text, page.vocab);

    el.speakerBadge.textContent = ui[seg.speaker] || ui.narrator;
    el.segCounter.textContent = `${state.segmentIndex + 1} / ${page.segments.length}`;
    const pct = ((state.segmentIndex + 1) / page.segments.length) * 100;
    el.segProgressFill.style.width = `${pct}%`;

    el.karaokeText.innerHTML = '';

    tokens.forEach((tok) => {
      if (tok.type === 'vocab') {
        const span = document.createElement('span');
        span.className = 'k-vocab';
        span.dataset.start = tok.start;
        span.dataset.end = tok.end;
        span.dataset.vocabId = tok.vocab.id;

        const py = document.createElement('span');
        py.className = 'k-vocab-pinyin';
        py.textContent = tok.vocab.pinyin;

        const wordSpan = document.createElement('span');
        wordSpan.textContent = tok.text;

        span.appendChild(py);
        span.appendChild(wordSpan);

        span.addEventListener('click', () => {
          openDictModal(tok.vocab);
        });

        el.karaokeText.appendChild(span);
      } else {
        const span = document.createElement('span');
        span.className = 'k-char';
        span.dataset.index = tok.start;
        span.textContent = tok.text;
        el.karaokeText.appendChild(span);
      }
    });

    updateHotspotHighlight();
    if (!el.studentPracticePanel.classList.contains('hidden')) {
      resetPracticeView();
    }
  }

  // ==================== Live Highlighting Engine ====================
  function highlightCharPosition(charIndex) {
    state.currentCharIndex = charIndex;
    const page = getPage();
    let newlyActiveVocab = null;

    // Highlight plain characters
    el.karaokeText.querySelectorAll('.k-char').forEach((node) => {
      const idx = Number(node.dataset.index);
      node.classList.toggle('spoken', idx < charIndex);
      node.classList.toggle('current', idx === charIndex);
    });

    // Highlight vocab pills inside karaoke text
    el.karaokeText.querySelectorAll('.k-vocab').forEach((node) => {
      const start = Number(node.dataset.start);
      const end = Number(node.dataset.end);
      const isNow = charIndex >= start && charIndex < end;
      const isPast = charIndex >= end;

      node.classList.toggle('active-vocab', isNow);
      node.classList.toggle('spoken-vocab', isPast);

      if (isNow) {
        newlyActiveVocab = page.vocab.find((v) => v.id === node.dataset.vocabId) || null;
      }
    });

    // Sync Vocab Deck + Comic Floating Spotlight Toast
    // Keep the last spoken vocab highlighted until the next vocab word is spoken or segment ends
    if (newlyActiveVocab && newlyActiveVocab.id !== state.activeVocabId) {
      activateVocabHighlight(newlyActiveVocab);
    }
  }

  function activateVocabHighlight(vocab) {
    state.activeVocabId = vocab.id;

    // 1. Highlight & scroll vocab card in right deck
    el.vocabList.querySelectorAll('.vocab-card').forEach((card) => {
      const isMatch = card.dataset.vocabId === vocab.id;
      card.classList.toggle('active-vocab', isMatch);
      if (isMatch) {
        card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });

    // 2. Show floating Epic! Vocabulary Spotlight Toast on top of the comic
    clearTimeout(state.spotlightHideTimer);
    el.spotlightWord.textContent = vocab[state.lang];
    el.spotlightPinyin.textContent = state.showPinyin ? vocab.pinyin : '';
    el.spotlightMeaning.textContent = vocab.meaning[state.lang];
    el.vocabSpotlight.classList.remove('hidden');

    // Re-trigger pop animation
    el.vocabSpotlight.style.animation = 'none';
    void el.vocabSpotlight.offsetWidth;
    el.vocabSpotlight.style.animation = '';

    el.vocabSpotlight.onclick = () => openDictModal(vocab);

    state.spotlightHideTimer = setTimeout(() => {
      if (!state.isPlaying) {
        hideVocabSpotlight();
      }
    }, 3200);
  }

  function clearDeckActiveState() {
    state.activeVocabId = null;
    el.vocabList.querySelectorAll('.vocab-card.active-vocab').forEach((card) => {
      card.classList.remove('active-vocab');
    });
  }

  function hideVocabSpotlight() {
    clearTimeout(state.spotlightHideTimer);
    el.vocabSpotlight.classList.add('hidden');
    clearDeckActiveState();
  }

  // ==================== Read-to-Me Speech + Hybrid Timing Engine ====================
  function clearSyncTimer() {
    if (state.syncTimer) {
      clearTimeout(state.syncTimer);
      state.syncTimer = null;
    }
    if (state.audioRafId) {
      cancelAnimationFrame(state.audioRafId);
      state.audioRafId = null;
    }
  }

  function cancelSpeech() {
    clearSyncTimer();
    if (state.currentAudio) {
      state.currentAudio.pause();
      state.currentAudio.onended = null;
      state.currentAudio.onerror = null;
      state.currentAudio = null;
    }
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  }

  // ==================== ElevenLabs TTS + Millisecond Timestamp Sync ====================
  function updateVoiceButtonBadge() {
    if (!el.btnVoiceSettings || !el.labelVoiceSettings) return;
    const isEL = state.ttsEngine === 'elevenlabs' && Boolean(state.elApiKey);
    el.btnVoiceSettings.classList.toggle('active', isEL);
    el.labelVoiceSettings.textContent = isEL
      ? 'ElevenLabs'
      : (state.lang === 'tc' ? '語音設定' : '语音设置');
  }

  function showElStatus(msg, type = 'info') {
    el.elStatusBox.textContent = msg;
    el.elStatusBox.className = `voice-status-box ${type === 'error' ? 'error' : type === 'success' ? 'success' : ''}`;
  }

  function populateElVoiceDropdown() {
    el.elVoiceSelect.innerHTML = '';
    const list = state.elVoices.length
      ? state.elVoices
      : [{ voice_id: state.elVoiceId || 'nPczCjzI2devNBz1zQrb', name: 'Brian (男聲旁白)', gender: 'male', category: 'premade' }];

    list.forEach((v) => {
      const opt = document.createElement('option');
      opt.value = v.voice_id;
      const genderTag = v.gender === 'male' ? ' [男聲]' : v.gender === 'female' ? ' [女聲]' : '';
      const catTag = v.category === 'cloned' ? ' [自訂]' : '';
      opt.textContent = `${v.name}${genderTag}${catTag}`;
      if (v.voice_id === state.elVoiceId) opt.selected = true;
      el.elVoiceSelect.appendChild(opt);
    });
  }

  function pickPreferredVoice(voices, preferredQuery = '') {
    const q = (preferredQuery || '').toLowerCase().trim();
    if (q) {
      const exactMatch = voices.find((v) => v.name.toLowerCase().includes(q));
      if (exactMatch) return exactMatch;
    }
    // Prefer standard Mandarin / Chinese voices next
    const mandarinVoices = voices.filter((v) =>
      /chinese|mandarin|普通话|中文|xinghe|星河/i.test(`${v.name} ${v.accent || ''} ${v.description || ''}`)
    );
    if (mandarinVoices.length) {
      const mandarinMale = mandarinVoices.find((v) => v.gender === 'male');
      return mandarinMale || mandarinVoices[0];
    }
    const males = voices.filter((v) => v.gender === 'male');
    if (!males.length) return voices[0] || null;
    const preferredNames = ['brian', 'daniel', 'george', 'roger', 'chris', 'eric', 'charlie', 'liam'];
    for (const kw of preferredNames) {
      const match = males.find((v) => v.name.toLowerCase().includes(kw));
      if (match) return match;
    }
    return males[0];
  }

  async function tryFindAndAddSharedVoice(apiKey, query) {
    if (!query) return null;
    try {
      const searchUrl = `https://api.elevenlabs.io/v1/shared-voices?search=${encodeURIComponent(query)}&page_size=5`;
      const res = await fetch(searchUrl, { headers: { 'xi-api-key': apiKey } });
      if (!res.ok) return null;
      const data = await res.json();
      const candidates = data.voices || [];
      if (!candidates.length) return null;
      // Prefer male Chinese/Mandarin match
      const best = candidates.find((v) => /xinghe/i.test(v.name || '')) || candidates[0];
      if (!best || !best.public_owner_id || !best.voice_id) return null;

      // Add shared voice into user's My Voices so it can be used immediately
      const addUrl = `https://api.elevenlabs.io/v1/voices/add/${encodeURIComponent(best.public_owner_id)}/${encodeURIComponent(best.voice_id)}`;
      const addRes = await fetch(addUrl, {
        method: 'POST',
        headers: {
          'xi-api-key': apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ new_name: best.name }),
      });
      if (addRes.ok) {
        const added = await addRes.json();
        return {
          voice_id: added.voice_id || best.voice_id,
          name: best.name,
          category: 'cloned',
          gender: (best.gender || 'male').toLowerCase(),
          accent: best.accent || 'chinese',
          description: best.description || '',
        };
      }
      // Even if already in library or cannot add, return voice_id directly (ElevenLabs supports direct library voice_id on many plans)
      return {
        voice_id: best.voice_id,
        name: best.name,
        category: 'library',
        gender: (best.gender || 'male').toLowerCase(),
        accent: best.accent || 'chinese',
        description: best.description || '',
      };
    } catch (_) {
      return null;
    }
  }

  async function fetchElevenLabsVoices(forcePreferredSelection = false) {
    const apiKey = el.elApiKeyInput.value.trim();
    if (!apiKey) {
      showElStatus(state.lang === 'tc' ? '請先輸入 ElevenLabs API Key。' : '请先输入 ElevenLabs API Key。', 'error');
      return;
    }
    showElStatus(state.lang === 'tc' ? '正在連線 ElevenLabs 載入您的聲音列表...' : '正在连接 ElevenLabs 加载您的声音列表...', 'info');
    try {
      const res = await fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': apiKey },
      });
      if (!res.ok) {
        let detail = `HTTP ${res.status}`;
        try {
          const errJson = await res.json();
          if (errJson?.detail?.message) detail = `${detail}: ${errJson.detail.message}`;
          else if (typeof errJson?.detail === 'string') detail = `${detail}: ${errJson.detail}`;
        } catch (_) {}
        throw new Error(detail);
      }
      const data = await res.json();
      const voices = (data.voices || []).map((v) => ({
        voice_id: v.voice_id,
        name: v.name,
        category: v.category || '',
        gender: (v.labels && v.labels.gender ? v.labels.gender.toLowerCase() : ''),
        accent: (v.labels && v.labels.accent ? v.labels.accent.toLowerCase() : ''),
        description: (v.labels && v.labels.description ? v.labels.description : ''),
      }));

      const cfg = window.LOCAL_ELEVENLABS_CONFIG || {};
      const preferredQuery = (cfg.preferredVoiceQuery || '').trim();

      // If preferredVoiceQuery (e.g. "xinghe") is not yet in My Voices, search & add from Shared Voice Library!
      if (preferredQuery && !voices.some((v) => v.name.toLowerCase().includes(preferredQuery.toLowerCase()))) {
        const sharedVoice = await tryFindAndAddSharedVoice(apiKey, preferredQuery);
        if (sharedVoice && !voices.some((v) => v.voice_id === sharedVoice.voice_id)) {
          voices.unshift(sharedVoice);
        }
      }

      // Sort preferredQuery first, then Chinese/Mandarin voices, then male voices
      voices.sort((a, b) => {
        if (preferredQuery) {
          const aMatch = a.name.toLowerCase().includes(preferredQuery.toLowerCase());
          const bMatch = b.name.toLowerCase().includes(preferredQuery.toLowerCase());
          if (aMatch && !bMatch) return -1;
          if (bMatch && !aMatch) return 1;
        }
        const aZh = /chinese|mandarin|普通话|中文|xinghe/i.test(`${a.name} ${a.accent}`);
        const bZh = /chinese|mandarin|普通话|中文|xinghe/i.test(`${b.name} ${b.accent}`);
        if (aZh && !bZh) return -1;
        if (bZh && !aZh) return 1;
        if (cfg.preferMaleVoice) {
          if (a.gender === 'male' && b.gender !== 'male') return -1;
          if (b.gender === 'male' && a.gender !== 'male') return 1;
        }
        return 0;
      });

      state.elVoices = voices;
      state.elApiKey = apiKey;
      localStorage.setItem('epic_el_api_key', apiKey);
      localStorage.setItem('epic_el_voices', JSON.stringify(voices));

      const currentVoiceObj = voices.find((v) => v.voice_id === state.elVoiceId);
      const matchesPreferred = preferredQuery && currentVoiceObj && currentVoiceObj.name.toLowerCase().includes(preferredQuery.toLowerCase());
      if (forcePreferredSelection || !currentVoiceObj || (preferredQuery && !matchesPreferred)) {
        const picked = pickPreferredVoice(voices, preferredQuery);
        if (picked) {
          state.elVoiceId = picked.voice_id;
          localStorage.setItem('epic_el_voice_id', state.elVoiceId);
          state.elAudioCache.clear();
        }
      }

      populateElVoiceDropdown();
      const activeVoice = voices.find((v) => v.voice_id === state.elVoiceId);
      showElStatus(
        state.lang === 'tc'
          ? `✅ 連線成功！已載入 ${voices.length} 個聲音，目前選用：${activeVoice ? activeVoice.name : ''}`
          : `✅ 连接成功！已加载 ${voices.length} 个声音，当前选用：${activeVoice ? activeVoice.name : ''}`,
        'success'
      );
    } catch (err) {
      showElStatus(
        state.lang === 'tc'
          ? `❌ 載入失敗（${err.message}），請確認 API Key 是否正確。`
          : `❌ 加载失败（${err.message}），请确认 API Key 是否正确。`,
        'error'
      );
    }
  }

  async function fetchElevenLabsAudioWithTimestamps(text) {
    const cacheKey = `${state.elVoiceId}|${state.elModelId}|${text}`;
    if (state.elAudioCache.has(cacheKey)) {
      return state.elAudioCache.get(cacheKey);
    }

    const payload = JSON.stringify({
      text,
      model_id: state.elModelId,
      voice_settings: {
        stability: 0.5,
        similarity_boost: 0.78,
      },
    });

    const headers = {
      'xi-api-key': state.elApiKey,
      'Content-Type': 'application/json',
    };

    // 1. Try /with-timestamps first for millisecond-accurate word sync
    const tsUrl = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(state.elVoiceId)}/with-timestamps`;
    let res = await fetch(tsUrl, { method: 'POST', headers, body: payload });

    if (res.ok) {
      const data = await res.json();
      const byteChars = atob(data.audio_base64);
      const bytes = new Uint8Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i += 1) {
        bytes[i] = byteChars.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: 'audio/mpeg' });
      const audioUrl = URL.createObjectURL(blob);
      const result = { audioUrl, alignment: data.alignment || null };
      state.elAudioCache.set(cacheKey, result);
      return result;
    }

    // 2. Fallback to standard TTS endpoint (e.g. if a newer model doesn't support /with-timestamps yet)
    const stdUrl = `https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(state.elVoiceId)}`;
    res = await fetch(stdUrl, { method: 'POST', headers, body: payload });
    if (res.ok) {
      const blob = await res.blob();
      const audioUrl = URL.createObjectURL(blob);
      const result = { audioUrl, alignment: null };
      state.elAudioCache.set(cacheKey, result);
      return result;
    }

    // 3. If requested model_id (e.g. eleven_v4) isn't enabled on account yet, auto-fallback to eleven_v3 -> eleven_multilingual_v2
    let detail = `HTTP ${res.status}`;
    try {
      const errJson = await res.json();
      if (errJson?.detail?.message) detail = `${detail}: ${errJson.detail.message}`;
    } catch (_) {}

    if (state.elModelId === 'eleven_v4' || state.elModelId === 'eleven_v4_turbo') {
      for (const fallbackModel of ['eleven_v3', 'eleven_multilingual_v2']) {
        const fbRes = await fetch(tsUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            text,
            model_id: fallbackModel,
            voice_settings: { stability: 0.5, similarity_boost: 0.78 },
          }),
        });
        if (fbRes.ok) {
          const data = await fbRes.json();
          const byteChars = atob(data.audio_base64);
          const bytes = new Uint8Array(byteChars.length);
          for (let i = 0; i < byteChars.length; i += 1) {
            bytes[i] = byteChars.charCodeAt(i);
          }
          const blob = new Blob([bytes], { type: 'audio/mpeg' });
          const audioUrl = URL.createObjectURL(blob);
          const result = { audioUrl, alignment: data.alignment || null };
          state.elAudioCache.set(cacheKey, result);
          return result;
        }
      }
    }

    throw new Error(`ElevenLabs ${detail}`);
  }

  function prefetchNextSegmentElevenLabs() {
    if (state.ttsEngine !== 'elevenlabs' || !state.elApiKey) return;
    const page = getPage();
    const nextSeg = page.segments[state.segmentIndex + 1];
    if (!nextSeg) return;
    fetchElevenLabsAudioWithTimestamps(nextSeg[state.lang]).catch(() => {});
  }

  async function speakWithElevenLabs(text, sessionId) {
    el.ttsNotice.textContent = state.lang === 'tc' ? '🎙️ ElevenLabs 語音準備中...' : '🎙️ ElevenLabs 语音准备中...';
    el.ttsNotice.classList.remove('hidden');

    try {
      const { audioUrl, alignment } = await fetchElevenLabsAudioWithTimestamps(text);
      if (sessionId !== state.playSessionId || !state.isPlaying || state.isPaused) return;

      el.ttsNotice.classList.add('hidden');
      const audio = new Audio(audioUrl);
      audio.playbackRate = state.rate;
      state.currentAudio = audio;

      // Prefetch next bubble in background for zero-gap transitions
      prefetchNextSegmentElevenLabs();

      const startTimes = alignment && alignment.character_start_times_seconds;
      const hasAlignment = Array.isArray(startTimes) && startTimes.length > 0;

      function syncLoop() {
        if (sessionId !== state.playSessionId || !state.isPlaying || state.isPaused || !state.currentAudio) return;
        const t = audio.currentTime;
        if (hasAlignment) {
          let charIdx = 0;
          for (let i = 0; i < startTimes.length; i += 1) {
            if (t >= startTimes[i]) charIdx = i;
            else break;
          }
          highlightCharPosition(Math.min(charIdx, text.length - 1));
        } else if (audio.duration > 0) {
          const ratio = Math.min(1, t / audio.duration);
          highlightCharPosition(Math.floor(ratio * text.length));
        }
        state.audioRafId = requestAnimationFrame(syncLoop);
      }

      audio.onplay = () => {
        if (sessionId !== state.playSessionId) return;
        state.audioRafId = requestAnimationFrame(syncLoop);
      };

      audio.onended = () => {
        if (sessionId !== state.playSessionId) return;
        clearSyncTimer();
        highlightCharPosition(text.length);
        if (state.isPlaying && !state.isPaused) {
          state.syncTimer = setTimeout(() => advanceAfterSegment(sessionId), 420);
        }
      };

      audio.onerror = () => {
        if (sessionId !== state.playSessionId) return;
        speakWithBrowserTTS(text, sessionId);
      };

      await audio.play();
    } catch (err) {
      if (sessionId !== state.playSessionId) return;
      el.ttsNotice.textContent = state.lang === 'tc'
        ? `ElevenLabs 連線異常 (${err.message})，已自動切換瀏覽器語音`
        : `ElevenLabs 连接异常 (${err.message})，已自动切换浏览器语音`;
      el.ttsNotice.classList.remove('hidden');
      speakWithBrowserTTS(text, sessionId);
    }
  }

  function computeCharDelayMs(ch, rate) {
    const baseMs = 215 / rate;
    if (/[。！？!?]/.test(ch)) return baseMs * 2.1;
    if (/[，、；：,;:]/.test(ch)) return baseMs * 1.45;
    if (/[…—\-]/.test(ch)) return baseMs * 0.9;
    if (/[「」『』“”‘’（）()\s]/.test(ch)) return baseMs * 0.35;
    return baseMs;
  }

  function startFallbackCharWalk(text, sessionId, onWalkDone) {
    clearSyncTimer();
    let idx = 0;

    function step() {
      if (sessionId !== state.playSessionId || !state.isPlaying || state.isPaused) return;
      if (state.boundarySupported) return; // Native boundary took over

      if (idx < text.length) {
        highlightCharPosition(idx);
        const delay = computeCharDelayMs(text[idx], state.rate);
        idx += 1;
        state.syncTimer = setTimeout(step, delay);
      } else {
        highlightCharPosition(text.length);
        if (onWalkDone) onWalkDone();
      }
    }

    step();
  }

  function playPreGeneratedAudio(audioKey, text, sessionId, onFinishNext = true) {
    const startTimes = (typeof AUDIO_MANIFEST !== 'undefined' && AUDIO_MANIFEST[audioKey]) || [];
    const hasAlignment = Array.isArray(startTimes) && startTimes.length > 0;
    const audio = new Audio(`audio/${audioKey}.mp3`);
    audio.playbackRate = state.rate;
    state.currentAudio = audio;
    el.ttsNotice.classList.add('hidden');

    function syncLoop() {
      if (sessionId !== state.playSessionId || !state.isPlaying || state.isPaused || !state.currentAudio) return;
      const t = audio.currentTime;
      if (hasAlignment) {
        let charIdx = 0;
        for (let i = 0; i < startTimes.length; i += 1) {
          if (t >= startTimes[i]) charIdx = i;
          else break;
        }
        highlightCharPosition(Math.min(charIdx, text.length - 1));
      } else if (audio.duration > 0) {
        const ratio = Math.min(1, t / audio.duration);
        highlightCharPosition(Math.floor(ratio * text.length));
      }
      state.audioRafId = requestAnimationFrame(syncLoop);
    }

    audio.onplay = () => {
      if (sessionId !== state.playSessionId) return;
      if (onFinishNext) state.audioRafId = requestAnimationFrame(syncLoop);
    };

    audio.onended = () => {
      if (sessionId !== state.playSessionId) return;
      clearSyncTimer();
      if (onFinishNext) {
        highlightCharPosition(text.length);
        if (state.isPlaying && !state.isPaused) {
          state.syncTimer = setTimeout(() => advanceAfterSegment(sessionId), 420);
        }
      }
    };

    audio.onerror = () => {
      if (sessionId !== state.playSessionId) return;
      if (state.ttsEngine === 'elevenlabs' && state.elApiKey) {
        speakWithElevenLabs(text, sessionId);
      } else {
        speakWithBrowserTTS(text, sessionId);
      }
    };

    audio.play().catch(() => {
      if (sessionId === state.playSessionId) {
        speakWithBrowserTTS(text, sessionId);
      }
    });
  }

  function speakCurrentSegment() {
    const book = getBook();
    const page = getPage();
    const seg = getSegment();
    const text = seg[state.lang];
    const sessionId = ++state.playSessionId;

    cancelSpeech();
    hideVocabSpotlight();
    renderSegment();
    highlightCharPosition(0);

    // 1. Prefer pre-generated ElevenLabs v4 + Xinghe MP3 + exact timestamps (works everywhere incl. GitHub Pages!)
    const audioKey = `${book.id}_p${page.id}_s${state.segmentIndex}`;
    if (typeof AUDIO_MANIFEST !== 'undefined' && Object.prototype.hasOwnProperty.call(AUDIO_MANIFEST, audioKey)) {
      playPreGeneratedAudio(audioKey, text, sessionId, true);
      return;
    }

    // 2. Otherwise use live ElevenLabs API if configured locally
    if (state.ttsEngine === 'elevenlabs' && state.elApiKey) {
      speakWithElevenLabs(text, sessionId);
      return;
    }
    speakWithBrowserTTS(text, sessionId);
  }

  function speakWithBrowserTTS(text, sessionId) {
    const hasTTS = 'speechSynthesis' in window;
    const voice = hasTTS ? pickVoiceForLang(state.lang) : null;

    if (!hasTTS) {
      el.ttsNotice.textContent = getUI().ttsUnavailable;
      el.ttsNotice.classList.remove('hidden');
      startFallbackCharWalk(text, sessionId, () => {
        if (sessionId === state.playSessionId && state.isPlaying && !state.isPaused) {
          state.syncTimer = setTimeout(() => advanceAfterSegment(sessionId), 550);
        }
      });
      return;
    }

    el.ttsNotice.classList.add('hidden');
    state.boundarySupported = false;

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = state.lang === 'tc' ? 'zh-TW' : 'zh-CN';
    utter.rate = state.rate;
    if (voice) utter.voice = voice;

    let speechEnded = false;

    utter.onstart = () => {
      if (sessionId !== state.playSessionId) return;
      startFallbackCharWalk(text, sessionId, null);
    };

    utter.onboundary = (event) => {
      if (sessionId !== state.playSessionId || !state.isPlaying || state.isPaused) return;
      if (typeof event.charIndex === 'number' && event.charIndex >= 0) {
        state.boundarySupported = true;
        clearSyncTimer();
        highlightCharPosition(event.charIndex);
      }
    };

    utter.onend = () => {
      if (sessionId !== state.playSessionId || speechEnded) return;
      speechEnded = true;
      clearSyncTimer();
      highlightCharPosition(text.length);
      if (state.isPlaying && !state.isPaused) {
        state.syncTimer = setTimeout(() => advanceAfterSegment(sessionId), 480);
      }
    };

    utter.onerror = () => {
      if (sessionId !== state.playSessionId || speechEnded) return;
      speechEnded = true;
      // Fallback to silent synchronized subtitle walk if speech engine errors
      startFallbackCharWalk(text, sessionId, () => {
        if (sessionId === state.playSessionId && state.isPlaying && !state.isPaused) {
          state.syncTimer = setTimeout(() => advanceAfterSegment(sessionId), 500);
        }
      });
    };

    window.speechSynthesis.speak(utter);

    // Safety net: if onstart doesn't fire within 450ms (e.g., headless/muted browser), begin visual walk
    setTimeout(() => {
      if (sessionId === state.playSessionId && state.isPlaying && !state.isPaused && !state.syncTimer && !state.boundarySupported) {
        startFallbackCharWalk(text, sessionId, () => {
          if (!speechEnded && sessionId === state.playSessionId && state.isPlaying && !state.isPaused) {
            speechEnded = true;
            state.syncTimer = setTimeout(() => advanceAfterSegment(sessionId), 500);
          }
        });
      }
    }, 450);
  }

  function advanceAfterSegment(sessionId) {
    if (sessionId !== state.playSessionId || !state.isPlaying || state.isPaused) return;

    const book = getBook();
    const page = getPage();
    if (state.segmentIndex < page.segments.length - 1) {
      state.segmentIndex += 1;
      speakCurrentSegment();
    } else if (state.autoTurn && state.pageIndex < book.pages.length - 1) {
      state.pageIndex += 1;
      state.segmentIndex = 0;
      renderPage(true);
      speakCurrentSegment();
    } else if (state.pageIndex === book.pages.length - 1) {
      stopReading();
      openFinishModal();
    } else {
      stopReading();
    }
  }

  function startReading() {
    state.isPlaying = true;
    state.isPaused = false;
    updatePlayButtonUI();
    speakCurrentSegment();
  }

  function pauseReading() {
    state.isPaused = true;
    cancelSpeech();
    updatePlayButtonUI();
  }

  function resumeReading() {
    state.isPlaying = true;
    state.isPaused = false;
    updatePlayButtonUI();
    speakCurrentSegment();
  }

  function stopReading() {
    state.playSessionId += 1;
    state.isPlaying = false;
    state.isPaused = false;
    cancelSpeech();
    highlightCharPosition(-1);
    hideVocabSpotlight();
    updatePlayButtonUI();
  }

  async function speakSingleWord(wordText, explicitAudioKey = null) {
    // 1. Prefer pre-generated ElevenLabs v4 + Xinghe MP3 clip if available
    let preKey = explicitAudioKey;
    if (!preKey && typeof AUDIO_MANIFEST !== 'undefined') {
      const allVocab = getAllVocabMap();
      for (const v of allVocab.values()) {
        if (v.tc === wordText || v.sc === wordText) {
          if (Object.prototype.hasOwnProperty.call(AUDIO_MANIFEST, `vocab_${v.id}`)) {
            preKey = `vocab_${v.id}`;
            break;
          }
        }
      }
    }
    if (preKey && typeof AUDIO_MANIFEST !== 'undefined' && Object.prototype.hasOwnProperty.call(AUDIO_MANIFEST, preKey)) {
      try {
        if (state.currentAudio) state.currentAudio.pause();
        const audio = new Audio(`audio/${preKey}.mp3`);
        audio.playbackRate = Math.max(0.8, state.rate);
        state.currentAudio = audio;
        await audio.play();
        return;
      } catch (_) {
        // Fall through to live TTS
      }
    }

    if (state.ttsEngine === 'elevenlabs' && state.elApiKey) {
      try {
        if (state.currentAudio) state.currentAudio.pause();
        const { audioUrl } = await fetchElevenLabsAudioWithTimestamps(wordText);
        const audio = new Audio(audioUrl);
        audio.playbackRate = Math.max(0.8, state.rate - 0.05);
        state.currentAudio = audio;
        await audio.play();
        return;
      } catch (_) {
        // Fallback to browser TTS below
      }
    }
    if (!('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(wordText);
    utter.lang = state.lang === 'tc' ? 'zh-TW' : 'zh-CN';
    utter.rate = Math.max(0.75, state.rate - 0.1);
    const voice = pickVoiceForLang(state.lang);
    if (voice) utter.voice = voice;
    window.speechSynthesis.speak(utter);
  }

  // ==================== Navigation & Switching ====================
  function goToPage(index, keepPlaying = false) {
    const book = getBook();
    const clamped = Math.max(0, Math.min(book.pages.length - 1, index));
    const wasPlaying = state.isPlaying && !state.isPaused;
    stopReading();
    state.pageIndex = clamped;
    state.segmentIndex = 0;
    renderPage(true);

    if (keepPlaying || wasPlaying) {
      startReading();
    }
  }

  function jumpToSegment(segIdx, autoPlay = true) {
    const page = getPage();
    const clamped = Math.max(0, Math.min(page.segments.length - 1, segIdx));
    state.segmentIndex = clamped;
    renderSegment();
    if (autoPlay) {
      startReading();
    } else if (state.isPlaying && !state.isPaused) {
      speakCurrentSegment();
    }
  }

  function setLanguage(newLang) {
    if (state.lang === newLang) return;
    const wasPlaying = state.isPlaying && !state.isPaused;
    state.lang = newLang;
    renderUIStaticText();
    if (state.view === 'library') {
      renderLibrary();
    } else {
      renderPage(false);
    }

    if (state.dictVocab && !el.dictModal.classList.contains('hidden')) {
      renderDictModalContent(state.dictVocab);
    }
    if (!el.savedModal.classList.contains('hidden')) {
      renderSavedModalList();
    }
    if (wasPlaying) {
      speakCurrentSegment();
    }
  }

  // ==================== Dictionary & Saved Vocab Modals ====================
  function openDictModal(vocab) {
    if (state.isPlaying && !state.isPaused) {
      pauseReading();
    }
    state.dictVocab = vocab;
    renderDictModalContent(vocab);
    el.dictModal.classList.remove('hidden');
    speakSingleWord(vocab[state.lang]);
  }

  function renderDictModalContent(vocab) {
    const ui = getUI();
    el.dictWord.textContent = vocab[state.lang];
    el.dictPinyin.textContent = vocab.pinyin;
    el.dictMeaning.textContent = vocab.meaning[state.lang];
    el.dictExample.textContent = vocab.example[state.lang];

    const isSaved = state.savedVocabIds.has(vocab.id);
    el.labelSaveWord.textContent = isSaved ? ui.savedWord : ui.saveWord;
  }

  function closeDictModal() {
    el.dictModal.classList.add('hidden');
    state.dictVocab = null;
  }

  function toggleSaveCurrentVocab() {
    if (!state.dictVocab) return;
    const id = state.dictVocab.id;
    if (state.savedVocabIds.has(id)) {
      state.savedVocabIds.delete(id);
    } else {
      state.savedVocabIds.add(id);
    }
    localStorage.setItem('epic_comic_saved_vocab', JSON.stringify([...state.savedVocabIds]));
    updateSavedCountUI();
    renderDictModalContent(state.dictVocab);
  }

  function openSavedModal() {
    if (state.isPlaying && !state.isPaused) {
      pauseReading();
    }
    renderSavedModalList();
    el.savedModal.classList.remove('hidden');
  }

  function renderSavedModalList() {
    const ui = getUI();
    const map = getAllVocabMap();
    el.savedModalList.innerHTML = '';

    if (state.savedVocabIds.size === 0) {
      el.savedModalList.innerHTML = `<div class="empty-saved-msg">${ui.emptySaved}</div>`;
      return;
    }

    [...state.savedVocabIds].forEach((id) => {
      const vocab = map.get(id);
      if (!vocab) return;

      const card = document.createElement('div');
      card.className = 'vocab-card';
      card.innerHTML = `
        <div class="vocab-card-top">
          <div class="vocab-card-left">
            <span class="vocab-card-word">${vocab[state.lang]}</span>
            <span class="vocab-card-pinyin">${vocab.pinyin}</span>
          </div>
          <button type="button" class="vocab-card-speak" aria-label="${ui.pronounce}">🔊</button>
        </div>
        <div class="vocab-card-meaning">${vocab.meaning[state.lang]}</div>
      `;

      card.querySelector('.vocab-card-speak').addEventListener('click', (e) => {
        e.stopPropagation();
        speakSingleWord(vocab[state.lang]);
      });

      card.addEventListener('click', () => {
        el.savedModal.classList.add('hidden');
        openDictModal(vocab);
      });

      el.savedModalList.appendChild(card);
    });
  }

  function openFinishModal() {
    el.finishModal.classList.remove('hidden');
  }

  // ==================== Student Read-Aloud & Instant Feedback Engine ====================
  // Build TC->SC single-character map automatically across ALL books so scoring works
  // even if the browser SpeechRecognition returns Simplified when reading Traditional (or vice versa)
  const tcToScCharMap = new Map();
  getBooks().forEach((book) => {
    book.pages.forEach((p) => {
      p.segments.forEach((s) => {
        if (s.tc.length === s.sc.length) {
          for (let i = 0; i < s.tc.length; i += 1) {
            if (s.tc[i] !== s.sc[i]) tcToScCharMap.set(s.tc[i], s.sc[i]);
          }
        }
      });
    });
  });

  function normalizeChar(ch) {
    return tcToScCharMap.get(ch) || ch;
  }

  function isPunctOrSpace(ch) {
    return /[\s，。！？、；：「」『』“”‘’（）()—…\-,.!?;:'"·]/.test(ch);
  }

  function scoreStudentReading(targetText, spokenText) {
    // Extract non-punctuation characters with their original positions
    const targetItems = [];
    for (let i = 0; i < targetText.length; i += 1) {
      if (!isPunctOrSpace(targetText[i])) {
        targetItems.push({ origIdx: i, ch: targetText[i], norm: normalizeChar(targetText[i]) });
      }
    }

    const spokenNorm = [];
    for (let i = 0; i < spokenText.length; i += 1) {
      if (!isPunctOrSpace(spokenText[i])) {
        spokenNorm.push(normalizeChar(spokenText[i]));
      }
    }

    const m = targetItems.length;
    const n = spokenNorm.length;
    if (m === 0) return { score: 100, matchedSet: new Set(), missedChars: [] };

    // Longest Common Subsequence (LCS) DP table
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = 1; i <= m; i += 1) {
      for (let j = 1; j <= n; j += 1) {
        if (targetItems[i - 1].norm === spokenNorm[j - 1]) {
          dp[i][j] = dp[i - 1][j - 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
        }
      }
    }

    // Backtrack matched target indices
    const matchedSet = new Set();
    let i = m;
    let j = n;
    while (i > 0 && j > 0) {
      if (targetItems[i - 1].norm === spokenNorm[j - 1]) {
        matchedSet.add(targetItems[i - 1].origIdx);
        i -= 1;
        j -= 1;
      } else if (dp[i - 1][j] >= dp[i][j - 1]) {
        i -= 1;
      } else {
        j -= 1;
      }
    }

    const matchedCount = matchedSet.size;
    const score = Math.round((matchedCount / m) * 100);
    const missedChars = targetItems.filter((it) => !matchedSet.has(it.origIdx)).map((it) => it.ch);
    return { score, matchedSet, missedChars };
  }

  function updateMicButtonUI() {
    const isTc = state.lang === 'tc';
    el.btnPracticeMic.classList.toggle('recording', state.isRecording);
    el.micBtnIcon.textContent = state.isRecording ? '⏹' : '🎤';
    el.micBtnLabel.textContent = state.isRecording
      ? (isTc ? '結束並查看反饋' : '结束并查看反馈')
      : (isTc ? '開始錄音朗讀' : '开始录音朗读');
  }

  function resetPracticeView() {
    const page = getPage();
    const seg = getSegment();
    const isTc = state.lang === 'tc';

    el.practiceSegBadge.textContent = isTc
      ? `第 ${page.id} 頁 · 第 ${state.segmentIndex + 1} / ${page.segments.length} 句`
      : `第 ${page.id} 页 · 第 ${state.segmentIndex + 1} / ${page.segments.length} 句`;
    el.practiceTargetText.textContent = seg[state.lang];

    el.practiceLiveBox.classList.add('hidden');
    el.practiceTranscript.textContent = '';
    el.practiceResult.classList.add('hidden');
    el.practiceErrorBox.classList.add('hidden');
    el.btnPracticeReplay.classList.add('hidden');

    if (state.studentAudioUrl) {
      URL.revokeObjectURL(state.studentAudioUrl);
      state.studentAudioUrl = null;
    }
    state.finalTranscript = '';
    state.interimTranscript = '';
    updateMicButtonUI();
  }

  function setCompanionMode(mode) {
    const isPractice = mode === 'practice';
    el.tabAutoRead.classList.toggle('active', !isPractice);
    el.tabAutoRead.setAttribute('aria-selected', String(!isPractice));
    el.tabStudentScore.classList.toggle('active', isPractice);
    el.tabStudentScore.setAttribute('aria-selected', String(isPractice));

    if (isPractice) {
      // Ensure sidebar is visible so students can see the comic + scoring side by side
      if (state.classroomMode) {
        state.classroomMode = false;
        document.body.classList.remove('classroom-mode');
        el.btnClassroomMode.classList.remove('active');
      }
      if (state.isPlaying && !state.isPaused) pauseReading();
      hideVocabSpotlight();
      el.readAlongCard.classList.add('hidden');
      el.vocabDeckCard.classList.add('hidden');
      el.studentPracticePanel.classList.remove('hidden');
      resetPracticeView();
    } else {
      stopStudentRecording(false);
      el.studentPracticePanel.classList.add('hidden');
      el.readAlongCard.classList.remove('hidden');
      el.vocabDeckCard.classList.remove('hidden');
    }
  }

  function openPracticeModal() {
    setCompanionMode('practice');
  }

  function closePracticeModal() {
    setCompanionMode('auto');
  }

  async function startStudentRecording() {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    const isTc = state.lang === 'tc';

    el.practiceErrorBox.classList.add('hidden');
    el.practiceResult.classList.add('hidden');

    if (!SpeechRec) {
      el.practiceErrorBox.textContent = isTc
        ? '目前瀏覽器不支援語音辨識，建議使用 Chrome、Edge 或 Safari 開啟本頁面。'
        : '当前浏览器不支持语音识别，建议使用 Chrome、Edge 或 Safari 打开本页面。';
      el.practiceErrorBox.classList.remove('hidden');
      return;
    }

    state.finalTranscript = '';
    state.interimTranscript = '';
    state.isRecording = true;
    updateMicButtonUI();

    el.practiceLiveBox.classList.remove('hidden');
    el.practiceTranscript.textContent = isTc ? '正在聆聽中，請開始朗讀...' : '正在聆听中，请开始朗读...';

    // Optional audio recording for playback comparison
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        state.recordedChunks = [];
        const recorder = new MediaRecorder(stream);
        recorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) state.recordedChunks.push(e.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((t) => t.stop());
          if (state.recordedChunks.length > 0) {
            const blob = new Blob(state.recordedChunks, { type: 'audio/webm' });
            state.studentAudioUrl = URL.createObjectURL(blob);
            el.btnPracticeReplay.classList.remove('hidden');
          }
        };
        recorder.start();
        state.mediaRecorder = recorder;
      }
    } catch (_) {
      // SpeechRecognition can still run even if MediaRecorder isn't available
    }

    const recognition = new SpeechRec();
    recognition.lang = isTc ? 'zh-TW' : 'zh-CN';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      let finalStr = '';
      let interimStr = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const transcript = event.results[i][0].transcript;
        if (event.results[i].isFinal) finalStr += transcript;
        else interimStr += transcript;
      }
      state.finalTranscript = finalStr;
      state.interimTranscript = interimStr;
      el.practiceTranscript.textContent = (finalStr + interimStr) || (isTc ? '正在聆聽中...' : '正在聆听中...');
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed') {
        el.practiceErrorBox.textContent = isTc
          ? '請在瀏覽器網址列允許「麥克風權限」後再試一次。'
          : '请在浏览器地址栏允许“麦克风权限”后再试一次。';
        el.practiceErrorBox.classList.remove('hidden');
        stopStudentRecording(false);
      }
    };

    recognition.onend = () => {
      if (state.isRecording) {
        // User stopped speaking or recognition ended naturally -> evaluate
        stopStudentRecording(true);
      }
    };

    state.recognition = recognition;
    recognition.start();
  }

  function stopStudentRecording(shouldEvaluate = true) {
    state.isRecording = false;
    updateMicButtonUI();

    if (state.recognition) {
      const rec = state.recognition;
      state.recognition = null;
      rec.onend = null;
      try { rec.stop(); } catch (_) {}
    }

    if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
      try { state.mediaRecorder.stop(); } catch (_) {}
      state.mediaRecorder = null;
    }

    if (shouldEvaluate) {
      const spoken = (state.finalTranscript + state.interimTranscript).trim();
      renderPracticeFeedback(spoken);
    }
  }

  function renderPracticeFeedback(spokenText) {
    const isTc = state.lang === 'tc';
    const page = getPage();
    const seg = getSegment();
    const targetText = seg[state.lang];

    if (!spokenText) {
      el.practiceErrorBox.textContent = isTc
        ? '沒有偵測到語音喔！請靠近麥克風大聲朗讀再試一次。'
        : '没有检测到语音哦！请靠近麦克风大声朗读再试一次。';
      el.practiceErrorBox.classList.remove('hidden');
      return;
    }

    el.practiceErrorBox.classList.add('hidden');
    const { score, matchedSet, missedChars } = scoreStudentReading(targetText, spokenText);

    // Stars & Score Ring Styling
    const scoreRing = el.resultScoreNum.parentElement;
    scoreRing.classList.remove('mid', 'low');
    let starsCount = 1;
    let comment = '';

    if (score >= 90) {
      starsCount = 3;
      comment = isTc
        ? '🌟 太棒了！發音非常清晰準確，語句流暢，給你三顆星！'
        : '🌟 太棒了！发音非常清晰准确，语句流畅，给你三颗星！';
    } else if (score >= 70) {
      starsCount = 2;
      scoreRing.classList.add('mid');
      comment = isTc
        ? '👏 讀得很好喔！大部分字都很準確，再多練習橘色標記的字就滿分了！'
        : '👏 读得很好哦！大部分字都很准确，再多练习橘色标记的字就满分了！';
    } else if (score >= 45) {
      starsCount = 1;
      scoreRing.classList.add('mid');
      const sampleMissed = [...new Set(missedChars)].slice(0, 3).join('、');
      comment = isTc
        ? `💪 不錯的開始！先按「聽示範朗讀」，特別注意「${sampleMissed}」這幾個字再試一次！`
        : `💪 不错的开始！先按“听示范朗读”，特别注意“${sampleMissed}”这几个字再试一次！`;
    } else {
      starsCount = 1;
      scoreRing.classList.add('low');
      comment = isTc
        ? '🌱 勇敢開口最棒！建議先聽一次示範朗讀，跟著慢慢念一遍，我們再挑戰！'
        : '🌱 勇敢开口最棒！建议先听一次示范朗读，跟着慢慢念一遍，我们再挑战！';
    }

    state.totalStars += starsCount;
    localStorage.setItem('epic_student_stars', String(state.totalStars));
    el.starTally.textContent = `⭐ ${state.totalStars}`;

    el.resultScoreNum.textContent = score;
    el.resultStars.textContent = '⭐'.repeat(starsCount) + '☆'.repeat(3 - starsCount);
    el.resultComment.textContent = comment;

    // Character-by-character visual diff
    el.resultDiffChars.innerHTML = '';
    for (let i = 0; i < targetText.length; i += 1) {
      const ch = targetText[i];
      const span = document.createElement('span');
      if (isPunctOrSpace(ch)) {
        span.className = 'diff-char punct';
      } else if (matchedSet.has(i)) {
        span.className = 'diff-char correct';
      } else {
        span.className = 'diff-char missed';
      }
      span.textContent = ch;
      el.resultDiffChars.appendChild(span);
    }

    // Check vocab words contained in this sentence
    const tokens = tokenizeSegmentText(targetText, page.vocab);
    const vocabTokens = tokens.filter((t) => t.type === 'vocab');
    if (vocabTokens.length > 0) {
      el.resultVocabSection.classList.remove('hidden');
      el.resultVocabChips.innerHTML = '';
      const seen = new Set();
      vocabTokens.forEach((tok) => {
        if (seen.has(tok.vocab.id)) return;
        seen.add(tok.vocab.id);

        let allMatched = true;
        for (let k = tok.start; k < tok.end; k += 1) {
          if (!isPunctOrSpace(targetText[k]) && !matchedSet.has(k)) {
            allMatched = false;
            break;
          }
        }
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `result-vocab-chip ${allMatched ? 'ok' : 'retry'}`;
        chip.innerHTML = `${allMatched ? '✅' : '🔁'} ${tok.vocab[state.lang]} 🔊`;
        chip.addEventListener('click', () => speakSingleWord(tok.vocab[state.lang]));
        el.resultVocabChips.appendChild(chip);
      });
    } else {
      el.resultVocabSection.classList.add('hidden');
    }

    el.practiceResult.classList.remove('hidden');
  }

  // ==================== Event Listeners ====================
  function bindEvents() {
    el.btnTc.addEventListener('click', () => setLanguage('tc'));
    el.btnSc.addEventListener('click', () => setLanguage('sc'));

    // Zoom & Classroom Mode controls
    el.btnZoomIn.addEventListener('click', () => {
      state.fitPage = false;
      state.zoomPct = Math.min(180, state.zoomPct + 15);
      applyZoom();
    });
    el.btnZoomOut.addEventListener('click', () => {
      state.fitPage = false;
      state.zoomPct = Math.max(70, state.zoomPct - 15);
      applyZoom();
    });
    el.btnZoomReset.addEventListener('click', () => {
      state.fitPage = false;
      state.zoomPct = 100;
      applyZoom();
    });
    el.btnFitPage.addEventListener('click', () => {
      state.fitPage = !state.fitPage;
      applyZoom();
    });
    el.btnClassroomMode.addEventListener('click', () => {
      state.classroomMode = !state.classroomMode;
      document.body.classList.toggle('classroom-mode', state.classroomMode);
      el.btnClassroomMode.classList.toggle('active', state.classroomMode);
      state.fitPage = false;
      state.zoomPct = 100;
      applyZoom();
    });

    el.btnPinyin.addEventListener('click', () => {
      state.showPinyin = !state.showPinyin;
      el.btnPinyin.classList.toggle('active', state.showPinyin);
      document.body.classList.toggle('hide-pinyin', !state.showPinyin);
    });

    el.btnAutoTurn.addEventListener('click', () => {
      state.autoTurn = !state.autoTurn;
      el.btnAutoTurn.classList.toggle('active', state.autoTurn);
    });

    el.speedSelect.addEventListener('change', (e) => {
      state.rate = parseFloat(e.target.value) || 0.95;
      if (state.isPlaying && !state.isPaused) {
        speakCurrentSegment();
      }
    });

    function handlePlayToggleClick() {
      if (!el.studentPracticePanel.classList.contains('hidden')) {
        setCompanionMode('auto');
      }
      if (state.isPlaying && !state.isPaused) {
        pauseReading();
      } else if (state.isPaused) {
        resumeReading();
      } else {
        startReading();
      }
    }

    el.btnPlayToggle.addEventListener('click', handlePlayToggleClick);
    el.btnStop.addEventListener('click', stopReading);
    if (el.btnCardPlay) el.btnCardPlay.addEventListener('click', handlePlayToggleClick);
    if (el.btnCardStop) el.btnCardStop.addEventListener('click', stopReading);

    el.btnPrevPage.addEventListener('click', () => goToPage(state.pageIndex - 1, false));
    el.btnNextPage.addEventListener('click', () => goToPage(state.pageIndex + 1, false));

    el.btnPrevSeg.addEventListener('click', () => {
      if (state.segmentIndex > 0) {
        jumpToSegment(state.segmentIndex - 1, state.isPlaying && !state.isPaused);
      } else if (state.pageIndex > 0) {
        goToPage(state.pageIndex - 1, false);
      }
    });

    el.btnNextSeg.addEventListener('click', () => {
      const book = getBook();
      const page = getPage();
      if (state.segmentIndex < page.segments.length - 1) {
        jumpToSegment(state.segmentIndex + 1, state.isPlaying && !state.isPaused);
      } else if (state.pageIndex < book.pages.length - 1) {
        goToPage(state.pageIndex + 1, false);
      }
    });

    // Library Navigation Events
    el.btnBackLibrary.addEventListener('click', showLibraryView);
    el.brandLogoHome.addEventListener('click', showLibraryView);
    el.btnFinishLibrary.addEventListener('click', () => {
      el.finishModal.classList.add('hidden');
      showLibraryView();
    });

    // Modals
    el.btnCloseDict.addEventListener('click', closeDictModal);
    el.dictModal.addEventListener('click', (e) => {
      if (e.target === el.dictModal) closeDictModal();
    });
    el.btnDictSpeak.addEventListener('click', () => {
      if (state.dictVocab) speakSingleWord(state.dictVocab[state.lang]);
    });
    el.btnDictSave.addEventListener('click', toggleSaveCurrentVocab);

    el.btnVocabBook.addEventListener('click', openSavedModal);
    el.btnCloseSaved.addEventListener('click', () => el.savedModal.classList.add('hidden'));
    el.savedModal.addEventListener('click', (e) => {
      if (e.target === el.savedModal) el.savedModal.classList.add('hidden');
    });

    // Voice / ElevenLabs Settings Modal
    function openVoiceModal() {
      if (state.isPlaying && !state.isPaused) pauseReading();
      el.elApiKeyInput.value = state.elApiKey;
      el.elModelSelect.value = state.elModelId;
      populateElVoiceDropdown();
      syncEngineModalUI(state.ttsEngine);
      el.elStatusBox.classList.add('hidden');
      el.voiceModal.classList.remove('hidden');
    }

    function syncEngineModalUI(engine) {
      el.btnEngineBrowser.classList.toggle('active', engine === 'browser');
      el.btnEngineElevenlabs.classList.toggle('active', engine === 'elevenlabs');
      el.elevenlabsConfig.classList.toggle('hidden', engine !== 'elevenlabs');
    }

    if (el.btnVoiceSettings) el.btnVoiceSettings.addEventListener('click', openVoiceModal);
    el.btnCloseVoice.addEventListener('click', () => el.voiceModal.classList.add('hidden'));
    el.voiceModal.addEventListener('click', (e) => {
      if (e.target === el.voiceModal) el.voiceModal.classList.add('hidden');
    });

    el.btnEngineBrowser.addEventListener('click', () => {
      state.ttsEngine = 'browser';
      localStorage.setItem('epic_tts_engine', 'browser');
      syncEngineModalUI('browser');
      updateVoiceButtonBadge();
    });

    el.btnEngineElevenlabs.addEventListener('click', () => {
      syncEngineModalUI('elevenlabs');
    });

    el.btnLoadVoices.addEventListener('click', fetchElevenLabsVoices);

    el.btnTestEl.addEventListener('click', async () => {
      const apiKey = el.elApiKeyInput.value.trim();
      if (!apiKey) {
        showElStatus(state.lang === 'tc' ? '請先輸入 API Key。' : '请先输入 API Key。', 'error');
        return;
      }
      state.elApiKey = apiKey;
      state.elVoiceId = el.elVoiceSelect.value;
      state.elModelId = el.elModelSelect.value;
      showElStatus(state.lang === 'tc' ? '正在生成試聽語音...' : '正在生成试听语音...', 'info');
      try {
        const sample = state.lang === 'tc'
          ? '勤能補拙，天資差可以用努力來彌補！'
          : '勤能补拙，天资差可以用努力来弥补！';
        const { audioUrl } = await fetchElevenLabsAudioWithTimestamps(sample);
        const audio = new Audio(audioUrl);
        await audio.play();
        showElStatus(state.lang === 'tc' ? '✅ 試聽播放中！' : '✅ 试听播放中！', 'success');
      } catch (err) {
        showElStatus(`❌ ${err.message}`, 'error');
      }
    });

    el.btnSaveEl.addEventListener('click', () => {
      const apiKey = el.elApiKeyInput.value.trim();
      if (!apiKey) {
        showElStatus(state.lang === 'tc' ? '請先輸入 ElevenLabs API Key。' : '请先输入 ElevenLabs API Key。', 'error');
        return;
      }
      state.ttsEngine = 'elevenlabs';
      state.elApiKey = apiKey;
      state.elVoiceId = el.elVoiceSelect.value;
      state.elModelId = el.elModelSelect.value;
      localStorage.setItem('epic_tts_engine', 'elevenlabs');
      localStorage.setItem('epic_el_api_key', apiKey);
      localStorage.setItem('epic_el_voice_id', state.elVoiceId);
      localStorage.setItem('epic_el_model_id', state.elModelId);
      updateVoiceButtonBadge();
      el.voiceModal.classList.add('hidden');
    });

    // Student Read-Aloud Practice & Feedback Events (Inline Tabs + Dock Toggle)
    el.tabAutoRead.addEventListener('click', () => setCompanionMode('auto'));
    el.tabStudentScore.addEventListener('click', () => setCompanionMode('practice'));
    el.btnDockPractice.addEventListener('click', () => {
      const isCurrentlyOpen = !el.studentPracticePanel.classList.contains('hidden');
      setCompanionMode(isCurrentlyOpen ? 'auto' : 'practice');
    });

    el.btnPracticeDemo.addEventListener('click', () => {
      const book = getBook();
      const page = getPage();
      const seg = getSegment();
      const segKey = `${book.id}_p${page.id}_s${state.segmentIndex}`;
      speakSingleWord(seg[state.lang], segKey);
    });

    el.btnPracticeMic.addEventListener('click', () => {
      if (state.isRecording) {
        stopStudentRecording(true);
      } else {
        startStudentRecording();
      }
    });

    el.btnPracticeReplay.addEventListener('click', () => {
      if (state.studentAudioUrl) {
        const audio = new Audio(state.studentAudioUrl);
        audio.play().catch(() => {});
      }
    });

    el.btnPracticeRetry.addEventListener('click', () => {
      resetPracticeView();
      startStudentRecording();
    });

    el.btnPracticeNext.addEventListener('click', () => {
      const book = getBook();
      const page = getPage();
      if (state.segmentIndex < page.segments.length - 1) {
        state.segmentIndex += 1;
        renderSegment();
        resetPracticeView();
      } else if (state.pageIndex < book.pages.length - 1) {
        goToPage(state.pageIndex + 1, false);
        resetPracticeView();
      } else {
        closePracticeModal();
        openFinishModal();
      }
    });

    el.btnReadAgain.addEventListener('click', () => {
      el.finishModal.classList.add('hidden');
      goToPage(0, true);
    });
    el.btnFinishVocab.addEventListener('click', () => {
      el.finishModal.classList.add('hidden');
      openSavedModal();
    });
    el.finishModal.addEventListener('click', (e) => {
      if (e.target === el.finishModal) el.finishModal.classList.add('hidden');
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        el.btnPlayToggle.click();
      } else if (e.key === 'ArrowRight') {
        goToPage(state.pageIndex + 1, false);
      } else if (e.key === 'ArrowLeft') {
        goToPage(state.pageIndex - 1, false);
      } else if (e.altKey && e.shiftKey && e.code === 'KeyV') {
        // Hidden teacher shortcut (Option/Alt + Shift + V) to open voice settings
        openVoiceModal();
      } else if (e.key === 'Escape') {
        closeDictModal();
        closePracticeModal();
        el.savedModal.classList.add('hidden');
        el.finishModal.classList.add('hidden');
        el.voiceModal.classList.add('hidden');
      }
    });

    if ('speechSynthesis' in window) {
      loadVoices();
      window.speechSynthesis.onvoiceschanged = loadVoices;
    }
  }

  // ==================== Init ====================
  async function init() {
    // Auto-link local ElevenLabs config if present
    if (window.LOCAL_ELEVENLABS_CONFIG && window.LOCAL_ELEVENLABS_CONFIG.apiKey) {
      const cfg = window.LOCAL_ELEVENLABS_CONFIG;
      if (state.elApiKey !== cfg.apiKey) {
        state.elApiKey = cfg.apiKey;
        localStorage.setItem('epic_el_api_key', cfg.apiKey);
      }
      if (cfg.autoEnable) {
        state.ttsEngine = 'elevenlabs';
        localStorage.setItem('epic_tts_engine', 'elevenlabs');
      }
      if (cfg.preferredModelId) {
        state.elModelId = cfg.preferredModelId;
        localStorage.setItem('epic_el_model_id', cfg.preferredModelId);
      }
    }

    bindEvents();
    showLibraryView();

    // Preload user's ElevenLabs voice list automatically in background
    if (state.ttsEngine === 'elevenlabs' && state.elApiKey) {
      el.elApiKeyInput.value = state.elApiKey;
      fetchElevenLabsVoices(Boolean(window.LOCAL_ELEVENLABS_CONFIG && window.LOCAL_ELEVENLABS_CONFIG.preferMaleVoice)).catch(() => {});
    }
  }

  init();
})();
