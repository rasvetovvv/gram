import SwiftUI

/// The Android app's colours: black canvas, #16161A groups, GRAM's verified blue.
enum Theme {
    static let canvas = Color.black
    static let surface = Color(red: 22 / 255, green: 22 / 255, blue: 26 / 255)
    static let tile = Color(red: 42 / 255, green: 42 / 255, blue: 48 / 255)
    static let accent = Color(red: 51 / 255, green: 144 / 255, blue: 236 / 255)
    static let unread = Color(red: 1, green: 92 / 255, blue: 138 / 255)
    static let online = Color(red: 124 / 255, green: 227 / 255, blue: 195 / 255)
    static let muted = Color.white.opacity(0.58)
    static let line = Color.white.opacity(0.08)

    /// GRAM profile palettes (web/src/lib/profile-color.ts), used for avatar placeholders.
    static let palettes: [(Color, Color)] = [
        (Color(hex: 0xd3c2ff), Color(hex: 0xa984ff)), (Color(hex: 0xa7ebb5), Color(hex: 0x5fd97a)),
        (Color(hex: 0xffc184), Color(hex: 0xff9430)), (Color(hex: 0xff9dcb), Color(hex: 0xff58a6)),
        (Color(hex: 0x8ce8db), Color(hex: 0x33ccb8)), (Color(hex: 0x8fa2ff), Color(hex: 0x4a63ff))
    ]

    static func palette(for seed: String) -> (Color, Color) {
        let sum = seed.unicodeScalars.reduce(0) { ($0 &* 31 &+ Int($1.value)) & 0x7fffffff }
        return palettes[sum % palettes.count]
    }
}

extension Color {
    init(hex: UInt32) {
        self.init(red: Double((hex >> 16) & 0xff) / 255, green: Double((hex >> 8) & 0xff) / 255, blue: Double(hex & 0xff) / 255)
    }

    init?(css: String?) {
        guard var text = css?.trimmingCharacters(in: .whitespaces), text.hasPrefix("#") else { return nil }
        text.removeFirst()
        guard text.count == 6, let value = UInt32(text, radix: 16) else { return nil }
        self.init(hex: value)
    }
}
