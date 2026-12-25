import UIKit
import Capacitor
import WebKit

class AppViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        super.capacitorDidLoad()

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
