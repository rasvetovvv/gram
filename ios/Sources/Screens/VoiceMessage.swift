import SwiftUI
import AVFoundation

/// Recording stays in a single sheet. Leaving the sheet never sends the draft.
struct VoiceComposer: View {
    let chatID: String
    let replyID: String?
    var sendAs: String?
    let posted: (Message) -> Void
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scene
    @State private var recorder: AVAudioRecorder?
    @State private var clip: URL?
    @State private var meter: [Int] = []
    @State private var duration = 0
    @State private var errorText: String?
    @State private var sending = false
    @State private var recording = false
    @State private var clientID = UUID()
    @State private var asking = false
    @State private var alive = true

    var body: some View {
        NavigationStack {
            VStack(spacing: 20) {
                if let errorText { Text(errorText).foregroundStyle(Theme.unread).multilineTextAlignment(.center) }
                if recording {
                    Text(String(format: "%d:%02d", duration / 60000, (duration / 1000) % 60))
                        .font(.gram(32, .bold)).monospacedDigit()
                    Waveform(values: Array(meter.suffix(60)), fraction: 1).frame(height: 42)
                    Button { stop() } label: { Label("Остановить", systemImage: "stop.circle.fill") }.tint(.red).buttonStyle(.bordered)
                } else if let clip {
                    VoicePlayback(url: clip, milliseconds: duration, peaks: bars)
                    HStack(spacing: 20) {
                        Button("Записать заново") { clear(); Task { await begin() } }
                        Button { Task { await send(clip) } } label: {
                            if sending { ProgressView() } else { Label("Отправить", systemImage: "paperplane.fill") }
                        }.buttonStyle(.borderedProminent)
                    }.disabled(sending)
                } else {
                    Button { Task { await begin() } } label: {
                        Label("Начать запись", systemImage: "mic.fill").font(.gram(17, .semibold))
                    }.buttonStyle(.borderedProminent).disabled(asking)
                    Text("До 10 минут. Перед отправкой запись можно прослушать.")
                        .font(.gram(14)).foregroundStyle(Theme.muted).multilineTextAlignment(.center)
                }
            }
            .padding(20)
            .navigationTitle("Голосовое сообщение").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(sending) } }
        }
        .presentationDetents([.medium])
        .interactiveDismissDisabled(recording || sending)
        .onChange(of: scene) { _, next in if next != .active && recording { stop() } }
        .onDisappear { alive = false; clear() }
        .task(id: recording) {
            guard recording, let audio = recorder else { return }
            while !Task.isCancelled && recording {
                audio.updateMeters()
                duration = Int(audio.currentTime * 1000)
                meter.append(Int(min(31, max(1, (audio.averagePower(forChannel: 0) + 50) * 0.62))))
                if duration >= 599900 || !audio.isRecording { stop(); return }
                try? await Task.sleep(for: .milliseconds(100))
            }
        }
    }

    private var bars: [Int] {
        guard meter.count > 60 else { return meter }
        return (0..<60).map { index in
            let start = index * meter.count / 60
            let end = (index + 1) * meter.count / 60
            return meter[start..<end].max() ?? 1
        }
    }

    private func begin() async {
        guard !recording && !asking && !sending else { return }
        asking = true
        defer { asking = false }
        errorText = nil
        guard await AVAudioApplication.requestRecordPermission() else {
            errorText = "Разрешите доступ к микрофону в настройках iPhone."
            return
        }
        guard alive && scene == .active else { return }
        clientID = UUID()
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(clientID.uuidString + ".m4a")
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playAndRecord, mode: .default, options: [.defaultToSpeaker])
            try session.setActive(true)
            let settings: [String: Any] = [AVFormatIDKey: kAudioFormatMPEG4AAC, AVSampleRateKey: 44100, AVNumberOfChannelsKey: 1, AVEncoderBitRateKey: 64000]
            let audio = try AVAudioRecorder(url: url, settings: settings)
            audio.isMeteringEnabled = true
            guard audio.record(forDuration: 600) else { throw API.Failure(status: 0, message: "Микрофон недоступен") }
            recorder = audio
            recording = true
        } catch {
            try? FileManager.default.removeItem(at: url)
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
            errorText = error.localizedDescription
        }
    }

    private func stop() {
        guard let audio = recorder, recording else { return }
        let measured = Int(audio.currentTime * 1000)
        duration = min(600000, max(duration, measured))
        recording = false
        audio.stop()
        recorder = nil
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        guard duration >= 300 else {
            try? FileManager.default.removeItem(at: audio.url)
            errorText = "Запись слишком короткая"
            meter = []
            return
        }
        clip = audio.url
    }

    private func clear() {
        if recording { stop() }
        if let clip { try? FileManager.default.removeItem(at: clip) }
        clip = nil
        meter = []
        duration = 0
    }

    private func send(_ file: URL) async {
        guard !sending else { return }
        sending = true
        defer { sending = false }
        do {
            var fields = ["client_message_id": clientID.uuidString, "duration_ms": String(duration),
                          "peaks": bars.map(String.init).joined(separator: ",")]
            if let sendAs { fields["send_as"] = sendAs }
            if let replyID { fields["reply_to_id"] = replyID }
            let data = try Data(contentsOf: file, options: .mappedIfSafe)
            let message = try await API.shared.upload("/api/chats/\(chatID)/voice", file: data, name: "voice.m4a",
                mime: "audio/mp4", fields: fields, as: Message.self)
            posted(message)
            dismiss()
        } catch { errorText = error.localizedDescription }
    }
}

