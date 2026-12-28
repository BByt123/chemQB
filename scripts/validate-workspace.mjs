import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

const html = await readFile("index.html", "utf8");
const script = await readFile("app.js", "utf8");
const questions = JSON.parse(await readFile("quiz-questions.json", "utf8"));
const documents = JSON.parse(await readFile("question-bank.json", "utf8"));
const ids = new Set(questions.map((question) => question.id));
const sampleQuestions = questions.filter((question) => question.kind === "sample");
const chapterIds = new Set(questions.filter((question) => Number.isInteger(question.chapter)).map((question) => question.chapter));
const storageKey = "chemqb-state-v1";
const stored = new Map([[storageKey, JSON.stringify({
  saved: [],
  theme: "light",
  recent: [],
  quizSession: {
    id: "resume-test",
    questionIds: questions.slice(0, 25).map((question) => question.id),
    answers: { [questions[0].id]: "A" },
    currentIndex: 24,
    mode: "exam",
    selectedChapters: [1],
    includeSamples: false,
    startedAt: 1,
    completedAt: null,
  },
})]]);
const selectors = new Map();

function makeElement(selector) {
  let innerHTML = "";
  return {
    selector,
    hidden: false,
    disabled: false,
    value: "",
    textContent: "",
    get innerHTML() { return innerHTML; },
    set innerHTML(markup) {
      innerHTML = markup;
      for (const match of markup.matchAll(/\bid="([^"]+)"/g)) {
        const selector = `#${match[1]}`;
        if (!selectors.has(selector)) selectors.set(selector, makeElement(selector));
        const tag = markup.match(new RegExp(`<[^>]*\\bid="${match[1]}"[^>]*>`))?.[0] || "";
        selectors.get(selector).hidden = /\shidden(?:\s|>|$)/.test(tag);
      }
    },
    dataset: {},
    style: {},
    attributes: {},
    className: "",
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    listeners: new Map(),
    children: [],
    addEventListener(type, callback) { this.listeners.set(type, callback); },
    setAttribute(name, value) { this.attributes[name] = String(value); },
    removeAttribute(name) { delete this.attributes[name]; },
    getAttribute(name) { return this.attributes[name] ?? null; },
    append(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    querySelector(query) {
      if (query.startsWith("#") && innerHTML.includes(`id="${query.slice(1)}"`)) {
        const selector = query;
        if (!selectors.has(selector)) selectors.set(selector, makeElement(selector));
        return selectors.get(selector);
      }
      if (query.startsWith(".") && innerHTML.includes(`class="${query.slice(1)}"`)) {
        const selector = `${this.selector} ${query}`;
        if (!selectors.has(selector)) selectors.set(selector, makeElement(selector));
        return selectors.get(selector);
      }
      return null;
    },
    querySelectorAll() { return []; },
    showModal() { this.open = true; },
    close() { this.open = false; },
    focus() {},
    scrollIntoView() {},
  };
}

const documentElement = makeElement("documentElement");
const documentObject = {
  baseURI: "http://localhost/",
  title: "",
  activeElement: { tagName: "BODY" },
  documentElement,
  listeners: new Map(),
  getElementById(id) {
    const selector = `#${id}`;
    if (!selectors.has(selector)) selectors.set(selector, makeElement(selector));
    return selectors.get(selector);
  },
  querySelector(selector) {
    if (!selectors.has(selector)) selectors.set(selector, makeElement(selector));
    return selectors.get(selector);
  },
  querySelectorAll(selector) { return [this.querySelector(selector)]; },
  addEventListener(type, callback) { this.listeners.set(type, callback); },
  createElement(name) { return makeElement(name); },
};
const windowObject = { location: { hash: "#quiz" }, listeners: new Map(), addEventListener(type, callback) { this.listeners.set(type, callback); } };
const sessionValues = new Map();
const apiRequests = [];
const context = {
  document: documentObject,
  window: windowObject,
  location: windowObject.location,
  localStorage: {
    getItem(key) { return stored.get(key) ?? null; },
    setItem(key, value) { stored.set(key, value); },
  },
  sessionStorage: {
    getItem(key) { return sessionValues.get(key) ?? null; },
    setItem(key, value) { sessionValues.set(key, value); },
    removeItem(key) { sessionValues.delete(key); },
  },
  fetch: async (url, init) => {
    if (String(url).includes("api.deepseek.com")) {
      apiRequests.push({ headers: init.headers, body: JSON.parse(init.body) });
      return { ok: true, json: async () => ({ choices: [{ message: { content: "Study the relationship between the two statements." } }] }) };
    }
    return { ok: true, json: async () => String(url).includes("quiz-questions") ? questions : documents };
  },
  URL,
  URLSearchParams,
  AbortSignal,
  Blob,
  Date,
  Math,
  Set,
  Map,
  Promise,
  JSON,
  Number,
  String,
  Object,
  Array,
  Error,
  console,
};
context.document.querySelector(".page-heading").hidden = false;
context.document.querySelector(".stats-row").hidden = false;
context.document.querySelector(".library-section").hidden = false;
vm.runInNewContext(script, context, { timeout: 10000 });
await new Promise((resolve) => setTimeout(resolve, 25));

