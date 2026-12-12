// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md

import Foundation

let types = ["html": "text/html; charset=utf-8", "js": "text/javascript; charset=utf-8", "css": "text/css; charset=utf-8",
             "svg": "image/svg+xml", "png": "image/png", "webp": "image/webp", "woff2": "font/woff2", "json": "application/json"]

// Lo impone la app, no la página: ni siquiera una actualización puede conectarse a otro sitio o usar la cámara.
let policy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; "
    + "base-uri 'none'; form-action 'self'; frame-ancestors 'none'"

// Servidor mínimo: solo entrega los archivos que vienen dentro de la app.
// Usa sockets directos por SO_REUSEADDR. Con NWListener, si otro servidor acababa de usar el puerto (por ejemplo
// "Abrir CapyCanto.command"), había que tomar otro y el navegador no mostraba el progreso guardado.
final class Server {
    private var files: [String: Data] = [:]
    private let lock = NSLock()
    private(set) var port: UInt16 = 0
    var api: ((String, String) -> [String: Any]?)?   // (método, ruta) → respuesta para la página
    private var source: DispatchSourceRead?
    private let queue = DispatchQueue(label: "capycanto.servidor", attributes: .concurrent)

    // Cambia de golpe todos los archivos que se entregan: los incluidos en la app o los de una actualización.
    func use(_ new: [String: Data]) {
        lock.lock(); defer { lock.unlock() }
        files = new
    }

    func start(port: UInt16) -> Bool {
        let fd = socket(AF_INET, SOCK_STREAM, 0)
        guard fd >= 0 else { return false }
        var yes: Int32 = 1
        setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &yes, socklen_t(MemoryLayout<Int32>.size))
        var address = sockaddr_in()
        address.sin_len = UInt8(MemoryLayout<sockaddr_in>.size)
        address.sin_family = sa_family_t(AF_INET)
        address.sin_port = port.bigEndian
        address.sin_addr.s_addr = inet_addr("127.0.0.1")
        let bound = withUnsafePointer(to: &address) {
            $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { bind(fd, $0, socklen_t(MemoryLayout<sockaddr_in>.size)) }
        }
        guard bound == 0, listen(fd, 128) == 0 else { close(fd); return false }
        let s = DispatchSource.makeReadSource(fileDescriptor: fd, queue: queue)
        s.setEventHandler { [weak self] in
            let c = accept(fd, nil, nil)
            guard c >= 0 else { return }
            self?.queue.async { self?.serve(c) }
        }
        s.resume()
        source = s
        self.port = port
        return true
    }

    private func serve(_ c: Int32) {
        defer { close(c) }
        var yes: Int32 = 1, limit = timeval(tv_sec: 5, tv_usec: 0)
        setsockopt(c, SOL_SOCKET, SO_NOSIGPIPE, &yes, socklen_t(MemoryLayout<Int32>.size))
        setsockopt(c, SOL_SOCKET, SO_RCVTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
        setsockopt(c, SOL_SOCKET, SO_SNDTIMEO, &limit, socklen_t(MemoryLayout<timeval>.size))
        var request = Data(), part = [UInt8](repeating: 0, count: 8192)
        while request.count < 32768 {
            let n = recv(c, &part, part.count, 0)
            guard n > 0 else { return }
            request.append(contentsOf: part[0..<n])
            if let end = request.range(of: Data("\r\n\r\n".utf8)) {
                return send(answer(String(decoding: request[..<end.lowerBound], as: UTF8.self)), to: c)
            }
        }
    }

    private func send(_ data: Data, to c: Int32) {
        data.withUnsafeBytes { raw in
            var sent = 0
            while sent < raw.count {
                let n = Darwin.send(c, raw.baseAddress! + sent, raw.count - sent, 0)
                guard n > 0 else { return }
                sent += n
            }
        }
    }

    private func answer(_ request: String) -> Data {
        let lines = request.components(separatedBy: "\r\n")
        let parts = lines[0].components(separatedBy: " ")
        func header(_ name: String) -> String {
            lines.dropFirst().first { $0.lowercased().hasPrefix(name + ":") }?
                .dropFirst(name.count + 1).trimmingCharacters(in: .whitespaces) ?? ""
        }
        let method = parts[0], path = parts.count > 1 ? parts[1].components(separatedBy: "?")[0] : ""
        var status = "200 OK", type = "text/plain; charset=utf-8", body = Data()

        if !["localhost", "127.0.0.1"].contains(header("host").components(separatedBy: ":")[0]) {
            status = "403 Forbidden"   // otro dominio que apunta a este equipo
        } else if path.hasPrefix("/app/") {
            // Las acciones solo se aceptan desde nuestra propia página, nunca desde otro sitio abierto en el navegador.
            let own = ["http://localhost:\(port)", "http://127.0.0.1:\(port)"].contains(header("origin"))
            if method == "POST" && !own { status = "403 Forbidden" }
            else if !["GET", "POST"].contains(method) { status = "405 Method Not Allowed" }
            else if let reply = api?(method, path), let json = try? JSONSerialization.data(withJSONObject: reply) {
                type = "application/json; charset=utf-8"; body = json
            } else { status = "404 Not Found" }
        } else if !["GET", "HEAD"].contains(method) {
            status = "405 Method Not Allowed"
        } else {
            lock.lock()
            let name = path == "/" ? "index.html" : String(path.dropFirst()), file = files[name]
            lock.unlock()
            if let file = file { type = types[(name as NSString).pathExtension] ?? type; body = file }
            else { status = "404 Not Found"; body = Data("No existe".utf8) }
        }

        let head = ["HTTP/1.1 \(status)", "Content-Type: \(type)", "Content-Length: \(body.count)",
                    "Cache-Control: no-cache",   // al actualizar, el navegador toma los archivos nuevos
                    "X-Content-Type-Options: nosniff", "Referrer-Policy: no-referrer",
                    "Content-Security-Policy: \(policy)",
                    "Permissions-Policy: microphone=(self), camera=(), geolocation=()",
                    "Connection: close"].joined(separator: "\r\n") + "\r\n\r\n"
        return Data(head.utf8) + (method == "HEAD" ? Data() : body)
    }
}
