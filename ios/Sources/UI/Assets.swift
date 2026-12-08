import SwiftUI
import UIKit
import CoreText

/// The Android app's own type and artwork, bundled: Inter for the whole interface
/// (res/font/inter_*.ttf) and the cosmetics it draws profiles with (assets/cosmetics/*.webp).
enum GramAssets {
    /// PostScript names; the faces were renamed apart, since the app's files all call themselves
    /// Inter-Regular and iOS keeps only one face per name.
    static func interName(_ weight: Font.Weight) -> String {
        switch weight {
        case .black: "Inter-Blk-900"
        case .heavy: "Inter-XBd-800"
        case .bold: "Inter-Bld-700"
        case .semibold: "Inter-Smb-600"
        case .medium: "Inter-Med-500"
        default: "Inter-Regular"
        }
    }

    static func registerFonts() {
        for url in Bundle.main.urls(forResourcesWithExtension: "ttf", subdirectory: nil) ?? [] {
            CTFontManagerRegisterFontsForURL(url as CFURL, .process, nil)
        }
        let title = UIFont(name: interName(.bold), size: 17) ?? .boldSystemFont(ofSize: 17)
        let large = UIFont(name: interName(.heavy), size: 32) ?? .boldSystemFont(ofSize: 32)
        let bar = UINavigationBar.appearance()
        bar.titleTextAttributes = [.font: title, .foregroundColor: UIColor.white]
        bar.largeTitleTextAttributes = [.font: large, .foregroundColor: UIColor.white]
        UISegmentedControl.appearance().setTitleTextAttributes([.font: UIFont(name: interName(.semibold), size: 13) ?? .systemFont(ofSize: 13)], for: .normal)
    }

    private static var cache: [String: UIImage] = [:]

    /// A cosmetic from the Android app by its file name without extension.
    static func cosmetic(_ name: String) -> UIImage? {
        if let image = cache[name] { return image }
        guard let path = Bundle.main.path(forResource: name, ofType: "webp"), let image = UIImage(contentsOfFile: path) else { return nil }
        cache[name] = image
        return image
    }
}

extension Font {
    /// Inter, as the Android app sets its whole interface.
    static func gram(_ size: CGFloat, _ weight: Font.Weight = .regular) -> Font {
        .custom(GramAssets.interName(weight), fixedSize: size)
    }
}

/// GRAM's name marks — the website's own drawings (components/name-marks.tsx), rendered to
/// vector images at build time (Assets.xcassets/Marks).
enum NameMarkCatalog {
    static let all: [(slug: String, label: String)] = [
        ("breeze", "Витает в облаках"), ("messenger", "Воин мессенджеров"), ("crown", "Лучший из лучших"),
        ("gem", "Эстет"), ("hundred", "На все сто"), ("alien", "Пришелец"), ("heart", "Доброе сердце"),
        ("snow", "Холоден как лёд"), ("mask", "Анонимный герой"), ("skull", "Бессмертный"), ("flame", "В огне"),
        ("bolt", "Заряженный"), ("ghost", "Призрак"), ("trophy", "Легенда"), ("cat", "Кошатник"), ("frog", "Лягушонок"),
        ("sigma", "Сигма"), ("nerd", "Ботаник"), ("eye", "Наблюдатель"), ("rocket", "На взлёте"), ("money", "Транжира"),
        ("sparkles", "Сияющий"), ("smile", "Хорошее настроение"), ("camera", "Фотограф"), ("leaf", "Эко"),
        ("airplane", "Путешественник"), ("book", "Писатель"), ("dumbbell", "Спортсмен"), ("chef", "Шеф"),
        ("flask", "Учёный"), ("brain", "Мыслитель"), ("coin", "Криптоэнтузиаст"), ("code", "Разработчик"),
        ("gamepad", "Геймер"), ("music", "Меломан"), ("palette", "Художник"), ("film", "Киноман"),
        ("paw", "Друг животных"), ("coffee", "Кофеман")
    ]
    static let limit = 7
}

struct NameMarks: View {
    let marks: [String]?
    var size: CGFloat = 16

    var body: some View {
        let known = Set(NameMarkCatalog.all.map(\.slug))
        let shown = (marks ?? []).filter { known.contains($0) }
        if !shown.isEmpty {
            HStack(spacing: max(1, size / 8)) {
                ForEach(shown, id: \.self) { slug in
                    Image("mark_\(slug)").resizable().scaledToFit().frame(width: size, height: size)
                        .accessibilityLabel(NameMarkCatalog.all.first { $0.slug == slug }?.label ?? slug)
                }
            }
        }
    }
}
