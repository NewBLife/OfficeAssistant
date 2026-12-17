import Foundation

public enum FileTemplateID: String, Codable, CaseIterable, Identifiable {
    case txt, markdown, docx, xlsx, pptx
    case swift, python, javaScript, typeScript, html, css, json, shell

    public var id: String { rawValue }

    public var title: String {
        switch self {
        case .txt: return "文本文件"
        case .markdown: return "Markdown"
        case .docx: return "Word 文档"
        case .xlsx: return "Excel 表格"
        case .pptx: return "PowerPoint 演示文稿"
        case .swift: return "Swift"
        case .python: return "Python"
        case .javaScript: return "JavaScript"
        case .typeScript: return "TypeScript"
        case .html: return "HTML"
        case .css: return "CSS"
        case .json: return "JSON"
        case .shell: return "Shell"
        }
    }

    public var fileExtension: String {
        switch self {
        case .txt: return "txt"
        case .markdown: return "md"
        case .docx: return "docx"
        case .xlsx: return "xlsx"
        case .pptx: return "pptx"
        case .swift: return "swift"
        case .python: return "py"
        case .javaScript: return "js"
        case .typeScript: return "ts"
        case .html: return "html"
        case .css: return "css"
        case .json: return "json"
        case .shell: return "sh"
        }
    }

    public var category: String {
        switch self {
        case .txt, .markdown: return "文档"
        case .docx, .xlsx, .pptx: return "Office"
        default: return "代码"
        }
    }

    public var initialText: String? {
        switch self {
        case .docx, .xlsx, .pptx: return nil
        case .json: return "{}\n"
        case .html: return "<!doctype html>\n<html lang=\"zh-CN\">\n<head><meta charset=\"utf-8\"><title></title></head>\n<body></body>\n</html>\n"
        default: return ""
        }
    }
}
