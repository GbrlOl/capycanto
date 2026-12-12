// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md
//
// Busca versiones nuevas en los Releases de GitHub. Solo hace dos pedidos: la lista de versiones y el archivo
// de la nueva. No envía voz, canciones, progreso ni identificadores. Nada se usa sin la firma del autor.

import Foundation

let shellNumber = 1   // sube cuando la página necesita algo nuevo de la app de Mac (ver SHELL en app.js)
let assetName = "capycanto-web.json"

final class Updater {
    static let downloads = URL(string: "https://github.com/GbrlOl/capycanto/releases")!

    private let info = Bundle.main.infoDictionary ?? [:]
    private let store = UserDefaults.standard
    private let lock = NSRecursiveLock()
    private let bundled: [String: Data]
    private let bundledVersion: Version
    private let feed: URL?
    private let publicKey: Data?
    private let saved: URL
    private var active: Package?                          // actualización en uso
    private var ready: (package: Package, raw: Data)?     // descargada y comprobada, a la espera de tu permiso
    private var needsApp: String?                         // versión que exige descargar la app completa
    private var checking = false, lastCheck: Date?, problem = ""
    var onChange: (([String: Data]) -> Void)?

    init() {
        var files: [String: Data] = [:]
        let folder = Bundle.main.resourceURL!.appendingPathComponent("web")
        for url in (try? FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)) ?? [] where types[url.pathExtension] != nil {
            files[url.lastPathComponent] = try? Data(contentsOf: url)
        }
        bundled = files
        bundledVersion = Version(info["CFBundleShortVersionString"] as? String ?? "") ?? Version("0.0.0")!
        publicKey = (info["CapyCantoClavePublica"] as? String).flatMap { Data(base64Encoded: $0) }.flatMap { $0.count == 32 ? $0 : nil }
        feed = (info["CapyCantoVersiones"] as? String).flatMap { URL(string: $0) }
        saved = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent(Bundle.main.bundleIdentifier ?? "com.gabrielolmos.capycanto").appendingPathComponent(assetName)
        // La copia guardada se vuelve a comprobar en cada inicio: si alguien la alteró, se usa la versión incluida.
        if let key = publicKey, let raw = try? Data(contentsOf: saved) {
            if let p = Envelope.open(raw, publicKey: key), p.needs <= shellNumber, Version(p.version)! > bundledVersion { active = p }
            else { try? FileManager.default.removeItem(at: saved) }
        }
    }

    var files: [String: Data] { lock.lock(); defer { lock.unlock() }; return active?.files ?? bundled }
    var version: Version { lock.lock(); defer { lock.unlock() }; return active.flatMap { Version($0.version) } ?? bundledVersion }
    var enabled: Bool { publicKey != nil && feed != nil }
    var auto: Bool { get { store.object(forKey: "buscar") as? Bool ?? true } set { store.set(newValue, forKey: "buscar") } }
    var updated: Bool { lock.lock(); defer { lock.unlock() }; return active != nil }
    var waiting: (version: String, notes: String)? { lock.lock(); defer { lock.unlock() }; return ready.map { ($0.package.version, $0.package.notes) } }
    var appNeeded: String? { lock.lock(); defer { lock.unlock() }; return needsApp }

    func state() -> [String: Any] {
        lock.lock(); defer { lock.unlock() }
        var s: [String: Any] = ["version": version.description, "updates": enabled, "auto": auto, "checking": checking,
                                "problem": problem, "updated": active != nil, "bundled": bundledVersion.description]
        if let r = ready { s["ready"] = ["version": r.package.version, "notes": r.package.notes] }
        if let n = needsApp { s["needsApp"] = ["version": n, "url": Updater.downloads.absoluteString] }
        if let d = lastCheck { s["lastCheck"] = Int(d.timeIntervalSince1970) }
        return s
    }

    func handle(_ method: String, _ path: String) -> [String: Any]? {
        switch (method, path) {
        case ("GET", "/app/estado"): break
        case ("POST", "/app/buscar"): searchNow()
        case ("POST", "/app/actualizar"): apply()
        case ("POST", "/app/volver"): revert()
        case ("POST", "/app/auto/si"): auto = true; check()
        case ("POST", "/app/auto/no"): auto = false
        default: return nil
        }
        return state()
    }

    func apply() {
        lock.lock(); defer { lock.unlock() }
        guard let r = ready else { return }
        try? FileManager.default.createDirectory(at: saved.deletingLastPathComponent(), withIntermediateDirectories: true)
        do { try r.raw.write(to: saved, options: .atomic) } catch { problem = "No pude guardar la actualización."; return }
        active = r.package
        ready = nil
        store.removeObject(forKey: "omitida")
        onChange?(r.package.files)
    }

    // Vuelve a la versión que venía en la app y no insiste con la que acabas de quitar.
    func revert() {
        lock.lock(); defer { lock.unlock() }
        guard let a = active else { return }
        store.set(a.version, forKey: "omitida")
        try? FileManager.default.removeItem(at: saved)
        active = nil
        ready = nil
        onChange?(bundled)
    }

    func checkIfAuto() { if auto { check() } }
    // Pedido a mano: vuelve a ofrecer incluso la versión que se había quitado.
    func searchNow(done: (() -> Void)? = nil) { store.removeObject(forKey: "omitida"); check(done: done) }

    func check(done: (() -> Void)? = nil) {
        lock.lock(); defer { lock.unlock() }
        guard let feed = feed, let key = publicKey, !checking else { done?(); return }
        checking = true
        problem = ""
        let current = version, skipped = store.string(forKey: "omitida")
        func end(_ text: String = "", _ change: () -> Void = {}) {
            lock.lock()
            checking = false; problem = text; lastCheck = Date(); change()
            lock.unlock()
            done?()
        }
        Fetcher.get(feed, limit: 2 * 1024 * 1024) { data in
            guard let data = data, let list = try? JSONSerialization.jsonObject(with: data) as? [[String: Any]] else {
                return end("No pude consultar las versiones nuevas.")
            }
            // Lo que dice GitHub solo sirve para saber dónde mirar; lo que vale es lo que está firmado.
            let found = list.compactMap { release -> (Version, URL)? in
                guard release["draft"] as? Bool != true, let tag = release["tag_name"] as? String, let v = Version(tag), v > current,
                      let asset = (release["assets"] as? [[String: Any]])?.first(where: { $0["name"] as? String == assetName }),
                      let url = (asset["browser_download_url"] as? String).flatMap({ URL(string: $0) }), url.scheme == feed.scheme else { return nil }
                return (v, url)
            }.max { $0.0 < $1.0 }
            guard let (tag, url) = found, tag.description != skipped else { return end() { self.ready = nil; self.needsApp = nil } }
            Fetcher.get(url, limit: Envelope.maxSize) { raw in
                guard let raw = raw else { return end("No pude descargar la versión nueva.") }
                guard let p = Envelope.open(raw, publicKey: key), Version(p.version) == tag else {
                    return end("Rechacé una actualización porque su firma no es válida.") { self.ready = nil; self.needsApp = nil }
                }
                end() {
                    self.needsApp = p.needs > shellNumber ? p.version : nil
                    self.ready = p.needs > shellNumber ? nil : (p, raw)
                }
            }
        }
    }
}

