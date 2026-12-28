import Foundation
import WatchConnectivity
import WatchKit
import UserNotifications
import Combine
#if canImport(HealthKit)
import HealthKit
#endif

enum WatchTimerPhase: String {
    case work
    case rest
    case drill
    case alert
}

struct WatchDrillItem: Identifiable, Equatable {
    let id: String
    var title: String
    var category: String
    var durationSeconds: Double
    var workSeconds: Double
    var recoverySeconds: Double
    var rounds: Int
    var kind: String // "drill" | "timer" | "shuttle"
    var subtitle: String
    var number: Int?

    var isIntervalDrill: Bool {
        return recoverySeconds > 0 && rounds >= 1 && workSeconds > 0
    }

    var effectiveStartSeconds: Double {
        if isIntervalDrill {
            return max(5.0, workSeconds)
        }
        return max(5.0, durationSeconds)
    }
}

private struct WatchDrillTimingOverride: Codable {
    var workSeconds: Double?
    var recoverySeconds: Double?
    var rounds: Int?
    var durationSeconds: Double?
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

    // Interval Phase & Color-Coded Counter State
    @Published var activePhase: WatchTimerPhase = .drill
    @Published var currentRound: Int = 1
    @Published var totalRounds: Int = 1
    @Published var currentActiveDrill: WatchDrillItem? = nil

    // Drill Rotation State
    @Published var planName: String = "AFL Speed & Explosive"
    @Published var connectedPlanId: String = ""
    @Published var connectedPlayerId: String = ""
    @Published var connectedPlayerName: String = ""
    @Published var connectedPlayerNumber: String = ""
    @Published var rotationDrills: [WatchDrillItem] = []
    @Published var selectedRotationIds: [String] = []
    @Published var activeQueue: [WatchDrillItem] = []
    @Published var currentQueueIndex: Int = 0
    @Published var autoAdvanceRotation: Bool = false

    // Live Heart Rate Telemetry (Apple Watch HealthKit Workout Sensor)
    @Published var currentHeartRateBpm: Int = 0
    @Published var avgHeartRateBpm: Int = 0
    @Published var peakHeartRateBpm: Int = 0
    @Published var minHeartRateBpm: Int = 0
    @Published var heartRateSampleCount: Int = 0
    @Published var isHeartRateMonitoring: Bool = false
    @Published var heartRateStatusLabel: String = "Wrist HR Ready"

    // Simple Alert Timer Drill State
    @Published var alertTimerSeconds: Double = 300 // 5:00 default
    @Published var alertTimerLabel: String = "Alert Timer"
    @Published var alertTimerRepeat: Bool = false
    @Published var isAlertRepeatSession: Bool = false

    private var didPlayCompletionHaptic: Bool = false
    private let completionNotificationId = "iiq_watch_drill_alert_done"
    private let overridesStorageKey = "iiq_watch_drill_overrides_v1"
    private var timingOverrides: [String: WatchDrillTimingOverride] = [:]
    private var baseCatalogDrills: [WatchDrillItem] = WatchTimerModel.defaultDrills()
    private var recordedHeartRateSamples: [[String: Any]] = []
    private var lastHeartRateStreamSentAt: Date = .distantPast
    #if canImport(HealthKit)
    private let healthStore = HKHealthStore()
    private var workoutSession: HKWorkoutSession?
    private var workoutBuilder: HKLiveWorkoutBuilder?
    #endif

