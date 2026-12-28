import Foundation
import Capacitor
import HealthKit

@objc(AppleFitnessPlugin)
public class AppleFitnessPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleFitnessPlugin"
    public let jsName = "AppleFitness"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "isAvailable", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestAuthorization", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getWorkouts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getTodaySummary", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "saveWorkout", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getHeartRateSamples", returnType: CAPPluginReturnPromise)
    ]

    private let healthStore = HKHealthStore()
    private let isoFormatter: ISO8601DateFormatter = {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter
    }()

    private func parseDate(_ raw: String?) -> Date? {
        guard let raw = raw, !raw.isEmpty else { return nil }
        if let d = isoFormatter.date(from: raw) {
            return d
        }
        let fallback = ISO8601DateFormatter()
        return fallback.date(from: raw)
    }

    private func shareTypes() -> Set<HKSampleType> {
        var types = Set<HKSampleType>()
        types.insert(HKObjectType.workoutType())
        if let distance = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) {
            types.insert(distance)
        }
        if let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) {
            types.insert(energy)
        }
        return types
    }

    private func readTypes() -> Set<HKObjectType> {
        var types = Set<HKObjectType>()
        types.insert(HKObjectType.workoutType())
        if let distance = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) {
            types.insert(distance)
        }
        if let energy = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) {
            types.insert(energy)
        }
        if let steps = HKObjectType.quantityType(forIdentifier: .stepCount) {
            types.insert(steps)
        }
        if let heartRate = HKObjectType.quantityType(forIdentifier: .heartRate) {
            types.insert(heartRate)
        }
        return types
    }

    private func mapToHKActivityType(_ raw: String) -> HKWorkoutActivityType {
        switch raw.lowercased() {
        case "running", "run":
            return .running
        case "walking", "walk":
            return .walking
        case "hiit", "conditioning", "intervals":
            return .highIntensityIntervalTraining
        case "strength":
            return .traditionalStrengthTraining
        case "football", "afl":
            return .australianFootball
        default:
            return .other
        }
    }

    private func mapFromHKActivityType(_ type: HKWorkoutActivityType) -> (key: String, label: String) {
        switch type {
        case .running:
            return ("running", "Run")
        case .walking:
            return ("walking", "Walk")
        case .highIntensityIntervalTraining:
            return ("hiit", "HIIT")
        case .traditionalStrengthTraining, .functionalStrengthTraining:
            return ("strength", "Strength")
        case .australianFootball:
            return ("football", "AFL / Field")
        case .trackAndField:
            return ("running", "Track & Field")
        case .coreTraining:
            return ("strength", "Core Training")
        default:
            return ("other", "Workout")
        }
    }

    @objc func isAvailable(_ call: CAPPluginCall) {
        call.resolve([
            "available": HKHealthStore.isHealthDataAvailable()
        ])
    }

    @objc func requestAuthorization(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve([
                "authorized": false,
                "reason": "Health data is not available on this device."
            ])
            return
        }

        healthStore.requestAuthorization(toShare: shareTypes(), read: readTypes()) { success, error in
            if let error = error {
                call.reject("Apple Health authorization failed: \(error.localizedDescription)")
                return
            }
            call.resolve([
                "authorized": success
            ])
        }
    }

    @objc func getTodaySummary(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["steps": 0, "distanceMeters": 0])
            return
        }

        let startOfDay = Calendar.current.startOfDay(for: Date())
        let predicate = HKQuery.predicateForSamples(withStart: startOfDay, end: Date(), options: .strictStartDate)

        let group = DispatchGroup()
        var stepsTotal: Double = 0
        var distanceTotal: Double = 0

        if let stepType = HKObjectType.quantityType(forIdentifier: .stepCount) {
            group.enter()
            let stepQuery = HKStatisticsQuery(quantityType: stepType, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, result, _ in
                if let sum = result?.sumQuantity() {
                    stepsTotal = sum.doubleValue(for: .count())
                }
                group.leave()
            }
            healthStore.execute(stepQuery)
        }

        if let distType = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) {
            group.enter()
            let distQuery = HKStatisticsQuery(quantityType: distType, quantitySamplePredicate: predicate, options: .cumulativeSum) { _, result, _ in
                if let sum = result?.sumQuantity() {
                    distanceTotal = sum.doubleValue(for: .meter())
                }
                group.leave()
            }
            healthStore.execute(distQuery)
        }

        group.notify(queue: .main) {
            call.resolve([
                "steps": Int(stepsTotal.rounded()),
                "distanceMeters": distanceTotal
            ])
        }
    }

    @objc func getWorkouts(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.resolve(["workouts": []])
            return
        }

        let days = call.getInt("days") ?? 30
        let limit = call.getInt("limit") ?? 40
        let sinceDate = Calendar.current.date(byAdding: .day, value: -max(1, days), to: Date()) ?? Date()
        let predicate = HKQuery.predicateForSamples(withStart: sinceDate, end: Date(), options: .strictStartDate)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: false)

        let query = HKSampleQuery(
            sampleType: HKObjectType.workoutType(),
            predicate: predicate,
            limit: limit,
            sortDescriptors: [sort]
        ) { [weak self] _, samples, error in
            guard let self = self else { return }
            if let error = error {
                call.reject("Failed to read Apple Fitness workouts: \(error.localizedDescription)")
                return
            }

            let workouts = (samples as? [HKWorkout]) ?? []
            let mapped: [[String: Any]] = workouts.map { w in
                let info = self.mapFromHKActivityType(w.workoutActivityType)
                let durationSec = w.duration
                let distMeters = w.totalDistance?.doubleValue(for: .meter()) ?? 0
                let kcal: Double = {
                    if #available(iOS 18.0, *),
                       let energyType = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned),
                       let sum = w.statistics(for: energyType)?.sumQuantity() {
                        return sum.doubleValue(for: .kilocalorie())
                    }
                    return w.totalEnergyBurned?.doubleValue(for: .kilocalorie()) ?? 0
                }()
                let paceMinPerKm: Double = distMeters > 50 ? (durationSec / 60.0) / (distMeters / 1000.0) : 0

                return [
                    "id": w.uuid.uuidString,
                    "activityType": info.key,
                    "activityLabel": info.label,
                    "startDate": self.isoFormatter.string(from: w.startDate),
                    "endDate": self.isoFormatter.string(from: w.endDate),
                    "durationSec": durationSec,
                    "distanceMeters": distMeters,
                    "caloriesKcal": kcal,
                    "paceMinPerKm": paceMinPerKm,
                    "sourceName": w.sourceRevision.source.name
                ]
            }

            call.resolve(["workouts": mapped])
        }

        healthStore.execute(query)
    }

    @objc func saveWorkout(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable() else {
            call.reject("Apple Health is not available on this device.")
            return
        }

        let activityTypeRaw = call.getString("activityType") ?? "running"
        let hkType = mapToHKActivityType(activityTypeRaw)
        let durationSec = max(1.0, call.getDouble("durationSec") ?? 60.0)
        let endDate = parseDate(call.getString("endDate")) ?? Date()
        let startDate = parseDate(call.getString("startDate")) ?? endDate.addingTimeInterval(-durationSec)
        let distanceMeters = call.getDouble("distanceMeters") ?? 0
        let caloriesKcal = call.getDouble("caloriesKcal") ?? 0
        let title = call.getString("title") ?? "InterchangeIQ Workout"

        let config = HKWorkoutConfiguration()
        config.activityType = hkType
        config.locationType = (hkType == .running || hkType == .walking || hkType == .australianFootball) ? .outdoor : .indoor

        let builder = HKWorkoutBuilder(healthStore: healthStore, configuration: config, device: .local())
        builder.beginCollection(withStart: startDate) { success, error in
            if !success || error != nil {
                call.reject("Could not start Apple Health workout save: \(error?.localizedDescription ?? "Unknown error")")
                return
            }

            var samples: [HKSample] = []
            if distanceMeters > 0, let distType = HKObjectType.quantityType(forIdentifier: .distanceWalkingRunning) {
                let distQty = HKQuantity(unit: .meter(), doubleValue: distanceMeters)
                samples.append(HKQuantitySample(type: distType, quantity: distQty, start: startDate, end: endDate))
            }
            if caloriesKcal > 0, let energyType = HKObjectType.quantityType(forIdentifier: .activeEnergyBurned) {
                let energyQty = HKQuantity(unit: .kilocalorie(), doubleValue: caloriesKcal)
                samples.append(HKQuantitySample(type: energyType, quantity: energyQty, start: startDate, end: endDate))
            }

            let finishWork = {
                builder.endCollection(withEnd: endDate) { endOk, endErr in
                    if !endOk || endErr != nil {
                        call.reject("Could not finalize Apple Health workout: \(endErr?.localizedDescription ?? "Unknown error")")
                        return
                    }
                    builder.finishWorkout { workout, finishErr in
                        if let finishErr = finishErr {
                            call.reject("Could not save workout to Apple Fitness: \(finishErr.localizedDescription)")
                            return
                        }
                        call.resolve([
                            "saved": true,
                            "workoutId": workout?.uuid.uuidString ?? UUID().uuidString,
                            "title": title
                        ])
                    }
                }
            }

            if samples.isEmpty {
                finishWork()
            } else {
                builder.add(samples) { _, _ in
                    finishWork()
                }
            }
        }
    }

    @objc func getHeartRateSamples(_ call: CAPPluginCall) {
        guard HKHealthStore.isHealthDataAvailable(),
              let hrType = HKObjectType.quantityType(forIdentifier: .heartRate) else {
            call.resolve([
                "samples": [],
                "avgBpm": 0,
                "maxBpm": 0,
                "minBpm": 0
            ])
            return
        }

        let endDate = parseDate(call.getString("endDate")) ?? Date()
        let defaultStart = Calendar.current.date(byAdding: .minute, value: -60, to: endDate) ?? endDate.addingTimeInterval(-3600)
        let startDate = parseDate(call.getString("startDate")) ?? defaultStart
        let limit = max(1, min(1000, call.getInt("limit") ?? 400))

        let predicate = HKQuery.predicateForSamples(withStart: startDate, end: endDate, options: .strictStartDate)
        let sort = NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)
        let bpmUnit = HKUnit.count().unitDivided(by: .minute())

        let query = HKSampleQuery(
            sampleType: hrType,
            predicate: predicate,
            limit: limit,
            sortDescriptors: [sort]
        ) { [weak self] _, samples, error in
            guard let self = self else { return }
            if let error = error {
                call.reject("Failed to read Apple Health heart rate samples: \(error.localizedDescription)")
                return
            }

            let qtySamples = (samples as? [HKQuantitySample]) ?? []
            var mapped: [[String: Any]] = []
            var sum = 0.0
            var maxBpm = 0
            var minBpm = 0

            for s in qtySamples {
                let raw = s.quantity.doubleValue(for: bpmUnit)
                let bpm = Int(raw.rounded())
                guard bpm >= 35 && bpm <= 240 else { continue }
                sum += Double(bpm)
                maxBpm = max(maxBpm, bpm)
                minBpm = minBpm == 0 ? bpm : min(minBpm, bpm)
                mapped.append([
                    "bpm": bpm,
                    "timestampMs": s.startDate.timeIntervalSince1970 * 1000.0,
                    "startDate": self.isoFormatter.string(from: s.startDate),
                    "sourceName": s.sourceRevision.source.name
                ])
            }

            let avgBpm = mapped.isEmpty ? 0 : Int((sum / Double(mapped.count)).rounded())
            call.resolve([
                "samples": mapped,
                "avgBpm": avgBpm,
                "maxBpm": maxBpm,
                "minBpm": minBpm
            ])
        }

        healthStore.execute(query)
    }
}
