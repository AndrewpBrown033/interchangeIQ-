import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: WatchTimerModel

    private let presets: [(label: String, title: String, mins: Int)] = [
        ("5m Warm-Up", "Warm-Up Block", 5),
        ("10m Drill", "Skill Drill", 10),
        ("15m Block", "Tactical Block", 15),
        ("20m Match", "Match Sim", 20)
    ]

    var body: some View {
        if model.isActive {
            TimelineView(.periodic(from: .now, by: 1.0)) { context in
                let remaining = model.remainingSeconds(at: context.date)
                let progress = model.progressFraction(at: context.date)

                VStack(spacing: 8) {
                    // Header: Drill title & status
                    VStack(spacing: 2) {
                        HStack(spacing: 4) {
                            Circle()
                                .fill(model.isRunning ? Color.green : Color.orange)
                                .frame(width: 6, height: 6)
                            Text(model.isRunning ? "LIVE DRILL" : "PAUSED")
                                .font(.system(size: 10, weight: .bold))
                                .foregroundColor(model.isRunning ? .green : .orange)
                        }
                        Text(model.title)
                            .font(.system(size: 13, weight: .bold))
                            .lineLimit(1)
                            .foregroundColor(.white)
                    }

                    // Circular Ring & Digital Countdown
                    ZStack {
                        Circle()
                            .stroke(Color.gray.opacity(0.28), lineWidth: 8)
                        Circle()
                            .trim(from: 0, to: CGFloat(progress))
                            .stroke(
                                model.isRunning ? Color.green : Color.orange,
                                style: StrokeStyle(lineWidth: 8, lineCap: .round)
                            )
                            .rotationEffect(.degrees(-90))
                            .animation(.easeInOut(duration: 0.25), value: progress)

                        VStack(spacing: 1) {
                            Text(formatClock(remaining))
                                .font(.system(size: 28, weight: .heavy, design: .monospaced))
                                .monospacedDigit()
                                .foregroundColor(remaining <= 15 && model.isRunning ? .orange : .white)
                            if model.didCompleteAlert {
                                Text("COMPLETE")
                                    .font(.system(size: 9, weight: .bold))
                                    .foregroundColor(.green)
                            }
                        }
                    }
                    .frame(width: 104, height: 104)
                    .onChange(of: remaining) {
                        model.checkCompletionHaptic(at: context.date)
                    }

                    // Controls: Pause/Resume & End
                    HStack(spacing: 8) {
                        Button(action: {
                            model.togglePauseResume()
                        }) {
                            Label(
                                model.isRunning ? "Pause" : "Resume",
                                systemImage: model.isRunning ? "pause.fill" : "play.fill"
                            )
                            .font(.system(size: 12, weight: .bold))
                            .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(model.isRunning ? .orange : .green)

                        Button(action: {
                            model.endTimer()
                        }) {
                            Image(systemName: "xmark")
                                .font(.system(size: 13, weight: .bold))
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.red)
                        .accessibilityLabel("End Timer")
                    }
                }
                .padding(.horizontal, 6)
            }
        } else {
            ScrollView {
                VStack(alignment: .leading, spacing: 10) {
                    HStack(spacing: 6) {
                        Image(systemName: "timer")
                            .foregroundColor(.green)
                        Text("IQ Training")
                            .font(.headline)
                    }

                    Text("Start a drill timer on your iPhone to mirror live, or launch one here:")
                        .font(.caption2)
                        .foregroundColor(.secondary)

                    Button(action: {
                        model.requestSyncFromPhone()
                    }) {
                        HStack {
                            Image(systemName: "arrow.triangle.2.circlepath")
                            Text(model.isPhoneReachable ? "Sync iPhone Timer" : "Check iPhone")
                        }
                        .font(.caption2.bold())
                        .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                    .tint(.green)

                    VStack(spacing: 6) {
                        ForEach(presets, id: \.label) { preset in
                            Button(action: {
                                model.startStandalonePreset(title: preset.title, minutes: preset.mins)
                            }) {
                                HStack {
                                    Text(preset.label)
                                        .font(.caption.bold())
                                    Spacer()
                                    Image(systemName: "play.circle.fill")
                                        .foregroundColor(.green)
                                }
                            }
                            .buttonStyle(.bordered)
                        }
                    }
                }
                .padding(.horizontal, 4)
            }
        }
    }

    private func formatClock(_ seconds: Int) -> String {
        let mins = seconds / 60
        let secs = seconds % 60
        return String(format: "%02d:%02d", mins, secs)
    }
}
