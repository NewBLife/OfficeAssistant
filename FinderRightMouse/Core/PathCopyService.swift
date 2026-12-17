import Foundation

public enum PathCopyService {
    public static func pathText(for target: FinderTarget, currentDirectory: URL) -> String {
        switch target {
        case let .background(url): return url.standardizedFileURL.path
        case let .items(urls):
            if urls.isEmpty { return currentDirectory.standardizedFileURL.path }
            return urls.map { $0.standardizedFileURL.path }.joined(separator: "\n")
        }
    }
}
