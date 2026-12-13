import SwiftUI
import Photos
import UIKit

struct GalleryPhoto: Identifiable {
    let id: String
    let url: URL
    let title: String
    var date: String?
    var caption: String?
    var canForward = false
}

struct PhotoAlbum: Identifiable {
    let id = UUID()
    let items: [GalleryPhoto]
    let start: Int

    init?(_ items: [GalleryPhoto], selected: String) {
        guard let index = items.firstIndex(where: { $0.id == selected }) else { return nil }
        self.items = items
        start = index
    }

    static func messages(_ messages: [Message], selected: String, title: String) -> PhotoAlbum? {
        let pictures = messages.compactMap { message -> GalleryPhoto? in
            guard message.mediaKind == "image" || message.mediaKind == nil,
                  let url = API.shared.media(message.mediaUrl) else { return nil }
            return GalleryPhoto(id: message.id, url: url, title: message.sender?.name ?? title,
                                date: message.createdAt, caption: message.content, canForward: message.isTransferable)
        }
        return PhotoAlbum(pictures, selected: selected)
    }
}

enum GalleryCommand { case forward(String), remove(String), jump(String) }

struct PhotoViewer: View {
    let album: PhotoAlbum
    let jumpOnly: Bool
    let command: ((GalleryCommand) -> Void)?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.gramMotion) private var motion
    @State private var selection: Int
    @State private var controls = true
    @State private var offset: CGFloat = 0
    @State private var expanded = false
    @State private var work = false
    @State private var notice: String?
    @State private var sharing: SharePhoto?

    init(album: PhotoAlbum, jumpOnly: Bool = false, command: ((GalleryCommand) -> Void)? = nil) {
        self.album = album
        self.jumpOnly = jumpOnly
        self.command = command
        _selection = State(initialValue: album.start)
    }

    private var current: GalleryPhoto { album.items[selection] }

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            TabView(selection: $selection) {
                ForEach(album.items.indices, id: \.self) { index in
                    let photo = album.items[index]
                    PhotoPage(item: photo, active: index == selection, tap: toggle, drag: { offset = $0 }, release: finishSwipe)
                        .scaleEffect(index == selection && !motion.reduced ? 1 - min(0.14, offset / 2100) : 1)
                        .offset(y: index == selection ? offset : 0)
                        .tag(index)
                }
            }
            .tabViewStyle(.page(indexDisplayMode: .never))
            .ignoresSafeArea()
            .onChange(of: selection) { _, _ in expanded = false; offset = 0 }
            if controls {
                VStack(spacing: 0) {
                    header.transition(motion.reduced ? .opacity : .offset(y: -14).combined(with: .opacity))
                    Spacer(minLength: 10)
                    footer.transition(motion.inset)
                }.opacity(max(0, 1 - Double(offset) / 120))
                    .transition(.opacity)
            }
            if work { ProgressView().padding(20).glassCapsule() }
            if let notice {
                Text(notice).font(.gram(14, .semibold)).multilineTextAlignment(.center)
                    .padding(14).glassCapsule().padding(18)
                    .task(id: notice) {
                        try? await Task.sleep(for: .seconds(3))
                        if !Task.isCancelled { self.notice = nil }
                    }
            }
        }
        .foregroundStyle(.white)
        .preferredColorScheme(.dark)
        .statusBarHidden(!controls)
        .persistentSystemOverlays(controls ? .automatic : .hidden)
        .accessibilityAction(.escape) { dismiss() }
        .sheet(item: $sharing) { export in PhotoActivity(picture: export.image).presentationDetents([.medium, .large]) }
    }

    private func toggle() {
        withAnimation(.easeInOut(duration: 0.17)) { controls.toggle(); expanded = false }
    }

    private func finishSwipe(_ distance: CGFloat, _ speed: CGFloat) {
        if distance > 105 || (speed > 850 && distance > 24) { dismiss() }
        else { withAnimation(motion.layout) { offset = 0 } }
    }

    private var header: some View {
        HStack(spacing: 10) {
            GlassIconButton(systemName: "chevron.left", label: "Закрыть") { dismiss() }
            Spacer(minLength: 0)
            VStack(spacing: 2) {
                Text(current.title).font(.gram(16, .semibold)).lineLimit(1)
                if let when = current.date {
                    Text(DateText.day(when) + " · " + DateText.time(when))
                        .font(.gram(12)).foregroundStyle(.white.opacity(0.76)).lineLimit(1)
                }
            }.padding(.horizontal, 18).frame(minHeight: 44).glassCapsule()
            Spacer(minLength: 0)
            Menu {
                Button { export(.save) } label: { Label("Сохранить в Фото", systemImage: "square.and.arrow.down") }
                Button { export(.copy) } label: { Label("Копировать фото", systemImage: "doc.on.doc") }
                if let text = current.caption, !text.isEmpty {
                    Button { UIPasteboard.general.string = text; notice = "Подпись скопирована" } label: {
                        Label("Копировать подпись", systemImage: "text.quote")
                    }
                }
                if command != nil {
                    Button { send(.jump(current.id)) } label: { Label("Перейти к сообщению", systemImage: "bubble.left") }
                }
                Button { toggle() } label: { Label("Скрыть панели", systemImage: "rectangle.inset.filled") }
            } label: {
                Image(systemName: "ellipsis").font(.gram(18, .bold)).foregroundStyle(.white)
                    .frame(width: 44, height: 44).glassCircle()
            }.accessibilityLabel("Действия с фото").disabled(work)
        }.padding(.horizontal, 12).padding(.top, 6).padding(.bottom, 34)
            .background {
                LinearGradient(colors: [.black.opacity(0.8), .clear], startPoint: .top, endPoint: .bottom)
                    .ignoresSafeArea()
            }
    }

    private var footer: some View {
        VStack(spacing: 12) {
            if let caption = current.caption, !caption.isEmpty {
                if expanded {
                    ScrollView {
                        Text(caption).font(.gram(16)).textSelection(.enabled)
                            .frame(maxWidth: .infinity, alignment: .leading)
                    }.frame(maxHeight: 210)
                    Button("Свернуть") { withAnimation(motion.layout) { expanded = false } }.font(.gram(13, .semibold))
                } else {
                    Button { withAnimation(motion.layout) { expanded = true } } label: {
                        Text(caption).font(.gram(16)).lineLimit(3)
                            .multilineTextAlignment(.leading).frame(maxWidth: .infinity, alignment: .leading)
                    }.buttonStyle(.plain)
                }
            }
            if album.items.count > 1 { strip }
            HStack(spacing: 14) {
                if command != nil && !jumpOnly && current.canForward {
                    GlassIconButton(systemName: "arrowshape.turn.up.right", label: "Переслать") { send(.forward(current.id)) }
                }
                GlassIconButton(systemName: "square.and.arrow.up", label: "Поделиться") { export(.share) }
                Spacer(minLength: 0)
                Text("\(selection + 1) из \(album.items.count)").font(.gram(13, .medium)).monospacedDigit()
                    .contentTransition(motion.reduced ? .opacity : .numericText(value: Double(selection)))
                    .animation(motion.feedback, value: selection)
                    .foregroundStyle(.white.opacity(0.82))
                Spacer(minLength: 0)
                GlassIconButton(systemName: "arrow.down.to.line", label: "Сохранить в Фото") { export(.save) }
                if command != nil && !jumpOnly {
                    GlassIconButton(systemName: "trash", label: "Удалить сообщение") { send(.remove(current.id)) }
                }
            }.disabled(work)
        }
        .padding(.horizontal, 14).padding(.bottom, 7).padding(.top, 46)
        .background {
            LinearGradient(colors: [.clear, .black.opacity(0.78), .black.opacity(0.96)], startPoint: .top, endPoint: .bottom)
                .ignoresSafeArea()
        }
    }

    private var strip: some View {
        ScrollViewReader { proxy in
            ScrollView(.horizontal) {
                LazyHStack(spacing: 4) {
                    ForEach(album.items.indices, id: \.self) { index in
                        Button { withAnimation(motion.travel) { selection = index } } label: {
                            GalleryThumbnail(item: album.items[index], active: index == selection)
                        }.buttonStyle(.plain).id(index)
                            .accessibilityLabel("Фото \(index + 1)")
                            .accessibilityAddTraits(index == selection ? .isSelected : [])
                    }
                }
            }
            .defaultScrollAnchor(.center)
            .scrollIndicators(.hidden)
            .frame(height: 45)
            .onAppear { proxy.scrollTo(selection, anchor: .center) }
            .onChange(of: selection) { _, index in withAnimation(motion.travel) { proxy.scrollTo(index, anchor: .center) } }
        }
    }

    private func send(_ action: GalleryCommand) {
        command?(action)
        dismiss()
    }

    private enum Export { case copy, share, save }
    private func export(_ action: Export) {
        guard !work else { return }
        let url = current.url
        work = true
        Task {
            defer { work = false }
            do {
                if action == .save {
                    let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
                    guard status == .authorized || status == .limited else {
                        notice = "Разрешите добавление в Фото в настройках iPhone."
                        return
                    }
                    let data = try await PhotoStore.shared.original(url)
                    try await PHPhotoLibrary.shared().performChanges {
                        PHAssetCreationRequest.forAsset().addResource(with: .photo, data: data, options: nil)
                    }
                    notice = "Сохранено в Фото"
                } else {
                    let picture = try await PhotoStore.shared.image(url, maxPixel: 4096)
                    if action == .share { sharing = SharePhoto(image: picture) }
                    else { UIPasteboard.general.image = picture; notice = "Фото скопировано" }
                }
            } catch { notice = "Не удалось получить фото. Попробуйте ещё раз." }
        }
    }
}

