import Foundation

/// The GRAM website API, as the website itself uses it: cookie sessions on imlarp.xyz.
/// A native client sends no Origin or Fetch-Metadata headers, which the API accepts for writes.
final class API {
    static let shared = API()
    static let origin = URL(string: "https://imlarp.xyz")!

    private let userAgent = "GRAM-iOS/" + (Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "unknown")
    private let session: URLSession
    private let decoder: JSONDecoder
    private let encoder: JSONEncoder
    private var refreshTask: Task<Bool, Never>?

    private init() {
        let configuration = URLSessionConfiguration.default
        configuration.httpCookieStorage = .shared
        configuration.httpShouldSetCookies = true
        configuration.httpCookieAcceptPolicy = .always
        configuration.timeoutIntervalForRequest = 25
        session = URLSession(configuration: configuration)
        decoder = JSONDecoder()
        decoder.keyDecodingStrategy = .convertFromSnakeCase
        encoder = JSONEncoder()
        encoder.keyEncodingStrategy = .convertToSnakeCase
    }

    struct Failure: LocalizedError {
        let status: Int
        let message: String
        var errorDescription: String? { message }
    }

    func url(_ path: String) -> URL {
        URL(string: path, relativeTo: API.origin)!.absoluteURL
    }

    /// Absolute URL for a media path the API returns (often relative, like /media/avatars/...).
    func media(_ path: String?) -> URL? {
        guard let path, !path.isEmpty else { return nil }
        if path.hasPrefix("http") { return URL(string: path) }
        return URL(string: path, relativeTo: API.origin)?.absoluteURL
    }

    func get<T: Decodable>(_ path: String, as type: T.Type = T.self) async throws -> T {
        try await send(path, method: "GET", body: Optional<Empty>.none)
    }

    func post<T: Decodable, B: Encodable>(_ path: String, _ body: B, as type: T.Type = T.self) async throws -> T {
        try await send(path, method: "POST", body: body)
    }

    func post<T: Decodable>(_ path: String, as type: T.Type = T.self) async throws -> T {
        try await send(path, method: "POST", body: Optional<Empty>.none)
    }

    func patch<T: Decodable, B: Encodable>(_ path: String, _ body: B, as type: T.Type = T.self) async throws -> T {
        try await send(path, method: "PATCH", body: body)
    }

    func put<T: Decodable, B: Encodable>(_ path: String, _ body: B, as type: T.Type = T.self) async throws -> T {
        try await send(path, method: "PUT", body: body)
    }

    func delete<T: Decodable>(_ path: String, as type: T.Type) async throws -> T {
        try await send(path, method: "DELETE", body: Optional<Empty>.none)
    }

    func delete(_ path: String) async throws {
        let _: Ignored = try await send(path, method: "DELETE", body: Optional<Empty>.none)
    }

    /// A multipart upload, as the website's file inputs send it: one `file` part plus text fields.
    func upload<T: Decodable>(_ path: String, file: Data, name: String, mime: String, fields: [String: String] = [:], as type: T.Type = T.self, retry: Bool = true) async throws -> T {
        if Demo.enabled { throw Failure(status: 0, message: "Загрузка недоступна в демо") }
        let boundary = "GRAM-\(UUID().uuidString)"
        var body = Data()
        func line(_ text: String) { body.append(Data(text.utf8)) }
        let crlf = "\r\n"
        for (key, value) in fields {
            line("--\(boundary)\(crlf)Content-Disposition: form-data; name=\"\(key)\"\(crlf)\(crlf)\(value)\(crlf)")
        }
        line("--\(boundary)\(crlf)Content-Disposition: form-data; name=\"file\"; filename=\"\(name)\"\(crlf)Content-Type: \(mime)\(crlf)\(crlf)")
        body.append(file)
        line("\(crlf)--\(boundary)--\(crlf)")
        var request = URLRequest(url: url(path))
        request.httpMethod = "POST"
        request.timeoutInterval = 120
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        request.setValue("multipart/form-data; boundary=\(boundary)", forHTTPHeaderField: "Content-Type")
        let (data, response) = try await session.upload(for: request, from: body)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401, retry, await refresh() {
            return try await upload(path, file: file, name: name, mime: mime, fields: fields, as: type, retry: false)
        }
        guard (200..<300).contains(status) else {
            throw Failure(status: status, message: API.detail(from: data) ?? "Ошибка сервера (\(status))")
        }
        return try decoder.decode(T.self, from: data)
    }

    private func send<T: Decodable, B: Encodable>(_ path: String, method: String, body: B?, retry: Bool = true) async throws -> T {
        if Demo.enabled {
            guard let data = Demo.response(path, method: method) else { throw Failure(status: 404, message: "Нет в демо-данных") }
            if T.self == Ignored.self { return Ignored() as! T }
            return try decoder.decode(T.self, from: data)
        }
        var request = URLRequest(url: url(path))
        request.httpMethod = method
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue(userAgent, forHTTPHeaderField: "User-Agent")
        if let body {
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try encoder.encode(body)
        }
        let (data, response) = try await session.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode ?? 0
        if status == 401, retry, !path.hasPrefix("/api/auth/login"), !path.hasPrefix("/api/auth/refresh"), await refresh() {
            return try await send(path, method: method, body: body, retry: false)
        }
        guard (200..<300).contains(status) else {
            throw Failure(status: status, message: API.detail(from: data) ?? "Ошибка сервера (\(status))")
        }
        if T.self == Ignored.self { return Ignored() as! T }
        return try decoder.decode(T.self, from: data.isEmpty ? Data("{}".utf8) : data)
    }

    /// One shared refresh for all requests that hit an expired access cookie together.
    private func refresh() async -> Bool {
        if let refreshTask { return await refreshTask.value }
        let task = Task<Bool, Never> {
            var request = URLRequest(url: url("/api/auth/refresh"))
            request.httpMethod = "POST"
            guard let (_, response) = try? await session.data(for: request) else { return false }
            return (response as? HTTPURLResponse)?.statusCode == 200
        }
        refreshTask = task
        let ok = await task.value
        refreshTask = nil
        return ok
    }

    func clearCookies() {
        HTTPCookieStorage.shared.cookies(for: API.origin)?.forEach { HTTPCookieStorage.shared.deleteCookie($0) }
    }

    static func detail(from data: Data) -> String? {
        guard let json = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        if let text = json["detail"] as? String { return text }
        if let rows = json["detail"] as? [[String: Any]], let first = rows.first {
            return first["msg"] as? String
        }
        return nil
    }
}

struct Empty: Codable {}
struct Ignored: Decodable {
    init() {}
    init(from decoder: Decoder) throws {}
}