    static func defaultDrills() -> [WatchDrillItem] {
        return [
            WatchDrillItem(
                id: "afl-speed-falling-start",
                title: "1. Falling Start 20m",
                category: "Acceleration",
                durationSeconds: 10,
                workSeconds: 10,
                recoverySeconds: 50,
                rounds: 6,
                kind: "shuttle",
                subtitle: "10s Work / 50s Rest · 6x",
                number: 1
            ),
            WatchDrillItem(
                id: "afl-speed-flying-20",
                title: "2. Flying 20m Sprint",
                category: "Top Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 75,
                rounds: 5,
                kind: "shuttle",
                subtitle: "15s Work / 75s Rest · 5x",
                number: 2
            ),
            WatchDrillItem(
                id: "afl-speed-curved-wing-arc",
                title: "3. Curved Wing Arc",
                category: "Top Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 45,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 45s Rest · 6x",
                number: 3
            ),
            WatchDrillItem(
                id: "afl-speed-partner-chase",
                title: "4. Partner Chase",
                category: "Reactive Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 60,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 60s Rest · 6x",
                number: 4
            ),
            WatchDrillItem(
                id: "afl-speed-180-pivot",
                title: "5. 180° Pivot Shuttle",
                category: "Change of Direction",
                durationSeconds: 20,
                workSeconds: 20,
                recoverySeconds: 40,
                rounds: 8,
                kind: "shuttle",
                subtitle: "20s Work / 40s Rest · 8x",
                number: 5
            ),
            WatchDrillItem(
                id: "afl-speed-t-drill-box",
                title: "6. T-Drill Explosive Cuts",
                category: "Change of Direction",
                durationSeconds: 25,
                workSeconds: 25,
                recoverySeconds: 45,
                rounds: 6,
                kind: "shuttle",
                subtitle: "25s Work / 45s Rest · 6x",
                number: 6
            ),
            WatchDrillItem(
                id: "afl-speed-reactive-gate",
                title: "7. Reactive Gate Break",
                category: "Reactive Speed",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 45,
                rounds: 8,
                kind: "shuttle",
                subtitle: "15s Work / 45s Rest · 8x",
                number: 7
            ),
            WatchDrillItem(
                id: "afl-speed-plyo-bound-sprint",
                title: "8. Bound-to-Sprint",
                category: "Elastic Power",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 60,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 60s Rest · 6x",
                number: 8
            ),
            WatchDrillItem(
                id: "afl-speed-sled-release",
                title: "9. Resisted-to-Free Burst",
                category: "Acceleration",
                durationSeconds: 15,
                workSeconds: 15,
                recoverySeconds: 60,
                rounds: 6,
                kind: "shuttle",
                subtitle: "15s Work / 60s Rest · 6x",
                number: 9
            ),
            WatchDrillItem(
                id: "afl-speed-stoppage-repeat",
                title: "10. Stoppage Repeat Burst",
                category: "Repeat Speed",
                durationSeconds: 30,
                workSeconds: 30,
                recoverySeconds: 30,
                rounds: 8,
                kind: "shuttle",
                subtitle: "30s Work / 30s Rest · 8x",
                number: 10
            ),
            WatchDrillItem(
                id: "watch-shuttle",
                title: "60s Shuttle / 30s Rest",
                category: "Running",
                durationSeconds: 60,
                workSeconds: 60,
                recoverySeconds: 30,
                rounds: 8,
                kind: "shuttle",
                subtitle: "60s Work / 30s Rest · 8x",
                number: nil
            ),
            WatchDrillItem(
                id: "watch-alert-timer",
                title: "Alert Timer Drill",
                category: "Timer",
                durationSeconds: 180,
                workSeconds: 0,
                recoverySeconds: 0,
                rounds: 1,
                kind: "timer",
                subtitle: "3 min station alert",
                number: nil
            )
        ]
    }

    override init() {
        super.init()
        loadOverrides()
        rebuildCatalogWithOverrides(resetSelection: true)
        requestNotificationPermissionIfNeeded()
        activateSession()
    }

    private func loadOverrides() {
        guard let data = UserDefaults.standard.data(forKey: overridesStorageKey),
              let decoded = try? JSONDecoder().decode([String: WatchDrillTimingOverride].self, from: data) else {
            timingOverrides = [:]
            return
        }
        timingOverrides = decoded
    }

    private func saveOverrides() {
        if let encoded = try? JSONEncoder().encode(timingOverrides) {
            UserDefaults.standard.set(encoded, forKey: overridesStorageKey)
        }
    }

