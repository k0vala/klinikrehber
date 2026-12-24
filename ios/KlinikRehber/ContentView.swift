import SwiftUI

struct ContentView: View {
    @AppStorage(AppConfig.serverURLKey) private var storedURL = ""
    @State private var serverURL: URL?
    @State private var showSetup = true
    @State private var initialized = false

    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea()
            if let url = serverURL, !showSetup {
                WebAppScreen(url: url, onChangeServer: { showSetup = true })
            } else {
                SetupView(
                    initialURL: storedURL,
                    canCancel: serverURL != nil,
                    onCancel: { showSetup = false },
                    onConnect: { url in
                        storedURL = url.absoluteString
                        serverURL = url
                        showSetup = false
                    }
                )
            }
        }
        .onAppear {
            guard !initialized else { return }
            initialized = true
            if let url = AppConfig.normalizeServerURL(storedURL) {
                serverURL = url
                showSetup = false
            } else {
                showSetup = true
            }
        }
    }
}

struct SetupView: View {
    let initialURL: String
    let canCancel: Bool
    let onCancel: () -> Void
    let onConnect: (URL) -> Void
    @State private var urlText = ""
    @State private var errorText = ""

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 18) {
                HStack(spacing: 12) {
                    Image(systemName: "waveform.path.ecg.rectangle.fill")
                        .font(.system(size: 40, weight: .bold))
                        .foregroundStyle(Color(red: 0.94, green: 0.72, blue: 0.29))
                    VStack(alignment: .leading, spacing: 2) {
                        Text("KlinikRehber")
                            .font(.system(size: 30, weight: .heavy, design: .rounded))
                            .foregroundStyle(.white)
                        Text("Hekimler için hızlı klinik karar desteği")
                            .font(.system(size: 14, weight: .medium))
                            .foregroundStyle(Color.white.opacity(0.62))
                    }
                }
                .padding(.top, 14)

                Text("Sunucu adresi")
                    .font(.system(size: 14, weight: .bold))
                    .foregroundStyle(.white)
                TextField("https://klinikrehber.siteniz.com", text: $urlText)
                    .keyboardType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled(true)
                    .padding(14)
                    .background(Color.white.opacity(0.08))
                    .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.white.opacity(0.18), lineWidth: 1))
                    .foregroundStyle(.white)
                    .cornerRadius(12)
                    .font(.system(size: 16))
                if !errorText.isEmpty {
                    Text(errorText)
                        .font(.system(size: 14, weight: .semibold))
                        .foregroundStyle(Color(red: 1.0, green: 0.52, blue: 0.52))
                }
                Button(action: connect) {
                    HStack(spacing: 8) {
                        Image(systemName: "arrow.right.circle.fill")
                        Text("Bağlan").fontWeight(.bold)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color(red: 0.94, green: 0.72, blue: 0.29))
                    .foregroundStyle(Color.black)
                    .cornerRadius(12)
                }

                if canCancel {
                    Button("Vazgeç", action: onCancel)
                        .font(.system(size: 15, weight: .Semibold))
                        .foregroundStyle(Color(red: 0.94, green: 0.72, blue: 0.29))
                        .frame(maxWidth: .infinity)
                }

                VStack(alignment: .leading, spacing: 8) {
                    Label("Kendi sunucunuzun adresini girin. Uygulama yalnızca bu sunucuya bağlanır.", systemImage: "server.rack")
                    Label("Kurumsal HTTPS adresi önerilir; yerel ağda http://192.168.x.x:4173 de kullanılabilir.", systemImage: "lock.shield")
                    Label("Tanı ve tedavi sorumluluğu hekimdedir; hasta kimlik bilgisini anamnez metnine yazmayın.", systemImage: "stethoscope")
                }
                .font(.system(size: 13))
                .foregroundStyle(Color.white.opacity(0.65))
                .padding(.top, 4)

                Text("Desteklenen görseller: laboratuvar ve görüntüleme raporu fotoğrafları (kamera veya fotoğraf arşivi).")
                    .font(.system(size: 12.5))
                    .foregroundStyle(Color.white.opacity(0.48))
            }
            .padding(24)
        }
        .background(Color.black)
        .onAppear {
            if urlText.isEmpty { urlText = initialURL }
        }
    }

    private func connect() {
        guard let url = AppConfig.normalizeServerURL(urlText) else {
            errorText = "Geçerli bir adres girin. Örnek: https://klinikrehber.siteniz.com"
            return
        }
        errorText = ""
        onConnect(url)
    }
}
