// 并阅 · Office 与 iWork 文件对比 — macOS 原生壳
// The whole comparison engine and UI are bundled into one offline HTML file;
// this AppKit shell only provides a native window, file panel, and downloads.
import Cocoa
import WebKit
import UniformTypeIdentifiers
import Darwin

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var window: NSWindow!
    var webView: WKWebView!
    var lastDownloadDestination: URL?

    func applicationDidFinishLaunching(_ notification: Notification) {
        buildMenus()
        buildWindow()
        loadApp()
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    // MARK: - Window & web view

    private func buildWindow() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = true

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.setValue(false, forKey: "drawsBackground")
        webView.allowsBackForwardNavigationGestures = false

        window = NSWindow(
            contentRect: NSRect(x: 0, y: 0, width: 1380, height: 900),
            styleMask: [.titled, .closable, .miniaturizable, .resizable],
            backing: .buffered,
            defer: false
        )
        window.title = "并阅 · Office 与 iWork 文件对比"
        window.minSize = NSSize(width: 1060, height: 700)
        window.backgroundColor = NSColor(calibratedRed: 0.965, green: 0.953, blue: 0.929, alpha: 1)
        window.contentView = webView
        window.tabbingMode = .disallowed
        window.center()
        window.setFrameAutosaveName("BingyueMainWindow")
        window.makeKeyAndOrderFront(nil)
    }

    private func loadApp() {
        guard let url = Bundle.main.url(forResource: "index", withExtension: "html") else {
            showSimpleAlert(title: "无法打开并阅", message: "应用资源缺失，请重新安装。", style: .critical)
            return
        }
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    // MARK: - Menus

    private func buildMenus() {
        let mainMenu = NSMenu()

        // Application menu
        let appItem = NSMenuItem()
        mainMenu.addItem(appItem)
        let appMenu = NSMenu()
        appMenu.addItem(withTitle: "关于 并阅", action: #selector(NSApplication.orderFrontStandardAboutPanel(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "隐藏 并阅", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        let hideOthers = appMenu.addItem(withTitle: "隐藏其他", action: #selector(NSApplication.hideOtherApplications(_:)), keyEquivalent: "h")
        hideOthers.keyEquivalentModifierMask = [.command, .option]
        appMenu.addItem(withTitle: "全部显示", action: #selector(NSApplication.unhideAllApplications(_:)), keyEquivalent: "")
        appMenu.addItem(.separator())
        appMenu.addItem(withTitle: "退出 并阅", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        appItem.submenu = appMenu

        // Edit menu (needed for copy / paste / select-all in the web view)
        let editItem = NSMenuItem()
        mainMenu.addItem(editItem)
        let editMenu = NSMenu(title: "编辑")
        editMenu.addItem(withTitle: "撤销", action: Selector(("undo:")), keyEquivalent: "z")
        let redo = editMenu.addItem(withTitle: "重做", action: Selector(("redo:")), keyEquivalent: "z")
        redo.keyEquivalentModifierMask = [.command, .shift]
        editMenu.addItem(.separator())
        editMenu.addItem(withTitle: "剪切", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        editMenu.addItem(withTitle: "拷贝", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        editMenu.addItem(withTitle: "粘贴", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        editMenu.addItem(withTitle: "全选", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        editItem.submenu = editMenu

        // View menu
        let viewItem = NSMenuItem()
        mainMenu.addItem(viewItem)
        let viewMenu = NSMenu(title: "显示")
        let zoomIn = viewMenu.addItem(withTitle: "放大", action: #selector(zoomIn(_:)), keyEquivalent: "=")
        zoomIn.target = self
        let zoomOut = viewMenu.addItem(withTitle: "缩小", action: #selector(zoomOut(_:)), keyEquivalent: "-")
        zoomOut.target = self
        let actual = viewMenu.addItem(withTitle: "实际大小", action: #selector(resetZoom(_:)), keyEquivalent: "0")
        actual.target = self
        viewMenu.addItem(.separator())
        viewMenu.addItem(withTitle: "进入全屏幕", action: #selector(NSWindow.toggleFullScreen(_:)), keyEquivalent: "f")
        viewItem.submenu = viewMenu

        // Window menu
        let windowItem = NSMenuItem()
        mainMenu.addItem(windowItem)
        let windowMenu = NSMenu(title: "窗口")
        windowMenu.addItem(withTitle: "最小化", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windowMenu.addItem(withTitle: "缩放", action: #selector(NSWindow.performZoom(_:)), keyEquivalent: "")
        windowMenu.addItem(.separator())
        windowMenu.addItem(withTitle: "前置全部窗口", action: #selector(NSApplication.arrangeInFront(_:)), keyEquivalent: "")
        windowItem.submenu = windowMenu
        NSApp.windowsMenu = windowMenu

        NSApplication.shared.mainMenu = mainMenu
    }

    @objc private func zoomIn(_ sender: Any?) {
        webView.pageZoom = min(2.0, webView.pageZoom + 0.1)
    }

    @objc private func zoomOut(_ sender: Any?) {
        webView.pageZoom = max(0.7, webView.pageZoom - 0.1)
    }

    @objc private func resetZoom(_ sender: Any?) {
        webView.pageZoom = 1.0
    }

    // MARK: - File picker

    func webView(
        _ webView: WKWebView,
        runOpenPanelWith parameters: WKOpenPanelParameters,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = false
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.canCreateDirectories = false
        panel.prompt = "选择"
        panel.message = "选择要对比的文件"
        panel.beginSheetModal(for: window) { response in
            completionHandler(response == .OK ? panel.urls : nil)
        }
    }

    func webView(
        _ webView: WKWebView,
        runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping () -> Void
    ) {
        let alert = NSAlert()
        alert.messageText = "并阅"
        alert.informativeText = message
        alert.addButton(withTitle: "好")
        alert.beginSheetModal(for: window) { _ in completionHandler() }
    }

    // MARK: - Navigation & downloads

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationAction: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        if navigationAction.navigationType == .linkActivated,
           let url = navigationAction.request.url,
           let scheme = url.scheme?.lowercased(),
           scheme == "http" || scheme == "https" {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(
        _ webView: WKWebView,
        decidePolicyFor navigationResponse: WKNavigationResponse,
        decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void
    ) {
        if navigationResponse.isForMainFrame && !navigationResponse.canShowMIMEType {
            decisionHandler(.download)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func download(
        _ download: WKDownload,
        decideDestinationUsing response: URLResponse,
        suggestedFilename: String,
        completionHandler: @escaping (URL?) -> Void
    ) {
        let panel = NSSavePanel()
        panel.title = "导出对比报告"
        panel.message = "选择对比报告的保存位置"
        panel.prompt = "保存"
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.allowedContentTypes = [.html]
        panel.beginSheetModal(for: window) { response in
            if response == .OK {
                self.lastDownloadDestination = panel.url
                completionHandler(panel.url)
            } else {
                self.lastDownloadDestination = nil
                completionHandler(nil)
            }
        }
    }

    func downloadDidFinish(_ download: WKDownload) {
        guard let destination = lastDownloadDestination else { return }
        let alert = NSAlert()
        alert.messageText = "对比报告已保存"
        alert.informativeText = destination.path
        alert.addButton(withTitle: "在访达中显示")
        alert.addButton(withTitle: "完成")
        let handle: (NSApplication.ModalResponse) -> Void = { response in
            if response == .alertFirstButtonReturn {
                NSWorkspace.shared.activateFileViewerSelecting([destination])
            }
        }
        if let window = self.window {
            alert.beginSheetModal(for: window, completionHandler: handle)
        } else {
            handle(alert.runModal())
        }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        let nsError = error as NSError
        if nsError.domain == NSCocoaErrorDomain && nsError.code == NSUserCancelledError { return }
        if nsError.domain == NSURLErrorDomain && nsError.code == NSURLErrorCancelled { return }
        showSimpleAlert(title: "报告导出未完成", message: error.localizedDescription, style: .warning)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showSimpleAlert(title: "页面载入失败", message: error.localizedDescription, style: .warning)
    }

    private func showSimpleAlert(title: String, message: String, style: NSAlert.Style) {
        let alert = NSAlert()
        alert.messageText = title
        alert.informativeText = message
        alert.alertStyle = style
        alert.addButton(withTitle: "好")
        if window != nil {
            alert.beginSheetModal(for: window, completionHandler: nil)
        } else {
            alert.runModal()
        }
    }
}

/// Headless smoke test used by our build verification. It loads the bundled
/// HTML in an off-screen WKWebView and checks that React rendered the home UI.
final class SelfTestRunner: NSObject, NSApplicationDelegate, WKNavigationDelegate {
    var webView: WKWebView!
    var window: NSWindow?
    var completed = false

    func applicationDidFinishLaunching(_ notification: Notification) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.defaultWebpagePreferences.allowsContentJavaScript = true
        let errorProbe = WKUserScript(source: """
            window.__selftestErrors = [];
            window.addEventListener('error', function (event) {
              window.__selftestErrors.push(String(event.message || 'error') + ' @ ' + String(event.filename || '') + ':' + String(event.lineno || 0));
            });
            window.addEventListener('unhandledrejection', function (event) {
              window.__selftestErrors.push('rejection: ' + String(event.reason));
            });
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(errorProbe)
        webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 1280, height: 900), configuration: config)
        webView.navigationDelegate = self
        window = NSWindow(
            contentRect: NSRect(x: -12000, y: -12000, width: 1280, height: 900),
            styleMask: [.borderless], backing: .buffered, defer: false
        )
        window?.contentView = webView

        guard let url = Bundle.main.url(forResource: "index", withExtension: "html") else {
            finishFailure("missing bundled index.html")
            return
        }
        webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        DispatchQueue.main.asyncAfter(deadline: .now() + 25) { [weak self] in
            self?.finishFailure("timed out waiting for the web view")
        }
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        // Give React's deferred module bundle a moment to mount.
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0) { [weak self] in
            self?.inspectPage()
        }
    }

    private func inspectPage() {
        guard !completed else { return }
        let js = """
        (() => {
          const h1 = document.querySelector('h1');
          return JSON.stringify({
            title: document.title,
            heading: h1 ? h1.innerText : '',
            fileInputs: document.querySelectorAll('input[type=\"file\"]').length,
            compareDisabled: !!document.querySelector('.compare-button')?.disabled,
            bodyLength: document.body.innerText.length,
            errors: window.__selftestErrors || [],
            rootHtml: (document.getElementById('root') || {}).innerHTML?.length || 0
          });
        })()
        """
        webView.evaluateJavaScript(js) { [weak self] result, error in
            guard let self = self, !self.completed else { return }
            if let error = error {
                self.finishFailure("JavaScript evaluation failed: \(error.localizedDescription)")
                return
            }
            guard let text = result as? String,
                  let data = text.data(using: .utf8),
                  let payload = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                  let heading = payload["heading"] as? String,
                  heading.contains("每一处改动"),
                  (payload["fileInputs"] as? Int) == 2,
                  (payload["compareDisabled"] as? Bool) == true
            else {
                self.finishFailure("unexpected page state: \(String(describing: result))")
                return
            }
            self.completed = true
            print("SELFTEST_OK \(text)")
            fflush(stdout)
            NSApp.terminate(nil)
        }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finishFailure(error.localizedDescription)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        finishFailure(error.localizedDescription)
    }

    private func finishFailure(_ reason: String) {
        guard !completed else { return }
        completed = true
        FileHandle.standardError.write(Data("SELFTEST_FAIL \(reason)\n".utf8))
        exit(1)
    }
}

if CommandLine.arguments.contains("--self-test") {
    let selfTestApp = NSApplication.shared
    let tester = SelfTestRunner()
    selfTestApp.delegate = tester
    selfTestApp.setActivationPolicy(.prohibited)
    selfTestApp.run()
} else {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    app.run()
}
