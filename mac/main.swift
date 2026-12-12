// CapyCanto — Copyright (C) 2026 Gabriel Olmos
// SPDX-License-Identifier: AGPL-3.0-only
// Términos adicionales (atribución y marca): ver NOTICE.md
//
// App de escritorio: sirve la página en localhost y la abre en el navegador.
// Solo escucha en 127.0.0.1, así que nadie más en la red puede entrar.

import AppKit

// El navegador guarda el progreso y las canciones según la dirección, por eso el puerto es siempre el mismo.
let firstPort: UInt16 = UInt16(ProcessInfo.processInfo.environment["CAPYCANTO_PUERTO"] ?? "") ?? 8765
let silent = ProcessInfo.processInfo.environment["CAPYCANTO_SIN_ABRIR"] != nil   // para las pruebas

enum Neighbor { case free, capy, other }

// ¿Quién está usando el puerto?
func probe(_ port: UInt16, done: @escaping (Neighbor) -> Void) {
    let setup = URLSessionConfiguration.ephemeral
    setup.timeoutIntervalForRequest = 2
    setup.connectionProxyDictionary = [:]
    URLSession(configuration: setup).dataTask(with: URL(string: "http://127.0.0.1:\(port)/")!) { data, _, error in
        if let code = (error as? URLError)?.code { return done(code == .cannotConnectToHost ? .free : .other) }
        done(String(decoding: data ?? Data(), as: UTF8.self).contains("<title>CapyCanto") ? .capy : .other)
    }.resume()
}

final class App: NSObject, NSApplicationDelegate, NSMenuItemValidation {
    private let server = Server(), updater = Updater()
    private var address: URL?
    private var awake: NSObjectProtocol?

    func applicationDidFinishLaunching(_ note: Notification) {
        buildMenu()
        server.use(updater.files)
        server.api = { [updater] in updater.handle($0, $1) }
        updater.onChange = { [server] in server.use($0) }
        awake = ProcessInfo.processInfo.beginActivity(options: .userInitiatedAllowingIdleSystemSleep, reason: "Servir CapyCanto")
        tryPort(firstPort)
    }

    private func tryPort(_ port: UInt16) {
        guard port < firstPort + 5 else { return fail() }
        probe(port) { who in
            switch who {
            case .capy: DispatchQueue.main.async { self.address = URL(string: "http://localhost:\(port)/"); self.open() }
            case .other: self.tryPort(port + 1)
            case .free:
                let ok = self.server.start(port: port)
                DispatchQueue.main.async {
                    if ok {
                        self.address = URL(string: "http://localhost:\(port)/")
                        self.open()
                        self.updater.checkIfAuto()
                        Timer.scheduledTimer(withTimeInterval: 12 * 3600, repeats: true) { _ in self.updater.checkIfAuto() }
                    } else { self.tryPort(port + 1) }
                }
            }
        }
    }

    private func fail() {
        DispatchQueue.main.async {
            let alert = NSAlert()
            alert.messageText = "CapyCanto no pudo iniciar"
            alert.informativeText = "Los puertos \(firstPort) a \(firstPort + 4) de tu Mac están ocupados por otros programas. Ciérralos y vuelve a abrir CapyCanto."
            alert.runModal()
            NSApp.terminate(nil)
        }
    }

    @objc func open() { if let a = address, !silent { NSWorkspace.shared.open(a) } }
    @objc func music() { NSWorkspace.shared.open(URL(string: "https://www.instagram.com/gabrielolmosmusic/")!) }
    @objc func code() { NSWorkspace.shared.open(URL(string: "https://github.com/GbrlOl")!) }

    // Clic en el ícono del Dock: vuelve a abrir la página.
    func applicationShouldHandleReopen(_ app: NSApplication, hasVisibleWindows: Bool) -> Bool { open(); return true }

    func applicationDockMenu(_ sender: NSApplication) -> NSMenu? {
        let menu = NSMenu()
        menu.addItem(withTitle: "Abrir en el navegador", action: #selector(open), keyEquivalent: "").target = self
        return menu
    }

    private func buildMenu() {
        let bar = NSMenu(), item = NSMenuItem(), menu = NSMenu()
        menu.addItem(withTitle: "Acerca de CapyCanto", action: #selector(about), keyEquivalent: "").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle: "Abrir en el navegador", action: #selector(open), keyEquivalent: "o").target = self
        if updater.enabled {
            menu.addItem(.separator())
            menu.addItem(withTitle: "Buscar actualizaciones…", action: #selector(search), keyEquivalent: "").target = self
            let auto = menu.addItem(withTitle: "Buscar al abrir", action: #selector(toggleAuto), keyEquivalent: "")
            auto.target = self
            menu.addItem(withTitle: "Volver a la versión incluida", action: #selector(goBack), keyEquivalent: "").target = self
            menu.addItem(.separator())
        }
        menu.addItem(withTitle: "Música de Gabriel Olmos", action: #selector(music), keyEquivalent: "").target = self
        menu.addItem(withTitle: "Código en GitHub", action: #selector(code), keyEquivalent: "").target = self
        menu.addItem(.separator())
        menu.addItem(withTitle: "Salir de CapyCanto", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        item.submenu = menu
        bar.addItem(item)
        NSApp.mainMenu = bar
    }

    @objc func toggleAuto() { updater.auto.toggle() }
    @objc func goBack() { updater.revert(); open() }
    func validateMenuItem(_ item: NSMenuItem) -> Bool {
        if item.action == #selector(toggleAuto) { item.state = updater.auto ? .on : .off }
        return item.action != #selector(goBack) || updater.updated
    }

    @objc func search() {
        updater.searchNow { DispatchQueue.main.async { self.showResult() } }
    }
    private func showResult() {
        let alert = NSAlert()
        NSApp.activate(ignoringOtherApps: true)
        if let new = updater.waiting {
            alert.messageText = "CapyCanto \(new.version) está lista"
            alert.informativeText = new.notes + "\n\nTu progreso y tus canciones se conservan."
            alert.addButton(withTitle: "Actualizar")
            alert.addButton(withTitle: "Después")
            if alert.runModal() == .alertFirstButtonReturn { updater.apply(); open() }
        } else if let version = updater.appNeeded {
            alert.messageText = "CapyCanto \(version) necesita la app nueva"
            alert.informativeText = "Descárgala y reemplaza la que tienes. Tu progreso y tus canciones se conservan."
            alert.addButton(withTitle: "Ir a la descarga")
            alert.addButton(withTitle: "Después")
            if alert.runModal() == .alertFirstButtonReturn { NSWorkspace.shared.open(Updater.downloads) }
        } else {
            let problem = updater.state()["problem"] as? String ?? ""
            alert.messageText = problem.isEmpty ? "Tienes la última versión" : problem
            alert.informativeText = "CapyCanto \(updater.version)"
            alert.runModal()
        }
    }

    @objc func about() {
        let text = "by Gabriel Olmos\n\nSoftware libre bajo la licencia GNU AGPLv3, sin ninguna garantía. Las versiones modificadas deben conservar este crédito."
        let center = NSMutableParagraphStyle()
        center.alignment = .center
        NSApp.activate(ignoringOtherApps: true)
        NSApp.orderFrontStandardAboutPanel(options: [.applicationVersion: updater.version.description, .version: "beta", .credits: NSAttributedString(string: text, attributes: [
            .font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.secondaryLabelColor, .paragraphStyle: center])])
    }
}

let app = NSApplication.shared
let delegate = App()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
