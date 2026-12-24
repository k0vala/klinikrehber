import SwiftUI
import UIKit
import Foundation
import WebKit

final class WebState: ObservableObject {
    @Published var isLoading = true
    @Published var error: String?
}

struct WebAppScreen: View {
    let url: URL
    let onChangeServer: () -> Void
    @StateObject private var state = WebState()
    @State private var reloadID = 0

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            WebAppView(url: url, state: state, reloadID: reloadID, onChangeServer: onChangeServer)
                .ignoresSafeArea(edges: .bottom)
            if state.isLoading && state.error == nil {
                VStack(spacing: 10) {
                    ProgressView()
                        .progressViewStyle(CircularProgressViewStyle(tint: Color(red: 0.94, green: 0.72, blue: 0.29)))
                    Text("KlinikRehber yükleniyor…")
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Color.white.opacity(0.75))
                }
                .padding(20)
                .background(Color.black.opacity(0.72))
                .cornerRadius(14)
            }
            if let error = state.error {
                VStack(spacing: 14) {
                    Image(systemName: "wifi.exclamationmark")
                        .font(.system(size: 34, weight: .semibold))
                        .foregroundStyle(Color(red: 1.0, green: 0.55, blue: 0.55))
                    Text("Sunucuya ulaşılamadı")
                        .font(.system(size: 20, weight: .heavy))
                        .foregroundStyle(.white)
                    Text(error)
                        .font(.system(size: 14))
                        .foregroundStyle(Color.white.opacity(0.7))
                        .multilineTextAlignment(.center)
                    Button {
                        state.error = nil
                        state.isLoading = true
                        reloadID += 1
                    } label: {
                        Label("Tekrar dene", systemImage: "arrow.clockwise")
                            .font(.system(size: 15, weight: .bold))
                            .padding(.horizontal, 18)
                            .padding(.vertical, 11)
                            .background(Color(red: 0.94, green: 0.72, blue: 0.29))
                            .foregroundStyle(Color.black)
                            .cornerRadius(11)
                    }
                    Button("Sunucu adresini değiştir", action: onChangeServer)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Color(red: 0.94, green: 0.72, blue: 0.29))
                }
                .padding(24)
                .background(Color(red: 0.08, green: 0.08, blue: 0.08))
                .overlay(RoundedRectangle(cornerRadius: 16).stroke(Color.white.opacity(0.16), lineWidth: 1))
                .cornerRadius(16)
                .padding(24)
            }
        }
    }
}

struct WebAppView: UIViewRepresentable {
    let url: URL
    let state: WebState
    let reloadID: Int
    let onChangeServer: () -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(state: state)
    }

    func makeUIView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = []
        configuration.websiteDataStore = .default()
        configuration.userContentController.add(context.coordinator, name: "klinikNative")

        let webView = WKWebView(frame: .zero, configuration: configuration)
        webView.navigationDelegate = context.coordinator
        webView.uiDelegate = context.coordinator
        webView.allowsBackForwardNavigationGestures = true
        webView.allowsLinkPreview = true
        webView.scrollView.bounces = true
        webView.scrollView.keyboardDismissMode = .interactive
        webView.scrollView.contentInsetAdjustmentBehavior = .never

        let refresh = UIRefreshControl()
        refresh.tintColor = UIColor(red: 0.94, green: 0.72, blue: 0.29, alpha: 1.0)
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.handleRefresh(_:)), for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        context.coordinator.webView = webView
        context.coordinator.onServerChange = onChangeServer
        context.coordinator.load(url)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        context.coordinator.onServerChange = onChangeServer
        context.coordinator.sync(url: url, reloadID: reloadID)
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandler {
        private let state: WebState
        weak var webView: WKWebView?
        private var currentURL: URL?
        private var lastReloadID: Int = 0
        var onServerChange: (() -> Void)?

        init(state: WebState) {
            self.state = state
        }

        func load(_ url: URL) {
            currentURL = url
            DispatchQueue.main.async {
                self.state.isLoading = true
                self.state.error = nil
            }
            webView?.load(URLRequest(url: url, timeoutInterval: 30))
        }

        func sync(url: URL, reloadID: Int) {
            if currentURL != url {
                load(url)
                lastReloadID = reloadID
                return
            }
            if reloadID != lastReloadID {
                lastReloadID = reloadID
                if let currentURL = currentURL {
                    load(currentURL)
                } else {
                    webView?.reload()
                }
            }
        }

        @objc func handleRefresh(_ sender: UIRefreshControl) {
            if let currentURL = currentURL {
                load(currentURL)
            } else {
                webView?.reload()
            }
        }

        private func finishLoading() {
            webView?.scrollView.refreshControl?.endRefreshing()
            DispatchQueue.main.async {
                self.state.isLoading = false
                self.state.error = nil
            }
        }

        private func handleFailure(_ error: Error) {
            webView?.scrollView.refreshControl?.endRefreshing()
            let ns = error as NSError
            if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
            let offlineCodes: Set<Int> = [
                NSURLErrorNotConnectedToInternet,
                NSURLErrorCannotConnectToHost,
                NSURLErrorTimedOut,
                NSURLErrorCannotFindHost,
                NSURLErrorNetworkConnectionLost,
                NSURLErrorDNSLookupFailed,
                NSURLErrorSecureConnectionFailed
            ]
            let message = ns.domain == NSURLErrorDomain && offlineCodes.contains(ns.code)
                ? "İnternet bağlantınızı, sunucu adresini ve sunucunun çalıştığını kontrol edin."
                : error.localizedDescription
            DispatchQueue.main.async {
                self.state.isLoading = false
                self.state.error = message
            }
        }

        func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {
            DispatchQueue.main.async {
                self.state.isLoading = true
                self.state.error = nil
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            finishLoading()
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
            handleFailure(error)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
            handleFailure(error)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = navigationAction.request.url else {
                decisionHandler(.allow)
                return
            }
            let scheme = url.scheme?.lowercased() ?? ""
            if scheme == "http" || scheme == "https" {
                let host = url.host?.lowercased() ?? ""
                let baseHost = currentURL?.host?.lowercased() ?? ""
                if !host.isEmpty && !baseHost.isEmpty && host != baseHost {
                    UIApplication.shared.open(url)
                    decisionHandler(.cancel)
                    return
                }
            } else if scheme == "mailto" || scheme == "tel" {
                UIApplication.shared.open(url)
                decisionHandler(.cancel)
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if navigationAction.targetFrame == nil, let url = navigationAction.request.url {
                let host = url.host?.lowercased() ?? ""
                let baseHost = currentURL?.host?.lowercased() ?? ""
                if host == baseHost {
                    webView.load(navigationAction.request)
                } else {
                    UIApplication.shared.open(url)
                }
            }
            return nil
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard message.name == "klinikNative",
                  let body = message.body as? [String: Any],
                  let action = body["action"] as? String else { return }
            DispatchQueue.main.async {
                if action == "print" {
                    self.printPage()
                } else if action == "server" {
                    self.onServerChange?()
                }
            }
        }

        private func printPage() {
            guard let webView = webView else { return }
            let info = UIPrintInfo(dictionary: nil)
            info.outputType = .general
            info.jobName = "KlinikRehber"
            let controller = UIPrintInteractionController.shared
            controller.printInfo = info
            controller.printFormatter = webView.viewPrintFormatter()
            controller.present(animated: true, completionHandler: nil)
        }
    }
}
