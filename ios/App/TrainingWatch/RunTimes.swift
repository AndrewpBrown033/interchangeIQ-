import SwiftUI
import WatchKit

// MARK: - Running drill types (one quick shortcut each)

enum RunDrillType: String, CaseIterable, Identifiable, Codable {
    case acceleration
    case topSpeed
    case reactive
    case changeOfDirection
    case repeatSpeed
    case conditioning

    var id: String { rawValue }

    var title: String {
        switch self {
        case .acceleration: return "Acceleration"
        case .topSpeed: return "Top Speed"
        case .reactive: return "Reactive Speed"
        case .changeOfDirection: return "Change of Direction"
        case .repeatSpeed: return "Repeat Speed"
        case .conditioning: return "Running"
        }
    }

    var shortTitle: String {
        switch self {
        case .acceleration: return "Accel"
        case .topSpeed: return "Top Spd"
        case .reactive: return "React"
        case .changeOfDirection: return "Direction"
        case .repeatSpeed: return "Repeat"
        case .conditioning: return "Run"
        }
    }

    var symbol: String {
        switch self {
        case .acceleration: return "hare.fill"
        case .topSpeed: return "speedometer"
        case .reactive: return "eye.fill"
        case .changeOfDirection: return "arrow.triangle.turn.up.right.diamond.fill"
        case .repeatSpeed: return "repeat"
        case .conditioning: return "figure.run"
        }
    }

    /// Matches the `category` strings used by the watch drill catalog.
    var categoryName: String {
        switch self {
        case .acceleration: return "Acceleration"
        case .topSpeed: return "Top Speed"
        case .reactive: return "Reactive Speed"
        case .changeOfDirection: return "Change of Direction"
        case .repeatSpeed: return "Repeat Speed"
        case .conditioning: return "Running"
        }
    }

    static func from(category: String) -> RunDrillType? {
        let lower = category.lowercased()
        return RunDrillType.allCases.first { $0.categoryName.lowercased() == lower }
    }
}

// MARK: - Recorded times (stored on the watch)

struct RunTimeRecord: Codable, Identifiable, Equatable {
    var id: UUID
    var type: RunDrillType
    var seconds: Double
    var recordedAt: Date
}

enum RunTimeFormat {
    /// 3.12 for sprints, 1:05.40 once a run goes past a minute.
    static func string(_ seconds: Double) -> String {
        let s = max(0, seconds)
        if s >= 60 {
            let minutes = Int(s) / 60
            let rest = s - Double(minutes * 60)
            return String(format: "%d:%05.2f", minutes, rest)
        }
        return String(format: "%.2f", s)
    }
}

final class RunTimesStore: ObservableObject {
    @Published private(set) var records: [RunTimeRecord] = []

    private let storageKey = "iiq_watch_run_times_v1"
    private let maxRecords = 500

    init() {
        load()
    }

    func add(type: RunDrillType, seconds: Double) {
        let record = RunTimeRecord(id: UUID(), type: type, seconds: seconds, recordedAt: Date())
        records.insert(record, at: 0)
        if records.count > maxRecords {
            records = Array(records.prefix(maxRecords))
        }
        persist()
    }

    func delete(id: UUID) {
        records.removeAll { $0.id == id }
        persist()
    }

    func recent(for type: RunDrillType, limit: Int) -> [RunTimeRecord] {
        Array(records.filter { $0.type == type }.prefix(limit))
    }

    func best(for type: RunDrillType) -> Double? {
        records.filter { $0.type == type }.map { $0.seconds }.min()
    }

    func count(for type: RunDrillType) -> Int {
        records.filter { $0.type == type }.count
    }

    private func load() {
        guard let data = UserDefaults.standard.data(forKey: storageKey),
              let decoded = try? JSONDecoder().decode([RunTimeRecord].self, from: data) else {
            records = []
            return
        }
        records = decoded
    }

    private func persist() {
        if let data = try? JSONEncoder().encode(records) {
            UserDefaults.standard.set(data, forKey: storageKey)
        }
    }
}

// MARK: - Stopwatch screen: tap to start, tap to stop, time is saved

struct RunTimerView: View {
    let type: RunDrillType

    @EnvironmentObject var store: RunTimesStore
    @EnvironmentObject var model: WatchTimerModel
    @Environment(\.dismiss) private var dismiss

    @State private var startDate: Date? = nil
    @State private var lastSeconds: Double? = nil
    @State private var lastWasBest: Bool = false

    private let voltGreen = Color(red: 0.72, green: 1.0, blue: 0.14)

    private var intervalDrill: WatchDrillItem? {
        model.rotationDrills.first { RunDrillType.from(category: $0.category) == type }
    }

