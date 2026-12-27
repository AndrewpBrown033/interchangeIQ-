import Foundation
import WatchConnectivity
import WatchKit
import UserNotifications
import Combine

struct WatchDrillItem: Identifiable, Equatable {
    let id: String
    let title: String
    let category: String
    let durationSeconds: Double
    let kind: String // "drill" | "timer" | "shuttle"
    let subtitle: String
}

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

    // Drill Rotation State
    @Published var planName: String = "Squad Rotation"
    @Published var rotationDrills: [WatchDrillItem] = WatchTimerModel.defaultDrills()
    @Published var selectedRotationIds: [String] = WatchTimerModel.defaultDrills().map { $0.id }
    @Published var activeQueue: [WatchDrillItem] = []
    @Published var currentQueueIndex: Int = 0
    @Published var autoAdvanceRotation: Bool = false

    // Simple Alert Timer Drill State
    @Published var alertTimerSeconds: Double = 300 // 5:00 default
    @Published var alertTimerLabel: String = "Alert Timer"
    @Published var alertTimerRepeat: Bool = false
    @Published var isAlertRepeatSession: Bool = false

    private var didPlayCompletionHaptic: Bool = false
    private let completionNotificationId = "iiq_watch_drill_alert_done"

    static func defaultDrills() -> [WatchDrillItem] {
        return [
            WatchDrillItem(
                id: "watch-warmup",
                title: "Lane Work Warm-Up",
                category: "Warm-Up",
                durationSeconds: 300,
                kind: "drill",
                subtitle: "5 min movement"
            ),
            WatchDrillItem(
                id: "watch-hands",
                title: "Quick Hands Box",
                category: "Handball",
                durationSeconds: 480,
                kind: "drill",
                subtitle: "8 min skills"
            ),
            WatchDrillItem(
                id: "watch-lead",
                title: "45° Lead & Hit",
                category: "Kicking",
                durationSeconds: 600,
                kind: "drill",
                subtitle: "10 min kicking"
            ),
            WatchDrillItem(
                id: "watch-shuttle",
                title: "60s Shuttle / 30s Rest",
                category: "Running",
                durationSeconds: 60,
                kind: "shuttle",
                subtitle: "1 min shuttle cap"
            ),
            WatchDrillItem(
                id: "watch-alert-timer",
                title: "Alert Timer Drill",
                category: "Timer",
                durationSeconds: 180,
                kind: "timer",
                subtitle: "3 min station alert"
            )
        ]
    }

    override init() {
        super.init()
        requestNotificationPermissionIfNeeded()
        activateSession()
    }

    var selectedRotationDrills: [WatchDrillItem] {
        let selectedSet = Set(selectedRotationIds)
        return rotationDrills.filter { selectedSet.contains($0.id) }
    }

    var hasNextInRotation: Bool {
        return activeQueue.count > 1 && (currentQueueIndex + 1) < activeQueue.count
    }

    var nextDrillItem: WatchDrillItem? {
        guard hasNextInRotation else { return nil }
        return activeQueue[currentQueueIndex + 1]
    }

    var rotationBadgeText: String? {
        guard activeQueue.count > 1 else { return nil }
        return "Drill \(currentQueueIndex + 1) of \(activeQueue.count)"
    }

    func toggleDrillInRotation(_ drill: WatchDrillItem) {
        if let idx = selectedRotationIds.firstIndex(of: drill.id) {
            selectedRotationIds.remove(at: idx)
        } else {
            selectedRotationIds.append(drill.id)
        }
        WKInterfaceDevice.current().play(.click)
    }

    func selectAllRotationDrills() {
        selectedRotationIds = rotationDrills.map { $0.id }
        WKInterfaceDevice.current().play(.click)
    }

    func clearRotationDrills() {
        selectedRotationIds = []
        WKInterfaceDevice.current().play(.click)
    }

    func adjustAlertTimerSeconds(by delta: Double) {
        let updated = alertTimerSeconds + delta
        alertTimerSeconds = min(3600, max(15, updated))
        WKInterfaceDevice.current().play(.click)
    }

    func setAlertTimerPreset(_ seconds: Double) {
        alertTimerSeconds = min(3600, max(15, seconds))
        WKInterfaceDevice.current().play(.click)
    }

    func addAlertTimerToRotation() {
        let customId = "watch-alert-\(Int(Date().timeIntervalSince1970))"
        let mins = Int(alertTimerSeconds) / 60
        let secs = Int(alertTimerSeconds) % 60
        let durationLabel = secs == 0 ? "\(mins) min alert" : String(format: "%d:%02d alert", mins, secs)
        let item = WatchDrillItem(
            id: customId,
            title: alertTimerLabel,
            category: "Timer",
            durationSeconds: alertTimerSeconds,
            kind: "timer",
            subtitle: durationLabel
        )
        rotationDrills.append(item)
        if !selectedRotationIds.contains(customId) {
            selectedRotationIds.append(customId)
        }
        WKInterfaceDevice.current().play(.success)
    }

    func startAlertTimerDrill() {
        let safeSec = max(15.0, alertTimerSeconds)
        let item = WatchDrillItem(
            id: "watch-alert-timer",
            title: alertTimerLabel,
            category: "Timer",
            durationSeconds: safeSec,
            kind: "timer",
            subtitle: alertTimerRepeat ? "Repeat Alert Timer" : "Alert Timer"
        )
        self.activeQueue = [item]
        self.currentQueueIndex = 0
        self.isAlertRepeatSession = alertTimerRepeat
        launchWatchDrill(item, notifyPhone: true)
    }

    func startSelectedRotation() {
        let queue = selectedRotationDrills.isEmpty ? rotationDrills : selectedRotationDrills
        guard let first = queue.first else { return }
        self.activeQueue = queue
        self.currentQueueIndex = 0
        self.isAlertRepeatSession = false
        launchWatchDrill(first, notifyPhone: true)
    }

    func startSingleDrill(_ drill: WatchDrillItem) {
        let queue = selectedRotationDrills
        if let idx = queue.firstIndex(where: { $0.id == drill.id }) {
            self.activeQueue = queue
            self.currentQueueIndex = idx
        } else {
            self.activeQueue = [drill]
            self.currentQueueIndex = 0
        }
        self.isAlertRepeatSession = false
        launchWatchDrill(drill, notifyPhone: true)
    }

    func advanceToNextDrillInRotation() {
        guard hasNextInRotation else {
            endTimer()
            return
        }
        let nextIdx = currentQueueIndex + 1
        currentQueueIndex = nextIdx
        let nextItem = activeQueue[nextIdx]
        launchWatchDrill(nextItem, notifyPhone: true)
    }

    func repeatCurrentTimer() {
        let total = max(10.0, totalSeconds)
        self.pausedRemainingSeconds = total
        self.targetEndDate = Date().addingTimeInterval(total)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: total, title: self.title)
        WKInterfaceDevice.current().play(.start)
        sendCommand("play")
    }

    private func launchWatchDrill(_ drill: WatchDrillItem, notifyPhone: Bool) {
        let total = max(10.0, drill.durationSeconds)
        self.title = drill.title
        self.subtitle = drill.subtitle.isEmpty ? drill.category : drill.subtitle
        self.totalSeconds = total
        self.pausedRemainingSeconds = total
        self.targetEndDate = Date().addingTimeInterval(total)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: total, title: drill.title)
        WKInterfaceDevice.current().play(.start)

        if notifyPhone {
            sendCommand("selectDrill", extra: [
                "drillId": drill.id,
                "title": drill.title,
                "durationSeconds": total
            ])
        }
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
            cancelCompletionNotification()

            WKInterfaceDevice.current().play(.notification)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
                WKInterfaceDevice.current().play(.success)
            }

            if isAlertRepeatSession {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.2) { [weak self] in
                    guard let self = self, self.isActive, self.isAlertRepeatSession else { return }
                    self.repeatCurrentTimer()
                }
            } else if autoAdvanceRotation && hasNextInRotation {
                DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                    guard let self = self, self.isActive else { return }
                    self.advanceToNextDrillInRotation()
                }
            }
        }
    }

    func togglePauseResume() {
        guard isActive else { return }
        let now = Date()
        if isRunning {
            pausedRemainingSeconds = Double(remainingSeconds(at: now))
            targetEndDate = nil
            isRunning = false
            cancelCompletionNotification()
            WKInterfaceDevice.current().play(.stop)
            sendCommand("pause")
        } else {
            let startRem = pausedRemainingSeconds > 0 ? pausedRemainingSeconds : totalSeconds
            pausedRemainingSeconds = startRem
            targetEndDate = now.addingTimeInterval(startRem)
            isRunning = true
            didPlayCompletionHaptic = false
            didCompleteAlert = false
            scheduleCompletionNotification(in: startRem, title: title)
            WKInterfaceDevice.current().play(.start)
            sendCommand("play")
        }
    }

    func endTimer() {
        isActive = false
        isRunning = false
        isAlertRepeatSession = false
        targetEndDate = nil
        pausedRemainingSeconds = totalSeconds
        didPlayCompletionHaptic = false
        didCompleteAlert = false
        cancelCompletionNotification()
        WKInterfaceDevice.current().play(.failure)
        sendCommand("end")
    }

    func startStandalonePreset(title: String, minutes: Int) {
        let total = Double(max(60, minutes * 60))
        let item = WatchDrillItem(
            id: "watch-preset-\(minutes)",
            title: title,
            category: "Timer",
            durationSeconds: total,
            kind: "timer",
            subtitle: "Watch Standalone Timer"
        )
        self.activeQueue = [item]
        self.currentQueueIndex = 0
        self.isAlertRepeatSession = false
        launchWatchDrill(item, notifyPhone: false)
    }

    private func requestNotificationPermissionIfNeeded() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func scheduleCompletionNotification(in seconds: Double, title: String) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [completionNotificationId])

        guard seconds >= 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = "\(title) Complete"
        if let nextItem = nextDrillItem {
            content.body = "Time's up! Next drill: \(nextItem.title)"
        } else {
            content.body = "Timer block finished."
        }
        content.sound = .default

        let trigger = UNTimeIntervalNotificationTrigger(
            timeInterval: max(1, seconds),
            repeats: false
        )
        let req = UNNotificationRequest(
            identifier: completionNotificationId,
            content: content,
            trigger: trigger
        )
        center.add(req, withCompletionHandler: nil)
    }

    private func cancelCompletionNotification() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(
            withIdentifiers: [completionNotificationId]
        )
    }

    private func sendCommand(_ command: String, extra: [String: Any] = [:]) {
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        var payload: [String: Any] = ["command": command]
        for (k, v) in extra {
            payload[k] = v
        }
        if session.isReachable {
            session.sendMessage(payload, replyHandler: nil, errorHandler: { _ in
                session.transferUserInfo(payload)
            })
        } else if session.activationState == .activated {
            session.transferUserInfo(payload)
        }
    }

    private func applyPayload(_ payload: [String: Any]) {
        // Parse synced rotation catalog whenever provided (even when timer isn't active)
        if let incomingPlanName = payload["planName"] as? String, !incomingPlanName.isEmpty {
            self.planName = incomingPlanName
        }
        if let rawDrills = payload["drills"] as? [[String: Any]], !rawDrills.isEmpty {
            let parsed = rawDrills.compactMap { item -> WatchDrillItem? in
                guard let id = item["id"] as? String,
                      let drillTitle = item["title"] as? String else { return nil }
                let category = (item["category"] as? String) ?? "Drill"
                let kind = (item["kind"] as? String) ?? "drill"
                let subtitle = (item["subtitle"] as? String) ?? ""
                let duration = max(10.0, (item["durationSeconds"] as? NSNumber)?.doubleValue ?? (item["durationSeconds"] as? Double) ?? 600.0)
                return WatchDrillItem(
                    id: id,
                    title: drillTitle,
                    category: category,
                    durationSeconds: duration,
                    kind: kind,
                    subtitle: subtitle
                )
            }
            if !parsed.isEmpty {
                let oldIds = Set(self.rotationDrills.map { $0.id })
                self.rotationDrills = parsed
                let validParsedIds = Set(parsed.map { $0.id })
                let preserved = self.selectedRotationIds.filter { validParsedIds.contains($0) }
                // Add any newly synced drills to selection automatically on catalog refresh
                let newlyAdded = parsed.map { $0.id }.filter { !oldIds.contains($0) }
                self.selectedRotationIds = preserved.isEmpty
                    ? parsed.map { $0.id }
                    : preserved + newlyAdded
            }
        }

        guard let active = payload["active"] as? Bool else { return }
        let incomingTitle = (payload["title"] as? String) ?? "Drill Timer"
        let incomingSubtitle = (payload["subtitle"] as? String) ?? "InterchangeIQ Training"
        let incomingTotal = max(1.0, (payload["totalSeconds"] as? Double) ?? 600.0)
        let incomingRemaining = max(0.0, (payload["remainingSeconds"] as? Double) ?? incomingTotal)
        let incomingRunning = (payload["running"] as? Bool) ?? false

        if !active {
            self.isActive = false
            self.isRunning = false
            self.isAlertRepeatSession = false
            self.targetEndDate = nil
            self.didPlayCompletionHaptic = false
            self.cancelCompletionNotification()
            return
        }

        self.title = incomingTitle
        self.subtitle = incomingSubtitle
        self.totalSeconds = incomingTotal
        self.isActive = true
        self.isRunning = incomingRunning
        self.didCompleteAlert = false

        if let incomingDrillId = payload["drillId"] as? String, !incomingDrillId.isEmpty {
            let queue = self.selectedRotationDrills.isEmpty ? self.rotationDrills : self.selectedRotationDrills
            if let idx = queue.firstIndex(where: { $0.id == incomingDrillId }) {
                self.activeQueue = queue
                self.currentQueueIndex = idx
            }
        }

        if incomingRunning {
            if let targetEndMs = payload["targetEndMs"] as? Double, targetEndMs > 0 {
                self.targetEndDate = Date(timeIntervalSince1970: targetEndMs / 1000.0)
            } else {
                self.targetEndDate = Date().addingTimeInterval(incomingRemaining)
            }
            self.pausedRemainingSeconds = incomingRemaining
            self.didPlayCompletionHaptic = false
            self.scheduleCompletionNotification(in: incomingRemaining, title: incomingTitle)
        } else {
            self.targetEndDate = nil
            self.pausedRemainingSeconds = incomingRemaining
            self.cancelCompletionNotification()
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
