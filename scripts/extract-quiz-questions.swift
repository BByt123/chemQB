import Foundation
import PDFKit

struct QuizOption: Encodable {
    let id: String
    let text: String
}

struct QuizQuestion: Encodable {
    let id: String
    let code: String
    let sourceId: String
    let sourcePath: String
    let sourceTitle: String
    let sourcePage: Int
    let chapter: Int?
    let topic: String
    let kind: String
    let prompt: String
    let options: [QuizOption]
    let answer: String
    let explanation: String
}

func matches(_ pattern: String, in text: String) throws -> [NSTextCheckingResult] {
    let expression = try NSRegularExpression(pattern: pattern)
    return expression.matches(in: text, range: NSRange(text.startIndex..., in: text))
}

func capturedText(_ match: NSTextCheckingResult, group: Int, in text: NSString) -> String {
    let range = match.range(at: group)
    return range.location == NSNotFound ? "" : text.substring(with: range)
}

func clean(_ text: String) -> String {
    let lines = text.replacingOccurrences(of: "\u{000C}", with: "")
        .replacingOccurrences(of: "\r\n", with: "\n")
        .components(separatedBy: .newlines)
        .compactMap { line -> String? in
            let trimmed = line.trimmingCharacters(in: .whitespacesAndNewlines)
            if trimmed.isEmpty || trimmed.hasPrefix("HKDSE NEW CHEMISTRY") || trimmed.hasPrefix("Part ")
                || trimmed.hasPrefix("Question Bank") || trimmed.hasPrefix("© ") || trimmed == ""
                || trimmed == "\u{FFFC}" || trimmed.range(of: "^[0-9]{1,3}( Part [IVX]+)?$", options: .regularExpression) != nil {
                return nil
            }
            return line.trimmingCharacters(in: .whitespaces)
        }
    return lines.joined(separator: "\n").trimmingCharacters(in: .whitespacesAndNewlines)
}

let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
let sourceDirectory = "Chem question bank for revision"
let sourceRoot = root.appendingPathComponent(sourceDirectory, isDirectory: true)
let catalogueURL = root.appendingPathComponent("question-bank.json")
let catalogueData = try Data(contentsOf: catalogueURL)
let catalogue = try JSONSerialization.jsonObject(with: catalogueData) as? [[String: Any]] ?? []
let catalogueEntries: [(String, [String: Any])] = catalogue.compactMap { document in
    guard let name = document["name"] as? String else { return nil }
    return (name, document)
}
let catalogueByName = Dictionary(uniqueKeysWithValues: catalogueEntries)
let fileNames = try FileManager.default.contentsOfDirectory(atPath: sourceRoot.path).sorted()
let eligibleFiles = fileNames.filter { name in
    name.range(of: "^chemqb_ch[0-9]{2}_(mcq|arq)_e\\.pdf$", options: .regularExpression) != nil
        || name.range(of: "^chemqb_sampt[0-9]{2}_e\\.pdf$", options: .regularExpression) != nil
}
let markerPattern = "(?m)^(Chem(?:MCQ|ARQ)[0-9]{5}|Q[0-9]{1,3})[ \\t]*$"
let answerPattern = "(?im)^Answer[ \\t]*:[ \\t]*([A-D])\\b"
let optionPattern = "(?m)^[ \\t]*([A-D])(?:\\.[ \\t]*|[ \\t]+)"
var questions: [QuizQuestion] = []
var blocksWithoutAnswers = 0
var skippedExamples: [String] = []