    var body: some View {
        ScrollView {
            VStack(spacing: 8) {
                HStack(spacing: 5) {
                    Image(systemName: type.symbol)
                        .font(.system(size: 12, weight: .bold))
                        .foregroundColor(voltGreen)
                    Text(type.title)
                        .font(.system(size: 12, weight: .bold, design: .rounded))
                        .lineLimit(1)
                        .minimumScaleFactor(0.7)
                }

                timeDisplay

                if lastWasBest, startDate == nil {
                    Text("New best!")
                        .font(.system(size: 12, weight: .heavy, design: .rounded))
                        .foregroundColor(voltGreen)
                }

                Button(action: toggle) {
                    Text(startDate == nil ? "START" : "STOP")
                        .font(.system(size: 18, weight: .heavy, design: .rounded))
                        .frame(maxWidth: .infinity)
                        .frame(height: 52)
                }
                .buttonStyle(.borderedProminent)
                .tint(startDate == nil ? voltGreen : .red)
                .foregroundColor(.black)

                if startDate != nil {
                    Button("Cancel run") {
                        startDate = nil
                    }
                    .font(.system(size: 12, weight: .semibold, design: .rounded))
                }

                if let best = store.best(for: type) {
                    HStack {
                        Text("Best")
                            .foregroundColor(.secondary)
                        Spacer()
                        Text(RunTimeFormat.string(best))
                            .foregroundColor(voltGreen)
                    }
                    .font(.system(size: 13, weight: .bold, design: .rounded))
                    .padding(.horizontal, 4)
                }

                let history = store.recent(for: type, limit: 5)
                if !history.isEmpty {
                    VStack(spacing: 4) {
                        ForEach(history) { record in
                            HStack {
                                Text(record.recordedAt, format: .dateTime.day().month().hour().minute())
                                    .font(.system(size: 11, weight: .medium, design: .rounded))
                                    .foregroundColor(.secondary)
                                Spacer()
                                Text(RunTimeFormat.string(record.seconds))
                                    .font(.system(size: 13, weight: .bold, design: .rounded))
                                Button(action: { store.delete(id: record.id) }) {
                                    Image(systemName: "trash")
                                        .font(.system(size: 11))
                                }
                                .buttonStyle(.plain)
                                .foregroundColor(.secondary)
                                .accessibilityLabel("Delete time")
                            }
                            .padding(.horizontal, 6)
                            .padding(.vertical, 4)
                            .background(
                                RoundedRectangle(cornerRadius: 8)
                                    .fill(Color.white.opacity(0.08))
                            )
                        }
                    }
                }

                if let drill = intervalDrill {
                    Button(action: {
                        dismiss()
                        model.startSingleDrill(drill)
                    }) {
                        Text("Run as interval drill")
                            .font(.system(size: 12, weight: .bold, design: .rounded))
                            .frame(maxWidth: .infinity)
                    }
                }
            }
            .padding(.horizontal, 4)
        }
    }

    @ViewBuilder
    private var timeDisplay: some View {
        if let start = startDate {
            TimelineView(.animation(minimumInterval: 0.05)) { context in
                Text(RunTimeFormat.string(context.date.timeIntervalSince(start)))
                    .font(.system(size: 40, weight: .heavy, design: .rounded))
                    .monospacedDigit()
                    .minimumScaleFactor(0.6)
                    .lineLimit(1)
            }
        } else {
            Text(RunTimeFormat.string(lastSeconds ?? 0))
                .font(.system(size: 40, weight: .heavy, design: .rounded))
                .monospacedDigit()
                .minimumScaleFactor(0.6)
                .lineLimit(1)
                .foregroundColor(lastSeconds == nil ? .secondary : .primary)
        }
    }

    private func toggle() {
        if let start = startDate {
            let seconds = Date().timeIntervalSince(start)
            startDate = nil
            let previousBest = store.best(for: type)
            store.add(type: type, seconds: seconds)
            lastSeconds = seconds
            lastWasBest = previousBest == nil || seconds < (previousBest ?? seconds)
            WKInterfaceDevice.current().play(.success)
        } else {
            lastWasBest = false
            startDate = Date()
            WKInterfaceDevice.current().play(.start)
        }
    }
}

// MARK: - Home shortcut row: one button per running drill type

struct RunShortcutRow: View {
    let onSelect: (RunDrillType) -> Void
    @EnvironmentObject var store: RunTimesStore

