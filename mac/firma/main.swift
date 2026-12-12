// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md
//
// Herramienta del autor para firmar actualizaciones. La clave privada vive en el Llavero de macOS:
// nunca se escribe en un archivo del proyecto ni se muestra en pantalla. Usar a través de mac/clave.sh.

import AppKit
import CryptoKit
import Foundation
import Security

typealias Key = Curve25519.Signing.PrivateKey
func stop(_ text: String) -> Never { FileHandle.standardError.write(Data((text + "\n").utf8)); exit(1) }

struct Keychain {
    var service = "CapyCanto: firma de actualizaciones"
    private var item: [String: Any] { [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: "ed25519"] }

    var exists: Bool { SecItemCopyMatching(item as CFDictionary, nil) == errSecSuccess }
    func load() -> Key? {
        var q = item, out: CFTypeRef?
        q[kSecReturnData as String] = true
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return try? Key(rawRepresentation: d)
    }
    func save(_ key: Key) -> Bool {
        var q = item
        q[kSecValueData as String] = key.rawRepresentation
        q[kSecAttrLabel as String] = service
        return SecItemAdd(q as CFDictionary, nil) == errSecSuccess
    }
    func delete() { SecItemDelete(item as CFDictionary) }
}

let chain = Keychain()
var interrupted: sig_atomic_t = 0
func ownKey() -> Key { chain.load() ?? { stop("No encontré tu clave en el Llavero, o no diste permiso para usarla. Créala con: ./mac/clave.sh crear") }() }
func writePublic(_ key: Key, _ path: String) {
    do { try (key.publicKey.rawRepresentation.base64EncodedString() + "\n").write(toFile: path, atomically: true, encoding: .utf8) }
    catch { stop("No pude escribir \(path)") }
}

var args = Array(CommandLine.arguments.dropFirst())
switch args.first {
case "crear":   // crear <clave-publica.txt>
    guard args.count == 2 else { stop("Falta la ruta de la clave pública") }
    if chain.exists { stop("Ya tienes una clave. Si la reemplazas, las apps ya instaladas rechazarían tus actualizaciones.") }
    if FileManager.default.fileExists(atPath: args[1]) { stop("Ya existe \(args[1]), pero su clave no está en este Llavero. Recupérala con: ./mac/clave.sh restaurar") }
    let key = Key()
    guard chain.save(key) else { stop("No pude guardar la clave en el Llavero.") }
    writePublic(key, args[1])
    print("Clave creada. La privada quedó en tu Llavero; la pública, en \(args[1]).")

case "respaldar":   // al portapapeles, marcada como secreta, por un minuto
    // Si lo cortas con Ctrl+C o cierras la Terminal, también se borra.
    for s in [SIGINT, SIGTERM, SIGHUP] { signal(s) { _ in interrupted = 1 } }
    let secret = ownKey().rawRepresentation.base64EncodedString(), board = NSPasteboard.general
    board.clearContents()
    let item = NSPasteboardItem()
    item.setString(secret, forType: .string)
    item.setString("", forType: NSPasteboard.PasteboardType("org.nspasteboard.ConcealedType"))
    board.writeObjects([item])
    let mark = board.changeCount
    print("La clave privada está en el portapapeles por 60 segundos. Pégala solo en tu gestor de contraseñas.")
    print("Cuando la hayas pegado, puedes terminar antes con Ctrl+C.")
    for _ in 0..<60 where interrupted == 0 { sleep(1) }
    if board.changeCount == mark { board.clearContents() }
    print("Portapapeles borrado.")

case "restaurar":   // restaurar <clave-publica.txt>
    guard args.count == 2 else { stop("Falta la ruta de la clave pública") }
    if chain.exists { stop("Ya hay una clave en este Llavero.") }
    guard let typed = getpass("Pega la clave privada (no se verá): ").map({ String(cString: $0) }),
          let key = Data(base64Encoded: typed.trimmingCharacters(in: .whitespaces)).flatMap({ try? Key(rawRepresentation: $0) }) else { stop("Esa clave no es válida.") }
    let known = (try? String(contentsOfFile: args[1], encoding: .utf8))?.trimmingCharacters(in: .whitespacesAndNewlines)
    if let known = known, known != key.publicKey.rawRepresentation.base64EncodedString() { stop("Esa clave no corresponde a \(args[1]).") }
    guard chain.save(key) else { stop("No pude guardar la clave en el Llavero.") }
    if known == nil { writePublic(key, args[1]) }
    print("Clave restaurada.")

case "firmar":   // firmar <pública> <versión> <app mínima> <novedades.txt> <salida> [--archivo clave-de-prueba] <archivos…>
    var testKey: Key?
    if let i = args.firstIndex(of: "--archivo"), i + 1 < args.count {
        testKey = (try? String(contentsOfFile: args[i + 1], encoding: .utf8)).flatMap { Data(base64Encoded: $0) }.flatMap { try? Key(rawRepresentation: $0) }
        if testKey == nil { stop("Clave de prueba no válida") }
        args.removeSubrange(i...(i + 1))
    }
    guard args.count > 6, let needs = Int(args[3]), let notes = try? String(contentsOfFile: args[4], encoding: .utf8),
          let pub = (try? String(contentsOfFile: args[1], encoding: .utf8)).flatMap({ Data(base64Encoded: $0.trimmingCharacters(in: .whitespacesAndNewlines)) }) else { stop("Argumentos incompletos") }
    var files: [String: Data] = [:]
    for path in args[6...] {
        guard let d = FileManager.default.contents(atPath: path) else { stop("No pude leer \(path)") }
        files[(path as NSString).lastPathComponent] = d
    }
    let key = testKey ?? ownKey()
    guard let envelope = try? Envelope(Package(version: args[2], needs: needs, notes: notes.trimmingCharacters(in: .whitespacesAndNewlines), files: files), key: key),
          let raw = try? JSONEncoder().encode(envelope) else { stop("No pude firmar") }
    // Se comprueba igual que lo hará la app de cada persona, con la clave pública que se publica.
    guard let back = Envelope.open(raw, publicKey: pub), back.files == files else { stop("La firma no corresponde a la clave pública del proyecto: no publiques esto.") }
    do { try raw.write(to: URL(fileURLWithPath: args[5])) } catch { stop("No pude escribir \(args[5])") }
    print("Firmada y comprobada: \(back.version), \(files.count) archivos.")

case "desechable":   // desechable <clave> <pública>: solo para las pruebas automáticas
    guard args.count == 3 else { stop("Faltan rutas") }
    let key = Key()
    FileManager.default.createFile(atPath: args[1], contents: Data(key.rawRepresentation.base64EncodedString().utf8), attributes: [.posixPermissions: 0o600])
    writePublic(key, args[2])

case "comprobar":   // guarda, lee y borra una clave desechable en el Llavero
    let test = Keychain(service: "CapyCanto prueba " + UUID().uuidString), key = Key()
    let ok = !test.exists && test.save(key) && test.load()?.rawRepresentation == key.rawRepresentation
    test.delete()
    if !ok || test.exists { stop("El Llavero no respondió como se esperaba.") }
    print("El Llavero funciona.")

default:
    print("Uso: ./mac/clave.sh crear | respaldar | restaurar | comprobar")
}