assert.equal(chapterIds.size, 60, "quiz setup data should cover each available chapter");
assert.equal(sampleQuestions.length, 48, "sample-paper questions should be available separately");
assert.equal(ids.size, questions.length, "every quiz question should have a stable unique ID");
assert.ok(questions.some((question) => question.options.some((option) => option.text.trim())), "quiz questions should retain their extracted text choices");
assert.ok(html.includes("data-view=\"quiz\""), "the sidebar should expose practice quizzes");
assert.ok(context.document.getElementById("quizWorkspace").innerHTML.includes("data-quiz-action=\"toggle-ai\""), "the quiz should expose the DeepSeek tutor");
assert.ok(script.includes('loadBankFile("quiz-questions.json")'), "the quiz must load its question dataset");
assert.equal(context.document.getElementById("quizScreenTitle").textContent, "Chemistry practice", "a stored active quiz should resume on the quiz route");
assert.equal(context.document.getElementById("quizPositionLabel").textContent, "QUESTION 25 / 25", "quiz resume should restore a question beyond the first navigator page");
assert.equal(context.document.getElementById("quizProgressCount").textContent, "1 / 25 answered", "quiz resume should restore answer progress");
assert.equal(context.document.getElementById("quizSourceFrame").hidden, true, "exam mode should hide the printed answer key before source-page consent");
assert.equal(context.document.getElementById("quizSourceLink").hidden, true, "exam mode should keep the source PDF link hidden with its answer key");
assert.equal(context.document.getElementById("quizSourceNotice").hidden, false, "exam mode should warn that the source PDF may show its answer key");
assert.equal(context.document.getElementById("quizSourceFrame").dataset.source, `${questions[24].sourceId}:${questions[24].sourcePage}`, "quiz should point to the exact source page");

const clickHandler = context.document.listeners.get("click");
function clickQuizAction(data) {
  const button = { dataset: data, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }, textContent: "" };
  clickHandler({ target: { closest(selector) { return selector === "[data-quiz-action]" ? button : null; } } });
}
clickQuizAction({ quizAction: "show-source" });
assert.equal(context.document.getElementById("quizSourceFrame").hidden, false, "learner should be able to reveal a diagram-dependent source page");
clickQuizAction({ quizAction: "answer", answer: questions[24].answer });
assert.equal(context.document.getElementById("quizProgressCount").textContent, "2 / 25 answered", "changing quiz questions should update progress");
clickQuizAction({ quizAction: "finish" });
assert.equal(context.document.getElementById("quizScreenTitle").textContent, "Quiz results", "finishing the quiz should show results");
clickQuizAction({ quizAction: "toggle-ai" });
assert.equal(context.document.getElementById("quizAiBody").hidden, false, "the DeepSeek tutor should open during quiz review");
context.document.getElementById("quizAiKey").value = "sk-test-session";
clickQuizAction({ quizAction: "save-key" });
context.document.getElementById("quizAiPrompt").value = "Explain this answer.";
clickQuizAction({ quizAction: "ask-ai" });
await new Promise((resolve) => setTimeout(resolve, 25));
assert.equal(apiRequests.length, 1, "the tutor should send a DeepSeek chat completion request");
assert.equal(apiRequests[0].body.model, "deepseek-flash", "the tutor should use the DeepSeek model");
assert.match(apiRequests[0].headers.Authorization, /^Bearer sk-test-session$/, "the API key should only be sent in the authorization header");
assert.equal(context.document.getElementById("quizAiStatus").textContent, "Response from DeepSeek.", "the DeepSeek response should render in quiz review");
assert.equal(stored.get(storageKey).includes("sk-test-session"), false, "the API key should stay out of local quiz backups");

console.log(`Validated quiz boot, resume, exam answer-key visibility, progress, source pages, and DeepSeek response with ${questions.length.toLocaleString()} records across ${chapterIds.size} topics.`);
