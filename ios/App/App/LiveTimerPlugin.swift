import Foundation
import Capacitor
import AVFoundation
import MediaPlayer
import UIKit
import UserNotifications
#if canImport(WatchConnectivity)
import WatchConnectivity
#endif

@objc(LiveTimerPlugin)
public class LiveTimerPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "LiveTimerPlugin"
    public let jsName = "LiveTimer"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "startTimer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "updateTimer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stopTimer", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "syncWatchCatalog", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getPendingWatchHeartRates", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "acknowledgePendingWatchHeartRates", returnType: CAPPluginReturnPromise)
    ]

    private let completionNotificationId = "iiq_live_drill_timer_done"
    private let pendingWatchHeartRatesStorageKey = "iiq_iphone_pending_watch_hr_v1"
    private var audioPlayer: AVAudioPlayer?
    private var remoteCommandsConfigured = false
    private var interruptionObserver: NSObjectProtocol?
    private var isTimerSessionActive = false
    private var lastTitle: String = "Drill Timer"
    private var lastSubtitle: String = "InterchangeIQ Training"
    private var lastTotalSeconds: Double = 600
    private var lastRemainingSeconds: Double = 600
    private var lastTargetEndMs: Double = 0
    private var lastRunning: Bool = false
    private var lastDrillId: String = ""
    private var lastRotationIndex: Int = 0
    private var lastRotationCount: Int = 0
    private var watchPlanName: String = "Session Rotation"
    private var watchPlanId: String = ""
    private var watchPlayerId: String = ""
    private var watchPlayerName: String = ""
    private var watchPlayerNumber: String = ""
    private var watchDrillCatalog: [[String: Any]] = []
    private var cachedArtwork: MPMediaItemArtwork?

    override public func load() {
        super.load()
        activateWatchConnectivityIfSupported()
    }

    private var appDisplayName: String {
        if let displayName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String,
           !displayName.isEmpty {
            return displayName
        }
        return (Bundle.main.bundleIdentifier?.lowercased().contains("training") == true)
            ? "InterchangeIQ-Training"
            : "InterchangeIQ-Gameday"
    }

    private func isTrainingApp() -> Bool {
        return Bundle.main.bundleIdentifier?.lowercased().contains("training") == true
    }

    private func activateWatchConnectivityIfSupported() {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.delegate == nil {
            session.delegate = self
        }
        if session.activationState != .activated {
            session.activate()
        }
        #endif
    }

    private func currentWatchPayload() -> [String: Any] {
        return [
            "active": isTimerSessionActive,
            "running": lastRunning,
            "title": lastTitle,
            "subtitle": lastSubtitle,
            "totalSeconds": max(1.0, lastTotalSeconds),
            "remainingSeconds": max(0.0, lastRemainingSeconds),
            "targetEndMs": lastRunning ? lastTargetEndMs : 0.0,
            "drillId": lastDrillId,
            "rotationIndex": lastRotationIndex,
            "rotationCount": lastRotationCount,
            "planName": watchPlanName,
            "planId": watchPlanId,
            "playerId": watchPlayerId,
            "playerName": watchPlayerName,
            "playerNumber": watchPlayerNumber,
            "drills": watchDrillCatalog,
            "updatedAt": Date().timeIntervalSince1970 * 1000.0
        ]
    }

    private func syncStateToAppleWatch() {
        #if canImport(WatchConnectivity)
        guard WCSession.isSupported() else { return }
        let session = WCSession.default
        if session.delegate == nil {
            session.delegate = self
        }
        if session.activationState != .activated {
            session.activate()
        }
        guard session.isPaired else { return }

        let payload = currentWatchPayload()
        try? session.updateApplicationContext(payload)
        if session.isReachable {
            session.sendMessage(payload, replyHandler: nil, errorHandler: nil)
        }
        #endif
    }

    private func generateSilentWavData() -> Data {
        let sampleRate: UInt32 = 8000
        let numChannels: UInt16 = 1
        let bitsPerSample: UInt16 = 16
        let durationSeconds: UInt32 = 1
        let dataSize: UInt32 = sampleRate * UInt32(numChannels) * UInt32(bitsPerSample / 8) * durationSeconds
        let chunkSize: UInt32 = 36 + dataSize
        let byteRate: UInt32 = sampleRate * UInt32(numChannels) * UInt32(bitsPerSample / 8)
        let blockAlign: UInt16 = numChannels * (bitsPerSample / 8)

        var data = Data()
        data.append(contentsOf: "RIFF".utf8)
        var leChunkSize = chunkSize.littleEndian
        data.append(Data(bytes: &leChunkSize, count: 4))
        data.append(contentsOf: "WAVE".utf8)
        data.append(contentsOf: "fmt ".utf8)
        var subchunk1: UInt32 = UInt32(16).littleEndian
        data.append(Data(bytes: &subchunk1, count: 4))
        var pcmFormat: UInt16 = UInt16(1).littleEndian
        data.append(Data(bytes: &pcmFormat, count: 2))
        var channels = numChannels.littleEndian
        data.append(Data(bytes: &channels, count: 2))
        var rate = sampleRate.littleEndian
        data.append(Data(bytes: &rate, count: 4))
        var bRate = byteRate.littleEndian
        data.append(Data(bytes: &bRate, count: 4))
        var align = blockAlign.littleEndian
        data.append(Data(bytes: &align, count: 2))
        var bits = bitsPerSample.littleEndian
        data.append(Data(bytes: &bits, count: 2))
        data.append(contentsOf: "data".utf8)
        var leDataSize = dataSize.littleEndian
        data.append(Data(bytes: &leDataSize, count: 4))
        data.append(Data(repeating: 0, count: Int(dataSize)))
        return data
    }

    private func buildArtwork() -> MPMediaItemArtwork {
        if let cached = cachedArtwork {
            return cached
        }
        let size = CGSize(width: 256, height: 256)
        let renderer = UIGraphicsImageRenderer(size: size)
        let training = isTrainingApp()
        let image = renderer.image { ctx in
            let rect = CGRect(origin: .zero, size: size)
            let bgColor = UIColor(red: 15/255, green: 23/255, blue: 42/255, alpha: 1.0)
            bgColor.setFill()
            ctx.fill(rect)

            let accentColor = training
                ? UIColor(red: 16/255, green: 185/255, blue: 129/255, alpha: 1.0)
                : UIColor(red: 59/255, green: 130/255, blue: 246/255, alpha: 1.0)

            let ringRect = rect.insetBy(dx: 40, dy: 40)
            let ringPath = UIBezierPath(ovalIn: ringRect)
            accentColor.setStroke()
            ringPath.lineWidth = 14
            ringPath.stroke()

            let handPath = UIBezierPath()
            let center = CGPoint(x: size.width / 2, y: size.height / 2)
            handPath.move(to: center)
            handPath.addLine(to: CGPoint(x: center.x, y: center.y - 52))
            handPath.move(to: center)
            handPath.addLine(to: CGPoint(x: center.x + 36, y: center.y + 18))
            UIColor.white.setStroke()
            handPath.lineWidth = 10
            handPath.lineCapStyle = .round
            handPath.stroke()
        }
        let artwork = MPMediaItemArtwork(boundsSize: size) { _ in image }
        cachedArtwork = artwork
        return artwork
    }

    private func ensureAudioSessionAndPlayer() {
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback, mode: .default, options: [])
            try session.setActive(true)
        } catch {
            // Best effort
        }

        if audioPlayer == nil {
            let wavData = generateSilentWavData()
            if let player = try? AVAudioPlayer(data: wavData, fileTypeHint: AVFileType.wav.rawValue) {
                player.numberOfLoops = -1
                player.volume = 0.0
                player.prepareToPlay()
                audioPlayer = player
            }
        }

        if audioPlayer?.isPlaying != true {
            audioPlayer?.play()
        }

        if interruptionObserver == nil {
            interruptionObserver = NotificationCenter.default.addObserver(
                forName: AVAudioSession.interruptionNotification,
                object: AVAudioSession.sharedInstance(),
                queue: .main
            ) { [weak self] notification in
                guard let self = self, self.isTimerSessionActive else { return }
                guard let userInfo = notification.userInfo,
                      let typeValue = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
                      let type = AVAudioSession.InterruptionType(rawValue: typeValue) else {
                    return
                }
                if type == .ended {
                    self.ensureAudioSessionAndPlayer()
                    self.applyNowPlayingInfo()
                }
            }
        }
    }

    private func handleIncomingRemoteCommand(_ command: String, extra: [String: Any] = [:]) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            switch command {
            case "pause":
                if self.lastRunning, self.lastTargetEndMs > 0 {
                    let rem = max(0.0, (self.lastTargetEndMs - Date().timeIntervalSince1970 * 1000.0) / 1000.0)
                    self.lastRemainingSeconds = rem
                }
                self.lastRunning = false
                self.lastTargetEndMs = 0
                self.applyNowPlayingInfo()
                self.cancelCompletionNotification()
                self.syncStateToAppleWatch()
                self.notifyListeners("timerCommand", data: ["command": "pause"])
            case "play":
                self.lastRunning = true
                self.lastTargetEndMs = Date().timeIntervalSince1970 * 1000.0 + self.lastRemainingSeconds * 1000.0
                self.ensureAudioSessionAndPlayer()
                self.applyNowPlayingInfo()
                self.scheduleCompletionNotificationIfNeeded()
                self.syncStateToAppleWatch()
                self.notifyListeners("timerCommand", data: ["command": "play"])
            case "toggle":
                self.handleIncomingRemoteCommand(self.lastRunning ? "pause" : "play")
            case "end":
                self.notifyListeners("timerCommand", data: ["command": "end"])
                self.teardownTimerSession()
            case "nextDrill", "prevDrill":
                self.notifyListeners("timerCommand", data: ["command": command])
            case "selectDrill":
                var data: [String: Any] = ["command": "selectDrill"]
                if let drillId = extra["drillId"] as? String { data["drillId"] = drillId }
                if let title = extra["title"] as? String { data["title"] = title }
                if let durationSeconds = extra["durationSeconds"] as? Double {
                    data["durationSeconds"] = durationSeconds
                } else if let durationInt = extra["durationSeconds"] as? Int {
                    data["durationSeconds"] = Double(durationInt)
                }
                self.notifyListeners("timerCommand", data: data)
            case "heartRateSample", "heartRateSessionSummary":
                var hrPayload = extra
                hrPayload["eventType"] = command
                if (hrPayload["playerId"] as? String ?? "").isEmpty && !self.watchPlayerId.isEmpty {
                    hrPayload["playerId"] = self.watchPlayerId
                }
                if (hrPayload["playerName"] as? String ?? "").isEmpty && !self.watchPlayerName.isEmpty {
                    hrPayload["playerName"] = self.watchPlayerName
                }
                if (hrPayload["playerNumber"] as? String ?? "").isEmpty && !self.watchPlayerNumber.isEmpty {
                    hrPayload["playerNumber"] = self.watchPlayerNumber
                }
                if (hrPayload["planId"] as? String ?? "").isEmpty && !self.watchPlanId.isEmpty {
                    hrPayload["planId"] = self.watchPlanId
                }
                if (hrPayload["planName"] as? String ?? "").isEmpty && !self.watchPlanName.isEmpty {
                    hrPayload["planName"] = self.watchPlanName
                }
                if command == "heartRateSessionSummary" {
                    let sid = self.resolvedSessionId(from: hrPayload)
                    hrPayload["sessionId"] = sid
                    self.storePendingWatchHeartRateSummary(hrPayload)
                }
                self.notifyListeners("heartRateSample", data: hrPayload)
            default:
                break
            }
        }
    }

    private func resolvedSessionId(from payload: [String: Any]) -> String {
        if let existing = payload["sessionId"] as? String, !existing.isEmpty {
            return existing
        }
        let ts = (payload["timestampMs"] as? NSNumber)?.int64Value ?? Int64(Date().timeIntervalSince1970 * 1000.0)
        let drill = (payload["drillId"] as? String) ?? "session"
        return "watch-hr-\(drill)-\(ts)"
    }

    private func loadPendingWatchHeartRateSummaries() -> [[String: Any]] {
        guard let data = UserDefaults.standard.data(forKey: pendingWatchHeartRatesStorageKey),
              let raw = try? JSONSerialization.jsonObject(with: data, options: []),
              let list = raw as? [[String: Any]] else {
            return []
        }
        return list
    }

    private func savePendingWatchHeartRateSummaries(_ list: [[String: Any]]) {
        let trimmed = Array(list.suffix(40))
        if let data = try? JSONSerialization.data(withJSONObject: trimmed, options: []) {
            UserDefaults.standard.set(data, forKey: pendingWatchHeartRatesStorageKey)
        }
    }

    private func storePendingWatchHeartRateSummary(_ payload: [String: Any]) {
        let sid = resolvedSessionId(from: payload)
        var current = loadPendingWatchHeartRateSummaries()
        if !current.contains(where: { ($0["sessionId"] as? String) == sid }) {
            var mutable = payload
            mutable["sessionId"] = sid
            mutable["syncedAtMs"] = Date().timeIntervalSince1970 * 1000.0
            current.append(mutable)
            savePendingWatchHeartRateSummaries(current)
        }
    }

    private func configureRemoteCommandsIfNeeded() {
        if remoteCommandsConfigured { return }
        remoteCommandsConfigured = true

        let center = MPRemoteCommandCenter.shared()

        center.pauseCommand.isEnabled = true
        center.pauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.handleIncomingRemoteCommand("pause")
            return .success
        }

        center.playCommand.isEnabled = true
        center.playCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.handleIncomingRemoteCommand("play")
            return .success
        }

        center.togglePlayPauseCommand.isEnabled = true
        center.togglePlayPauseCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.handleIncomingRemoteCommand("toggle")
            return .success
        }

        center.nextTrackCommand.isEnabled = true
        center.nextTrackCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.handleIncomingRemoteCommand("end")
            return .success
        }

        center.stopCommand.isEnabled = true
        center.stopCommand.addTarget { [weak self] _ in
            guard let self = self else { return .commandFailed }
            self.handleIncomingRemoteCommand("end")
            return .success
        }

        center.previousTrackCommand.isEnabled = false
        center.seekForwardCommand.isEnabled = false
        center.seekBackwardCommand.isEnabled = false
        center.changePlaybackPositionCommand.isEnabled = false
    }

    private func requestNotificationPermissionIfNeeded() {
        UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) { _, _ in }
    }

    private func scheduleCompletionNotificationIfNeeded() {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: [completionNotificationId])

        guard lastRunning, lastRemainingSeconds >= 1 else { return }

        let content = UNMutableNotificationContent()
        content.title = "\(lastTitle) Complete"
        content.body = "\(appDisplayName): Drill timer finished."
        content.sound = .default

        let trigger = UNTimeIntervalNotificationTrigger(
            timeInterval: max(1, lastRemainingSeconds),
            repeats: false
        )
        let request = UNNotificationRequest(
            identifier: completionNotificationId,
            content: content,
            trigger: trigger
        )
        center.add(request, withCompletionHandler: nil)
    }

    private func cancelCompletionNotification() {
        UNUserNotificationCenter.current().removePendingNotificationRequests(
            withIdentifiers: [completionNotificationId]
        )
    }

    private func applyNowPlayingInfo() {
        let total = max(1.0, lastTotalSeconds)
        let clampedRemaining = min(total, max(0.0, lastRemainingSeconds))
        let elapsed = max(0.0, total - clampedRemaining)
        let statusHint = lastRunning
            ? "⏸ Pause · ⏭ End"
            : "Paused · ▶ Resume · ⏭ End"
        let artistLine = lastSubtitle.isEmpty ? statusHint : "\(lastSubtitle) · \(statusHint)"

        var info: [String: Any] = [
            MPMediaItemPropertyTitle: lastTitle,
            MPMediaItemPropertyArtist: artistLine,
            MPMediaItemPropertyAlbumTitle: appDisplayName,
            MPMediaItemPropertyPlaybackDuration: total,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed,
            MPNowPlayingInfoPropertyPlaybackRate: lastRunning ? 1.0 : 0.0,
            MPNowPlayingInfoPropertyDefaultPlaybackRate: 1.0,
            MPNowPlayingInfoPropertyMediaType: MPNowPlayingInfoMediaType.audio.rawValue
        ]
        info[MPMediaItemPropertyArtwork] = buildArtwork()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }

    private func teardownTimerSession() {
        isTimerSessionActive = false
        lastRunning = false
        lastTargetEndMs = 0
        cancelCompletionNotification()
        audioPlayer?.stop()
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        UIApplication.shared.endReceivingRemoteControlEvents()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        syncStateToAppleWatch()
    }

    @objc func startTimer(_ call: CAPPluginCall) {
        let title = (call.getString("title") ?? "Drill Timer").trimmingCharacters(in: .whitespacesAndNewlines)
        let subtitle = (call.getString("subtitle") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let totalSeconds = max(1.0, call.getDouble("totalSeconds") ?? 600.0)
        let remainingSeconds = max(0.0, call.getDouble("remainingSeconds") ?? totalSeconds)
        let running = call.getBool("running") ?? true
        let drillId = (call.getString("drillId") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let rotationIndex = call.getInt("rotationIndex") ?? 0
        let rotationCount = call.getInt("rotationCount") ?? 0
        let incomingPlayerId = call.getString("playerId")
        let incomingPlayerName = call.getString("playerName")
        let incomingPlayerNumber = call.getString("playerNumber")
        let incomingPlanId = call.getString("planId")
        let incomingPlanName = call.getString("planName")

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.lastTitle = title.isEmpty ? "Drill Timer" : title
            self.lastSubtitle = subtitle
            self.lastTotalSeconds = totalSeconds
            self.lastRemainingSeconds = remainingSeconds
            self.lastRunning = running
            self.lastDrillId = drillId
            self.lastRotationIndex = rotationIndex
            self.lastRotationCount = rotationCount
            if let pid = incomingPlayerId { self.watchPlayerId = pid }
            if let pname = incomingPlayerName { self.watchPlayerName = pname }
            if let pnum = incomingPlayerNumber { self.watchPlayerNumber = pnum }
            if let plId = incomingPlanId { self.watchPlanId = plId }
            if let plName = incomingPlanName, !plName.isEmpty { self.watchPlanName = plName }
            self.lastTargetEndMs = running
                ? (Date().timeIntervalSince1970 * 1000.0 + remainingSeconds * 1000.0)
                : 0.0
            self.isTimerSessionActive = true

            self.requestNotificationPermissionIfNeeded()
            self.configureRemoteCommandsIfNeeded()
            self.ensureAudioSessionAndPlayer()
            UIApplication.shared.beginReceivingRemoteControlEvents()
            self.applyNowPlayingInfo()
            self.scheduleCompletionNotificationIfNeeded()
            self.syncStateToAppleWatch()

            call.resolve(["started": true])
        }
    }

    @objc func updateTimer(_ call: CAPPluginCall) {
        let title = (call.getString("title") ?? lastTitle).trimmingCharacters(in: .whitespacesAndNewlines)
        let subtitle = (call.getString("subtitle") ?? lastSubtitle).trimmingCharacters(in: .whitespacesAndNewlines)
        let totalSeconds = max(1.0, call.getDouble("totalSeconds") ?? lastTotalSeconds)
        let remainingSeconds = max(0.0, call.getDouble("remainingSeconds") ?? lastRemainingSeconds)
        let running = call.getBool("running") ?? lastRunning
        let drillId = call.getString("drillId") ?? lastDrillId
        let rotationIndex = call.getInt("rotationIndex") ?? lastRotationIndex
        let rotationCount = call.getInt("rotationCount") ?? lastRotationCount

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.lastTitle = title.isEmpty ? "Drill Timer" : title
            self.lastSubtitle = subtitle
            self.lastTotalSeconds = totalSeconds
            self.lastRemainingSeconds = remainingSeconds
            self.lastRunning = running
            self.lastDrillId = drillId
            self.lastRotationIndex = rotationIndex
            self.lastRotationCount = rotationCount
            self.lastTargetEndMs = running
                ? (Date().timeIntervalSince1970 * 1000.0 + remainingSeconds * 1000.0)
                : 0.0
            if !self.isTimerSessionActive {
                self.isTimerSessionActive = true
                self.configureRemoteCommandsIfNeeded()
                self.ensureAudioSessionAndPlayer()
                UIApplication.shared.beginReceivingRemoteControlEvents()
            }
            self.applyNowPlayingInfo()
            self.scheduleCompletionNotificationIfNeeded()
            self.syncStateToAppleWatch()
            call.resolve(["updated": true])
        }
    }

    @objc func syncWatchCatalog(_ call: CAPPluginCall) {
        let planName = (call.getString("planName") ?? "Session Rotation").trimmingCharacters(in: .whitespacesAndNewlines)
        let planId = (call.getString("planId") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let playerId = (call.getString("playerId") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let playerName = (call.getString("playerName") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let playerNumber = (call.getString("playerNumber") ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        let rawDrills = call.getArray("drills", JSObject.self) ?? []
        var sanitizedCatalog: [[String: Any]] = []
        for item in rawDrills.prefix(30) {
            let id = (item["id"] as? String) ?? UUID().uuidString
            let title = ((item["title"] as? String) ?? "Drill").trimmingCharacters(in: .whitespacesAndNewlines)
            let category = (item["category"] as? String) ?? "Drill"
            let kind = (item["kind"] as? String) ?? "drill"
            let subtitle = (item["subtitle"] as? String) ?? ""
            let durNumber = (item["durationSeconds"] as? NSNumber)?.doubleValue ?? 600.0
            var entry: [String: Any] = [
                "id": id,
                "title": title.isEmpty ? "Drill" : title,
                "category": category,
                "durationSeconds": max(5.0, durNumber),
                "kind": kind,
                "subtitle": subtitle
            ]
            if let workSec = (item["workSeconds"] as? NSNumber)?.doubleValue {
                entry["workSeconds"] = max(5.0, workSec)
            }
            if let recSec = (item["recoverySeconds"] as? NSNumber)?.doubleValue {
                entry["recoverySeconds"] = max(0.0, recSec)
            }
            if let roundsVal = (item["rounds"] as? NSNumber)?.intValue {
                entry["rounds"] = max(1, roundsVal)
            }
            if let numVal = (item["number"] as? NSNumber)?.intValue {
                entry["number"] = numVal
            }
            sanitizedCatalog.append(entry)
        }

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.watchPlanName = planName.isEmpty ? "Session Rotation" : planName
            self.watchPlanId = planId
            self.watchPlayerId = playerId
            self.watchPlayerName = playerName
            self.watchPlayerNumber = playerNumber
            self.watchDrillCatalog = sanitizedCatalog
            self.syncStateToAppleWatch()
            call.resolve(["synced": true])
        }
    }

    @objc func stopTimer(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.teardownTimerSession()
            call.resolve(["stopped": true])
        }
    }

    @objc func getPendingWatchHeartRates(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["sessions": []])
                return
            }
            let sessions = self.loadPendingWatchHeartRateSummaries()
            call.resolve(["sessions": sessions])
        }
    }

    @objc func acknowledgePendingWatchHeartRates(_ call: CAPPluginCall) {
        let ids = Set(call.getArray("sessionIds", String.self) ?? [])
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["remaining": 0])
                return
            }
            if !ids.isEmpty {
                let filtered = self.loadPendingWatchHeartRateSummaries().filter {
                    let sid = ($0["sessionId"] as? String) ?? ""
                    return !ids.contains(sid)
                }
                self.savePendingWatchHeartRateSummaries(filtered)
                call.resolve(["remaining": filtered.count])
            } else {
                call.resolve(["remaining": self.loadPendingWatchHeartRateSummaries().count])
            }
        }
    }
}

