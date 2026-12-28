import Foundation
import Capacitor
import LocalAuthentication
import Security

@objc(AppleBiometricsPlugin)
public class AppleBiometricsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "AppleBiometricsPlugin"
    public let jsName = "AppleBiometrics"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getAvailability", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "authenticate", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "enableBiometrics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "unlockWithBiometrics", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "disableBiometrics", returnType: CAPPluginReturnPromise)
    ]

    private var keychainService: String {
        let bundleId = Bundle.main.bundleIdentifier?.trimmingCharacters(in: .whitespacesAndNewlines)
        let prefix = (bundleId?.isEmpty == false) ? bundleId! : "com.interchangeiq.app"
        return "\(prefix).biometrics"
    }
    private let keychainAccount = "primary_coach_credentials"

    private var appDisplayName: String {
        if let displayName = Bundle.main.object(forInfoDictionaryKey: "CFBundleDisplayName") as? String,
           !displayName.isEmpty {
            return displayName
        }
        return (Bundle.main.bundleIdentifier?.lowercased().contains("training") == true)
            ? "InterchangeIQ-Training"
            : "InterchangeIQ-Gameday"
    }

    private func mapBiometryType(_ type: LABiometryType) -> String {
        switch type {
        case .faceID:
            return "faceId"
        case .touchID:
            return "touchId"
        case .opticID:
            return "opticId"
        case .none:
            return "none"
        @unknown default:
            return "none"
        }
    }

    private func saveCredentialsToKeychain(email: String, password: String) -> OSStatus {
        let payload: [String: String] = [
            "email": email,
            "password": password
        ]
        guard let data = try? JSONSerialization.data(withJSONObject: payload, options: []) else {
            return errSecParam
        }

        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount
        ]
        SecItemDelete(deleteQuery as CFDictionary)

        let addQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecAttrLabel as String: email,
            kSecValueData as String: data,
            kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        ]
        return SecItemAdd(addQuery as CFDictionary, nil)
    }

    private func readStoredEmailFromKeychain() -> String? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecReturnAttributes as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess, let attrs = result as? [String: Any] else {
            return nil
        }
        return attrs[kSecAttrLabel as String] as? String
    }

    private func readCredentialsFromKeychain() -> (email: String, password: String)? {
        let query: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount,
            kSecReturnData as String: true,
            kSecMatchLimit as String: kSecMatchLimitOne
        ]
        var result: AnyObject?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        guard status == errSecSuccess,
              let data = result as? Data,
              let obj = try? JSONSerialization.jsonObject(with: data, options: []) as? [String: String],
              let email = obj["email"],
              let password = obj["password"],
              !email.isEmpty,
              !password.isEmpty else {
            return nil
        }
        return (email, password)
    }

    private func deleteCredentialsFromKeychain() {
        let deleteQuery: [String: Any] = [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: keychainService,
            kSecAttrAccount as String: keychainAccount
        ]
        SecItemDelete(deleteQuery as CFDictionary)
    }

    private func evaluateDeviceAuth(reason: String, completion: @escaping (Bool, String?, Bool) -> Void) {
        let context = LAContext()
        var authError: NSError?
        let canUseBiometrics = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &authError)
        let canUseDeviceAuth = canUseBiometrics || context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &authError)

        guard canUseDeviceAuth else {
            completion(false, authError?.localizedDescription ?? "Face ID / Touch ID is not set up on this device.", false)
            return
        }

        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) { success, evalError in
            if success {
                completion(true, nil, false)
                return
            }

            let laError = evalError as? LAError
            let isCancelled = laError?.code == .userCancel || laError?.code == .appCancel || laError?.code == .systemCancel
            let message = evalError?.localizedDescription ?? "Biometric authentication failed."
            completion(false, message, isCancelled)
        }
    }

    @objc func getAvailability(_ call: CAPPluginCall) {
        let context = LAContext()
        var bioError: NSError?
        let bioAvailable = context.canEvaluatePolicy(.deviceOwnerAuthenticationWithBiometrics, error: &bioError)
        let deviceAuthAvailable = bioAvailable || context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &bioError)
        let storedEmail = readStoredEmailFromKeychain()

        call.resolve([
            "available": bioAvailable,
            "passcodeAvailable": deviceAuthAvailable,
            "biometryType": mapBiometryType(context.biometryType),
            "hasStoredCredentials": storedEmail != nil && !(storedEmail?.isEmpty ?? true),
            "storedEmail": storedEmail ?? ""
        ])
    }

    @objc func authenticate(_ call: CAPPluginCall) {
        let reason = call.getString("reason") ?? "Verify your identity to unlock \(appDisplayName)"
        evaluateDeviceAuth(reason: reason) { success, errorMessage, cancelled in
            if success {
                call.resolve(["verified": true])
            } else {
                call.reject(
                    errorMessage ?? "Authentication failed.",
                    cancelled ? "BIOMETRICS_CANCELLED" : "BIOMETRICS_FAILED"
                )
            }
        }
    }

    @objc func enableBiometrics(_ call: CAPPluginCall) {
        let email = (call.getString("email") ?? "").trimmingCharacters(in: .whitespacesAndNewlines).lowercased()
        let password = call.getString("password") ?? ""
        let reason = call.getString("reason") ?? "Enable Face ID / Touch ID sign-in for \(appDisplayName)"

        guard !email.isEmpty, !password.isEmpty else {
            call.reject("Email and password are required to enable biometric sign-in.", "INVALID_INPUT")
            return
        }

        let context = LAContext()
        let biometryType = mapBiometryType(context.biometryType)

        evaluateDeviceAuth(reason: reason) { [weak self] success, errorMessage, cancelled in
            guard let self = self else { return }
            guard success else {
                call.reject(
                    errorMessage ?? "Biometric verification was not completed.",
                    cancelled ? "BIOMETRICS_CANCELLED" : "BIOMETRICS_FAILED"
                )
                return
            }

            let status = self.saveCredentialsToKeychain(email: email, password: password)
            guard status == errSecSuccess else {
                call.reject("Could not save credentials in iOS Keychain (status \(status)).", "KEYCHAIN_ERROR")
                return
            }

            call.resolve([
                "enabled": true,
                "email": email,
                "biometryType": biometryType
            ])
        }
    }

    @objc func unlockWithBiometrics(_ call: CAPPluginCall) {
        guard readStoredEmailFromKeychain() != nil else {
            call.reject("No biometric sign-in account is saved on this device.", "NO_CREDENTIALS")
            return
        }

        let reason = call.getString("reason") ?? "Sign in to \(appDisplayName)"
        evaluateDeviceAuth(reason: reason) { [weak self] success, errorMessage, cancelled in
            guard let self = self else { return }
            guard success else {
                call.reject(
                    errorMessage ?? "Biometric sign-in failed.",
                    cancelled ? "BIOMETRICS_CANCELLED" : "BIOMETRICS_FAILED"
                )
                return
            }

            guard let creds = self.readCredentialsFromKeychain() else {
                call.reject("Saved biometric credentials could not be read from Keychain.", "KEYCHAIN_ERROR")
                return
            }

            call.resolve([
                "verified": true,
                "email": creds.email,
                "password": creds.password
            ])
        }
    }

    @objc func disableBiometrics(_ call: CAPPluginCall) {
        deleteCredentialsFromKeychain()
        call.resolve(["disabled": true])
    }
}
