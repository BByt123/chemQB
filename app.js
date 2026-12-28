(async function () {
  "use strict";

  async function loadBankFile(fileName) {
    try {
      const response = await fetch(new URL(fileName, document.baseURI));
      if (!response.ok) throw new Error(`Could not load ${fileName}.`);
      const data = await response.json();
      if (!Array.isArray(data)) throw new Error(`${fileName} has an invalid format.`);
      return data;
    } catch {
      return [];
    }
  }

  const [documents, quizQuestions] = await Promise.all([
    loadBankFile("question-bank.json"),
    loadBankFile("quiz-questions.json"),
  ]);
  const storageKey = "chemqb-state-v1";
  const questionById = new Map(quizQuestions.map((question) => [question.id, question]));
  const defaultState = { saved: [], theme: "light", recent: [], quizSession: null };

  function sanitizeQuizSession(session) {
    if (!session || !Array.isArray(session.questionIds)) return null;
    const questionIds = [...new Set(session.questionIds.filter((id) => questionById.has(id)))];
    if (questionIds.length === 0) return null;

    const answers = {};
    if (session.answers && typeof session.answers === "object") {
      for (const [id, answer] of Object.entries(session.answers)) {
        if (questionById.has(id) && questionIds.includes(id) && ["A", "B", "C", "D"].includes(answer)) answers[id] = answer;
      }
    }

    const currentIndex = Number.isInteger(session.currentIndex) ? session.currentIndex : 0;
    return {
      id: typeof session.id === "string" ? session.id : `quiz-${Date.now()}`,
      questionIds,
      answers,
      currentIndex: Math.max(0, Math.min(questionIds.length - 1, currentIndex)),
      mode: session.mode === "exam" ? "exam" : "exercise",
      selectedChapters: Array.isArray(session.selectedChapters) ? session.selectedChapters.filter(Number.isInteger) : [],
      includeSamples: session.includeSamples === true,
      startedAt: Number.isFinite(session.startedAt) ? session.startedAt : Date.now(),
      completedAt: Number.isFinite(session.completedAt) ? session.completedAt : null,
    };
  }

  let state;
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey) || "{}");
    state = {
      saved: Array.isArray(parsed.saved) ? parsed.saved.filter((id) => documents.some((document) => document.id === id)) : [],
      theme: parsed.theme === "dark" ? "dark" : "light",
      recent: Array.isArray(parsed.recent) ? parsed.recent.filter((id) => documents.some((document) => document.id === id)) : [],
      quizSession: sanitizeQuizSession(parsed.quizSession),
    };
  } catch {
    state = { ...defaultState };
  }

  const chapterIds = [...new Set(documents.filter((document) => document.chapter !== null).map((document) => document.chapter))].sort((a, b) => a - b);
  const elements = {
    chapterNav: document.getElementById("chapterNav"),
    typeFilters: document.getElementById("typeFilters"),
    documentList: document.getElementById("documentList"),
    search: document.getElementById("searchInput"),
    sort: document.getElementById("sortSelect"),
    resultCount: document.getElementById("resultCount"),
    showingCount: document.getElementById("showingCount"),
    emptyState: document.getElementById("emptyState"),
    clearFilters: document.getElementById("clearFilters"),
    clearChapter: document.getElementById("clearChapter"),
    listTitle: document.getElementById("listTitle"),
    pageTitle: document.getElementById("pageTitle"),
    pageSubtitle: document.getElementById("pageSubtitle"),
    pageHeading: document.querySelector(".page-heading"),
    statsRow: document.querySelector(".stats-row"),
    librarySection: document.querySelector(".library-section"),
    quizWorkspace: document.getElementById("quizWorkspace"),
    breadcrumbView: document.getElementById("breadcrumbView"),
    readerTitle: document.getElementById("readerTitle"),
    readerMeta: document.getElementById("readerMeta"),
    pdfFrame: document.getElementById("pdfFrame"),
    saveButton: document.getElementById("saveButton"),
    downloadLink: document.getElementById("downloadLink"),
    readerStatus: document.getElementById("readerStatus"),
    savedCount: document.getElementById("savedCount"),
    themeButton: document.getElementById("themeButton"),
    settingsDialog: document.getElementById("settingsDialog"),
    settingsSummary: document.getElementById("settingsSummary"),
    dialogStatus: document.getElementById("dialogStatus"),
    quizSetupDialog: document.getElementById("quizSetupDialog"),
    quizTopicSearch: document.getElementById("quizTopicSearch"),
    quizTopicList: document.getElementById("quizTopicList"),
    quizQuestionCount: document.getElementById("quizQuestionCount"),
    includeSampleQuestions: document.getElementById("includeSampleQuestions"),
    quizSetupSummary: document.getElementById("quizSetupSummary"),
    quizSetupError: document.getElementById("quizSetupError"),
    startQuizButton: document.getElementById("startQuizButton"),
    createQuizButton: document.getElementById("createQuizButton"),
    resumeQuizButton: document.getElementById("resumeQuizButton"),
    sidebar: document.getElementById("sidebar"),
    menuButton: document.getElementById("menuButton"),
    mobileScrim: document.getElementById("mobileScrim"),
  };

  let view = "library";
  let selectedChapter = null;
  let selectedType = "all";
  let selectedDocument = null;
  const availableQuizTopics = [...new Map(
    quizQuestions.filter((question) => Number.isInteger(question.chapter)).map((question) => [question.chapter, question.topic])
  )].sort((a, b) => a[0] - b[0]);
  let selectedQuizTopics = new Set(availableQuizTopics.map(([chapter]) => chapter));
  let quizAiQuestionId = null;
  let quizAiMessages = [];
  let quizSourceRevealedFor = null;

  function persist() {
    localStorage.setItem(storageKey, JSON.stringify(state));
  }

  function byId(id) {
    return documents.find((document) => document.id === id);
  }

  function safeText(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]);
  }

  function filterForView() {
    if (view === "samples") return documents.filter((document) => document.kind === "sample");
    if (view === "saved") return documents.filter((document) => state.saved.includes(document.id));
    if (view === "recent") return state.recent.map(byId).filter(Boolean);
    return documents.filter((document) => document.kind === "chapter" || document.kind === "extra");
  }

  function currentResults() {
    const query = elements.search.value.trim().toLowerCase();
    let results = filterForView();
    if (selectedChapter !== null) results = results.filter((document) => document.chapter === selectedChapter);
    if (selectedType === "extra") results = results.filter((document) => document.kind === "extra");
    else if (selectedType !== "all") results = results.filter((document) => document.type === selectedType);
    if (query) {
      results = results.filter((document) => {
        const haystack = `${document.title} ${document.name} ${document.label} ${document.chapter ?? ""} ${document.typeLabel}`.toLowerCase();
        return haystack.includes(query);
      });
    }
    const sortMode = elements.sort.value;
    results.sort((a, b) => {
      if (sortMode === "name") return a.title.localeCompare(b.title, "en");
      if (sortMode === "type") return a.typeLabel.localeCompare(b.typeLabel, "en") || a.order - b.order;
      return a.order - b.order;
    });
    return results;
  }

  function activeChapterCount() {
    return chapterIds.length;
  }

  function renderChapters() {
    elements.chapterNav.innerHTML = chapterIds.map((chapter) => {
      const number = String(chapter).padStart(2, "0");
      const selected = selectedChapter === chapter;
      const chapterTitle = documents.find((document) => document.chapter === chapter)?.chapterTitle || `Chapter ${chapter}`;
      return `<a href="#chapter-${number}" class="chapter-link${selected ? " is-active" : ""}" data-chapter="${chapter}" aria-current="${selected ? "page" : "false"}" title="Chapter ${chapter} · ${safeText(chapterTitle)}"><span class="chapter-number">${number}</span><span class="chapter-name">${safeText(chapterTitle)}</span></a>`;
    }).join("");
    document.getElementById("chapterCount").textContent = activeChapterCount();
    document.getElementById("chapterTotal").textContent = activeChapterCount();
  }

  function renderFilters() {
    const availableTypes = [...new Map(documents.filter((document) => document.kind === "chapter").map((document) => [document.type, { id: document.type, label: document.typeLabel }])).values()];
    const buttons = [{ id: "all", label: "All types" }, ...availableTypes];
    if (selectedChapter === null && view === "library" && documents.some((document) => document.kind === "extra")) {
      buttons.push({ id: "extra", label: "Extra sets" });
    }
    elements.typeFilters.innerHTML = buttons.map((type) => {
      const selected = selectedType === type.id;
      return `<button class="filter-pill${selected ? " is-active" : ""}" type="button" data-type="${safeText(type.id)}" aria-pressed="${selected}">${safeText(type.label)}</button>`;
    }).join("");
  }

  function documentRow(document) {
    let code = "PDF";
    if (document.type === "mcq") code = "MCQ";
    if (document.type === "sq") code = "SQ";
    if (document.type === "arq") code = "A/R";
    if (document.kind === "sample") code = "PPR";
    if (document.kind === "extra") code = "SET";
    const isSelected = selectedDocument === document.id;
    const isSaved = state.saved.includes(document.id);
    return `<article class="document-row${isSelected ? " is-selected" : ""}" data-row="${safeText(document.id)}" aria-selected="${isSelected}">
      <div class="document-main"><span class="doc-type-mark type-${safeText(document.type)}">${code}</span><span class="doc-title-wrap"><a class="doc-title-link" href="#doc-${safeText(document.id)}" data-open="${safeText(document.id)}">${safeText(document.title)}</a><span class="doc-subtitle">${safeText(document.subtitle)}${isSaved ? " · Saved" : ""}</span></span></div>
      <span class="doc-format">${safeText(document.typeLabel)}</span>
      <button class="icon-button doc-open" type="button" data-open="${safeText(document.id)}" aria-label="Open ${safeText(document.title)}" title="Open source PDF"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg></button>
    </article>`;
  }

  function updateViewCopy() {
    const copy = {
      library: { title: "Question library", breadcrumb: "Question library", page: "Chemistry, <span>in practice.</span>", subtitle: "Chapter-by-chapter questions from <em>HKDSE New Chemistry — A Modern View</em>.", list: "Question sets" },
      samples: { title: "Sample papers", breadcrumb: "Sample papers", page: "Past papers, <span>well prepared.</span>", subtitle: "Sample question papers from <em>HKDSE New Chemistry — A Modern View</em>.", list: "Sample papers" },
      saved: { title: "Saved questions", breadcrumb: "Saved questions", page: "Your saved <span>question sets.</span>", subtitle: "A personal reading list, kept on this device.", list: "Saved documents" },
      recent: { title: "Recently opened", breadcrumb: "Recently opened", page: "Pick up <span>where you left off.</span>", subtitle: "Your recently opened source documents, kept on this device.", list: "Recent documents" },
    }[view];
    elements.breadcrumbView.textContent = copy.breadcrumb;
    elements.pageTitle.innerHTML = copy.page;
    elements.pageSubtitle.innerHTML = copy.subtitle;
    elements.listTitle.textContent = copy.list;
    document.title = `${copy.title} · Chemistry question bank`;
    document.querySelectorAll(".nav-link[data-view]").forEach((link) => link.classList.toggle("is-active", link.dataset.view === view));
  }

  function renderList() {
    updateViewCopy();
    if (selectedType === "extra") elements.listTitle.textContent = "Supplementary sets";
    renderChapters();
    renderFilters();
    const results = currentResults();
    elements.resultCount.textContent = `${results.length} ${results.length === 1 ? "document" : "documents"}`;
    elements.documentList.innerHTML = results.map(documentRow).join("");
    elements.documentList.hidden = results.length === 0;
    elements.emptyState.hidden = results.length !== 0;
    elements.showingCount.textContent = results.length ? `Showing ${results.length} ${results.length === 1 ? "document" : "documents"}` : "No matching documents";
    elements.clearChapter.hidden = selectedChapter === null;
    elements.chapterNav.querySelectorAll("[data-chapter]").forEach((link) => link.classList.toggle("is-active", Number(link.dataset.chapter) === selectedChapter));
    document.querySelectorAll("[data-mobile-view]").forEach((link) => {
      if (link.dataset.mobileView === view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.querySelectorAll(".nav-link[data-view]").forEach((link) => {
      if (link.dataset.view === view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    document.getElementById("libraryCount").textContent = documents.length;
    document.getElementById("sampleCount").textContent = documents.filter((document) => document.kind === "sample").length;
    document.getElementById("quizCount").textContent = quizQuestions.length.toLocaleString();
    elements.savedCount.textContent = state.saved.length;
    document.getElementById("questionTotal").textContent = documents.length;
    document.getElementById("paperTotal").textContent = documents.filter((document) => document.kind === "sample").length;
    elements.resumeQuizButton.hidden = !state.quizSession || state.quizSession.completedAt !== null;
  }

  function updateReader(document) {
    if (!document) return;
    selectedDocument = document.id;
    const relativeUrl = encodeURI(document.path);
    const viewUrl = `${relativeUrl}#view=FitH&toolbar=1&navpanes=0`;
    elements.readerTitle.textContent = document.title;
    const chapterMeta = document.chapter === null ? document.kind === "sample" ? "Sample paper" : "Supplementary set" : `Chapter ${document.chapter}`;
    elements.readerMeta.innerHTML = `<span class="meta-pill">${safeText(chapterMeta)}</span><span class="meta-dot">·</span><span class="meta-pill">${safeText(document.typeLabel)}</span><span class="meta-dot">·</span><span>PDF</span>`;
    elements.pdfFrame.innerHTML = `<iframe title="${safeText(document.title)} original source PDF" src="${viewUrl}" loading="lazy"></iframe>`;
    elements.downloadLink.href = relativeUrl;
    elements.downloadLink.removeAttribute("aria-disabled");
    elements.saveButton.disabled = false;
    elements.saveButton.classList.toggle("is-saved", state.saved.includes(document.id));
    elements.saveButton.setAttribute("aria-label", state.saved.includes(document.id) ? "Remove saved question set" : "Save this question set");
    elements.saveButton.title = state.saved.includes(document.id) ? "Remove saved question set" : "Save question set";
    elements.readerStatus.innerHTML = '<span class="status-dot"></span> Original source PDF';
    state.recent = [document.id, ...state.recent.filter((id) => id !== document.id)].slice(0, 12);
    persist();
    const documentHash = `doc-${document.id}`;
    if (location.hash !== `#${documentHash}`) location.hash = documentHash;
    renderList();
  }

  function setView(nextView) {
    if (nextView === "quiz") {
      if (state.quizSession && !state.quizSession.completedAt) showQuizScreen();
      else openQuizSetup();
      closeMobileMenu();
      return;
    }
    if (!["library", "samples", "saved", "recent"].includes(nextView)) return;
    elements.quizWorkspace.hidden = true;
    elements.pageHeading.hidden = false;
    elements.statsRow.hidden = false;
    elements.librarySection.hidden = false;
    view = nextView;
    selectedChapter = null;
    selectedType = "all";
    elements.search.value = "";
    if (nextView === "samples") selectedDocument = documents.find((document) => document.kind === "sample")?.id ?? selectedDocument;
    if (nextView === "saved" && !state.saved.includes(selectedDocument)) selectedDocument = state.saved[0] ?? null;
    if (nextView === "recent" && !state.recent.includes(selectedDocument)) selectedDocument = state.recent[0] ?? null;
    renderList();
    if (selectedDocument && (nextView === "samples" || nextView === "saved" || nextView === "recent")) {
      const document = byId(selectedDocument);
      if (document) updateReader(document);
    }
    location.hash = nextView === "library" ? "library" : nextView;
    closeMobileMenu();
  }

  function closeMobileMenu() {
    elements.sidebar.classList.remove("is-open");
    elements.menuButton.setAttribute("aria-expanded", "false");
    elements.menuButton.setAttribute("aria-label", "Open navigation");
    elements.mobileScrim.hidden = true;
  }

  function openSettings() {
    elements.dialogStatus.textContent = "";
    elements.settingsSummary.textContent = `${state.saved.length} saved ${state.saved.length === 1 ? "set" : "sets"} · ${state.theme === "dark" ? "Dark" : "Light"} appearance`;
    elements.settingsDialog.showModal();
  }

  function matchingQuizQuestions() {
    const includeSamples = elements.includeSampleQuestions.checked;
    return quizQuestions.filter((question) => question.kind === "sample"
      ? includeSamples
      : selectedQuizTopics.has(question.chapter));
  }

  function renderQuizTopics() {
    const query = elements.quizTopicSearch.value.trim().toLowerCase();
    const topicCounts = new Map();
    for (const question of quizQuestions) {
      if (Number.isInteger(question.chapter)) topicCounts.set(question.chapter, (topicCounts.get(question.chapter) || 0) + 1);
    }

    const visibleTopics = availableQuizTopics.filter(([, topic]) => topic.toLowerCase().includes(query));
    elements.quizTopicList.innerHTML = visibleTopics.length
      ? visibleTopics.map(([chapter, topic]) => `<label class="quiz-topic-row"><input type="checkbox" data-quiz-topic="${chapter}"${selectedQuizTopics.has(chapter) ? " checked" : ""}><span class="quiz-topic-name" title="Chapter ${chapter} · ${safeText(topic)}">${safeText(String(chapter).padStart(2, "0"))} · ${safeText(topic)}</span><span class="quiz-topic-count">${topicCounts.get(chapter) || 0}</span></label>`).join("")
      : '<p class="quiz-no-topics">No matching chapters.</p>';
  }

  function updateQuizSetupSummary() {
    const pool = matchingQuizQuestions();
    const requested = elements.quizQuestionCount.value.trim();
    const requestedCount = requested ? Number(requested) : null;
    const invalidCount = requested && (!Number.isInteger(requestedCount) || requestedCount < 1);
    const tooMany = Number.isInteger(requestedCount) && requestedCount > pool.length;
    const selectedTopicCount = selectedQuizTopics.size;
    const sampleCount = quizQuestions.filter((question) => question.kind === "sample").length;
    const eligible = selectedTopicCount > 0 || elements.includeSampleQuestions.checked;
    const includedSources = [];
    if (selectedTopicCount > 0) includedSources.push(`${selectedTopicCount} topics`);
    if (elements.includeSampleQuestions.checked) includedSources.push(`${sampleCount} sample questions`);
    const chosenCount = Number.isInteger(requestedCount) && requestedCount > 0 ? requestedCount : pool.length;

    document.getElementById("sampleQuestionCount").textContent = `${sampleCount} available`;
    elements.quizSetupSummary.textContent = `${chosenCount.toLocaleString()} quiz questions · ${pool.length.toLocaleString()} available${includedSources.length ? ` · ${includedSources.join(" + ")}` : ""}`;
    elements.quizSetupError.textContent = !eligible
      ? "Select at least one topic or include sample-paper questions."
      : invalidCount
        ? "Enter a whole number greater than zero."
        : tooMany
          ? `Only ${pool.length.toLocaleString()} questions match these settings.`
          : "";
    elements.startQuizButton.disabled = !eligible || pool.length === 0 || Boolean(invalidCount) || tooMany;
  }

  function openQuizSetup() {
    if (quizQuestions.length === 0) {
      elements.quizSetupSummary.textContent = "Quiz questions are unavailable. Regenerate quiz-questions.json from the supplied PDFs.";
      elements.quizSetupError.textContent = "";
      elements.startQuizButton.disabled = true;
    } else {
      renderQuizTopics();
      updateQuizSetupSummary();
    }
    if (!elements.quizSetupDialog.open) elements.quizSetupDialog.showModal();
    closeMobileMenu();
  }

  function shuffleQuestions(items) {
    const shuffled = [...items];
    for (let index = shuffled.length - 1; index > 0; index -= 1) {
      const otherIndex = Math.floor(Math.random() * (index + 1));
      [shuffled[index], shuffled[otherIndex]] = [shuffled[otherIndex], shuffled[index]];
    }
    return shuffled;
  }

  function startQuiz() {
    const pool = matchingQuizQuestions();
    const requested = elements.quizQuestionCount.value.trim();
    const requestedCount = requested ? Number(requested) : pool.length;
    if (!pool.length || !Number.isInteger(requestedCount) || requestedCount < 1 || requestedCount > pool.length) {
      updateQuizSetupSummary();
      return;
    }

    const selected = shuffleQuestions(pool).slice(0, requestedCount);
    const mode = document.querySelector('input[name="quizMode"]:checked')?.value;
    state.quizSession = {
      id: `quiz-${Date.now()}`,
      questionIds: selected.map((question) => question.id),
      answers: {},
      currentIndex: 0,
      mode: mode === "exam" ? "exam" : "exercise",
      selectedChapters: [...selectedQuizTopics],
      includeSamples: elements.includeSampleQuestions.checked,
      startedAt: Date.now(),
      completedAt: null,
    };
    quizAiQuestionId = null;
    quizAiMessages = [];
    quizSourceRevealedFor = null;
    persist();
    elements.quizSetupDialog.close();
    location.hash = "quiz";
    showQuizScreen();
  }

  function currentQuizQuestion() {
    const session = state.quizSession;
    return session ? questionById.get(session.questionIds[session.currentIndex]) : null;
  }

  function countQuizAnswers(session) {
    return Object.values(session.answers).filter((answer) => typeof answer === "string" && answer.trim()).length;
  }

  function scoreQuiz(session) {
    return session.questionIds.reduce((score, id) => score + (session.answers[id] === questionById.get(id)?.answer ? 1 : 0), 0);
  }

  function renderQuizScreen() {
    const session = state.quizSession;
    if (!session) return;

    elements.pageHeading.hidden = true;
    elements.statsRow.hidden = true;
    elements.librarySection.hidden = true;
    elements.quizWorkspace.hidden = false;
    elements.breadcrumbView.textContent = "Practice quiz";
    document.title = "Practice quiz · Chemistry question bank";
    document.querySelectorAll(".nav-link[data-view], [data-mobile-view]").forEach((link) => {
      if (link.dataset.view === "quiz" || link.dataset.mobileView === "quiz") link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });

    if (!elements.quizWorkspace.querySelector(".quiz-shell")) {
      elements.quizWorkspace.innerHTML = `<div class="quiz-shell">
        <header class="quiz-shell-header"><div><div class="eyebrow"><span class="eyebrow-line"></span> PRACTICE QUIZ</div><h1 id="quizScreenTitle">Chemistry practice</h1><p class="quiz-shell-meta" id="quizSessionMeta"></p></div><div class="quiz-header-actions"><button class="action-button secondary-action" type="button" data-quiz-action="exit">Save & exit</button><button class="action-button" id="quizFinishButton" type="button" data-quiz-action="finish">Finish quiz</button><button class="action-button secondary-action" id="quizAnotherButton" type="button" data-quiz-action="create" hidden>Create another</button></div></header>
        <section class="quiz-progress-panel" aria-label="Quiz progress"><div class="quiz-progress-copy"><strong id="quizProgressCount">0 / 0 answered</strong><span id="quizProgressLeft">0 remaining</span></div><div class="quiz-progress-track" id="quizProgressTrack" role="progressbar" aria-label="Questions answered" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><div class="quiz-progress-fill" id="quizProgressFill"></div></div><span class="quiz-progress-percent" id="quizProgressPercent">0%</span></section>
        <section class="quiz-result-banner" id="quizResultBanner" hidden></section>
        <div class="quiz-layout"><div class="quiz-main-column">
          <section class="quiz-number-panel" aria-label="Question navigator"><div class="quiz-number-toolbar"><span id="quizNavigatorSummary">QUESTIONS</span><label><span class="sr-only">Question range</span><select class="quiz-range-select" id="quizRangeSelect"></select></label></div><div class="quiz-number-grid" id="quizNumberGrid"></div></section>
          <article class="quiz-question-panel"><div class="quiz-question-topline"><div class="quiz-question-position"><span id="quizPositionLabel">QUESTION 1 / 1</span><strong id="quizTopicLabel"></strong></div><span class="quiz-source-tag" id="quizSourceTag"></span></div><div class="quiz-prompt" id="quizPrompt"></div><fieldset class="quiz-choice-group" id="quizChoiceGroup" aria-label="Select your answer"></fieldset><div id="quizFeedback"></div><div class="quiz-question-actions"><button class="action-button secondary-action" id="quizPreviousButton" type="button" data-quiz-action="previous">Previous</button><span id="quizAnswerHint">Choose an answer to record your response.</span><button class="action-button" id="quizNextButton" type="button" data-quiz-action="next">Next</button></div></article>
          <section class="quiz-ai-panel" aria-labelledby="quizAiTitle"><div class="quiz-ai-head"><div class="quiz-ai-title"><span class="quiz-ai-mark" aria-hidden="true">DS</span><span><strong id="quizAiTitle">DeepSeek tutor</strong><small>Ask about this question</small></span></div><button class="text-button" id="quizAiToggle" type="button" data-quiz-action="toggle-ai" aria-expanded="false" aria-controls="quizAiBody">Open tutor</button></div><div class="quiz-ai-body" id="quizAiBody" hidden><div class="quiz-ai-key-row"><label class="quiz-ai-key-field" for="quizAiKey">DeepSeek API key<input id="quizAiKey" type="password" autocomplete="off" spellcheck="false" placeholder="Enter your API key"></label><button class="action-button secondary-action" id="quizAiSaveKey" type="button" data-quiz-action="save-key">Use this key</button><button class="text-button" type="button" data-quiz-action="clear-key">Clear</button></div><p class="quiz-ai-note">DeepSeek receives the extracted question and option text, your selected option, and your message. It does not receive the PDF diagram. Your key stays in this browser tab for this session and is excluded from backups. DeepSeek API usage may be billed to your account.</p><div class="quiz-ai-messages" id="quizAiMessages" aria-live="polite"></div><label class="sr-only" for="quizAiPrompt">Ask DeepSeek about this question</label><div class="quiz-ai-compose"><textarea class="quiz-ai-input" id="quizAiPrompt" rows="2" maxlength="1600" placeholder="Ask for a hint or concept explanation…"></textarea><button class="action-button" id="quizAiAsk" type="button" data-quiz-action="ask-ai">Ask DeepSeek</button></div><p class="quiz-ai-status" id="quizAiStatus" role="status"></p></div></section>
        </div><aside class="quiz-source-panel" aria-label="Original question and answer choices"><div class="quiz-source-head"><strong id="quizSourceTitle">Original source</strong><a id="quizSourceLink" href="#" target="_blank" rel="noopener">Open PDF ↗</a></div><div class="quiz-source-notice" id="quizSourceNotice" hidden><span>The printed PDF may show its answer key.</span><button class="action-button secondary-action" type="button" data-quiz-action="show-source">Open source page</button></div><iframe class="quiz-source-frame" id="quizSourceFrame" title="Original chemistry question from the source PDF"></iframe></aside></div>
      </div>`;
    }

    const question = currentQuizQuestion();
    if (!question) return;
    const currentIndex = session.currentIndex;
    const total = session.questionIds.length;
    const answered = countQuizAnswers(session);
    const submitted = session.completedAt !== null;
    const selected = session.answers[question.id] || "";
    const percent = total ? Math.floor((answered / total) * 100) : 0;
    const groupStart = Math.floor(currentIndex / 24) * 24;
    const groupEnd = Math.min(groupStart + 24, total);

    if (!elements.quizWorkspace.querySelector("#quizNavigatorSummary")) return;
    document.getElementById("quizScreenTitle").textContent = submitted ? "Quiz results" : "Chemistry practice";
    document.getElementById("quizSessionMeta").textContent = `${total.toLocaleString()} questions · ${session.mode === "exam" ? "Exam mode" : "Exercise mode"}`;
    document.getElementById("quizProgressCount").textContent = `${answered.toLocaleString()} / ${total.toLocaleString()} answered`;
    document.getElementById("quizProgressLeft").textContent = `${(total - answered).toLocaleString()} remaining`;
    document.getElementById("quizProgressPercent").textContent = `${percent}%`;
    document.getElementById("quizProgressFill").style.width = `${answered > 0 ? Math.max(percent, 1) : 0}%`;
    const progressTrack = document.getElementById("quizProgressTrack");
    progressTrack.setAttribute("aria-valuemax", String(total));
    progressTrack.setAttribute("aria-valuenow", String(answered));
    progressTrack.setAttribute("aria-valuetext", `${answered} of ${total} questions answered`);

    const resultBanner = document.getElementById("quizResultBanner");
    resultBanner.hidden = !submitted;
    if (submitted) {
      const correct = scoreQuiz(session);
      resultBanner.innerHTML = `<div><strong>${correct.toLocaleString()} / ${total.toLocaleString()} correct</strong><span>${answered.toLocaleString()} answered · ${(total - answered).toLocaleString()} left blank</span></div><span>${total ? Math.round((correct / total) * 100) : 0}%</span>`;
    }

    document.getElementById("quizNavigatorSummary").textContent = `QUESTIONS ${groupStart + 1}–${groupEnd} OF ${total.toLocaleString()}`;
    const rangeSelect = document.getElementById("quizRangeSelect");
    const groupCount = Math.ceil(total / 24);
    rangeSelect.innerHTML = Array.from({ length: groupCount }, (_, group) => {
      const first = group * 24 + 1;
      const last = Math.min(first + 23, total);
      return `<option value="${group}"${group === Math.floor(currentIndex / 24) ? " selected" : ""}>${first}–${last}</option>`;
    }).join("");
    document.getElementById("quizNumberGrid").innerHTML = session.questionIds.slice(groupStart, groupEnd).map((id, offset) => {
      const index = groupStart + offset;
      const answer = session.answers[id];
      const targetQuestion = questionById.get(id);
      const correct = submitted && answer === targetQuestion?.answer;
      const incorrect = submitted && Boolean(answer) && !correct;
      const status = answer ? `, answered ${answer}` : ", unanswered";
      const resultClass = correct ? " is-correct" : incorrect ? " is-incorrect" : "";
      return `<button class="quiz-number${index === currentIndex ? " is-current" : ""}${answer ? " is-answered" : ""}${resultClass}" type="button" data-quiz-action="jump" data-question-index="${index}" aria-label="Question ${index + 1}${status}"${index === currentIndex ? ' aria-current="step"' : ""}>${index + 1}</button>`;
    }).join("");

    document.getElementById("quizPositionLabel").textContent = `QUESTION ${currentIndex + 1} / ${total}`;
    document.getElementById("quizTopicLabel").textContent = question.topic;
    document.getElementById("quizSourceTag").textContent = question.code;
    document.getElementById("quizPrompt").textContent = question.prompt;
    const choiceGroup = document.getElementById("quizChoiceGroup");
    choiceGroup.innerHTML = question.options.map((option) => {
      const isCorrect = (submitted || (session.mode === "exercise" && selected)) && option.id === question.answer;
      const isIncorrect = selected === option.id && !isCorrect && (submitted || session.mode === "exercise");
      const optionText = option.text || "Refer to the source PDF for this visual option.";
      return `<button class="quiz-choice${selected === option.id ? " is-selected" : ""}${isCorrect ? " is-correct" : ""}${isIncorrect ? " is-incorrect" : ""}" type="button" data-quiz-action="answer" data-answer="${safeText(option.id)}" aria-pressed="${selected === option.id}"${submitted ? " disabled" : ""}><span class="quiz-choice-letter">${safeText(option.id)}</span><span>${safeText(optionText)}</span></button>`;
    }).join("");

    const showFeedback = Boolean(selected) && (submitted || session.mode === "exercise");
    const feedback = document.getElementById("quizFeedback");
    if (showFeedback) {
      const isCorrect = selected === question.answer;
      const explanation = question.explanation || "Open the source PDF to review the complete answer key.";
      feedback.innerHTML = `<div class="quiz-feedback${isCorrect ? "" : " is-incorrect"}"><strong>${isCorrect ? "Correct" : `Answer ${question.answer}`}</strong><span>${safeText(explanation)}</span></div>`;
    } else if (submitted && !selected) {
      feedback.innerHTML = `<div class="quiz-feedback is-unanswered"><strong>Not answered</strong><span>The correct answer is ${question.answer}. ${safeText(question.explanation || "Open the source PDF to review the complete answer key.")}</span></div>`;
    } else {
      feedback.innerHTML = "";
    }

    document.getElementById("quizPreviousButton").disabled = currentIndex === 0;
    const nextButton = document.getElementById("quizNextButton");
    nextButton.textContent = currentIndex === total - 1 ? submitted ? "Submitted" : "Finish quiz" : "Next";
    nextButton.disabled = submitted && currentIndex === total - 1;
    document.getElementById("quizFinishButton").hidden = submitted;
    document.getElementById("quizAnotherButton").hidden = !submitted;
    document.getElementById("quizAnswerHint").textContent = submitted
      ? "Submitted answers are locked."
      : session.mode === "exam"
        ? "Answers are revealed after you finish."
        : "Choose an answer to see feedback.";

    document.getElementById("quizSourceTitle").textContent = question.sourceTitle;
    const sourceUrl = encodeURI(question.sourcePath);
    const showSource = session.mode !== "exam" || submitted || quizSourceRevealedFor === question.id;
    const sourceLink = document.getElementById("quizSourceLink");
    sourceLink.href = sourceUrl;
    sourceLink.hidden = !showSource;
    document.getElementById("quizSourceNotice").hidden = showSource;
    const sourceFrame = document.getElementById("quizSourceFrame");
    sourceFrame.hidden = !showSource;
    const sourcePageUrl = `${sourceUrl}#page=${question.sourcePage}&view=FitH&toolbar=1&navpanes=0`;
    if (sourceFrame.dataset.source !== `${question.sourceId}:${question.sourcePage}`) {
      sourceFrame.dataset.source = `${question.sourceId}:${question.sourcePage}`;
      sourceFrame.src = sourcePageUrl;
    }

    if (quizAiQuestionId !== question.id) {
      quizAiQuestionId = question.id;
      quizAiMessages = [];
      document.getElementById("quizAiMessages").replaceChildren();
      document.getElementById("quizAiPrompt").value = "";
      document.getElementById("quizAiStatus").textContent = "";
    }
    const storedKey = getDeepSeekKey();
    document.getElementById("quizAiKey").value = storedKey;
  }

  function showQuizScreen() {
    if (!state.quizSession) {
      openQuizSetup();
      return;
    }
    view = "quiz";
    renderQuizScreen();
    if (!location.hash.startsWith("#quiz")) location.hash = "quiz";
  }

  function exitQuiz() {
    elements.quizWorkspace.hidden = true;
    elements.pageHeading.hidden = false;
    elements.statsRow.hidden = false;
    elements.librarySection.hidden = false;
    quizAiQuestionId = null;
    quizAiMessages = [];
    location.hash = "library";
    view = "library";
    renderList();
  }

  function finishQuiz() {
    if (!state.quizSession || state.quizSession.completedAt) return;
    state.quizSession.completedAt = Date.now();
    persist();
    renderQuizScreen();
  }

  function getDeepSeekKey() {
    try {
      return sessionStorage.getItem("chemqb-deepseek-key-v1") || "";
    } catch {
      return "";
    }
  }

  function addQuizAiMessage(role, content) {
    quizAiMessages.push({ role, content });
    const message = document.createElement("p");
    message.className = `quiz-ai-message${role === "assistant" ? " is-assistant" : ""}`;
    message.textContent = content;
    document.getElementById("quizAiMessages").append(message);
    message.scrollIntoView({ block: "nearest" });
  }

  async function askDeepSeek() {
    const key = getDeepSeekKey();
    const question = currentQuizQuestion();
    const promptField = document.getElementById("quizAiPrompt");
    const status = document.getElementById("quizAiStatus");
    const request = promptField.value.trim();
    if (!key) {
      status.className = "quiz-ai-status is-error";
      status.textContent = "Enter and use your DeepSeek API key first.";
      return;
    }
    if (!question || !request) {
      status.className = "quiz-ai-status is-error";
      status.textContent = "Write a question for DeepSeek first.";
      return;
    }

    const session = state.quizSession;
    const selectedAnswer = session.answers[question.id];
    const mayReviewAnswer = Boolean(session.completedAt || (session.mode === "exercise" && selectedAnswer));
    const context = [
      `Question ${question.code} from ${question.topic}.`,
      question.prompt,
      `Options:\n${question.options.map((option) => `${option.id}. ${option.text || "visual option shown in the source PDF"}`).join("\n")}`,
      selectedAnswer ? `The learner selected option ${selectedAnswer}.` : "The learner has not selected an option yet.",
      mayReviewAnswer ? `Correct answer: ${question.answer}. Source explanation: ${question.explanation || "No text explanation is available."}` : "",
      `Learner request: ${request}`,
    ].filter(Boolean).join("\n\n");
    const systemMessage = mayReviewAnswer
      ? "You are a concise chemistry tutor helping a Hong Kong DSE student review a multiple-choice or assertion-reason question. Explain the chemistry, address the learner's request, and use the supplied answer key only when it helps. Do not claim the source says something it does not."
      : "You are a chemistry tutor helping a Hong Kong DSE student during an active multiple-choice or assertion-reason quiz. Explain the relevant chemistry and offer a small hint. Do not state the correct answer letter or directly solve the question before the learner submits the quiz. Be concise and accurate.";
    const askButton = document.getElementById("quizAiAsk");
    askButton.disabled = true;
    status.className = "quiz-ai-status";
    status.textContent = "Asking DeepSeek…";
    addQuizAiMessage("user", request);
    promptField.value = "";

    try {
      const response = await fetch("https://api.deepseek.com/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
        body: JSON.stringify({
          model: "deepseek-flash",
          stream: false,
          thinking: { type: "disabled" },
          max_tokens: 500,
          messages: [
            { role: "system", content: systemMessage },
            ...quizAiMessages.slice(-7, -1),
            { role: "user", content: context },
          ],
        }),
        signal: AbortSignal.timeout(45000),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error?.message || `DeepSeek returned HTTP ${response.status}.`);
      const responseMessage = payload.choices?.[0]?.message;
      if (responseMessage?.refusal) throw new Error(responseMessage.refusal);
      const answer = responseMessage?.content?.trim();
      if (!answer) throw new Error("DeepSeek returned an empty response.");
      addQuizAiMessage("assistant", answer);
      status.className = "quiz-ai-status is-success";
      status.textContent = "Response from DeepSeek.";
    } catch (error) {
      status.className = "quiz-ai-status is-error";
      status.textContent = error instanceof Error ? error.message : "Could not reach DeepSeek.";
    } finally {
      askButton.disabled = false;
    }
  }

  function handleQuizAction(button) {
    const session = state.quizSession;
    const action = button.dataset.quizAction;
    if (action === "show-source") {
      quizSourceRevealedFor = currentQuizQuestion()?.id ?? null;
      renderQuizScreen();
    } else if (action === "exit") {
      exitQuiz();
    } else if (action === "finish") {
      finishQuiz();
    } else if (action === "create") {
      openQuizSetup();
    } else if (action === "previous" && session && session.currentIndex > 0) {
      session.currentIndex -= 1;
      persist();
      renderQuizScreen();
    } else if (action === "next" && session) {
      if (session.currentIndex === session.questionIds.length - 1) {
        finishQuiz();
      } else {
        session.currentIndex += 1;
        persist();
        renderQuizScreen();
      }
    } else if (action === "jump" && session) {
      session.currentIndex = Number(button.dataset.questionIndex);
      persist();
      renderQuizScreen();
    } else if (action === "answer" && session && !session.completedAt) {
      const question = currentQuizQuestion();
      if (question && ["A", "B", "C", "D"].includes(button.dataset.answer)) {
        session.answers[question.id] = button.dataset.answer;
        persist();
        renderQuizScreen();
      }
    } else if (action === "toggle-ai") {
      const body = document.getElementById("quizAiBody");
      const expanded = body.hidden;
      body.hidden = !expanded;
      button.setAttribute("aria-expanded", String(expanded));
      button.textContent = expanded ? "Close tutor" : "Open tutor";
      if (expanded) document.getElementById("quizAiPrompt").focus();
    } else if (action === "save-key") {
      const key = document.getElementById("quizAiKey").value.trim();
      const status = document.getElementById("quizAiStatus");
      if (!key) {
        status.className = "quiz-ai-status is-error";
        status.textContent = "Enter a DeepSeek API key first.";
        return;
      }
      try {
        sessionStorage.setItem("chemqb-deepseek-key-v1", key);
        status.className = "quiz-ai-status is-success";
        status.textContent = "Key is ready for this browser session.";
      } catch {
        status.className = "quiz-ai-status is-error";
        status.textContent = "This browser could not store the key for this session.";
      }
    } else if (action === "clear-key") {
      try {
        sessionStorage.removeItem("chemqb-deepseek-key-v1");
      } catch {
        // The visible field is still cleared if session storage is unavailable.
      }
      document.getElementById("quizAiKey").value = "";
      const status = document.getElementById("quizAiStatus");
      status.className = "quiz-ai-status";
      status.textContent = "Session key cleared.";
    } else if (action === "ask-ai") {
      void askDeepSeek();
    }
  }

  function applyHash() {
    const hash = location.hash.slice(1);
    if (hash === "quiz") {
      view = "quiz";
      if (state.quizSession) showQuizScreen();
      else openQuizSetup();
      return;
    }
    elements.quizWorkspace.hidden = true;
    elements.pageHeading.hidden = false;
    elements.statsRow.hidden = false;
    elements.librarySection.hidden = false;
    if (hash.startsWith("doc-")) {
      const document = byId(hash.slice(4));
      if (document) {
        view = document.kind === "sample" ? "samples" : "library";
        selectedChapter = document.chapter;
        selectedType = document.kind === "extra" ? "extra" : document.kind === "chapter" ? document.type : "all";
        elements.search.value = "";
        updateReader(document);
      }
      return;
    }
    if (hash.startsWith("chapter-")) {
      const chapter = Number(hash.slice("chapter-".length));
      if (chapterIds.includes(chapter)) {
        view = "library";
        selectedChapter = chapter;
        selectedType = "all";
        elements.search.value = "";
        renderList();
        return;
      }
    }
    if (["library", "samples", "saved", "recent"].includes(hash)) {
      view = hash;
      selectedChapter = null;
      selectedType = "all";
      renderList();
    }
  }

  document.addEventListener("click", (event) => {
    const quizAction = event.target.closest("[data-quiz-action]");
    if (quizAction) {
      handleQuizAction(quizAction);
      return;
    }
    const viewLink = event.target.closest(".nav-link[data-view]");
    if (viewLink) {
      event.preventDefault();
      setView(viewLink.dataset.view);
      return;
    }
    const chapterLink = event.target.closest("[data-chapter]");
    if (chapterLink) {
      event.preventDefault();
      selectedChapter = Number(chapterLink.dataset.chapter);
      view = "library";
      selectedType = "all";
      elements.search.value = "";
      location.hash = `chapter-${String(selectedChapter).padStart(2, "0")}`;
      renderList();
      closeMobileMenu();
      return;
    }
    const typeButton = event.target.closest("[data-type]");
    if (typeButton) {
      selectedType = typeButton.dataset.type;
      renderList();
      return;
    }
    const openButton = event.target.closest("[data-open]");
    if (openButton) {
      event.preventDefault();
      const document = byId(openButton.dataset.open);
      if (document) updateReader(document);
      return;
    }
    const row = event.target.closest("[data-row]");
    if (row) {
      const document = byId(row.dataset.row);
      if (document) updateReader(document);
      return;
    }
    if (event.target.closest("#clearFilters")) {
      selectedChapter = null;
      selectedType = "all";
      elements.search.value = "";
      renderList();
      return;
    }
    if (event.target.closest("#clearChapter")) {
      event.preventDefault();
      selectedChapter = null;
      location.hash = view;
      renderList();
    }
  });

  elements.search.addEventListener("input", renderList);
  elements.sort.addEventListener("change", renderList);
  elements.saveButton.addEventListener("click", () => {
    if (!selectedDocument) return;
    if (state.saved.includes(selectedDocument)) {
      state.saved = state.saved.filter((id) => id !== selectedDocument);
    } else {
      state.saved.unshift(selectedDocument);
    }
    persist();
    renderList();
    const isSaved = state.saved.includes(selectedDocument);
    elements.saveButton.classList.toggle("is-saved", isSaved);
    elements.saveButton.setAttribute("aria-label", isSaved ? "Remove saved question set" : "Save this question set");
    elements.saveButton.title = isSaved ? "Remove saved question set" : "Save question set";
    if (view === "saved") renderList();
  });

  elements.themeButton.addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = state.theme;
    elements.themeButton.setAttribute("aria-label", state.theme === "dark" ? "Switch to light appearance" : "Switch to dark appearance");
    persist();
  });

  document.getElementById("backupButton").addEventListener("click", openSettings);
  elements.createQuizButton.addEventListener("click", openQuizSetup);
  elements.resumeQuizButton.addEventListener("click", showQuizScreen);
  document.getElementById("quizSetupClose").addEventListener("click", () => elements.quizSetupDialog.close());
  document.getElementById("selectQuizTopics").addEventListener("click", () => {
    selectedQuizTopics = new Set(availableQuizTopics.map(([chapter]) => chapter));
    renderQuizTopics();
    updateQuizSetupSummary();
  });
  document.getElementById("clearQuizTopics").addEventListener("click", () => {
    selectedQuizTopics.clear();
    renderQuizTopics();
    updateQuizSetupSummary();
  });
  document.getElementById("allQuizQuestions").addEventListener("click", () => {
    elements.quizQuestionCount.value = "";
    updateQuizSetupSummary();
  });
  elements.quizTopicSearch.addEventListener("input", renderQuizTopics);
  elements.quizTopicList.addEventListener("change", (event) => {
    const topicCheckbox = event.target.closest("[data-quiz-topic]");
    if (!topicCheckbox) return;
    const chapter = Number(topicCheckbox.dataset.quizTopic);
    if (topicCheckbox.checked) selectedQuizTopics.add(chapter);
    else selectedQuizTopics.delete(chapter);
    updateQuizSetupSummary();
  });
  elements.quizQuestionCount.addEventListener("input", updateQuizSetupSummary);
  elements.includeSampleQuestions.addEventListener("change", updateQuizSetupSummary);
  document.querySelectorAll('input[name="quizMode"]').forEach((input) => input.addEventListener("change", updateQuizSetupSummary));
  elements.startQuizButton.addEventListener("click", startQuiz);
  elements.quizWorkspace.addEventListener("change", (event) => {
    if (event.target.id !== "quizRangeSelect" || !state.quizSession) return;
    state.quizSession.currentIndex = Number(event.target.value) * 24;
    persist();
    renderQuizScreen();
  });
  document.getElementById("dialogClose").addEventListener("click", () => elements.settingsDialog.close());
  document.getElementById("exportBackup").addEventListener("click", () => {
    const backup = { format: "chemqb-backup", version: 1, saved: state.saved, theme: state.theme, recent: state.recent, quizSession: state.quizSession, exportedAt: new Date().toISOString() };
    const objectUrl = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = "chemistry-question-bank-backup.json";
    anchor.click();
    URL.revokeObjectURL(objectUrl);
    elements.dialogStatus.textContent = "Backup downloaded.";
  });

  document.getElementById("importFile").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const backup = JSON.parse(await file.text());
      if (backup.format !== "chemqb-backup" || !Array.isArray(backup.saved)) throw new Error("This file is not a Chemistry Question Bank backup.");
      state.saved = [...new Set(backup.saved.filter((id) => documents.some((document) => document.id === id)))];
      state.recent = Array.isArray(backup.recent) ? [...new Set(backup.recent.filter((id) => documents.some((document) => document.id === id)))] : [];
      state.quizSession = sanitizeQuizSession(backup.quizSession);
      state.theme = backup.theme === "dark" ? "dark" : "light";
      document.documentElement.dataset.theme = state.theme;
      elements.themeButton.setAttribute("aria-label", state.theme === "dark" ? "Switch to light appearance" : "Switch to dark appearance");
      persist();
      renderList();
      if (selectedDocument) updateReader(byId(selectedDocument));
      elements.settingsSummary.textContent = `${state.saved.length} saved ${state.saved.length === 1 ? "set" : "sets"} · ${state.theme === "dark" ? "Dark" : "Light"} appearance`;
      elements.dialogStatus.textContent = "Backup restored on this device.";
    } catch (error) {
      elements.dialogStatus.textContent = error instanceof Error ? error.message : "Could not read this backup file.";
    }
    event.target.value = "";
  });

  elements.menuButton.addEventListener("click", () => {
    const isOpen = elements.sidebar.classList.toggle("is-open");
    elements.menuButton.setAttribute("aria-expanded", String(isOpen));
    elements.menuButton.setAttribute("aria-label", isOpen ? "Close navigation" : "Open navigation");
    elements.mobileScrim.hidden = !isOpen;
  });
  document.querySelectorAll("[data-mobile-view]").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      setView(link.dataset.mobileView);
    });
  });
  elements.mobileScrim.addEventListener("click", closeMobileMenu);
  document.addEventListener("keydown", (event) => {
    if (event.key === "/" && !event.metaKey && !event.ctrlKey && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) {
      event.preventDefault();
      elements.search.focus();
    }
    if (event.key === "Escape") closeMobileMenu();
  });
  window.addEventListener("hashchange", applyHash);

  document.documentElement.dataset.theme = state.theme;
  elements.themeButton.setAttribute("aria-label", state.theme === "dark" ? "Switch to light appearance" : "Switch to dark appearance");
  if (documents.length === 0) {
    elements.pageSubtitle.textContent = "No question-bank documents were found. Check that the source PDFs are present beside the website.";
    elements.documentList.hidden = true;
    elements.emptyState.hidden = false;
    elements.emptyState.querySelector("strong").textContent = "Question bank data is missing";
    return;
  }
  renderList();
  const initialHash = location.hash.slice(1);
  applyHash();
  if (view === "quiz") return;
  if (!initialHash.startsWith("doc-") && view === "samples") updateReader(documents.find((document) => document.kind === "sample"));
  else if (selectedChapter !== null) updateReader(documents.find((document) => document.chapter === selectedChapter));
  else if (documents.length) updateReader(documents[0]);
}());
