import Cocoa

@MainActor
final class InstallerDelegate: NSObject, NSApplicationDelegate {
    private var window: NSWindow!
    private let titleLabel = NSTextField(labelWithString: "Установить FLUX Studio")
    private let message = NSTextField(wrappingLabelWithString: "")
    private let installButton = NSButton(title: "Установить", target: nil, action: nil)
    private let cancelButton = NSButton(title: "Отмена", target: nil, action: nil)
    private let progress = NSProgressIndicator()
    private var process: Process?
    private var succeeded = false
    private var finished = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 540, height: 330), styleMask: [.titled, .closable], backing: .buffered, defer: false)
        window.title = "Установка FLUX Studio"
        window.isReleasedWhenClosed = false
        titleLabel.font = .systemFont(ofSize: 24, weight: .semibold)
        titleLabel.frame = NSRect(x: 28, y: 260, width: 484, height: 34)
        message.stringValue = "Приложение будет установлено в ~/Applications. Старые копии в Applications, прежнем ~/AI/flux-studio/build и другие запущенные копии FLUX Studio будут закрыты и удалены. История, настройки, исходники проектов и модели сохранятся.\n\nТребуется Apple Silicon и macOS 27+. Сборка подписана ad-hoc, без notarization."
        message.frame = NSRect(x: 28, y: 94, width: 484, height: 150)
        message.font = .systemFont(ofSize: 14)
        progress.frame = NSRect(x: 28, y: 75, width: 484, height: 12)
        progress.style = .bar
        progress.isIndeterminate = true
        progress.isHidden = true
        installButton.frame = NSRect(x: 358, y: 22, width: 154, height: 34)
        installButton.bezelStyle = .rounded
        installButton.keyEquivalent = "\r"
        installButton.target = self
        installButton.action = #selector(primaryAction)
        cancelButton.frame = NSRect(x: 230, y: 22, width: 120, height: 34)
        cancelButton.bezelStyle = .rounded
        cancelButton.keyEquivalent = "\u{1b}"
        cancelButton.target = self
        cancelButton.action = #selector(cancel)
        for view in [titleLabel, message, progress, installButton, cancelButton] { window.contentView?.addSubview(view) }
        window.center()
        window.makeKeyAndOrderFront(nil)
        NSApplication.shared.activate(ignoringOtherApps: true)
    }

    @objc private func cancel() { NSApplication.shared.terminate(nil) }

    @objc private func primaryAction() {
        if finished {
            if succeeded { NSWorkspace.shared.open(FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Applications/FLUX Studio.app")) }
            NSApplication.shared.terminate(nil)
            return
        }
        guard let script = Bundle.main.url(forResource: "install", withExtension: "sh") else { complete(false, "Не найден install.sh в установщике."); return }
        let source = Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("FLUX Studio.app")
        let task = Process()
        task.executableURL = URL(fileURLWithPath: "/bin/bash")
        task.arguments = [script.path, "--app", source.path]
        let pipe = Pipe()
        task.standardOutput = pipe
        task.standardError = pipe
        task.terminationHandler = { [weak self] exited in
            let output = String(data: pipe.fileHandleForReading.readDataToEndOfFile(), encoding: .utf8) ?? ""
            let ok = exited.terminationStatus == 0
            Task { @MainActor in self?.complete(ok, output) }
        }
        process = task
        installButton.isEnabled = false
        cancelButton.isEnabled = false
        window.standardWindowButton(.closeButton)?.isEnabled = false
        progress.isHidden = false
        progress.startAnimation(nil)
        titleLabel.stringValue = "Устанавливаем FLUX Studio…"
        do { try task.run() } catch { complete(false, error.localizedDescription) }
    }

    private func complete(_ ok: Bool, _ output: String) {
        finished = true
        succeeded = ok
        process = nil
        progress.stopAnimation(nil)
        progress.isHidden = true
        titleLabel.stringValue = ok ? "FLUX Studio установлена" : "Установка не завершена"
        message.stringValue = ok ? "Предыдущие копии заменены. История, настройки и модели сохранены.\n\nПриложение находится в ~/Applications." : String(output.suffix(1800))
        installButton.title = ok ? "Открыть" : "Закрыть"
        installButton.isEnabled = true
        cancelButton.title = "Позже"
        cancelButton.isEnabled = true
        cancelButton.isHidden = !ok
        window.standardWindowButton(.closeButton)?.isEnabled = true
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply { process == nil ? .terminateNow : .terminateCancel }
}

@main
struct FluxStudioInstaller {
    @MainActor static func main() {
        let application = NSApplication.shared
        let delegate = InstallerDelegate()
        application.delegate = delegate
        application.setActivationPolicy(.regular)
        withExtendedLifetime(delegate) { application.run() }
    }
}
