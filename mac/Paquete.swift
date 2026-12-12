// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md
//
// Formato de las actualizaciones. Lo comparten la app (que comprueba) y la herramienta de firma.

import CryptoKit
import Foundation

struct Version: Comparable, CustomStringConvertible {
    let parts: [Int]
    init?(_ text: String) {   // "0.2.0"; en las etiquetas de GitHub, también "v0.2.0-beta"
        var t = text
        if t.hasPrefix("v") { t.removeFirst() }
        let numbers = t.components(separatedBy: "-")[0].components(separatedBy: ".")
        parts = numbers.compactMap { $0.allSatisfy { $0.isASCII && $0.isNumber } ? Int($0) : nil }
        if parts.count != 3 || numbers.count != 3 { return nil }
    }
    static func < (a: Version, b: Version) -> Bool { a.parts.lexicographicallyPrecedes(b.parts) }
    var description: String { parts.map(String.init).joined(separator: ".") }
}

struct Package: Codable {
    let version: String        // va dentro de lo firmado: no se puede hacer pasar una versión vieja por nueva
    let needs: Int             // app de Mac mínima que necesita
    let notes: String
    let files: [String: Data]
}

struct Envelope: Codable {
    let payload: Data
    let signature: Data

    static let maxSize = 8 * 1024 * 1024
    private static let context = Data("CapyCanto actualizacion v1\n".utf8)

    init(_ package: Package, key: Curve25519.Signing.PrivateKey) throws {
        let encoder = JSONEncoder()
        encoder.outputFormatting = .sortedKeys
        payload = try encoder.encode(package)
        signature = try key.signature(for: Envelope.context + payload)
    }

    // Devuelve el contenido solo si la firma es válida. Antes de eso no se interpreta nada de lo recibido.
    static func open(_ data: Data, publicKey: Data) -> Package? {
        guard data.count <= maxSize,
              let key = try? Curve25519.Signing.PublicKey(rawRepresentation: publicKey),
              let envelope = try? JSONDecoder().decode(Envelope.self, from: data),
              key.isValidSignature(envelope.signature, for: context + envelope.payload),
              let package = try? JSONDecoder().decode(Package.self, from: envelope.payload),
              Version(package.version) != nil, package.files["index.html"] != nil,
              package.files.keys.allSatisfy({ $0.range(of: "^[A-Za-z0-9][A-Za-z0-9_-]*\\.[a-z0-9]+$", options: .regularExpression) != nil })
        else { return nil }
        return package
    }
}