private struct SharePhoto: Identifiable {
    let id = UUID()
    let image: UIImage
}

private struct PhotoActivity: UIViewControllerRepresentable {
    let picture: UIImage
    func makeUIViewController(context: Context) -> UIActivityViewController {
        UIActivityViewController(activityItems: [picture], applicationActivities: nil)
    }
    func updateUIViewController(_ controller: UIActivityViewController, context: Context) {}
}

private struct GalleryThumbnail: View {
    let item: GalleryPhoto
    let active: Bool
    @State private var image: UIImage?

    var body: some View {
        Color.white.opacity(0.13)
            .frame(width: active ? 45 : 31, height: 39)
            .overlay {
                if let image { Image(uiImage: image).resizable().scaledToFill() }
            }
            .clipShape(RoundedRectangle(cornerRadius: 6))
            .overlay { RoundedRectangle(cornerRadius: 6).stroke(.white, lineWidth: active ? 2 : 0) }
            .opacity(active ? 1 : 0.72)
            .task(id: item.url) {
                image = try? await PhotoStore.shared.image(item.url, maxPixel: 140)
            }
    }
}

private struct PhotoPage: View {
    let item: GalleryPhoto
    let active: Bool
    let tap: () -> Void
    let drag: (CGFloat) -> Void
    let release: (CGFloat, CGFloat) -> Void
    @State private var photo: UIImage?
    @State private var failed = false
    @State private var retry = 0

    var body: some View {
        ZStack {
            if let photo {
                ZoomPhoto(image: photo, active: active, tap: tap, drag: drag, release: release)
            } else if failed {
                VStack(spacing: 12) {
                    Image(systemName: "photo").font(.largeTitle)
                    Text("Не удалось загрузить фото")
                    Button("Попробовать снова") { retry += 1 }
                }.frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(Rectangle()).onTapGesture(perform: tap)
            } else {
                ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).contentShape(Rectangle()).onTapGesture(perform: tap)
            }
        }
        .task(id: retry) {
            failed = false
            do {
                let decoded = try await PhotoStore.shared.image(item.url, maxPixel: 3072)
                try Task.checkCancellation()
                photo = decoded
            } catch { if !Task.isCancelled { failed = true } }
        }
    }
}