private struct Waveform: View {
    let values: [Int]
    let fraction: Double
    var body: some View {
        Canvas { context, size in
            let count = min(60, max(1, values.count))
            let width = size.width / CGFloat(count)
            for i in 0..<count {
                let value = values.isEmpty ? 2 : values[i * values.count / count]
                let h = max(3, size.height * CGFloat(value) / 31)
                let rect = CGRect(x: CGFloat(i) * width, y: (size.height - h) / 2, width: max(1, width - 1.5), height: h)
                context.fill(Path(roundedRect: rect, cornerRadius: 1.5), with: .color(.white.opacity(Double(i) < fraction * Double(count) ? 1 : 0.45)))
            }
        }
    }
}

struct VoicePlayback: View {
    let url: URL
    let milliseconds: Int
    let peaks: [Int]
    @State private var player: AVPlayer?
    @State private var playing = false
    @State private var elapsed = 0
    @State private var failed = false
    @State private var token = UUID()

    var body: some View {
        Button { toggle() } label: {
            HStack(spacing: 10) {
                Image(systemName: playing ? "pause.circle.fill" : "play.circle.fill").font(.system(size: 34))
                VStack(alignment: .leading, spacing: 3) {
                    Waveform(values: peaks.isEmpty ? Array(repeating: 5, count: 35) : peaks,
                             fraction: Double(elapsed) / Double(max(1, milliseconds))).frame(height: 26)
                    let seconds = (elapsed > 0 ? elapsed : milliseconds) / 1000
                    Text(failed ? "Повторить загрузку" : String(format: "%d:%02d", seconds / 60, seconds % 60))
                        .monospacedDigit().font(.gram(12, .semibold))
                }
            }.frame(maxWidth: 250)
        }
        .buttonStyle(.plain)
        .accessibilityLabel(playing ? "Пауза" : "Прослушать голосовое сообщение")
        .onReceive(NotificationCenter.default.publisher(for: .gramPlayingVoice)) { note in
            if note.object as? UUID != token { pause() }
        }
        .onDisappear { pause(); player = nil; elapsed = 0 }
        .task(id: playing) {
            guard playing, let player else { return }
            while !Task.isCancelled && playing {
                if player.currentItem?.status == .failed {
                    pause(); self.player = nil; failed = true; return
                }
                let value = player.currentTime().seconds
                if value.isFinite { elapsed = Int(value * 1000) }
                let end = player.currentItem?.duration.seconds ?? .nan
                if end.isFinite && end > 0 && value >= end - 0.04 {
                    _ = await player.seek(to: .zero)
                    elapsed = 0
                    pause()
                    return
                }
                try? await Task.sleep(for: .milliseconds(120))
            }
        }
    }

    private func pause() { player?.pause(); playing = false }

    private func toggle() {
        if playing { pause(); return }
        failed = false
        NotificationCenter.default.post(name: .gramPlayingVoice, object: token)
        if player == nil { player = AVPlayer(url: url) }
        player?.play()
        playing = true
    }
}

extension Notification.Name {
    static let gramPlayingVoice = Notification.Name("gram.voice.playback")
}
