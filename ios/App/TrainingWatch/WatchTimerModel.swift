import Foundation
import WatchConnectivity
import WatchKit
import Combine

final class WatchTimerModel: NSObject, ObservableObject, WCSessionDelegate {
    @Published var isActive: Bool = false
    @Published var isRunning: Bool = false
    @Published var title: String = "Drill Timer"
    @Published var subtitle: String = "InterchangeIQ Training"
    @Published var totalSeconds: Double = 600
    @Published var pausedRemainingSeconds: Double = 600
    @Published var targetEndDate: Date? = nil
    @Published var isPhoneReachable: Bool = false
    @Published var didCompleteAlert: Bool = false

    private var didPlayCompletionHaptic: Bool = false

    override init() {
        super.init()
        activateSession()
    }

    func activateSession() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        session.delegate = self
        session.activate()
    }

    func requestSyncFromPhone() {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.activationState != .activated {
            session.activate()
        }
        isPhoneReachable = session.isReachable
        if session.isReachable {
            session.sendMessage(["request": "state"], replyHandler: { [weak self] reply in
                DispatchQueue.main.async {
                    self?.applyPayload(reply)
                }
            }, errorHandler: nil)
        } else if !session.receivedApplicationContext.isEmpty {
            applyPayload(session.receivedApplicationContext)
        }
    }

    func remainingSeconds(at now: Date) -> Int {
        guard isActive else { return 0 }
        if isRunning, let end = targetEndDate {
            return max(0, Int(ceil(end.timeIntervalSince(now))))
        }
        return max(0, Int(ceil(pausedRemainingSeconds)))
    }

    func progressFraction(at now: Date) -> Double {
        let total = max(1.0, totalSeconds)
        let rem = Double(remainingSeconds(at: now))
        return min(1.0, max(0.0, rem / total))
    }

    func checkCompletionHaptic(at now: Date) {
        guard isActive, isRunning else { return }
        if remainingSeconds(at: now) <= 0 && !didPlayCompletionHaptic {
            didPlayCompletionHaptic = true
            isRunning = false
            pausedRemainingSeconds = 0
            targetEndDate = nil
            didCompleteAlert = true
            WKInterfaceDevice.current().play(.notification)
        }
    }

    func togglePauseResume() {
        guard isActive else { return }
        let now = Date()
        if isRunning {
            pausedRemainingSeconds = Double(remainingSeconds(at: now))
            targetEndDate = nil
            isRunning = false
            WKInterfaceDevice.current().play(.stop)
            sendCommand("pause")
        } else {
            let startRem = pausedRemainingSeconds > 0 ? pausedRemainingSeconds : totalSeconds
            pausedRemainingSeconds = startRem
            targetEndDate = now.addingTimeInterval(startRem)
            isRunning = true
            didPlayCompletionHaptic = false
            didCompleteAlert = false
            WKInterfaceDevice.current().play(.start)
            sendCommand("play")
        }
    }

    func endTimer() {
        isActive = false
        isRunning = false
        targetEndDate = nil
        pausedRemainingSeconds = totalSeconds
        didPlayCompletionHaptic = false
        didCompleteAlert = false
        WKInterfaceDevice.current().play(.failure)
        sendCommand("end")
    }

    func startStandalonePreset(title: String, minutes: Int) {
        let total = Double(max(60, minutes * 60))
        self.title = title
        self.subtitle = "Watch Standalone Timer"
        self.totalSeconds = total
        self.pausedRemainingSeconds = total
        self.targetEndDate = Date().addingTimeInterval(total)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        WKInterfaceDevice.current().play(.start)
    }

    private func sendCommand(_ command: String) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        let payload: [String: Any] = ["command": command]
        if session.isReachable {
            session.sendMessage(payload, replyHandler: nil, errorHandler: { _ in
                session.transferUserInfo(payload)
            })
        } else if session.activationState == .activated {
            session.transferUserInfo(payload)
        }
    }

    private func applyPayload(_ payload: [String: Any]) {
        guard let active = payload["active"] as? Bool else { return }
        let incomingTitle = (payload["title"] as? String) ?? "Drill Timer"
        let incomingSubtitle = (payload["subtitle"] as? String) ?? "InterchangeIQ Training"
        let incomingTotal = max(1.0, (payload["totalSeconds"] as? Double) ?? 600.0)
        let incomingRemaining = max(0.0, (payload["remainingSeconds"] as? Double) ?? incomingTotal)
        let incomingRunning = (payload["running"] as? Bool) ?? false

        if !active {
            self.isActive = false
            self.isRunning = false
            self.targetEndDate = nil
            self.didPlayCompletionHaptic = false
            return
        }

        self.title = incomingTitle
        self.subtitle = incomingSubtitle
        self.totalSeconds = incomingTotal
        self.isActive = true
        self.isRunning = incomingRunning
        self.didCompleteAlert = false

        if incomingRunning {
            if let targetEndMs = payload["targetEndMs"] as? Double, targetEndMs > 0 {
                self.targetEndDate = Date(timeIntervalSince1970: targetEndMs / 1000.0)
            } else {
                self.targetEndDate = Date().addingTimeInterval(incomingRemaining)
            }
            self.pausedRemainingSeconds = incomingRemaining
            self.didPlayCompletionHaptic = false
        } else {
            self.targetEndDate = nil
            self.pausedRemainingSeconds = incomingRemaining
        }
    }

    // MARK: - WCSessionDelegate

    func session(_ session: WCSession, activationDidCompleteWith activationState: WCSessionActivationState, error: Error?) {
        DispatchQueue.main.async {
            self.isPhoneReachable = session.isReachable
            if !session.receivedApplicationContext.isEmpty {
                self.applyPayload(session.receivedApplicationContext)
            }
            if session.isReachable {
                self.requestSyncFromPhone()
            }
        }
    }

    func sessionReachabilityDidChange(_ session: WCSession) {
        DispatchQueue.main.async {
            self.isPhoneReachable = session.isReachable
            if session.isReachable {
                self.requestSyncFromPhone()
            }
        }
    }

    func session(_ session: WCSession, didReceiveApplicationContext applicationContext: [String: Any]) {
        DispatchQueue.main.async {
            self.applyPayload(applicationContext)
        }
    }

    func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        DispatchQueue.main.async {
            self.applyPayload(message)
        }
    }
}