// Descarga con tope de tamaño, sin cookies ni caché, y sin pasar nunca de https a http.
final class Fetcher: NSObject, URLSessionDataDelegate {
    private var data = Data(), limit: Int, done: ((Data?) -> Void)?
    private init(_ limit: Int, _ done: @escaping (Data?) -> Void) { self.limit = limit; self.done = done }

    static func get(_ url: URL, limit: Int, done: @escaping (Data?) -> Void) {
        let setup = URLSessionConfiguration.ephemeral
        setup.httpCookieAcceptPolicy = .never
        setup.httpShouldSetCookies = false
        setup.timeoutIntervalForRequest = 15
        setup.timeoutIntervalForResource = 120
        setup.httpAdditionalHeaders = ["User-Agent": "CapyCanto", "Accept-Language": "es"]
        let session = URLSession(configuration: setup, delegate: Fetcher(limit, done), delegateQueue: nil)
        session.dataTask(with: url).resume()
        session.finishTasksAndInvalidate()
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive r: URLResponse, completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
        completionHandler((r as? HTTPURLResponse)?.statusCode == 200 && r.expectedContentLength <= Int64(limit) ? .allow : .cancel)
    }
    func urlSession(_ s: URLSession, dataTask: URLSessionDataTask, didReceive part: Data) {
        data.append(part)
        if data.count > limit { dataTask.cancel() }
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, willPerformHTTPRedirection r: HTTPURLResponse, newRequest: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(newRequest.url?.scheme == task.originalRequest?.url?.scheme ? newRequest : nil)
    }
    func urlSession(_ s: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) { done?(error == nil ? data : nil); done = nil }
}