#if canImport(WatchConnectivity)
extension LiveTimerPlugin: WCSessionDelegate {
    public func session(
        _ session: WCSession,
        activationDidCompleteWith activationState: WCSessionActivationState,
        error: Error?
    ) {
        if activationState == .activated && (isTimerSessionActive || !watchDrillCatalog.isEmpty) {
            DispatchQueue.main.async {
                self.syncStateToAppleWatch()
            }
        }
    }

    public func sessionDidBecomeInactive(_ session: WCSession) {}

    public func sessionDidDeactivate(_ session: WCSession) {
        session.activate()
    }

    public func session(_ session: WCSession, didReceiveMessage message: [String: Any]) {
        if let command = message["command"] as? String {
            handleIncomingRemoteCommand(command, extra: message)
        }
    }

    public func session(
        _ session: WCSession,
        didReceiveMessage message: [String: Any],
        replyHandler: @escaping ([String: Any]) -> Void
    ) {
        if let request = message["request"] as? String, request == "state" {
            DispatchQueue.main.async {
                replyHandler(self.currentWatchPayload())
            }
            return
        }
        if let command = message["command"] as? String {
            handleIncomingRemoteCommand(command, extra: message)
            if command == "heartRateSessionSummary" {
                let sid = resolvedSessionId(from: message)
                DispatchQueue.main.async {
                    replyHandler([
                        "received": true,
                        "ackedSessionId": sid
                    ])
                }
                return
            }
        }
        DispatchQueue.main.async {
            replyHandler(self.currentWatchPayload())
        }
    }

    public func session(_ session: WCSession, didReceiveUserInfo userInfo: [String: Any] = [:]) {
        if let command = userInfo["command"] as? String {
            handleIncomingRemoteCommand(command, extra: userInfo)
        }
    }
}
#endif