    private func applyOverride(to drill: WatchDrillItem) -> WatchDrillItem {
        guard let ov = timingOverrides[drill.id] else { return drill }
        var updated = drill
        if let w = ov.workSeconds { updated.workSeconds = max(5.0, w) }
        if let r = ov.recoverySeconds { updated.recoverySeconds = max(0.0, r) }
        if let rds = ov.rounds { updated.rounds = max(1, min(30, rds)) }
        if let d = ov.durationSeconds { updated.durationSeconds = max(5.0, d) }
        if updated.isIntervalDrill {
            updated.subtitle = "\(Int(updated.workSeconds))s Work / \(Int(updated.recoverySeconds))s Rest · \(updated.rounds)x"
        }
        return updated
    }

    private func rebuildCatalogWithOverrides(resetSelection: Bool) {
        let merged = baseCatalogDrills.map { applyOverride(to: $0) }
        let oldIds = Set(self.rotationDrills.map { $0.id })
        self.rotationDrills = merged
        if resetSelection || self.selectedRotationIds.isEmpty {
            self.selectedRotationIds = merged.map { $0.id }
        } else {
            let validIds = Set(merged.map { $0.id })
            let preserved = self.selectedRotationIds.filter { validIds.contains($0) }
            let newlyAdded = merged.map { $0.id }.filter { !oldIds.contains($0) }
            self.selectedRotationIds = preserved.isEmpty ? merged.map { $0.id } : preserved + newlyAdded
        }
    }

    func drill(for id: String) -> WatchDrillItem? {
        return rotationDrills.first(where: { $0.id == id })
    }

    func hasCustomTimingOverride(for drillId: String) -> Bool {
        return timingOverrides[drillId] != nil
    }

