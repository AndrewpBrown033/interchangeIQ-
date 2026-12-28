import UIKit
import Capacitor
import WebKit

class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()

        // Stop the WebView rubber-banding past the top/bottom, which exposed a
        // blank gap above the app when pulling down. Safe areas are handled in CSS.
        webView?.scrollView.bounces = false
        webView?.scrollView.alwaysBounceVertical = false
        webView?.scrollView.contentInsetAdjustmentBehavior = .never

        let bundleId = Bundle.main.bundleIdentifier ?? "com.interchangeiq.app"
        let flavor = bundleId.lowercased().contains("training") ? "training" : "gameday"
        let scriptSource = """
        window.__IIQ_BUNDLE_ID__ = "\(bundleId)";
        window.__IIQ_APP_FLAVOR__ = "\(flavor)";
        """
        let userScript = WKUserScript(
            source: scriptSource,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        )
        webView?.configuration.userContentController.addUserScript(userScript)

        bridge?.registerPluginInstance(AppleFitnessPlugin())
        bridge?.registerPluginInstance(AppleBiometricsPlugin())
        bridge?.registerPluginInstance(LiveTimerPlugin())
    }
}
