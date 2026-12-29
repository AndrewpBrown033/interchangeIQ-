import SwiftUI

@main
struct TrainingWatchApp: App {
    @StateObject private var timerModel = WatchTimerModel()
    @StateObject private var runTimes = RunTimesStore()

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(timerModel)
                .environmentObject(runTimes)
        }
    }
}