    func adjustDrillWorkOrDuration(drillId: String, by deltaSeconds: Double) {
        guard let current = drill(for: drillId) else { return }
        var ov = timingOverrides[drillId] ?? WatchDrillTimingOverride()
        if current.isIntervalDrill || current.workSeconds > 0 {
            let nextWork = min(600.0, max(5.0, current.workSeconds + deltaSeconds))
            ov.workSeconds = nextWork
            ov.durationSeconds = nextWork
        } else {
            let nextDur = min(3600.0, max(10.0, current.durationSeconds + deltaSeconds))
            ov.durationSeconds = nextDur
        }
        timingOverrides[drillId] = ov
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    func adjustDrillRestSeconds(drillId: String, by deltaSeconds: Double) {
        guard let current = drill(for: drillId) else { return }
        var ov = timingOverrides[drillId] ?? WatchDrillTimingOverride()
        if current.workSeconds <= 0 {
            ov.workSeconds = max(10.0, min(600.0, current.durationSeconds))
            ov.rounds = max(1, current.rounds)
        }
        let nextRest = min(600.0, max(0.0, current.recoverySeconds + deltaSeconds))
        ov.recoverySeconds = nextRest
        timingOverrides[drillId] = ov
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    func adjustDrillRounds(drillId: String, by delta: Int) {
        guard let current = drill(for: drillId) else { return }
        var ov = timingOverrides[drillId] ?? WatchDrillTimingOverride()
        ov.rounds = min(30, max(1, current.rounds + delta))
        timingOverrides[drillId] = ov
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
    }

    func resetDrillTiming(drillId: String) {
        timingOverrides.removeValue(forKey: drillId)
        saveOverrides()
        rebuildCatalogWithOverrides(resetSelection: false)
        WKInterfaceDevice.current().play(.click)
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
        if let active = currentActiveDrill, active.isIntervalDrill {
            let phaseTag = activePhase == .rest ? "REST" : "WORK"
            if activeQueue.count > 1 {
                return "\(phaseTag) · R\(currentRound)/\(totalRounds) · D\(currentQueueIndex + 1)/\(activeQueue.count)"
            }
            return "\(phaseTag) · ROUND \(currentRound)/\(totalRounds)"
        }
        if activePhase == .alert {
            return isAlertRepeatSession ? "ALERT LOOP" : "ALERT TIMER"
        }
        if activeQueue.count > 1 {
            return "DRILL \(currentQueueIndex + 1) OF \(activeQueue.count)"
        }
        return nil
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
            workSeconds: 0,
            recoverySeconds: 0,
            rounds: 1,
            kind: "timer",
            subtitle: durationLabel,
            number: nil
        )
        baseCatalogDrills.append(item)
        rebuildCatalogWithOverrides(resetSelection: false)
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
            workSeconds: 0,
            recoverySeconds: 0,
            rounds: 1,
            kind: "timer",
            subtitle: alertTimerRepeat ? "Repeat Alert Timer" : "Alert Timer",
            number: nil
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
        let fresh = self.drill(for: drill.id) ?? drill
        let queue = selectedRotationDrills
        if let idx = queue.firstIndex(where: { $0.id == fresh.id }) {
            self.activeQueue = queue
            self.currentQueueIndex = idx
        } else {
            self.activeQueue = [fresh]
            self.currentQueueIndex = 0
        }
        self.isAlertRepeatSession = false
        launchWatchDrill(fresh, notifyPhone: true)
    }

    func advanceToNextDrillInRotation() {
        guard hasNextInRotation else {
            endTimer()
            return
        }
        let nextIdx = currentQueueIndex + 1
        currentQueueIndex = nextIdx
        let nextItem = self.drill(for: activeQueue[nextIdx].id) ?? activeQueue[nextIdx]
        launchWatchDrill(nextItem, notifyPhone: true)
    }

    func skipIntervalPhase() {
        guard let active = currentActiveDrill, active.isIntervalDrill else {
            advanceToNextDrillInRotation()
            return
        }
        if activePhase == .work {
            startIntervalRestPhase(for: active, round: currentRound)
        } else if currentRound < totalRounds {
            let nextRound = currentRound + 1
            startIntervalWorkPhase(for: active, round: nextRound)
        } else {
            completeIntervalDrill(for: active)
        }
    }

    func adjustActiveRemaining(by deltaSeconds: Double) {
        guard isActive else { return }
        let now = Date()
        let currentRem = Double(remainingSeconds(at: now))
        let nextRem = min(3600.0, max(5.0, currentRem + deltaSeconds))
        self.pausedRemainingSeconds = nextRem
        if nextRem > totalSeconds {
            self.totalSeconds = nextRem
        }
        if isRunning {
            self.targetEndDate = now.addingTimeInterval(nextRem)
            scheduleCompletionNotification(in: nextRem, title: self.title)
        }
        WKInterfaceDevice.current().play(.click)
    }

    func repeatCurrentTimer() {
        if let active = currentActiveDrill {
            launchWatchDrill(active, notifyPhone: true)
            return
        }
        let total = max(5.0, totalSeconds)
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
        let resolved = self.drill(for: drill.id) ?? drill
        self.currentActiveDrill = resolved

        if resolved.isIntervalDrill {
            self.totalRounds = max(1, resolved.rounds)
            startIntervalWorkPhase(for: resolved, round: 1)
        } else {
            let total = resolved.effectiveStartSeconds
            self.activePhase = resolved.kind == "timer" ? .alert : .drill
            self.currentRound = 1
            self.totalRounds = 1
            self.title = resolved.title
            self.subtitle = resolved.subtitle.isEmpty ? resolved.category : resolved.subtitle
            self.totalSeconds = total
            self.pausedRemainingSeconds = total
            self.targetEndDate = Date().addingTimeInterval(total)
            self.isActive = true
            self.isRunning = true
            self.didPlayCompletionHaptic = false
            self.didCompleteAlert = false
            scheduleCompletionNotification(in: total, title: resolved.title)
            WKInterfaceDevice.current().play(.start)
        }

        startHeartRateWorkoutIfNeeded(resetStats: false)

        if notifyPhone {
            sendCommand("selectDrill", extra: [
                "drillId": resolved.id,
                "title": resolved.title,
                "durationSeconds": resolved.effectiveStartSeconds
            ])
        }
    }

    private func startIntervalWorkPhase(for drill: WatchDrillItem, round: Int) {
        let workSec = max(5.0, drill.workSeconds)
        self.activePhase = .work
        self.currentRound = round
        self.totalRounds = max(1, drill.rounds)
        self.title = drill.title
        self.subtitle = "Work · Round \(round)/\(self.totalRounds)"
        self.totalSeconds = workSec
        self.pausedRemainingSeconds = workSec
        self.targetEndDate = Date().addingTimeInterval(workSec)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: workSec, title: "\(drill.title) Work R\(round)")
        WKInterfaceDevice.current().play(.start)
    }