for fileName in eligibleFiles {
    guard let metadata = catalogueByName[fileName],
          let sourceId = metadata["id"] as? String,
          let sourcePath = metadata["path"] as? String,
          let sourceTitle = metadata["title"] as? String,
          let documentKind = metadata["kind"] as? String,
          let document = PDFDocument(url: sourceRoot.appendingPathComponent(fileName))
    else {
        fputs("Skipping unreadable source: \(fileName)\n", stderr)
        continue
    }

    var combinedText = ""
    var pageStarts: [(offset: Int, page: Int)] = []
    for pageIndex in 0..<document.pageCount {
        if !combinedText.isEmpty {
            combinedText += "\n"
        }
        pageStarts.append((combinedText.utf16.count, pageIndex + 1))
        combinedText += document.page(at: pageIndex)?.string ?? ""
    }

    let markers = try matches(markerPattern, in: combinedText)
    let answers = try NSRegularExpression(pattern: answerPattern)
    let optionExpression = try NSRegularExpression(pattern: optionPattern)
    let sourceString = combinedText as NSString
    let chapter = metadata["chapter"] as? Int
    let topic = metadata["chapterTitle"] as? String ?? "Sample paper"
    let questionKind = documentKind == "sample" ? "sample" : metadata["type"] as? String ?? "mcq"

    for (index, marker) in markers.enumerated() {
        let blockStart = NSMaxRange(marker.range)
        let nextStart = index + 1 < markers.count ? markers[index + 1].range.location : sourceString.length
        guard nextStart > blockStart else { continue }
        let blockRange = NSRange(location: blockStart, length: nextStart - blockStart)
        let block = sourceString.substring(with: blockRange) as NSString
        let answerMatches = answers.matches(in: block as String, range: NSRange(location: 0, length: block.length))
        guard let answerMatch = answerMatches.first else {
            blocksWithoutAnswers += 1
            if skippedExamples.count < 8 {
                let code = capturedText(marker, group: 1, in: sourceString)
                skippedExamples.append("\(fileName) \(code): no answer key")
            }
            continue
        }

        let beforeAnswer = block.substring(to: answerMatch.range.location) as NSString
        let optionCandidates = optionExpression.matches(in: beforeAnswer as String, range: NSRange(location: 0, length: beforeAnswer.length))
        let validOptionStart = optionCandidates.indices.dropLast(min(3, optionCandidates.count)).last { index in
            (0..<4).allSatisfy { offset in
                capturedText(optionCandidates[index + offset], group: 1, in: beforeAnswer) == String(UnicodeScalar(65 + offset)!)
            }
        }
        let optionMatches = validOptionStart.map { Array(optionCandidates[$0..<($0 + 4)]) } ?? []
        let hasCompleteTextOptions = optionMatches.count == 4
        let prompt = clean(hasCompleteTextOptions
            ? beforeAnswer.substring(to: optionMatches[0].range.location)
            : beforeAnswer as String)
        let parsedOptions = hasCompleteTextOptions
            ? optionMatches.enumerated().map { index, match in
                let textStart = NSMaxRange(match.range)
                let textEnd = index + 1 < optionMatches.count ? optionMatches[index + 1].range.location : beforeAnswer.length
                return QuizOption(
                    id: capturedText(match, group: 1, in: beforeAnswer),
                    text: clean(beforeAnswer.substring(with: NSRange(location: textStart, length: textEnd - textStart)))
                )
            }
            : ["A", "B", "C", "D"].map { QuizOption(id: $0, text: "") }
        let answer = capturedText(answerMatch, group: 1, in: block)
        let explanationStart = NSMaxRange(answerMatch.range)
        let explanation = explanationStart < block.length ? clean(block.substring(from: explanationStart)) : ""
        let sourcePage = pageStarts.last(where: { $0.offset <= marker.range.location })?.page ?? 1
        let code = capturedText(marker, group: 1, in: sourceString)

        questions.append(QuizQuestion(
            id: "\(sourceId)-\(code.lowercased())",
            code: code,
            sourceId: sourceId,
            sourcePath: sourcePath,
            sourceTitle: sourceTitle,
            sourcePage: sourcePage,
            chapter: chapter,
            topic: topic,
            kind: questionKind,
            prompt: prompt,
            options: parsedOptions,
            answer: answer,
            explanation: explanation
        ))
    }
}

let encoder = JSONEncoder()
encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
let outputURL = root.appendingPathComponent("quiz-questions.json")
try encoder.encode(questions).write(to: outputURL)
print("Extracted \(questions.count) answer-keyed multiple-choice questions from \(eligibleFiles.count) PDFs. Skipped \(blocksWithoutAnswers) blocks without answer keys.")
for example in skippedExamples {
    print("Skipped \(example)")
}
