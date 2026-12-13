import SwiftUI

struct ConversationBallot: View {
    let poll: ConversationPoll
    let vote: (Int) -> Void
    private var checklist: Bool { poll.kind == "checklist" }

    var body: some View {
        VStack(alignment: .leading, spacing: 9) {
            Text(poll.question).font(.gram(16, .bold))
            Text(checklist ? "Общий список" : poll.multiple ? "Несколько вариантов" : "Один вариант")
                .font(.gram(12)).foregroundStyle(.white.opacity(0.82))
            ForEach(poll.options.indices, id: \.self) { i in
                let option = poll.options[i]
                let checked = checklist ? option.doneBy != nil || option.votes > 0 : option.mine
                Button { vote(i) } label: {
                    HStack(spacing: 8) {
                        Image(systemName: checked ? "checkmark.circle.fill" : "circle")
                        Text(option.text).multilineTextAlignment(.leading).strikethrough(checklist && checked)
                        Spacer(minLength: 4)
                        if let user = option.doneBy { Text(user.name).lineLimit(1).font(.gram(11, .medium)) }
                        else if !checklist { Text("\(option.votes)").monospacedDigit() }
                    }
                    .font(.gram(14, .medium)).padding(.horizontal, 10).frame(minHeight: 40)
                    .background(Color.white.opacity(checked ? 0.19 : 0.08), in: RoundedRectangle(cornerRadius: 12))
                }
                .buttonStyle(.plain)
                .accessibilityAddTraits(checked ? .isSelected : [])
            }
            if !checklist { Text("Участников · \(poll.voters)").font(.gram(12)) }
        }
        .padding(.vertical, 4)
    }
}

struct ChatPollEditor: View {
    let chatID: String
    let replyID: String?
    var sendAs: String?
    let posted: (Message) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var question = ""
    @State private var checklist = false
    @State private var multiple = false
    @State private var fields = ["", ""]
    @State private var busy = false
    @State private var problem: String?
    private var topic: String { question.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var options: [String] {
        fields.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
    }
    private var ready: Bool {
        !busy && !topic.isEmpty && topic.unicodeScalars.count <= 255 && options.count >= (checklist ? 1 : 2) &&
            Set(options).count == options.count && options.allSatisfy { $0.unicodeScalars.count <= 100 }
    }

    var body: some View {
        NavigationStack {
            Form {
                Picker("Тип", selection: $checklist) {
                    Text("Опрос").tag(false)
                    Text("Список дел").tag(true)
                }.pickerStyle(.segmented)
                TextField(checklist ? "Название" : "Вопрос", text: $question, axis: .vertical)
                Section {
                    ForEach(fields.indices, id: \.self) { index in
                        TextField("Пункт \(index + 1)", text: Binding(get: {
                            fields.indices.contains(index) ? fields[index] : ""
                        }, set: { if fields.indices.contains(index) { fields[index] = $0 } }))
                    }
                    .onDelete { indices in
                        fields.remove(atOffsets: indices)
                        if fields.isEmpty { fields.append("") }
                    }
                    if fields.count < 12 { Button("Добавить пункт") { fields.append("") } }
                } footer: {
                    Text("До 12 разных пунктов, по 100 символов каждый.")
                }
                if !checklist { Toggle("Несколько вариантов", isOn: $multiple) }
                if let problem { Text(problem).foregroundStyle(Theme.unread) }
            }
            .disabled(busy)
            .navigationTitle(checklist ? "Новый список" : "Новый опрос")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Отмена") { dismiss() }.disabled(busy) }
                ToolbarItem(placement: .confirmationAction) { Button("Отправить") { Task { await send() } }.disabled(!ready) }
            }
        }
        .interactiveDismissDisabled(busy)
    }

    private func send() async {
        guard ready else { return }
        busy = true
        defer { busy = false }
        do {
            let item = CreateChatPoll(kind: checklist ? "checklist" : "poll", question: topic,
                                      options: options, multiple: !checklist && multiple, replyToId: replyID, sendAs: sendAs)
            let message = try await API.shared.post("/api/chats/\(chatID)/polls", item, as: Message.self)
            posted(message)
            dismiss()
        } catch { problem = error.localizedDescription }
    }
}