    private func startIntervalRestPhase(for drill: WatchDrillItem, round: Int) {
        let restSec = max(5.0, drill.recoverySeconds)
        self.activePhase = .rest
        self.currentRound = round
        self.totalRounds = max(1, drill.rounds)
        self.title = drill.title
        self.subtitle = "Rest Recovery · Round \(round)/\(self.totalRounds)"
        self.totalSeconds = restSec
        self.pausedRemainingSeconds = restSec
        self.targetEndDate = Date().addingTimeInterval(restSec)
        self.isActive = true
        self.isRunning = true
        self.didPlayCompletionHaptic = false
        self.didCompleteAlert = false
        scheduleCompletionNotification(in: restSec, title: "\(drill.title) Rest Done")
        WKInterfaceDevice.current().play(.notification)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) {
            WKInterfaceDevice.current().play(.success)
        }
    }

    private func completeIntervalDrill(for drill: WatchDrillItem) {
        isRunning = false
        pausedRemainingSeconds = 0
        targetEndDate = nil
        didCompleteAlert = true
        cancelCompletionNotification()

        WKInterfaceDevice.current().play(.notification)
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.45) {
            WKInterfaceDevice.current().play(.success)
        }

        if autoAdvanceRotation && hasNextInRotation {
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in
                guard let self = self, self.isActive else { return }
                self.advanceToNextDrillInRotation()
            }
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

            // Interval Drills: automatically step Work -> Rest -> Next Round!
            if let active = currentActiveDrill, active.isIntervalDrill {
                if activePhase == .work {
                    startIntervalRestPhase(for: active, round: currentRound)
                    return
                } else if activePhase == .rest {
                    if currentRound < totalRounds {
                        startIntervalWorkPhase(for: active, round: currentRound + 1)
                    } else {
                        completeIntervalDrill(for: active)
                    }
                    return
                }
            }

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
        stopHeartRateWorkoutAndSendSummary()
        isActive = false
        isRunning = false
        isAlertRepeatSession = false
        currentActiveDrill = nil
        activePhase = .drill
        currentRound = 1
        totalRounds = 1
        targetEndDate = nil
        pausedRemainingSeconds = totalSeconds
        didPlayCompletionHaptic = false
        didCompleteAlert = false
        cancelCompletionNotification()
        WKInterfaceDevice.current().play(.failure)
        sendCommand("end")
    }

    private func requestNotificationPermissionIfNeeded() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func scheduleCompletionNotification(in seconds: Double, title: String) {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [completionNotificationId])

        guard seconds >= 1 else { return }
        let content = UNMutableNotificationContent()
        content.title = "\(title)"
        if activePhase == .work {
            content.body = "Work block done! Switch to recovery."
        } else if activePhase == .rest {
            content.body = currentRound < totalRounds ? "Rest done! Next round GO!" : "All rounds complete!"
        } else if let nextItem = nextDrillItem {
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
        if let incomingPlanName = payload["planName"] as? String, !incomingPlanName.isEmpty {
            self.planName = incomingPlanName
        }
        if let incomingPlanId = payload["planId"] as? String {
            self.connectedPlanId = incomingPlanId
        }
        if let incomingPlayerId = payload["playerId"] as? String {
            self.connectedPlayerId = incomingPlayerId
        }
        if let incomingPlayerName = payload["playerName"] as? String {
            self.connectedPlayerName = incomingPlayerName
        }
        if let incomingPlayerNumber = payload["playerNumber"] as? String {
            self.connectedPlayerNumber = incomingPlayerNumber
        }
        if let rawDrills = payload["drills"] as? [[String: Any]], !rawDrills.isEmpty {
            let parsed = rawDrills.compactMap { item -> WatchDrillItem? in
                guard let id = item["id"] as? String,
                      let drillTitle = item["title"] as? String else { return nil }
                let category = (item["category"] as? String) ?? "Drill"
                let kind = (item["kind"] as? String) ?? "drill"
                let subtitle = (item["subtitle"] as? String) ?? ""
                let duration = max(5.0, (item["durationSeconds"] as? NSNumber)?.doubleValue ?? (item["durationSeconds"] as? Double) ?? 600.0)
                let workSec = max(0.0, (item["workSeconds"] as? NSNumber)?.doubleValue ?? 0.0)
                let recSec = max(0.0, (item["recoverySeconds"] as? NSNumber)?.doubleValue ?? 0.0)
                let roundsVal = max(1, (item["rounds"] as? NSNumber)?.intValue ?? 1)
                let numVal = (item["number"] as? NSNumber)?.intValue
                return WatchDrillItem(
                    id: id,
                    title: drillTitle,
                    category: category,
                    durationSeconds: duration,
                    workSeconds: workSec,
                    recoverySeconds: recSec,
                    rounds: roundsVal,
                    kind: kind,
                    subtitle: subtitle,
                    number: numVal
                )
            }
            if !parsed.isEmpty {
                self.baseCatalogDrills = parsed
                rebuildCatalogWithOverrides(resetSelection: false)
            }
        }

        guard let active = payload["active"] as? Bool else { return }
        let incomingTitle = (payload["title"] as? String) ?? "Drill Timer"
        let incomingSubtitle = (payload["subtitle"] as? String) ?? "InterchangeIQ Training"
        let incomingTotal = max(1.0, (payload["totalSeconds"] as? NSNumber)?.doubleValue ?? 600.0)
        let incomingRemaining = max(0.0, (payload["remainingSeconds"] as? NSNumber)?.doubleValue ?? incomingTotal)
        let incomingRunning = (payload["running"] as? Bool) ?? false

        if !active {
            self.stopHeartRateWorkoutAndSendSummary()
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

        if incomingRunning {
            self.startHeartRateWorkoutIfNeeded(resetStats: false)
        }

        if incomingSubtitle.lowercased().contains("rest") || incomingSubtitle.lowercased().contains("recovery") {
            self.activePhase = .rest
        } else if incomingSubtitle.lowercased().contains("work") || incomingSubtitle.lowercased().contains("shuttle") {
            self.activePhase = .work
        } else if incomingSubtitle.lowercased().contains("alert") {
            self.activePhase = .alert
        } else {
            self.activePhase = .drill
        }

        if let incomingDrillId = payload["drillId"] as? String, !incomingDrillId.isEmpty {
            let queue = self.selectedRotationDrills.isEmpty ? self.rotationDrills : self.selectedRotationDrills
            if let idx = queue.firstIndex(where: { $0.id == incomingDrillId }) {
                self.activeQueue = queue
                self.currentQueueIndex = idx
                self.currentActiveDrill = queue[idx]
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

    // MARK: - Live Wrist Heart Rate Monitoring (HealthKit Workout Session)

    var connectedAthleteDisplayLabel: String {
        if connectedPlayerName.isEmpty {
            return ""
        }
        if connectedPlayerNumber.isEmpty {
            return connectedPlayerName
        }
        return "#\(connectedPlayerNumber) \(connectedPlayerName)"
    }

    func startHeartRateWorkoutIfNeeded(resetStats: Bool = false) {
        if resetStats {
            currentHeartRateBpm = 0
            avgHeartRateBpm = 0
            peakHeartRateBpm = 0
            minHeartRateBpm = 0
            heartRateSampleCount = 0
            recordedHeartRateSamples = []
        }

        #if canImport(HealthKit)
        guard HKHealthStore.isHealthDataAvailable() else {
            heartRateStatusLabel = "HR Sensor Unavailable"
            return
        }
        if workoutSession != nil {
            isHeartRateMonitoring = true
            return
        }

        var shareSet = Set<HKSampleType>()
        shareSet.insert(HKObjectType.workoutType())
        var readSet = Set<HKObjectType>()
        readSet.insert(HKObjectType.workoutType())
        if let hrType = HKObjectType.quantityType(forIdentifier: .heartRate) {
            readSet.insert(hrType)
        }

        heartRateStatusLabel = "Starting Wrist HR..."
        healthStore.requestAuthorization(toShare: shareSet, read: readSet) { [weak self] granted, _ in
            DispatchQueue.main.async {
                guard let self = self else { return }
                guard granted else {
                    self.heartRateStatusLabel = "Allow Health HR Access"
                    return
                }
                self.beginHKWorkoutSession()
            }
        }
        #else
        heartRateStatusLabel = "HealthKit Unavailable"
        #endif
    }

    func stopHeartRateWorkoutAndSendSummary() {
        #if canImport(HealthKit)
        if let session = workoutSession, let builder = workoutBuilder {
            let endDate = Date()
            session.end()
            builder.endCollection(withEnd: endDate) { [weak self] _, _ in
                builder.finishWorkout { _, _ in
                    DispatchQueue.main.async {
                        self?.sendHeartRateSessionSummaryToPhone()
                    }
                }
            }
            workoutSession = nil
            workoutBuilder = nil
        } else {
            sendHeartRateSessionSummaryToPhone()
        }
        #else
        sendHeartRateSessionSummaryToPhone()
        #endif
        isHeartRateMonitoring = false
        heartRateStatusLabel = "Wrist HR Ready"
    }

    private func recordAndStreamHeartRateBpm(_ bpmValue: Int) {
        guard bpmValue >= 35 && bpmValue <= 240 else { return }
        let now = Date()
        let tsMs = now.timeIntervalSince1970 * 1000.0
        let sample: [String: Any] = [
            "bpm": bpmValue,
            "timestampMs": tsMs,
            "drillId": currentActiveDrill?.id ?? "",
            "drillTitle": title,
            "phase": activePhase.rawValue,
            "round": currentRound
        ]

        recordedHeartRateSamples.append(sample)
        if recordedHeartRateSamples.count > 240 {
            recordedHeartRateSamples.removeFirst(recordedHeartRateSamples.count - 240)
        }

        let bpms = recordedHeartRateSamples.compactMap { $0["bpm"] as? Int }
        let count = bpms.count
        let sum = bpms.reduce(0, +)
        currentHeartRateBpm = bpmValue
        heartRateSampleCount = count
        avgHeartRateBpm = count > 0 ? Int((Double(sum) / Double(count)).rounded()) : bpmValue
        peakHeartRateBpm = max(peakHeartRateBpm, bpmValue)
        minHeartRateBpm = minHeartRateBpm == 0 ? bpmValue : min(minHeartRateBpm, bpmValue)
        heartRateStatusLabel = "Live Wrist BPM"

        guard now.timeIntervalSince(lastHeartRateStreamSentAt) >= 2.0 else { return }
        lastHeartRateStreamSentAt = now

        guard WCSession.isSupported() else { return }
        let wc = WCSession.default
        let payload: [String: Any] = [
            "command": "heartRateSample",
            "bpm": bpmValue,
            "avgBpm": avgHeartRateBpm,
            "maxBpm": peakHeartRateBpm,
            "minBpm": minHeartRateBpm,
            "sampleCount": heartRateSampleCount,
            "drillId": currentActiveDrill?.id ?? "",
            "drillTitle": title,
            "phase": activePhase.rawValue,
            "round": currentRound,
            "playerId": connectedPlayerId,
            "playerName": connectedPlayerName,
            "planId": connectedPlanId,
            "planName": planName,
            "timestampMs": tsMs
        ]
        if wc.isReachable {
            wc.sendMessage(payload, replyHandler: nil, errorHandler: nil)
        }
    }

    private func sendHeartRateSessionSummaryToPhone() {
        guard !recordedHeartRateSamples.isEmpty, WCSession.isSupported() else { return }
        let summarySamples = Array(recordedHeartRateSamples.suffix(120))
        let payload: [String: Any] = [
            "command": "heartRateSessionSummary",
            "bpm": currentHeartRateBpm,
            "avgBpm": avgHeartRateBpm,
            "maxBpm": peakHeartRateBpm,
            "minBpm": minHeartRateBpm,
            "sampleCount": heartRateSampleCount,
            "drillId": currentActiveDrill?.id ?? "",
            "drillTitle": title,
            "playerId": connectedPlayerId,
            "playerName": connectedPlayerName,
            "planId": connectedPlanId,
            "planName": planName,
            "timestampMs": Date().timeIntervalSince1970 * 1000.0,
            "samples": summarySamples
        ]
        let wc = WCSession.default
        if wc.isReachable {
            wc.sendMessage(payload, replyHandler: nil, errorHandler: { _ in
                wc.transferUserInfo(payload)
            })
        } else if wc.activationState == .activated {
            wc.transferUserInfo(payload)
        }
        recordedHeartRateSamples.removeAll()
    }

    #if canImport(HealthKit)
    private func beginHKWorkoutSession() {
        let config = HKWorkoutConfiguration()
        config.activityType = .highIntensityIntervalTraining
        config.locationType = .outdoor

        do {
            let session = try HKWorkoutSession(healthStore: healthStore, configuration: config)
            let builder = session.associatedWorkoutBuilder()
            builder.dataSource = HKLiveWorkoutDataSource(healthStore: healthStore, workoutConfiguration: config)
            session.delegate = self
            builder.delegate = self

            let startDate = Date()
            session.startActivity(with: startDate)
            builder.beginCollection(withStart: startDate) { [weak self] ok, _ in
                DispatchQueue.main.async {
                    guard let self = self else { return }
                    self.isHeartRateMonitoring = ok
                    self.heartRateStatusLabel = ok ? "Live Wrist HR Active" : "HR Collection Paused"
                }
            }
            self.workoutSession = session
            self.workoutBuilder = builder
        } catch {
            self.heartRateStatusLabel = "HR Sensor Standby"
        }
    }
    #endif
}

#if canImport(HealthKit)
extension WatchTimerModel: HKWorkoutSessionDelegate, HKLiveWorkoutBuilderDelegate {
    func workoutSession(
        _ workoutSession: HKWorkoutSession,
        didChangeTo toState: HKWorkoutSessionState,
        from fromState: HKWorkoutSessionState,
        date: Date
    ) {
        DispatchQueue.main.async { [weak self] in
            self?.isHeartRateMonitoring = (toState == .running || toState == .paused)
        }
    }

    func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error) {
        DispatchQueue.main.async { [weak self] in
            self?.isHeartRateMonitoring = false
            self?.heartRateStatusLabel = "HR Standby"
        }
    }

    func workoutBuilder(_ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>) {
        guard let hrType = HKObjectType.quantityType(forIdentifier: .heartRate),
              collectedTypes.contains(hrType),
              let stats = workoutBuilder.statistics(for: hrType),
              let qty = stats.mostRecentQuantity() else {
            return
        }
        let unit = HKUnit.count().unitDivided(by: .minute())
        let bpm = Int(qty.doubleValue(for: unit).rounded())
        DispatchQueue.main.async { [weak self] in
            self?.recordAndStreamHeartRateBpm(bpm)
        }
    }

    func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
}
#endif
