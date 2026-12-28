import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const documents = JSON.parse(await readFile(join(root, "question-bank.json"), "utf8"));
const questions = JSON.parse(await readFile(join(root, "quiz-questions.json"), "utf8"));
const documentsById = new Map(documents.map((document) => [document.id, document]));
const questionIds = new Set();

for (const question of questions) {
  const source = documentsById.get(question.sourceId);
  const validKind = question.kind === "sample" ? source?.kind === "sample" : source?.kind === "chapter" && source.type === question.kind && ["mcq", "arq"].includes(question.kind);
  if (!source || source.path !== question.sourcePath || !validKind || !Number.isInteger(question.sourcePage) || question.sourcePage < 1
      || typeof question.prompt !== "string" || question.prompt.trim().length === 0
      || !Array.isArray(question.options) || !question.options.some((option) => option.id === question.answer) || questionIds.has(question.id)) {
    throw new Error(`Invalid quiz question data for ${question.id ?? "unknown question"}.`);
  }
  questionIds.add(question.id);
}

if (questions.length === 0) throw new Error("No answer-keyed multiple-choice questions were found.");
console.log(`Validated ${questions.length.toLocaleString()} answer-keyed MCQ and assertion-reason quiz questions.`);
