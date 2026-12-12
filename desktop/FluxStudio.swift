import Cocoa
import WebKit
import UniformTypeIdentifiers
import Darwin

// Lightweight AppKit host; WKWebView documentation:
// https://developer.apple.com/documentation/webkit/wkwebview
@MainActor
final class StudioDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
    var window: NSWindow!
    var web: WKWebView!
    var process: Process?
    var log: FileHandle?
    var quitting = false
    var startupTask: Task<Void, Never>?
    var root: URL {
        let bundled = Bundle.main.resourceURL!.appendingPathComponent("project", isDirectory: true)
        return FileManager.default.fileExists(atPath: bundled.appendingPathComponent("frontend/dist/index.html").path) ? bundled : Bundle.main.bundleURL.deletingLastPathComponent().deletingLastPathComponent()
    }
    var version: String { Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0.3.0" }
    let port: Int = {
        guard let value = Int(ProcessInfo.processInfo.environment["FLUX_STUDIO_PORT"] ?? "7863"), (1024...65535).contains(value) else { return 7863 }
        return value
    }()
    var base: URL { URL(string: "http://127.0.0.1:\(port)")! }
    var dataRoot: URL {
        if let configured = ProcessInfo.processInfo.environment["FLUX_STUDIO_DATA"] { return URL(fileURLWithPath: configured) }
        return FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/FLUX Studio", isDirectory: true)
    }
    func applicationDidFinishLaunching(_ notification: Notification) {
        makeMenu()
        let controller = WKUserContentController()
        controller.add(self, name: "studio")
        let config = WKWebViewConfiguration()
        config.userContentController = controller
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 860), styleMask: [.titled,.closable,.miniaturizable,.resizable], backing: .buffered, defer: false)
        window.title = "FLUX Studio"
        window.minSize = NSSize(width: 940,height: 660)
        window.contentView = web
        window.delegate = self
        window.center()
        window.makeKeyAndOrderFront(nil)
        web.loadHTMLString("<html lang='ru'><meta charset='utf-8'><body style='font:15px -apple-system;padding:40px;color:#777'><h2>FLUX Studio</h2><p>Запуск локального сервера…</p></body></html>", baseURL: nil)
        NSApp.activate(ignoringOtherApps: true)
        startServer()
    }
    func makeMenu() {
        let menu = NSMenu()
        let appItem = NSMenuItem(); menu.addItem(appItem)
        let appMenu = NSMenu(); appItem.submenu = appMenu
        appMenu.addItem(withTitle: "О FLUX Studio", action: #selector(about), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "Скрыть FLUX Studio", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        appMenu.addItem(withTitle: "Завершить FLUX Studio", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let editItem = NSMenuItem(); menu.addItem(editItem)
        let edit = NSMenu(title: "Правка"); editItem.submenu = edit
        edit.addItem(withTitle: "Отменить", action: Selector(("undo:")), keyEquivalent: "z")
        edit.addItem(withTitle: "Вырезать", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edit.addItem(withTitle: "Копировать", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edit.addItem(withTitle: "Вставить", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edit.addItem(withTitle: "Выбрать всё", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        NSApp.mainMenu = menu
    }
    @objc func about() {
        let alert = NSAlert()
        alert.messageText = "FLUX Studio \(version)"
        alert.informativeText = "Локальная генерация изображений на Apple Silicon.\nДвижок flux3-mlx: Apache-2.0.\nВеса: FLUX [kommunity] License. Полные условия — в разделе «Модели»."
        alert.runModal()
    }
    func showError(_ text: String) {
        let alert = NSAlert()
        alert.messageText = "Не удалось запустить FLUX Studio"
        alert.informativeText = text
        alert.runModal()
        NSApp.terminate(nil)
    }
    func serverReady() async -> Bool {
        var request = URLRequest(url: base.appendingPathComponent("api/health"))
        request.timeoutInterval = 1
        guard let (data, response) = try? await URLSession.shared.data(for: request),
              (response as? HTTPURLResponse)?.statusCode == 200,
              let json = try? JSONSerialization.jsonObject(with: data) as? [String: String]
        else { return false }
        return json["status"] == "ok" && json["version"] == version
    }
    func startServer() {
        startupTask = Task {
            if await serverReady() { if !quitting { loadInterface() } }
            else if !quitting { launchOwnedServer() }
        }
    }
    func launchOwnedServer() {
        let python = ProcessInfo.processInfo.environment["FLUX_STUDIO_PYTHON"] ?? FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("AI/flux3-mlx/.venv313/bin/python").path
        let bundled = Bundle.main.resourceURL!.appendingPathComponent("runtime/FluxBackend/FluxBackend")
        let portable = FileManager.default.isExecutableFile(atPath: bundled.path)
        guard portable || FileManager.default.isExecutableFile(atPath: python) else { showError("Не найден Python. Используйте автономную сборку FLUX Studio из установочного DMG."); return }
        do {
            let logs = dataRoot.appendingPathComponent("logs", isDirectory: true)
            try FileManager.default.createDirectory(at: logs, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
            let output = logs.appendingPathComponent("server.log")
            FileManager.default.createFile(atPath: output.path, contents: nil, attributes: [.posixPermissions: 0o600])
            log = try FileHandle(forWritingTo: output)
            let child = Process(); child.executableURL = portable ? bundled : URL(fileURLWithPath: python)
            child.arguments = portable ? [] : [root.appendingPathComponent("scripts/server.py").path]
            child.currentDirectoryURL = root
            child.standardOutput = log; child.standardError = log
            var environment = ProcessInfo.processInfo.environment
            environment["FLUX_STUDIO_ROOT"] = root.path
            environment["FLUX_STUDIO_PORT"] = String(port)
            if portable {
                environment.removeValue(forKey: "PYTHONPATH")
                environment.removeValue(forKey: "PYTHONHOME")
                environment.removeValue(forKey: "FLUX_STUDIO_PYTHON")
                environment["PYTHONNOUSERSITE"] = "1"
            }
            child.environment = environment
            process = child
            try child.run()
            startupTask = Task {
                for _ in 0..<100 {
                    guard !quitting && !Task.isCancelled else { return }
                    guard process?.isRunning == true else { break }
                    if await serverReady() { loadInterface(); return }
                    try? await Task.sleep(for: .milliseconds(200))
                }
                if !quitting { showError("Локальный сервер не готов. Проверьте логи: \(dataRoot.path)/logs/server.log. Настройки безопасности не изменялись.") }
            }
        } catch { showError("\(error.localizedDescription)\nЛоги: \(dataRoot.path)/logs") }
    }
    func loadInterface() { web.load(URLRequest(url: base)) }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        quitting = true
        guard let child = process, child.isRunning else { return .terminateNow }
        startupTask?.cancel()
        Task {
            // Prefer a graceful app-owned HTTP shutdown; do not rely solely on
            // inherited POSIX signal masks when launched by AppKit.
            var session = URLRequest(url: base.appendingPathComponent("api/session"))
            session.httpMethod = "POST"
            session.timeoutInterval = 2
            session.setValue("1", forHTTPHeaderField: "X-FLUX-Studio")
            _ = try? await URLSession.shared.data(for: session)
            var stop = URLRequest(url: base.appendingPathComponent("api/server/stop"))
            stop.httpMethod = "POST"
            stop.timeoutInterval = 2
            stop.setValue("1", forHTTPHeaderField: "X-FLUX-Studio")
            _ = try? await URLSession.shared.data(for: stop)
            for _ in 0..<140 {
                if !child.isRunning { break }
                try? await Task.sleep(for: .milliseconds(50))
            }
            if child.isRunning { child.terminate() }
            for _ in 0..<40 {
                if !child.isRunning { break }
                try? await Task.sleep(for: .milliseconds(50))
            }
            // The PID comes only from our retained Process, never from a file/API.
            if child.isRunning { Darwin.kill(child.processIdentifier, SIGKILL) }
            try? log?.close()
            NSApp.reply(toApplicationShouldTerminate: true)
        }
        return .terminateLater
    }
    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else { decisionHandler(.cancel); return }
        if url.scheme == "http", url.host == "127.0.0.1", url.port == base.port { decisionHandler(.allow) }
        else { if url.scheme == "https", navigationAction.navigationType == .linkActivated { NSWorkspace.shared.open(url) }; decisionHandler(.cancel) }
    }
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme == "https" { NSWorkspace.shared.open(url) }
        return nil
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor (Bool) -> Void) {
        let alert = NSAlert(); alert.messageText = message; alert.addButton(withTitle: "Подтвердить"); alert.addButton(withTitle: "Отмена"); completionHandler(alert.runModal() == .alertFirstButtonReturn)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor ([URL]?) -> Void) {
        let panel = NSOpenPanel(); panel.allowsMultipleSelection = parameters.allowsMultipleSelection; panel.allowedContentTypes = [.png,.jpeg,.webP]; panel.begin { response in completionHandler(response == .OK ? panel.urls : nil) }
    }
    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.frameInfo.securityOrigin.host == "127.0.0.1", message.frameInfo.securityOrigin.port == port, let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
        if action == "folder" {
            let panel = NSOpenPanel(); panel.canChooseDirectories = true; panel.canChooseFiles = false
            panel.begin { response in if response == .OK, let url = panel.url, let encoded = try? JSONSerialization.data(withJSONObject: [url.path]), let json = String(data: encoded, encoding: .utf8) { self.web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('flux-folder',{detail:\(json)[0]}))", completionHandler: nil) } }
            return
        }
        guard let id = body["id"] as? String, id.count == 32, id.allSatisfy({ "0123456789abcdef".contains($0) }) else { return }
        let imageURL = dataRoot.appendingPathComponent("images/\(id).png")
        guard imageURL.resolvingSymlinksInPath().deletingLastPathComponent() == dataRoot.appendingPathComponent("images").resolvingSymlinksInPath() else { return }
        if action == "copy", let image = NSImage(contentsOf: imageURL) { NSPasteboard.general.clearContents(); NSPasteboard.general.writeObjects([image]) }
        if action == "save" {
            let format = body["format"] as? String ?? "png"
            guard ["png","jpeg","webp"].contains(format) else { return }
            let panel = NSSavePanel(); panel.nameFieldStringValue = "flux-\(id).\(format)"; panel.allowedContentTypes = [format == "jpeg" ? .jpeg : format == "webp" ? .webP : .png]
            panel.begin { response in
                guard response == .OK, let destination = panel.url else { return }
                var request = URLRequest(url: self.base.appendingPathComponent("api/session")); request.httpMethod = "POST"; request.setValue("1", forHTTPHeaderField: "X-FLUX-Studio")
                Task {
                    do {
                        _ = try await URLSession.shared.data(for: request)
                        let url = URL(string: "\(self.base.absoluteString)/api/gallery/\(id)/export?format=\(format)")!
                        let (data, response) = try await URLSession.shared.data(from: url)
                        guard (response as? HTTPURLResponse)?.statusCode == 200 else { self.showSaveError("Не удалось экспортировать файл"); return }
                        try data.write(to: destination, options: .atomic)
                    } catch { self.showSaveError(error.localizedDescription) }
                }
            }
        }
    }
    func showSaveError(_ message: String) { let alert = NSAlert(); alert.messageText = "Экспорт не выполнен"; alert.informativeText = message; alert.runModal() }
}
// Keep AppKit's event loop in a synchronous entry point. A top-level
// MainActor task would otherwise retain the executor while NSApplication.run blocks.
@main
struct FluxStudioEntry {
    @MainActor static func main() {
        let application = NSApplication.shared
        let delegate = StudioDelegate()
        application.delegate = delegate
        application.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { application.run() }
    }
}
