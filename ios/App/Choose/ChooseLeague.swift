import Client
import Design
import Screens
import Slices
import SwiftUI

/// A Sleeper username, then one of its leagues: the least that opens the app, until onboarding (task 5.3).
struct ChooseLeague: View {
    @Environment(AppModel.self) private var app
    @State private var username = ""
    @State private var found: (username: String, leagues: [Finder.Found])?
    @State private var trouble: String?
    @State private var searching: Task<Void, Never>?
    #if TEST_LEAGUES
    @State private var timing = false
    #endif

    var body: some View {
        NavigationStack {
            Form {
                Section {
                    TextField("Sleeper username", text: $username)
                        .textRole(.rowName)
                        .textInputAutocapitalization(.never)
                        .autocorrectionDisabled()
                        .textContentType(.username)
                        .submitLabel(.search)
                        .onSubmit(find)
                    Button(searching == nil ? "Find Leagues" : "Looking") { find() }
                        .disabled(searching != nil || username.trimmingCharacters(in: .whitespaces).isEmpty)
                } footer: {
                    if let trouble { Text(trouble).textRole(.rowDetail).toned(.neg) }
                }
                if let found {
                    Section("Leagues") {
                        ForEach(found.leagues) { league in
                            Button {
                                app.pick(LoadArg(username: found.username, leagueId: LeagueID(league.id)))
                            } label: {
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(league.name).textRole(.rowName)
                                    Text("\(league.teams) teams").detailed()
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .contentShape(Rectangle())
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            .navigationTitle("Your League")
            #if TEST_LEAGUES
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) { Button("Speed Test", systemImage: "stopwatch") { timing = true } }
            }
            .fullScreenCover(isPresented: $timing) { TimingsScreen(close: { timing = false }) }
            #endif
        }
    }

    private func find() {
        let name = username.trimmingCharacters(in: .whitespaces)
        guard !name.isEmpty, searching == nil else { return }
        (found, trouble) = (nil, nil)
        searching = Task {
            do {
                let client = Client(folder: nil, site: nil)
                let leagues = try await Finder { try await client.get($0) }.leagues(of: name)
                found = (name, leagues)
            } catch {
                trouble = error.localizedDescription
            }
            searching = nil
        }
    }
}