    private let voltGreen = Color(red: 0.72, green: 1.0, blue: 0.14)

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text("Run times")
                .font(.system(size: 11, weight: .bold, design: .rounded))
                .foregroundColor(.secondary)
                .padding(.horizontal, 4)

            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 8) {
                    ForEach(RunDrillType.allCases) { type in
                        Button(action: { onSelect(type) }) {
                            VStack(spacing: 3) {
                                ZStack {
                                    Circle()
                                        .fill(voltGreen.opacity(0.22))
                                        .frame(width: 44, height: 44)
                                    Image(systemName: type.symbol)
                                        .font(.system(size: 18, weight: .bold))
                                        .foregroundColor(voltGreen)
                                }
                                Text(type.shortTitle)
                                    .font(.system(size: 10, weight: .bold, design: .rounded))
                                    .lineLimit(1)
                                if let best = store.best(for: type) {
                                    Text(RunTimeFormat.string(best))
                                        .font(.system(size: 9, weight: .semibold, design: .rounded))
                                        .foregroundColor(.secondary)
                                }
                            }
                            .frame(width: 54)
                        }
                        .buttonStyle(.plain)
                        .accessibilityLabel("\(type.title) run timer")
                    }
                }
                .padding(.horizontal, 4)
            }
        }
    }
}

// MARK: - AFL handball icon (SF Symbols only has team handball, not the AFL punch)

/// Drill symbol that draws the AFL handball icon (oval football struck by a fist)
/// and falls back to an SF Symbol for everything else.
struct DrillSymbol: View {
    static let aflHandball = "custom.afl.handball"

    let name: String
    let size: CGFloat

    var body: some View {
        if name == DrillSymbol.aflHandball {
            AFLHandballIcon()
                .frame(width: size * 1.25, height: size * 1.25)
                .accessibilityLabel("AFL handball")
        } else {
            Image(systemName: name)
                .font(.system(size: size, weight: .bold))
        }
    }
}

struct AFLHandballIcon: View {
    var body: some View {
        GeometryReader { geo in
            let side = min(geo.size.width, geo.size.height)
            let line = max(1.2, side * 0.085)
            ZStack {
                AFLBallShape()
                    .stroke(style: StrokeStyle(lineWidth: line, lineCap: .round, lineJoin: .round))
                AFLBallLacesShape()
                    .stroke(style: StrokeStyle(lineWidth: line * 0.7, lineCap: .round))
                FistShape()
                    .stroke(style: StrokeStyle(lineWidth: line, lineCap: .round, lineJoin: .round))
                PunchMotionShape()
                    .stroke(style: StrokeStyle(lineWidth: line * 0.7, lineCap: .round))
            }
            .frame(width: side, height: side)
            .position(x: geo.size.width / 2, y: geo.size.height / 2)
        }
    }
}

private func ballTransform(in rect: CGRect) -> CGAffineTransform {
    // Ball sits upper-right, tilted about 35 degrees like a handball in flight.
    let rotation = CGAffineTransform(rotationAngle: -.pi / 5)
    let move = CGAffineTransform(translationX: rect.minX + rect.width * 0.64, y: rect.minY + rect.height * 0.34)
    return rotation.concatenating(move)
}

private func ballSize(in rect: CGRect) -> CGSize {
    CGSize(width: rect.width * 0.62, height: rect.height * 0.38)
}

struct AFLBallShape: Shape {
    func path(in rect: CGRect) -> Path {
        let size = ballSize(in: rect)
        let oval = Path(ellipseIn: CGRect(x: -size.width / 2, y: -size.height / 2, width: size.width, height: size.height))
        return oval.applying(ballTransform(in: rect))
    }
}

struct AFLBallLacesShape: Shape {
    func path(in rect: CGRect) -> Path {
        let size = ballSize(in: rect)
        var path = Path()
        path.move(to: CGPoint(x: -size.width * 0.20, y: 0))
        path.addLine(to: CGPoint(x: size.width * 0.20, y: 0))
        for factor in [-0.10, 0.0, 0.10] as [CGFloat] {
            path.move(to: CGPoint(x: size.width * factor, y: -size.height * 0.16))
            path.addLine(to: CGPoint(x: size.width * factor, y: size.height * 0.16))
        }
        return path.applying(ballTransform(in: rect))
    }
}

struct FistShape: Shape {
    func path(in rect: CGRect) -> Path {
        let fist = CGRect(
            x: rect.minX + rect.width * 0.06,
            y: rect.minY + rect.height * 0.58,
            width: rect.width * 0.36,
            height: rect.height * 0.30
        )
        return Path(roundedRect: fist, cornerRadius: rect.width * 0.09)
    }
}

struct PunchMotionShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        // Two short strike lines between the fist and the ball.
        path.move(to: CGPoint(x: rect.minX + rect.width * 0.47, y: rect.minY + rect.height * 0.66))
        path.addLine(to: CGPoint(x: rect.minX + rect.width * 0.56, y: rect.minY + rect.height * 0.60))
        path.move(to: CGPoint(x: rect.minX + rect.width * 0.47, y: rect.minY + rect.height * 0.76))
        path.addLine(to: CGPoint(x: rect.minX + rect.width * 0.58, y: rect.minY + rect.height * 0.70))
        return path
    }
}
